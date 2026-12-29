-- 0054: Các nhóm nhận xét và chấm điểm nhóm đang thuyết trình (29/12/2026, thầy Kiên: "Thêm tính năng các nhóm nhận xét
-- nhóm thuyết trình + chấm điểm cho nhóm đó luôn được không? Điểm có thể tới lẻ 0,1 0,2,…").
--
-- Giảng viên mở chấm cho một nhóm thuyết trình (TT) đang trình bày: classes.portal.review_group = id nhóm đó (bỏ = đóng).
-- Mỗi nhóm TT khác gửi 1 nhận xét + 1 điểm (0–10, lẻ tới 0,1) ở Cổng sinh viên → Thuyết trình. Bạn nào trong nhóm gửi
-- cũng được; gửi lại thì ghi đè (lưu bạn gửi sau cùng). Nhóm đang thuyết trình không tự chấm mình.
-- Bảng group_reviews: giảng viên chủ lớp đọc / xoá. Sinh viên không đọc bảng trực tiếp, chỉ qua 2 hàm:
--   group_review_state(lớp): nhóm đang được chấm, nhóm mình, nhận xét nhóm mình đã gửi cho nhóm đó.
--   submit_group_review(lớp, điểm, nhận xét): gửi / sửa khi đang mở.
-- Điểm chéo chỉ để tham khảo: không đổi công thức điểm. Thầy bấm "Ghi điểm TB vào điểm nhóm" thì app ghi class_groups.score
-- như nhập tay. Cần 0039 (nhóm "Nhóm N"). app_schema_version() = 54. Chạy lại vẫn an toàn.

-- 1. Bảng nhận xét chéo
create table if not exists group_reviews (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references classes(id) on delete cascade,
  target_id uuid not null references class_groups(id) on delete cascade,
  reviewer_id uuid not null references class_groups(id) on delete cascade,
  score numeric(3,1) not null check (score between 0 and 10),
  comment text not null check (char_length(btrim(comment)) between 1 and 2000),
  author_id uuid references enrollments(id) on delete set null,
  updated_at timestamptz not null default now(),
  unique (target_id, reviewer_id),
  check (target_id <> reviewer_id)
);
create index if not exists group_reviews_class_idx on group_reviews (class_id);
create index if not exists group_reviews_reviewer_idx on group_reviews (reviewer_id);

alter table group_reviews enable row level security;
drop policy if exists group_reviews_teacher_read on group_reviews;
create policy group_reviews_teacher_read on group_reviews for select using (owns_class(class_id));
drop policy if exists group_reviews_teacher_delete on group_reviews;
create policy group_reviews_teacher_delete on group_reviews for delete using (owns_class(class_id));
grant select, delete on group_reviews to authenticated;

-- 2. Nhóm đang được chấm của lớp (nội bộ): nhóm TT "Nhóm N" của đúng lớp, khi lớp đang mở Cổng.
create or replace function group_review_target(p_class uuid) returns uuid
language sql stable security definer set search_path = public, extensions, pg_temp as $$
  select g.id from classes c join class_groups g on g.class_id = c.id and g.kind = 'TT'
  where c.id = p_class and coalesce((c.portal->>'open')::boolean, false)
    and g.id::text = c.portal->>'review_group'
$$;
revoke execute on function group_review_target(uuid) from public, anon, authenticated;

-- 3. Sinh viên: trạng thái chấm của mình
create or replace function group_review_state(p_class uuid)
returns table (target_id uuid, target_name text, target_topic text, my_group_id uuid, my_group_name text,
               score numeric, comment text, by_me boolean, updated_at timestamptz)
language sql stable security definer set search_path = public, extensions, pg_temp as $$
  with me as (
    select e.id, e.tt_group_id from enrollments e where e.class_id = p_class and e.student_id = my_student_id()
  ), t as (select group_review_target(p_class) id)
  select g.id, g.name, g.topic, mg.id, mg.name, r.score, r.comment, r.author_id = me.id, r.updated_at
  from me cross join t
  join class_groups g on g.id = t.id
  left join class_groups mg on mg.id = me.tt_group_id
  left join group_reviews r on r.target_id = t.id and r.reviewer_id = me.tt_group_id
$$;
revoke execute on function group_review_state(uuid) from public, anon;
grant execute on function group_review_state(uuid) to authenticated;

-- 4. Sinh viên gửi / sửa nhận xét + điểm cho nhóm đang thuyết trình
create or replace function submit_group_review(p_class uuid, p_score numeric, p_comment text)
returns void language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare v_target uuid; v_me uuid; v_group uuid; v_comment text := btrim(coalesce(p_comment, ''));
begin
  select e.id, e.tt_group_id into v_me, v_group from enrollments e where e.class_id = p_class and e.student_id = my_student_id();
  if v_me is null then raise exception 'Bạn không có trong danh sách lớp này'; end if;
  v_target := group_review_target(p_class);
  if v_target is null then raise exception 'Giảng viên chưa mở hoặc đã đóng chấm nhóm thuyết trình'; end if;
  if v_group is null then raise exception 'Bạn chưa có nhóm thuyết trình nên chưa chấm được. Bạn nhắn giảng viên xếp nhóm'; end if;
  if v_group = v_target then raise exception 'Nhóm bạn đang thuyết trình, không tự chấm nhóm mình được'; end if;
  if p_score is null or p_score < 0 or p_score > 10 or p_score <> round(p_score, 1) then
    raise exception 'Điểm từ 0 đến 10, lẻ tới 0,1 (vd 7,5)';
  end if;
  if v_comment = '' then raise exception 'Bạn ghi nhận xét cho nhóm bạn đang chấm'; end if;
  if char_length(v_comment) > 2000 then raise exception 'Nhận xét dài quá 2000 ký tự'; end if;
  insert into group_reviews (class_id, target_id, reviewer_id, score, comment, author_id)
  values (p_class, v_target, v_group, p_score, v_comment, v_me)
  on conflict (target_id, reviewer_id) do update
    set score = excluded.score, comment = excluded.comment, author_id = excluded.author_id, updated_at = now();
end $$;
revoke execute on function submit_group_review(uuid, numeric, text) from public, anon;
grant execute on function submit_group_review(uuid, numeric, text) to authenticated;

-- Phiên bản database
create or replace function app_schema_version() returns int
language sql stable set search_path = public, extensions, pg_temp as $$ select 54 $$;
revoke execute on function app_schema_version() from public, anon;
grant execute on function app_schema_version() to authenticated;
