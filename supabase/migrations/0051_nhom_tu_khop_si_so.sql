-- 0051: Tối đa mỗi nhóm tự khớp sĩ số khi sinh viên tự chọn nhóm (28/12/2026, thầy Kiên: "60 bạn chia 8 nhóm
-- thì tự fit lại theo số lượng thực tế của lớp").
--
-- classes.portal.pick_fit = true: thay cho một số tối đa chung (pick_max), lớp n bạn chia k nhóm "Nhóm N" thì
--   n mod k nhóm được ceil(n/k) bạn, các nhóm còn lại floor(n/k) bạn (vd 60 ÷ 8 → 4 nhóm 8 bạn, 4 nhóm 7 bạn).
--   n = sĩ số đang học ở lớp (không tính bạn học ghép ở lớp khác, cột host_enrollment_id của 0041); k = số nhóm.
--   Tính lại mỗi lần sinh viên bấm vào nhóm, nên sĩ số / số nhóm đổi thì tự khớp theo. Không rút bạn nào đã vào.
--   App vẫn lưu pick_max = ceil(n/k) để Cổng sinh viên bản cũ và database chưa chạy file này vẫn chặn ở số lớn.
-- group_pick_fit_plan(lớp, loại): n, k, big, small, n_big (nội bộ). group_pick_fit(lớp): cho sinh viên khi đang mở chọn.
-- Cần 0039 + 0041. Không đổi bảng, không đổi công thức điểm. app_schema_version() = 51. Chạy lại vẫn an toàn.

-- 1. Sĩ số và cách chia đều (nội bộ)
create or replace function group_pick_fit_plan(p_class uuid, p_kind group_kind)
returns table (n int, k int, big int, small int, n_big int)
language sql stable security definer set search_path = public, extensions, pg_temp as $$
  with c as (
    select (select count(*)::int from enrollments e where e.class_id = p_class and e.host_enrollment_id is null) as n,
           (select count(*)::int from class_groups g where g.class_id = p_class and g.kind = p_kind and g.name ~ '^Nhóm \d+$') as k
  )
  select n, k,
         case when k > 0 then (n + k - 1) / k else 0 end,
         case when k > 0 then n / k else 0 end,
         case when k > 0 then n - (n / k) * k else 0 end
  from c
$$;
revoke execute on function group_pick_fit_plan(uuid, group_kind) from public, anon, authenticated;

-- 2. Sinh viên vào nhóm (p_group) hoặc rời nhóm (p_group = null). Trả số bạn của nhóm vừa vào (rời: 0).
--    Giống 0039, thêm luật pick_fit (xem đầu file).
create or replace function pick_my_group(p_class uuid, p_group uuid)
returns int language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare v_portal jsonb; v_kind group_kind; v_max int; v_both boolean; v_me uuid; v_cur uuid; v_lead text; v_name text; v_n int;
        v_fit record; v_used int;
begin
  select portal into v_portal from classes where id = p_class;
  if not coalesce((v_portal->>'open')::boolean, false) or not coalesce((v_portal->>'self_register')::boolean, false) then
    raise exception 'Giảng viên chưa mở hoặc đã khoá chọn nhóm';
  end if;
  v_kind := group_pick_kind(v_portal);
  v_max := group_pick_max(v_portal);
  v_both := v_kind = 'TT' and coalesce((v_portal->>'pick_both')::boolean, false);
  select e.id, case when v_kind = 'TT' then e.tt_group_id else e.ck_group_id end into v_me, v_cur
  from enrollments e where e.class_id = p_class and e.student_id = my_student_id();
  if v_me is null then raise exception 'Bạn không có trong danh sách lớp này'; end if;
  if coalesce((v_portal->>case when v_kind = 'TT' then 'peer_tt' else 'peer_ck' end)::boolean, false) then
    raise exception 'Giảng viên đã mở đánh giá %% đóng góp, không tự đổi nhóm được nữa. Cần đổi thì bạn nhắn giảng viên';
  end if;
  if p_group is not distinct from v_cur then
    return case when p_group is null then 0
      else (select count(*)::int from enrollments e where e.class_id = p_class
              and (case when v_kind = 'TT' then e.tt_group_id else e.ck_group_id end) = p_group) end;
  end if;
  select name into v_lead from class_groups where class_id = p_class and kind = v_kind and leader_id = v_me limit 1;
  if v_lead is not null then
    raise exception 'Bạn là nhóm trưởng % nên không tự rời / đổi nhóm được. Cần đổi thì bạn nhắn giảng viên', v_lead;
  end if;

  if p_group is null then
    perform group_pick_put(v_me, v_kind, null, v_both);
    return 0;
  end if;
  -- khoá dòng nhóm để hai bạn cùng bấm vào chỗ cuối không vượt giới hạn
  select name into v_name from class_groups
  where id = p_group and class_id = p_class and kind = v_kind and name ~ '^Nhóm \d+$'
  for update;
  if v_name is null then raise exception 'Nhóm này không còn, bạn tải lại trang'; end if;
  select count(*)::int into v_n from enrollments e
  where e.class_id = p_class and (case when v_kind = 'TT' then e.tt_group_id else e.ck_group_id end) = p_group;
  if coalesce((v_portal->>'pick_fit')::boolean, false) then
    -- Tự khớp sĩ số: n mod k nhóm được ceil(n/k) bạn, các nhóm khác floor(n/k) bạn.
    select * into v_fit from group_pick_fit_plan(p_class, v_kind);
    if v_fit.n > 0 and v_fit.k > 0 then
      if v_n >= v_fit.big then
        raise exception '% đã đủ % bạn, bạn chọn nhóm khác', v_name, greatest(v_n, v_fit.big);
      end if;
      if v_n >= v_fit.small and v_fit.big > v_fit.small then
        -- nhóm này lên số lớn: chỉ khi còn suất nhóm lớn
        select count(*)::int into v_used from (
          select 1 from enrollments e join class_groups g on g.id = (case when v_kind = 'TT' then e.tt_group_id else e.ck_group_id end)
          where e.class_id = p_class and g.class_id = p_class and g.kind = v_kind and g.name ~ '^Nhóm \d+$'
          group by g.id having count(*) >= v_fit.big
        ) x;
        if v_used >= v_fit.n_big then
          raise exception '% đã đủ % bạn (lớp % bạn chia % nhóm), bạn chọn nhóm khác', v_name, v_fit.small, v_fit.n, v_fit.k;
        end if;
      end if;
    end if;
  elsif v_max is not null and v_n >= v_max then
    raise exception '% đã đủ % bạn, bạn chọn nhóm khác', v_name, v_max;
  end if;
  perform group_pick_put(v_me, v_kind, p_group, v_both);
  return v_n + 1;
end $$;
revoke execute on function pick_my_group(uuid, uuid) from public, anon;
grant execute on function pick_my_group(uuid, uuid) to authenticated;

-- 3. Sinh viên xem cách chia (chỉ bạn trong lớp, khi lớp đang mở chọn nhóm và bật tự khớp)
create or replace function group_pick_fit(p_class uuid)
returns table (n int, k int, big int, small int, n_big int)
language sql stable security definer set search_path = public, extensions, pg_temp as $$
  select f.* from classes c
  cross join lateral group_pick_fit_plan(c.id, group_pick_kind(c.portal)) f
  where c.id = p_class
    and coalesce((c.portal->>'open')::boolean, false) and coalesce((c.portal->>'self_register')::boolean, false)
    and coalesce((c.portal->>'pick_fit')::boolean, false)
    and (owns_class(c.id) or exists (select 1 from enrollments e where e.class_id = c.id and e.student_id = my_student_id()))
$$;
revoke execute on function group_pick_fit(uuid) from public, anon;
grant execute on function group_pick_fit(uuid) to authenticated;

-- Phiên bản database
create or replace function app_schema_version() returns int
language sql stable set search_path = public, extensions, pg_temp as $$ select 51 $$;
revoke execute on function app_schema_version() from public, anon;
grant execute on function app_schema_version() to authenticated;
