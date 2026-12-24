-- 0039: Sinh viên tự chọn nhóm ở Cổng sinh viên (24/12/2026, thầy Kiên yêu cầu).
-- Giảng viên đặt trước số nhóm ("Nhóm 1" … "Nhóm N") và nhóm trưởng từng nhóm, rồi mở cho sinh viên chọn:
-- nhóm trưởng thấy ngay mình ở nhóm số mấy, các bạn khác vào Cổng → Nhóm → chọn nhóm còn chỗ.
--
-- Cấu hình nằm trong classes.portal (không thêm cột):
--   self_register  (có sẵn từ 0001) true = đang mở cho sinh viên chọn / đổi nhóm; false = đã khoá.
--   pick_kind      'TT' (mặc định) | 'CK': loại nhóm sinh viên chọn.
--   pick_max       số bạn tối đa mỗi nhóm, tính cả nhóm trưởng (không có = không giới hạn).
--   pick_both      true (chỉ khi pick_kind = 'TT'): vào nhóm TT nào thì xếp luôn vào nhóm CK cùng tên.
-- Nhóm được chọn: nhóm cùng loại có tên "Nhóm N" (như Chia nhóm tự động, tab Thuyết trình). Đề tài và buổi
-- thuyết trình của nhóm (class_groups.topic / present_session) hiện cho sinh viên khi lớp bật show_topics.
-- Nhóm trưởng: class_groups.leader_id (có sẵn). Nhóm trưởng không tự rời / đổi nhóm được.
-- Đã mở đánh giá % đóng góp của loại nhóm đó (portal.peer_tt / peer_ck) thì sinh viên không tự đổi nhóm nữa.
-- Giảng viên vẫn đổi tay ở Bảng điểm như cũ. Không đổi công thức điểm. app_schema_version() = 39. Chạy lại vẫn an toàn.

-- 1. Cấu hình chọn nhóm của lớp (nội bộ)
create or replace function group_pick_kind(p_portal jsonb) returns group_kind
language sql immutable set search_path = public, extensions, pg_temp as $$
  select (case when p_portal->>'pick_kind' = 'CK' then 'CK' else 'TT' end)::group_kind
$$;

create or replace function group_pick_max(p_portal jsonb) returns int
language sql immutable set search_path = public, extensions, pg_temp as $$
  select case when p_portal->>'pick_max' ~ '^\d{1,3}$' and (p_portal->>'pick_max')::int > 0 then (p_portal->>'pick_max')::int end
$$;

-- 2. Xếp một bạn vào nhóm (nội bộ; null = bỏ nhóm). pick_both: nhóm CK cùng tên đi theo nhóm TT.
create or replace function group_pick_put(p_enrollment uuid, p_kind group_kind, p_group uuid, p_both boolean)
returns void language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare v_class uuid; v_old text; v_name text; v_ck uuid;
begin
  select e.class_id, g.name into v_class, v_old
  from enrollments e left join class_groups g on g.id = e.tt_group_id where e.id = p_enrollment;
  if p_kind = 'TT' then update enrollments set tt_group_id = p_group where id = p_enrollment;
  else update enrollments set ck_group_id = p_group where id = p_enrollment; end if;
  if not (p_both and p_kind = 'TT') then return; end if;

  if p_group is null then
    -- rời nhóm TT: rời luôn nhóm CK cùng tên (nhóm CK khác do giảng viên xếp thì giữ)
    update enrollments e set ck_group_id = null
    from class_groups g where e.id = p_enrollment and g.id = e.ck_group_id and g.name = v_old;
    return;
  end if;
  select name into v_name from class_groups where id = p_group;
  insert into class_groups (class_id, kind, name) values (v_class, 'CK', v_name)
  on conflict (class_id, kind, name) do update set name = excluded.name
  returning id into v_ck;
  update enrollments set ck_group_id = v_ck where id = p_enrollment;
end $$;
revoke execute on function group_pick_put(uuid, group_kind, uuid, boolean) from public, anon, authenticated;

-- 3. Giảng viên chọn nhóm trưởng (null = bỏ nhóm trưởng). Bạn được chọn vào luôn nhóm đó;
--    nếu đang là nhóm trưởng nhóm khác cùng loại thì thôi ở nhóm kia.
create or replace function set_group_leader(p_group uuid, p_enrollment uuid)
returns void language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare g record; v_portal jsonb; v_both boolean; v_ck uuid;
begin
  select * into g from class_groups where id = p_group;
  if g.id is null or not owns_class(g.class_id) then raise exception 'Không có quyền với lớp này'; end if;
  select portal into v_portal from classes where id = g.class_id;
  v_both := g.kind = 'TT' and coalesce((v_portal->>'pick_both')::boolean, false) and group_pick_kind(v_portal) = 'TT';

  if p_enrollment is null then
    update class_groups set leader_id = null where id = p_group;
    if v_both then
      update class_groups set leader_id = null where class_id = g.class_id and kind = 'CK' and name = g.name;
    end if;
    return;
  end if;
  if not exists (select 1 from enrollments where id = p_enrollment and class_id = g.class_id) then
    raise exception 'Sinh viên này không có trong lớp';
  end if;

  update class_groups set leader_id = null where class_id = g.class_id and kind = g.kind and leader_id = p_enrollment and id <> p_group;
  update class_groups set leader_id = p_enrollment where id = p_group;
  perform group_pick_put(p_enrollment, g.kind, p_group, v_both);
  if v_both then
    select ck_group_id into v_ck from enrollments where id = p_enrollment;
    update class_groups set leader_id = null where class_id = g.class_id and kind = 'CK' and leader_id = p_enrollment and id <> v_ck;
    update class_groups set leader_id = p_enrollment where id = v_ck;
  end if;
end $$;
revoke execute on function set_group_leader(uuid, uuid) from public, anon;
grant execute on function set_group_leader(uuid, uuid) to authenticated;

-- 4. Sinh viên xem các nhóm đang mở chọn (chỉ khi Cổng mở và đang mở chọn nhóm)
create or replace function group_pick_board(p_class uuid)
returns table (group_id uuid, name text, no int, topic text, present_session smallint,
               members int, leader_name text, is_mine boolean, is_leader boolean)
language sql stable security definer set search_path = public, extensions, pg_temp as $$
  with c as (
    select id, group_pick_kind(portal) as kind, coalesce((portal->>'show_topics')::boolean, true) as topics
    from classes
    where id = p_class and coalesce((portal->>'open')::boolean, false) and coalesce((portal->>'self_register')::boolean, false)
  ), me as (
    select e.id, e.tt_group_id, e.ck_group_id from enrollments e where e.class_id = p_class and e.student_id = my_student_id()
  )
  select g.id, g.name, substring(g.name from '^Nhóm (\d+)$')::int,
         case when c.topics then g.topic end, case when c.topics then g.present_session end,
         (select count(*)::int from enrollments e2
           where e2.class_id = p_class and (case when c.kind = 'TT' then e2.tt_group_id else e2.ck_group_id end) = g.id),
         st.full_name,
         g.id is not distinct from (case when c.kind = 'TT' then me.tt_group_id else me.ck_group_id end),
         g.leader_id is not distinct from me.id
  from c
  cross join me
  join class_groups g on g.class_id = c.id and g.kind = c.kind and g.name ~ '^Nhóm \d+$'
  left join enrollments le on le.id = g.leader_id
  left join students st on st.id = le.student_id
  order by 3
$$;
revoke execute on function group_pick_board(uuid) from public, anon;
grant execute on function group_pick_board(uuid) to authenticated;

-- 5. Sinh viên vào nhóm (p_group) hoặc rời nhóm (p_group = null). Trả số bạn của nhóm vừa vào (rời: 0).
create or replace function pick_my_group(p_class uuid, p_group uuid)
returns int language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare v_portal jsonb; v_kind group_kind; v_max int; v_both boolean; v_me uuid; v_cur uuid; v_lead text; v_name text; v_n int;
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
  if v_max is not null and v_n >= v_max then
    raise exception '% đã đủ % bạn, bạn chọn nhóm khác', v_name, v_max;
  end if;
  perform group_pick_put(v_me, v_kind, p_group, v_both);
  return v_n + 1;
end $$;
revoke execute on function pick_my_group(uuid, uuid) from public, anon;
grant execute on function pick_my_group(uuid, uuid) to authenticated;

revoke execute on function group_pick_kind(jsonb), group_pick_max(jsonb) from public, anon;
grant execute on function group_pick_kind(jsonb), group_pick_max(jsonb) to authenticated;

-- 6. Phiên bản database
create or replace function app_schema_version() returns int
language sql stable set search_path = public, extensions, pg_temp as $$ select 39 $$;
revoke execute on function app_schema_version() from public, anon;
grant execute on function app_schema_version() to authenticated;
