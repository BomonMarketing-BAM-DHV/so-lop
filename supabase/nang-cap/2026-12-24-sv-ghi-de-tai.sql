-- 0042: Nhóm sinh viên tự ghi tên đề tài ở Cổng sinh viên (24/12/2026, thầy Kiên yêu cầu).
-- Cổng → Nhóm: bạn nào trong nhóm cũng ghi / sửa được tên đề tài của nhóm mình (class_groups.topic),
-- giảng viên thấy ngay trong tab Thuyết trình của lớp (dòng của nhóm đó).
--   set_my_group_topic(lớp, loại TT/CK, tên)   tên rỗng = xoá tên nhóm đã ghi.
-- Luật:
--   - Cổng sinh viên của lớp phải đang mở (portal.open); giảng viên khoá bằng portal.topic_lock = true.
--   - Chỉ ghi vào nhóm của chính mình. Tối đa 200 ký tự.
--   - Nhóm đã có đề tài do giảng viên đặt thì sinh viên không ghi đè. Tên do sinh viên ghi đánh dấu
--     detail.topic_by = 'sv'; giảng viên sửa tên ở tab Thuyết trình thì dấu này bỏ đi (thành đề tài của giảng viên).
-- Không thêm bảng / cột, không đổi công thức điểm, không đổi app_schema_version(). Chạy lại vẫn an toàn.

create or replace function set_my_group_topic(p_class uuid, p_kind group_kind, p_topic text) returns text
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare
  v_portal jsonb;
  v_g uuid;
  v_topic text;
  v_detail jsonb;
  v_t text := nullif(btrim(coalesce(p_topic, '')), '');
begin
  if not in_my_class(p_class) then raise exception 'Bạn không có trong danh sách lớp này'; end if;
  select portal into v_portal from classes where id = p_class;
  if not coalesce((v_portal->>'open')::boolean, false) then raise exception 'Cổng sinh viên của lớp chưa mở'; end if;
  if coalesce((v_portal->>'topic_lock')::boolean, false) then raise exception 'Giảng viên đã khoá việc ghi tên đề tài'; end if;
  if v_t is not null and char_length(v_t) > 200 then raise exception 'Tên đề tài tối đa 200 ký tự'; end if;

  select case when p_kind = 'TT' then e.tt_group_id else e.ck_group_id end into v_g
  from enrollments e where e.class_id = p_class and e.student_id = my_student_id();
  if v_g is null then raise exception 'Bạn chưa có nhóm'; end if;

  select topic, coalesce(detail, '{}'::jsonb) into v_topic, v_detail from class_groups where id = v_g for update;
  if nullif(btrim(coalesce(v_topic, '')), '') is not null and coalesce(v_detail->>'topic_by', '') <> 'sv' then
    raise exception 'Nhóm đã có đề tài do giảng viên giao. Muốn đổi, bạn liên hệ giảng viên';
  end if;

  update class_groups
     set topic = v_t,
         detail = case when v_t is null then v_detail - 'topic_by' else v_detail || '{"topic_by":"sv"}'::jsonb end
   where id = v_g;
  return v_t;
end $$;
revoke execute on function set_my_group_topic(uuid, group_kind, text) from public, anon;
grant execute on function set_my_group_topic(uuid, group_kind, text) to authenticated;
