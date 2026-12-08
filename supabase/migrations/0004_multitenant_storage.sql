-- =====================================================================
-- Sổ lớp mini-LMS · 0004_multitenant_storage.sql
-- Nâng cấp 08/12/2026 (yêu cầu "Mini-LMS khép kín, đa giảng viên"):
--   1. Ba vai trò admin / lecturer / student (thay 'teacher'); admin mời giảng viên.
--   2. Lịch giảng dạy cố định theo lớp (thứ, tiết/giờ, phòng, ngày bắt đầu–kết thúc).
--   3. Bài tập dạng Nộp file hoặc Form khảo sát, hạn chót, nhãn Đúng hạn / Nộp trễ,
--      tuỳ chọn trừ điểm trễ hạn — thay Google Drive và Google Forms.
--   4. Supabase Storage: bucket riêng tư "submissions",
--      đường dẫn semester_id/class_id/assignment_id/<MSSV>_<tên file>.
--   5. Hàm cho Dashboard (lịch tuần/tháng + hạn chót) và trang Admin (thống kê).
-- Chạy sau 0003_functions.sql. Chỉ THÊM / mở rộng, không xoá dữ liệu.
-- =====================================================================

-- ===== 1. VAI TRÒ =====
alter table profiles drop constraint if exists profiles_role_check;
update profiles set role = 'lecturer' where role = 'teacher';
alter table profiles add constraint profiles_role_check check (role in ('admin', 'lecturer', 'student'));
alter table profiles add column if not exists email text;
alter table profiles add column if not exists created_at timestamptz not null default now();
update profiles p set email = lower(u.email) from auth.users u where u.id = p.id and p.email is null;

-- teacher_emails → lecturer_invites (admin mời giảng viên bằng email)
alter table teacher_emails rename to lecturer_invites;
alter table lecturer_invites add column if not exists invited_by uuid references profiles(id) on delete set null;
alter table lecturer_invites add column if not exists invited_at timestamptz not null default now();
alter table lecturer_invites add column if not exists used_at timestamptz;

-- Giữ tên is_teacher() để các hàm cũ chạy nguyên: = admin hoặc giảng viên
create or replace function is_teacher() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles where id = auth.uid() and role in ('admin', 'lecturer'))
$$;
create or replace function is_lecturer() returns boolean
language sql stable security definer set search_path = public as $$ select is_teacher() $$;
create or replace function is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles where id = auth.uid() and role = 'admin')
$$;

-- Đăng ký: người đầu tiên = admin; email được mời = lecturer; còn lại = student
-- (tự gắn MSSV nếu email trùng email / email trường trong danh sách lớp).
create or replace function handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_email text := lower(coalesce(new.email, ''));
        v_code text;
        v_role text := 'student';
begin
  if not exists (select 1 from profiles where role = 'admin') then
    v_role := 'admin';
  elsif exists (select 1 from lecturer_invites where email = v_email) then
    v_role := 'lecturer';
    update lecturer_invites set used_at = now() where email = v_email;
  else
    select student_code into v_code from students
    where lower(school_email) = v_email or lower(email) = v_email
    order by (lower(school_email) = v_email) desc nulls last
    limit 1;
    if v_code is not null and exists (select 1 from profiles where student_code = v_code) then
      v_code := null;                                          -- MSSV đã có tài khoản khác
    end if;
  end if;
  insert into profiles (id, role, full_name, student_code, email)
  values (new.id, v_role, nullif(new.raw_user_meta_data->>'full_name', ''), v_code, v_email);
  return new;
end $$;

-- ----- Hàm cho trang Admin -----
create or replace function admin_invite_lecturer(p_email text) returns void
language plpgsql security definer set search_path = public as $$
declare v_email text := lower(trim(p_email));
begin
  if not is_admin() then raise exception 'Chỉ quản trị viên được mời giảng viên'; end if;
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'Email không hợp lệ'; end if;
  insert into lecturer_invites (email, invited_by) values (v_email, auth.uid())
  on conflict (email) do nothing;
  -- Người đã có tài khoản (đang là student, chưa gắn MSSV) → nâng lên giảng viên ngay
  update profiles set role = 'lecturer'
  where email = v_email and role = 'student' and student_code is null;
  update lecturer_invites set used_at = coalesce(used_at, now())
  where email = v_email and exists (select 1 from profiles where email = v_email and role = 'lecturer');
end $$;

create or replace function admin_revoke_invite(p_email text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'Chỉ quản trị viên'; end if;
  delete from lecturer_invites where email = lower(trim(p_email)) and used_at is null;
end $$;

-- Khoá / mở quyền giảng viên (không xoá dữ liệu). Không tự hạ quyền chính mình.
create or replace function admin_set_role(p_user uuid, p_role text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'Chỉ quản trị viên'; end if;
  if p_user = auth.uid() then raise exception 'Không tự đổi vai trò của chính mình'; end if;
  if p_role not in ('admin', 'lecturer', 'student') then raise exception 'Vai trò không hợp lệ'; end if;
  update profiles set role = p_role where id = p_user and (p_role <> 'student' or student_code is null);
end $$;

-- Danh sách giảng viên + thống kê tổng quan (chỉ số đếm, KHÔNG lộ dữ liệu sinh viên)
create or replace function admin_lecturers()
returns table (user_id uuid, email text, full_name text, role text, created_at timestamptz,
               semesters int, classes int, students int, submissions int, storage_mb numeric)
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'Chỉ quản trị viên'; end if;
  return query
  select p.id, p.email, p.full_name, p.role, p.created_at,
    (select count(*)::int from semesters s where s.teacher_id = p.id),
    (select count(*)::int from classes c join semesters s on s.id = c.semester_id where s.teacher_id = p.id),
    (select count(*)::int from enrollments e join classes c on c.id = e.class_id join semesters s on s.id = c.semester_id where s.teacher_id = p.id),
    (select count(*)::int from submissions sb join assignments a on a.id = sb.assignment_id join classes c on c.id = a.class_id
       join semesters s on s.id = c.semester_id where s.teacher_id = p.id and sb.submitted_at is not null),
    (select round(coalesce(sum((f->>'size')::numeric), 0) / 1048576, 1)
       from submissions sb join assignments a on a.id = sb.assignment_id join classes c on c.id = a.class_id
       join semesters s on s.id = c.semester_id, jsonb_array_elements(coalesce(sb.files, '[]')) f
       where s.teacher_id = p.id)
  from profiles p where p.role in ('admin', 'lecturer')
  order by p.created_at;
end $$;

create or replace function admin_pending_invites()
returns table (email text, invited_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'Chỉ quản trị viên'; end if;
  return query select i.email, i.invited_at from lecturer_invites i where i.used_at is null order by i.invited_at;
end $$;

-- ===== 2. LỊCH GIẢNG DẠY =====
alter table classes add column if not exists start_date date;
alter table classes add column if not exists end_date date;

create table class_schedules (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references classes(id) on delete cascade,
  weekday smallint not null check (weekday between 0 and 6),          -- 0 = CN, 1 = T2 … 6 = T7
  period_from smallint check (period_from between 1 and 16),           -- tiết bắt đầu (tuỳ chọn)
  period_to smallint check (period_to between 1 and 16),
  start_time time,                                                     -- giờ bắt đầu / kết thúc (tuỳ chọn)
  end_time time,
  room text,
  check (period_to is null or period_from is null or period_to >= period_from),
  check (end_time is null or start_time is null or end_time > start_time)
);
create index on class_schedules (class_id);
alter table class_schedules enable row level security;
create policy class_schedules_teacher on class_schedules for all using (owns_class(class_id)) with check (owns_class(class_id));
create policy class_schedules_student on class_schedules for select using (in_my_class(class_id));

alter table sessions add column if not exists schedule_id uuid references class_schedules(id) on delete set null;
alter table sessions add column if not exists room text;

-- Đặt ngày cho buổi 1..N theo lịch cố định, từ start_date (tới end_date nếu có).
-- Buổi nào đã điểm danh thì vẫn giữ, chỉ đổi ngày / phòng. Trả về số buổi đã xếp ngày.
create or replace function apply_class_schedule(p_class uuid) returns int
language plpgsql as $$
declare v_start date; v_end date; v_total int; v_n int := 0; d date; r record;
begin
  if not owns_class(p_class) then raise exception 'Không có quyền với lớp này'; end if;
  select start_date, end_date, session_total into v_start, v_end, v_total from classes where id = p_class;
  if v_start is null then raise exception 'Lớp chưa có ngày bắt đầu'; end if;
  if not exists (select 1 from class_schedules where class_id = p_class) then raise exception 'Lớp chưa có lịch học'; end if;
  d := v_start;
  while v_n < v_total and (v_end is null or d <= v_end) and d < v_start + 400 loop
    for r in select * from class_schedules where class_id = p_class and weekday = extract(dow from d)::int
             order by start_time nulls last, period_from nulls last loop
      exit when v_n >= v_total;
      v_n := v_n + 1;
      update sessions set date = d, schedule_id = r.id, room = r.room where class_id = p_class and no = v_n;
    end loop;
    d := d + 1;
  end loop;
  return v_n;
end $$;

-- ===== 3. BÀI TẬP: NỘP FILE / FORM, HẠN CHÓT, TRỪ ĐIỂM TRỄ =====
alter table assignments add column if not exists mode text not null default 'file'
  check (mode in ('file', 'form', 'offline'));                        -- offline = chỉ chấm điểm, không nộp online
alter table assignments add column if not exists form_schema jsonb;  -- [{"id":"q1","type":"text|textarea|choice|multi|number|date","label":"…","required":true,"options":[…]}]
alter table assignments add column if not exists accept text[];      -- đuôi file cho phép, vd {pdf,docx,zip}; NULL = mọi loại
alter table assignments add column if not exists max_file_mb smallint not null default 20 check (max_file_mb between 1 and 50);
alter table assignments add column if not exists max_files smallint not null default 3 check (max_files between 1 and 10);
alter table assignments add column if not exists allow_late boolean not null default true;
alter table assignments add column if not exists late_penalty_per_day numeric(4,2) not null default 0 check (late_penalty_per_day >= 0);
alter table assignments add column if not exists late_penalty_max numeric(4,2) check (late_penalty_max >= 0);
alter table assignments add column if not exists is_graded boolean not null default true;   -- form khảo sát thường = false
alter table assignments add column if not exists published boolean not null default false;  -- SV chỉ thấy bài đã công bố
alter table assignments add column if not exists created_at timestamptz not null default now();

alter table submissions drop constraint if exists submissions_source_check;
alter table submissions add constraint submissions_source_check check (source in ('manual', 'drive_scan', 'student'));
alter table submissions add column if not exists submitted_at timestamptz;   -- lần nộp gần nhất của SV
alter table submissions add column if not exists submit_count int not null default 0;
alter table submissions add column if not exists files jsonb;                -- [{"path","name","size","type"}]
alter table submissions add column if not exists form_answers jsonb;         -- {"q1": "...", ...}
alter table submissions add column if not exists feedback text;              -- nhận xét của GV
alter table submissions add column if not exists submitted_by uuid references enrollments(id) on delete set null; -- bài nhóm: ai bấm nộp

-- Điểm sau khi trừ trễ hạn. Số ngày trễ làm tròn lên (trễ 1 phút = 1 ngày).
create or replace function late_days(p_submitted timestamptz, p_due timestamptz) returns int
language sql immutable as $$
  select case when p_submitted is null or p_due is null or p_submitted <= p_due then 0
              else ceil(extract(epoch from (p_submitted - p_due)) / 86400)::int end
$$;

create or replace function effective_score(p_score numeric, p_submitted timestamptz, p_due timestamptz,
                                           p_per_day numeric, p_max numeric) returns numeric
language sql immutable as $$
  select case when p_score is null then null
              else greatest(0, p_score - least(coalesce(p_max, 1e9), late_days(p_submitted, p_due) * coalesce(p_per_day, 0))) end
$$;

-- Bài nộp kèm nhãn Đúng hạn / Nộp trễ và điểm sau trừ trễ (chạy theo RLS người gọi)
create view v_submissions with (security_invoker = true) as
select sb.assignment_id, sb.enrollment_id, a.class_id, a.no, a.title, a.mode, a.kind, a.due_at,
       sb.submitted, sb.submitted_at, sb.submit_count, sb.files, sb.form_answers, sb.source,
       sb.score, sb.feedback,
       case when sb.submitted_at is null then null
            when a.due_at is null or sb.submitted_at <= a.due_at then 'Đúng hạn' else 'Nộp trễ' end as timeliness,
       late_days(sb.submitted_at, a.due_at) as days_late,
       effective_score(sb.score, sb.submitted_at, a.due_at, a.late_penalty_per_day, a.late_penalty_max) as final_score
from submissions sb join assignments a on a.id = sb.assignment_id;
grant select on v_submissions to authenticated;
revoke all on v_submissions from anon;

-- BT trong điểm GK = trung bình điểm bài tập SAU khi trừ trễ (bài is_graded).
-- Chỉ đổi biểu thức cột bt của v_grades_all; tên và thứ tự cột giữ nguyên.
create or replace view v_grades_all as
with held as (
  select c.id as class_id, c.grading as g, c.session_total,
    case when c.grading->>'dem_buoi' = 'total' then c.session_total::int
         else (select count(*)::int from sessions s
               where s.class_id = c.id and s.counted
                 and exists (select 1 from attendance a where a.session_id = s.id and a.present)) end as held
  from classes c
), base as (
  select e.*, h.g, h.held, h.session_total,
    (select count(*) from attendance a join sessions s on s.id = a.session_id
       where a.enrollment_id = e.id and a.present and s.counted)                                   as present_n,
    (select count(*) from requests r where r.enrollment_id = e.id and r.status = 'approved' and r.type = 'late')  as late_n,
    (select count(*) from requests r where r.enrollment_id = e.id and r.status = 'approved' and r.type = 'early') as early_n,
    (select count(*) from requests r where r.enrollment_id = e.id and r.status = 'approved' and r.type = 'leave'
       and (not (h.g->>'phep_khop_ngay')::boolean
            or exists (select 1 from sessions s where s.class_id = e.class_id and s.date = r.for_date))) as leave_n,
    (select coalesce(sum(r.points),0) from requests r
       where r.enrollment_id = e.id and r.status = 'approved' and r.type = 'bonus')                as bonus_pts,
    (select avg(effective_score(sb.score, sb.submitted_at, a.due_at, a.late_penalty_per_day, a.late_penalty_max))
       from submissions sb join assignments a on a.id = sb.assignment_id
       where sb.enrollment_id = e.id and sb.score is not null and a.is_graded)                     as bt
  from enrollments e join held h on h.class_id = e.class_id
), att as (
  select b.*,
    greatest(0, b.held - b.present_n
      - case when (b.g->>'tre_tru_vang')::boolean then b.late_n + b.early_n else 0 end) as absent_n
  from base b
), tx as (
  select a.*,
    least(a.absent_n, a.leave_n)                    as absent_ok,
    greatest(0, a.absent_n - least(a.absent_n, a.leave_n)) as absent_ko
  from att a
), calc as (
  select t.*,
    greatest(0, least((t.g->>'tx_max')::numeric,
        (t.g->>'tx_goc')::numeric
      - t.late_n    * (t.g->>'tru_tre')::numeric
      - t.early_n   * (t.g->>'tru_som')::numeric
      - t.absent_ko * (t.g->>'tru_kp')::numeric
      - t.absent_ok * (t.g->>'tru_cp')::numeric
      + t.bonus_pts * (t.g->>'hs_cong')::numeric
      - t.minus_pts * (t.g->>'hs_tru')::numeric))                       as tx_score,
    gt.score * coalesce(t.tt_pct, 100) / 100                            as tt_score,
    case when gc.score is null then null
         else gc.score * coalesce(t.ck_pct,
                case when (t.g->>'ck_pct_trong')::boolean then 100 else 0 end) / 100 end as ck_score
  from tx t
  left join class_groups gt on gt.id = t.tt_group_id
  left join class_groups gc on gc.id = t.ck_group_id
)
select
  c.id as enrollment_id, c.class_id, c.student_id,
  c.held as sessions_held, c.present_n, c.late_n, c.early_n,
  c.absent_n, c.absent_ok, c.absent_ko, c.bonus_pts,
  round(c.tx_score, 2) as tx,
  round(c.tt_score, 2) as tt,
  round(c.bt, 2)       as bt,
  round(least((c.g->>'gk_max')::numeric, coalesce(c.bonus_kk,0) +
    case when c.bt is not null
      then (c.tx_score*(c.g->>'gk_tx')::numeric + c.bt*(c.g->>'gk_bt')::numeric + coalesce(c.tt_score,0)*(c.g->>'gk_tt')::numeric)
           / ((c.g->>'gk_tx')::numeric + (c.g->>'gk_bt')::numeric + (c.g->>'gk_tt')::numeric)
      else (c.tx_score*(c.g->>'gk_tx')::numeric + coalesce(c.tt_score,0)*(c.g->>'gk_tt')::numeric)
           / ((c.g->>'gk_tx')::numeric + (c.g->>'gk_tt')::numeric) end), 1) as gk,
  round(c.ck_score, 1) as ck,
  case
    when c.held = 0 then null
    when c.absent_n::numeric / nullif(case when c.g->>'mau_so' = 'marked' then c.held else c.session_total end, 0)
         >= (c.g->>'rot')::numeric then 'Rớt môn'
    when c.absent_n::numeric / nullif(case when c.g->>'mau_so' = 'marked' then c.held else c.session_total end, 0)
         >= (c.g->>'ct')::numeric  then 'Cải thiện chuyên cần'
    else 'Đạt chuyên cần'
  end as attendance_status
from calc c;
revoke all on v_grades_all from public, anon, authenticated;

-- SV chỉ thấy bài tập đã công bố (thay chính sách cũ)
drop policy if exists assignments_student on assignments;
create policy assignments_student on assignments for select using (published and in_my_class(class_id));

-- SV nộp bài / gửi form. Bài nhóm: ghi cho cả nhóm. Gửi lại = ghi đè, submitted_at = lần cuối.
create or replace function submit_assignment(p_assignment uuid, p_files jsonb default null, p_answers jsonb default null)
returns table (submitted_at timestamptz, timeliness text)
language plpgsql security definer set search_path = public as $$
declare a record; v_me uuid; v_group uuid; v_now timestamptz := now(); v_code text; v_prefix text; f jsonb;
begin
  select * into a from assignments where id = p_assignment;
  if a.id is null or not a.published then raise exception 'Không tìm thấy bài tập'; end if;
  if a.mode = 'offline' then raise exception 'Bài này không nộp trực tuyến'; end if;
  select e.id, case a.kind when 'group_mid' then e.tt_group_id when 'group_final' then e.ck_group_id end, st.student_code
    into v_me, v_group, v_code
  from enrollments e join students st on st.id = e.student_id
  where e.class_id = a.class_id and e.student_id = my_student_id();
  if v_me is null then raise exception 'Bạn không có trong danh sách lớp này'; end if;
  if a.kind <> 'individual' and v_group is null then raise exception 'Bạn chưa có nhóm cho bài này'; end if;
  if a.due_at is not null and v_now > a.due_at and not a.allow_late then raise exception 'Đã quá hạn nộp'; end if;

  if a.mode = 'file' then
    if p_files is null or jsonb_typeof(p_files) <> 'array' or jsonb_array_length(p_files) = 0 then
      raise exception 'Chưa có file nào';
    end if;
    if jsonb_array_length(p_files) > a.max_files then raise exception 'Tối đa % file', a.max_files; end if;
    v_prefix := (select c.semester_id::text from classes c where c.id = a.class_id) || '/' || a.class_id || '/' || a.id || '/' || v_code || '_';
    for f in select * from jsonb_array_elements(p_files) loop
      -- file phải nằm đúng thư mục bài này, mang MSSV của người nộp, không vượt dung lượng
      if not starts_with(coalesce(f->>'path', ''), v_prefix)
         or position('/' in substr(f->>'path', length(v_prefix) + 1)) > 0
         or length(f->>'path') = length(v_prefix)
         or coalesce((f->>'size')::bigint, 0) > a.max_file_mb::bigint * 1048576 then
        raise exception 'File không hợp lệ: %', coalesce(f->>'name', f->>'path');
      end if;
    end loop;
  elsif p_answers is null or jsonb_typeof(p_answers) <> 'object' then
    raise exception 'Chưa có câu trả lời';
  end if;

  insert into submissions (assignment_id, enrollment_id, submitted, source, submitted_at, submit_count, files, form_answers, submitted_by, checked_at)
  select a.id, e.id, true, 'student', v_now, 1, p_files, p_answers, v_me, v_now
  from enrollments e
  where e.class_id = a.class_id
    and (e.id = v_me or (a.kind = 'group_mid' and e.tt_group_id = v_group) or (a.kind = 'group_final' and e.ck_group_id = v_group))
  on conflict (assignment_id, enrollment_id) do update
    set submitted = true, source = 'student', submitted_at = v_now,
        submit_count = submissions.submit_count + 1, files = excluded.files,
        form_answers = excluded.form_answers, submitted_by = excluded.submitted_by, checked_at = v_now;

  return query select v_now, case when a.due_at is null or v_now <= a.due_at then 'Đúng hạn' else 'Nộp trễ' end;
end $$;

-- ===== 4. SUPABASE STORAGE =====
-- Bucket riêng tư; tải file qua link ký tạm thời (signed URL). Giới hạn 50 MB/file (trần gói Free).
insert into storage.buckets (id, name, public, file_size_limit)
values ('submissions', 'submissions', false, 52428800)
on conflict (id) do nothing;

-- Đường dẫn hợp lệ: <semester_id>/<class_id>/<assignment_id>/<MSSV>_<tên file>
create or replace function storage_class_of(p_name text) returns uuid
language plpgsql immutable as $$
declare parts text[] := string_to_array(p_name, '/');
begin
  if array_length(parts, 1) <> 4 then return null; end if;
  return parts[2]::uuid;
exception when invalid_text_representation then return null;
end $$;

create or replace function storage_student_can_write(p_name text) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare parts text[] := string_to_array(p_name, '/'); v_ok boolean;
begin
  if array_length(parts, 1) <> 4 then return false; end if;
  select true into v_ok
  from assignments a
  join classes c on c.id = a.class_id
  join enrollments e on e.class_id = c.id and e.student_id = my_student_id()
  join students st on st.id = e.student_id
  where a.id::text = parts[3] and c.id::text = parts[2] and c.semester_id::text = parts[1]
    and a.published and a.mode = 'file'
    and (a.allow_late or a.due_at is null or now() <= a.due_at)
    and starts_with(parts[4], st.student_code || '_');
  return coalesce(v_ok, false);
end $$;

create or replace function storage_student_can_read(p_name text) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare parts text[] := string_to_array(p_name, '/'); v_ok boolean;
begin
  if array_length(parts, 1) <> 4 then return false; end if;
  -- file của chính mình, hoặc file bạn cùng nhóm đã nộp cho bài nhóm
  select true into v_ok
  from submissions sb join assignments a on a.id = sb.assignment_id
  where a.id::text = parts[3] and is_my_enrollment(sb.enrollment_id)
    and sb.files @> jsonb_build_array(jsonb_build_object('path', p_name));
  if coalesce(v_ok, false) then return true; end if;
  select true into v_ok
  from enrollments e join students st on st.id = e.student_id
  where e.student_id = my_student_id() and e.class_id::text = parts[2] and starts_with(parts[4], st.student_code || '_');
  return coalesce(v_ok, false);
end $$;

create policy submissions_files_teacher on storage.objects for all to authenticated
  using (bucket_id = 'submissions' and owns_class(storage_class_of(name)))
  with check (bucket_id = 'submissions' and owns_class(storage_class_of(name)));
create policy submissions_files_student_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'submissions' and storage_student_can_write(name));
create policy submissions_files_student_update on storage.objects for update to authenticated
  using (bucket_id = 'submissions' and storage_student_can_write(name))
  with check (bucket_id = 'submissions' and storage_student_can_write(name));
create policy submissions_files_student_read on storage.objects for select to authenticated
  using (bucket_id = 'submissions' and storage_student_can_read(name));

-- ===== 5. DASHBOARD: LỊCH TUẦN / THÁNG + HẠN CHÓT =====
create or replace function lecturer_agenda(p_from date, p_to date)
returns table (kind text, at_date date, start_time time, end_time time, period_from smallint, period_to smallint,
               room text, class_id uuid, section_code text, course_name text, session_no smallint,
               assignment_id uuid, title text, due_at timestamptz, submitted int, total int)
language sql stable security definer set search_path = public as $$
  select 'session', s.date, cs.start_time, cs.end_time, cs.period_from, cs.period_to,
         coalesce(s.room, cs.room), c.id, c.section_code, co.name, s.no,
         null::uuid, null::text, null::timestamptz, null::int, null::int
  from sessions s join classes c on c.id = s.class_id join semesters se on se.id = c.semester_id
  join courses co on co.id = c.course_id left join class_schedules cs on cs.id = s.schedule_id
  where se.teacher_id = auth.uid() and s.date between p_from and p_to
  union all
  select 'deadline', (a.due_at at time zone 'Asia/Ho_Chi_Minh')::date, null, null, null, null, null,
         c.id, c.section_code, co.name, null, a.id, a.title, a.due_at,
         (select count(*)::int from submissions sb where sb.assignment_id = a.id and sb.submitted_at is not null),
         (select count(*)::int from enrollments e where e.class_id = c.id)
  from assignments a join classes c on c.id = a.class_id join semesters se on se.id = c.semester_id
  join courses co on co.id = c.course_id
  where se.teacher_id = auth.uid() and a.due_at is not null
    and (a.due_at at time zone 'Asia/Ho_Chi_Minh')::date between p_from and p_to
  order by 2, 3 nulls last
$$;

-- ===== CHỈ MỤC =====
create index if not exists assignments_class_due on assignments (class_id, due_at);
create index if not exists submissions_assignment on submissions (assignment_id);
create index if not exists sessions_date on sessions (date);

-- ===== QUYỀN GỌI HÀM =====
revoke execute on function admin_invite_lecturer(text), admin_revoke_invite(text), admin_set_role(uuid, text),
  admin_lecturers(), admin_pending_invites(), apply_class_schedule(uuid),
  submit_assignment(uuid, jsonb, jsonb), lecturer_agenda(date, date) from public, anon;
grant execute on function admin_invite_lecturer(text), admin_revoke_invite(text), admin_set_role(uuid, text),
  admin_lecturers(), admin_pending_invites(), apply_class_schedule(uuid),
  submit_assignment(uuid, jsonb, jsonb), lecturer_agenda(date, date) to authenticated;
