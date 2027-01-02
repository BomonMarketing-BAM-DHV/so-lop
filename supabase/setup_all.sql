-- =====================================================================
-- Sổ lớp · setup_all.sql — TỰ SINH từ supabase/migrations/, đừng sửa tay.
-- Cách dùng (chỉ chạy MỘT LẦN trên project mới): Supabase → SQL Editor → New query
-- → dán toàn bộ file này → Run.
-- =====================================================================

-- >>>>> 0001_schema.sql
-- =====================================================================
-- Sổ lớp mini-LMS · 0001_schema.sql  (BẢN NHÁP từ Giai đoạn 1)
-- Chạy trên Supabase SQL Editor. Đã chạy thử được trên Postgres 16 (PGlite).
-- Phạm vi: bảng, chỉ mục, view tính điểm v_grades, hàm clone_class, import_roster.
-- CHƯA có: RLS chi tiết (0002_rls.sql) — Giai đoạn 2 làm.
-- KHÔNG có tính năng email (đã chốt bỏ).
-- Quy ước % đóng góp: lưu 0–100, NULL = 100%.
-- =====================================================================

create extension if not exists pgcrypto;

-- ===== DANH MỤC =====
create type group_kind   as enum ('TT','CK');                 -- TT = thuyết trình, CK = tiểu luận cuối kỳ
create type request_type as enum ('leave','late','early','bonus');
create type req_status   as enum ('pending','approved','rejected','duplicate');
create type asg_kind     as enum ('individual','group_mid','group_final');

create table profiles (                                       -- người đăng nhập
  id uuid primary key references auth.users on delete cascade,
  role text not null check (role in ('teacher','student')),
  full_name text,
  student_code text unique                                     -- chỉ cho sinh viên
);

create table semesters (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references profiles(id),
  code text not null,                                          -- '2026-2027 HK1'
  start_date date, end_date date,
  is_current boolean not null default false,
  unique (teacher_id, code)
);

create table courses (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references profiles(id),
  code text not null,                                          -- 'MAR421'
  name text not null,                                          -- 'Quản trị truyền thông marketing tích hợp (IMC)'
  credits smallint,
  unique (teacher_id, code)
);

create table classes (
  id uuid primary key default gen_random_uuid(),
  semester_id uuid not null references semesters(id) on delete cascade,
  course_id uuid not null references courses(id),
  section_code text not null,                                  -- 'MAR42107'
  label text,                                                  -- 'Chiều T2–T3'
  school text,                                                 -- 'ĐH Văn Hiến'
  session_total smallint not null default 15 check (session_total between 1 and 30),
  grading jsonb not null default '{
    "dem_buoi":"marked","phep_khop_ngay":true,"tre_tru_vang":false,
    "tx_goc":7,"tx_max":10,"tru_kp":1,"tru_cp":0.5,"tru_tre":0.25,"tru_som":0.25,
    "hs_cong":0.25,"hs_tru":0.25,"gk_tx":1,"gk_bt":1,"gk_tt":2,"gk_max":10,
    "ck_pct_trong":true,"mau_so":"total","rot":0.3,"ct":0.05,"lech_pct":15}',
  portal jsonb not null default '{
    "open":false,"show_grades":false,"self_register":false,"show_topics":true,
    "peer_tt":false,"peer_ck":false,"qr":false,"monitor":false,"confirm":false,
    "groups_ck":16}',
  qr_secret text not null default encode(gen_random_bytes(24),'hex'),
  monitor_code text,                                           -- mã link lớp trưởng
  monitor_name text,
  drive_folder_id text,
  cloned_from uuid references classes(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (semester_id, section_code)
);

-- ===== SINH VIÊN =====
create table students (
  id uuid primary key default gen_random_uuid(),
  student_code text not null unique check (student_code = upper(regexp_replace(student_code,'\s','','g'))),
  full_name text not null,
  email text, school_email text, phone text
);

create table class_groups (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references classes(id) on delete cascade,
  kind group_kind not null,
  name text not null,                                          -- 'Nhóm 7'
  topic text,                                                  -- đề tài / thương hiệu
  present_session smallint,                                    -- buổi thuyết trình
  leader_id uuid,                                              -- enrollments.id (FK thêm bên dưới)
  score numeric(4,2) check (score between 0 and 10),           -- điểm nhóm (TT hoặc tiểu luận)
  verdict text,                                                -- xếp loại
  remark text,                                                 -- lời phê ngắn
  comment text,                                                -- nhận xét chi tiết
  detail jsonb,                                                -- điểm 9 tiêu chí
  unique (class_id, kind, name)
);

create table enrollments (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references classes(id) on delete cascade,
  student_id uuid not null references students(id),
  tt_group_id uuid references class_groups(id) on delete set null,
  ck_group_id uuid references class_groups(id) on delete set null,
  tt_pct numeric(5,2) check (tt_pct between 0 and 100),       -- NULL = 100%
  ck_pct numeric(5,2) check (ck_pct between 0 and 100),       -- NULL = 100% (theo ck_pct_trong)
  bonus_kk numeric(4,2) not null default 0,                    -- điểm khuyến khích (cộng thẳng vào GK)
  minus_pts numeric(5,2) not null default 0,                   -- điểm trừ nhập tay
  note text,
  unique (class_id, student_id)
);
alter table class_groups
  add constraint class_groups_leader_fk foreign key (leader_id) references enrollments(id) on delete set null;

-- ===== BUỔI HỌC & ĐIỂM DANH =====
create table sessions (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references classes(id) on delete cascade,
  no smallint not null check (no between 1 and 30),
  date date,
  counted boolean not null default true,                       -- "Tính điểm danh"
  unique (class_id, no)
);

create table attendance (
  session_id uuid not null references sessions(id) on delete cascade,
  enrollment_id uuid not null references enrollments(id) on delete cascade,
  present boolean not null,
  source text not null default 'teacher' check (source in ('teacher','qr','monitor')),
  marked_at timestamptz not null default now(),
  primary key (session_id, enrollment_id)
);

-- ===== ĐƠN TỪ (thay Google Form) =====
create table requests (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references classes(id) on delete cascade,
  enrollment_id uuid not null references enrollments(id) on delete cascade,
  type request_type not null,
  for_date date,                                               -- ngày xin phép / trễ / về sớm / được cộng
  points numeric(5,2) check (type <> 'bonus' or points is not null),
  reason text,
  status req_status not null default 'approved',
  created_at timestamptz not null default now(),
  decided_at timestamptz
);
-- chặn nộp trùng: mỗi bạn, mỗi loại, mỗi ngày chỉ 1 đơn còn hiệu lực
create unique index requests_no_dup on requests (enrollment_id, type, for_date)
  where status in ('pending','approved');

-- ===== BÀI TẬP =====
create table assignments (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references classes(id) on delete cascade,
  no smallint not null,
  title text not null,
  kind asg_kind not null default 'individual',
  description text,
  drive_folder_id text,
  due_at timestamptz,
  max_score numeric(4,2) not null default 10,
  last_scanned_at timestamptz,
  unique (class_id, no)
);

create table submissions (
  assignment_id uuid not null references assignments(id) on delete cascade,
  enrollment_id uuid not null references enrollments(id) on delete cascade,
  submitted boolean not null default false,
  source text not null default 'manual' check (source in ('manual','drive_scan')),
  file_name text,
  score numeric(4,2) check (score between 0 and 10),
  checked_at timestamptz not null default now(),
  primary key (assignment_id, enrollment_id)
);

-- ===== NHÓM: ĐÁNH GIÁ % ĐÓNG GÓP & XÁC NHẬN ĐIỂM =====
create table peer_reviews (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references class_groups(id) on delete cascade,
  reviewer_id uuid not null references enrollments(id) on delete cascade,
  ratings jsonb not null,                                      -- {"<enrollment_id>": 0..100, ...} (kể cả tự chấm)
  created_at timestamptz not null default now(),
  unique (group_id, reviewer_id)                               -- gửi lại = ghi đè
);

create table grade_confirmations (
  enrollment_id uuid primary key references enrollments(id) on delete cascade,
  status text not null default 'pending'
    check (status in ('pending','confirmed','disputed','updated','reopened')),
  gk_snapshot numeric(4,2), ck_snapshot numeric(4,2),
  student_comment text, teacher_reply text,
  submitted_at timestamptz, replied_at timestamptz,
  submit_count int not null default 0
);

-- ===== CHỈ MỤC =====
create index on enrollments (class_id);
create index on enrollments (student_id);
create index on attendance (enrollment_id);
create index on requests (class_id, enrollment_id);
create index on submissions (enrollment_id);
create index on class_groups (class_id, kind);
create index on sessions (class_id, date);

-- =====================================================================
-- VIEW TÍNH ĐIỂM — giữ đúng công thức tab "Cấu hình điểm" của sheet cũ
-- (xem docs/LEGACY_LOGIC.md §3). Kết quả GK/CK làm tròn 1 chữ số.
-- =====================================================================
create view v_grades as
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
    (select avg(sb.score) from submissions sb
       where sb.enrollment_id = e.id and sb.score is not null)                                      as bt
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

-- =====================================================================
-- TẠO LỚP MỚI: chép cấu hình điểm, cài đặt Cổng, danh sách bài tập (không chép SV/điểm/ngày)
-- =====================================================================
create or replace function clone_class(
  p_src uuid, p_semester uuid, p_section_code text, p_label text default null,
  p_session_total smallint default null
) returns uuid language plpgsql as $$
declare v_new uuid;
begin
  insert into classes (semester_id, course_id, section_code, label, school, session_total, grading, portal, cloned_from)
  select p_semester, course_id, p_section_code, coalesce(p_label, label), school,
         coalesce(p_session_total, session_total), grading,
         portal || '{"open":false,"qr":false,"monitor":false,"confirm":false,"peer_tt":false,"peer_ck":false}'::jsonb,
         id
  from classes where id = p_src
  returning id into v_new;
  if v_new is null then raise exception 'Không tìm thấy lớp nguồn %', p_src; end if;

  insert into sessions (class_id, no)
  select v_new, g from generate_series(1, (select session_total from classes where id = v_new)) g;

  insert into assignments (class_id, no, title, kind, description, max_score)
  select v_new, no, title, kind, description, max_score from assignments where class_id = p_src;

  return v_new;
end $$;

-- =====================================================================
-- IMPORT DANH SÁCH: rows = [{"mssv":"241A370001","ho_ten":"Nguyễn Văn A","email":"...","sdt":"..."}]
-- Upsert students theo MSSV (chuẩn hoá chữ hoa, bỏ khoảng trắng), tạo enrollments.
-- =====================================================================
create or replace function import_roster(p_class uuid, p_rows jsonb)
returns table (added int, existed int, invalid int) language plpgsql as $$
declare r jsonb; v_code text; v_sid uuid; v_added int := 0; v_existed int := 0; v_invalid int := 0;
begin
  for r in select * from jsonb_array_elements(p_rows) loop
    v_code := upper(regexp_replace(coalesce(r->>'mssv',''), '\s', '', 'g'));
    if v_code = '' or coalesce(trim(r->>'ho_ten'),'') = '' then v_invalid := v_invalid + 1; continue; end if;

    insert into students (student_code, full_name, email, phone)
    values (v_code, trim(r->>'ho_ten'), nullif(trim(r->>'email'),''), nullif(trim(r->>'sdt'),''))
    on conflict (student_code) do update
      set email = coalesce(excluded.email, students.email),
          phone = coalesce(excluded.phone, students.phone)
    returning id into v_sid;

    insert into enrollments (class_id, student_id) values (p_class, v_sid)
    on conflict (class_id, student_id) do nothing;
    if found then v_added := v_added + 1; else v_existed := v_existed + 1; end if;
  end loop;
  return query select v_added, v_existed, v_invalid;
end $$;

-- RLS: bật ở 0002_rls.sql (Giai đoạn 2)
--   GV: toàn quyền trên dữ liệu thuộc semesters.teacher_id = auth.uid()
--   SV: chỉ đọc enrollment / v_grades của mình (khi portal.show_grades), ghi requests / peer_reviews /
--       grade_confirmations / attendance (qua QR, kiểm HMAC ở server) của chính mình.

-- >>>>> 0002_rls.sql
-- =====================================================================
-- Sổ lớp mini-LMS · 0002_rls.sql
-- Row Level Security + tạo hồ sơ (profiles) tự động khi có người đăng ký.
--   GV: toàn quyền trên dữ liệu thuộc semesters.teacher_id = auth.uid()
--   SV: chỉ đọc dữ liệu của chính mình; ghi qua hàm (0003) hoặc chính sách hẹp.
-- Chạy sau 0001_schema.sql.
-- =====================================================================

-- ===== DANH SÁCH EMAIL GIẢNG VIÊN =====
-- Người đầu tiên đăng ký khi chưa có giảng viên nào sẽ thành giảng viên (khởi tạo).
-- Muốn thêm giảng viên khác: insert into teacher_emails values ('email@...');
create table teacher_emails (
  email text primary key check (email = lower(email))
);
alter table teacher_emails enable row level security;          -- không ai đọc qua API

-- ===== HÀM TRỢ GIÚP (security definer để tránh vòng lặp RLS) =====
create or replace function is_teacher() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles where id = auth.uid() and role = 'teacher')
$$;

create or replace function owns_semester(p_semester uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from semesters s where s.id = p_semester and s.teacher_id = auth.uid())
$$;

create or replace function owns_class(p_class uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from classes c join semesters s on s.id = c.semester_id
                 where c.id = p_class and s.teacher_id = auth.uid())
$$;

create or replace function my_student_id() returns uuid
language sql stable security definer set search_path = public as $$
  select st.id from profiles p join students st on st.student_code = p.student_code
  where p.id = auth.uid() and p.role = 'student'
$$;

create or replace function is_my_enrollment(p_enrollment uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from enrollments e where e.id = p_enrollment and e.student_id = my_student_id())
$$;

create or replace function in_my_class(p_class uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from enrollments e where e.class_id = p_class and e.student_id = my_student_id())
$$;

-- ===== TẠO HỒ SƠ KHI ĐĂNG KÝ =====
create or replace function handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_email text := lower(coalesce(new.email, ''));
        v_code text;
        v_role text := 'student';
begin
  if exists (select 1 from teacher_emails where email = v_email)
     or not exists (select 1 from profiles where role = 'teacher') then
    v_role := 'teacher';
  else
    select student_code into v_code from students
    where lower(school_email) = v_email or lower(email) = v_email
    order by (lower(school_email) = v_email) desc nulls last
    limit 1;
    if v_code is not null and exists (select 1 from profiles where student_code = v_code) then
      v_code := null;                                          -- MSSV đã có tài khoản khác
    end if;
  end if;
  insert into profiles (id, role, full_name, student_code)
  values (new.id, v_role, nullif(new.raw_user_meta_data->>'full_name', ''), v_code);
  return new;
end $$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function handle_new_user();

-- ===== BẬT RLS =====
alter table profiles            enable row level security;
alter table semesters           enable row level security;
alter table courses             enable row level security;
alter table classes             enable row level security;
alter table students            enable row level security;
alter table class_groups        enable row level security;
alter table enrollments         enable row level security;
alter table sessions            enable row level security;
alter table attendance          enable row level security;
alter table requests            enable row level security;
alter table assignments         enable row level security;
alter table submissions         enable row level security;
alter table peer_reviews        enable row level security;
alter table grade_confirmations enable row level security;

-- ----- profiles -----
create policy profiles_self_read   on profiles for select using (id = auth.uid());
create policy profiles_self_update on profiles for update using (id = auth.uid())
  with check (id = auth.uid() and role = (select role from profiles p where p.id = auth.uid())
              and student_code is not distinct from (select student_code from profiles p where p.id = auth.uid()));

-- ----- semesters / courses: của chính giảng viên -----
create policy semesters_teacher on semesters for all
  using (teacher_id = auth.uid()) with check (teacher_id = auth.uid() and is_teacher());
create policy courses_teacher on courses for all
  using (teacher_id = auth.uid()) with check (teacher_id = auth.uid() and is_teacher());

-- ----- classes -----
-- Kiểm theo semester_id của chính dòng (không qua owns_class), để INSERT ... RETURNING
-- thấy được lớp vừa tạo.
create policy classes_teacher on classes for all
  using (owns_semester(semester_id)) with check (owns_semester(semester_id));
create policy classes_student_read on classes for select using (in_my_class(id));

-- ----- students: GV thấy SV trong lớp mình; SV thấy chính mình -----
create policy students_teacher_read on students for select
  using (exists (select 1 from enrollments e where e.student_id = students.id and owns_class(e.class_id)));
create policy students_teacher_update on students for update
  using (exists (select 1 from enrollments e where e.student_id = students.id and owns_class(e.class_id)));
create policy students_self_read on students for select using (id = my_student_id());
-- thêm SV mới đi qua import_roster (security definer, bên dưới)

-- ----- bảng theo lớp: GV toàn quyền -----
create policy class_groups_teacher on class_groups for all using (owns_class(class_id)) with check (owns_class(class_id));
create policy enrollments_teacher  on enrollments  for all using (owns_class(class_id)) with check (owns_class(class_id));
create policy sessions_teacher     on sessions     for all using (owns_class(class_id)) with check (owns_class(class_id));
create policy requests_teacher     on requests     for all using (owns_class(class_id)) with check (owns_class(class_id));
create policy assignments_teacher  on assignments  for all using (owns_class(class_id)) with check (owns_class(class_id));

create policy attendance_teacher on attendance for all
  using (exists (select 1 from sessions s where s.id = session_id and owns_class(s.class_id)))
  with check (exists (select 1 from sessions s join enrollments e on e.class_id = s.class_id
                      where s.id = session_id and e.id = enrollment_id and owns_class(s.class_id)));
create policy submissions_teacher on submissions for all
  using (exists (select 1 from assignments a where a.id = assignment_id and owns_class(a.class_id)))
  with check (exists (select 1 from assignments a join enrollments e on e.class_id = a.class_id
                      where a.id = assignment_id and e.id = enrollment_id and owns_class(a.class_id)));
create policy peer_reviews_teacher on peer_reviews for all
  using (exists (select 1 from class_groups g where g.id = group_id and owns_class(g.class_id)))
  with check (exists (select 1 from class_groups g where g.id = group_id and owns_class(g.class_id)));
create policy grade_conf_teacher on grade_confirmations for all
  using (exists (select 1 from enrollments e where e.id = enrollment_id and owns_class(e.class_id)))
  with check (exists (select 1 from enrollments e where e.id = enrollment_id and owns_class(e.class_id)));

-- ----- sinh viên: chỉ đọc của mình -----
create policy enrollments_self   on enrollments  for select using (student_id = my_student_id());
create policy sessions_student   on sessions     for select using (in_my_class(class_id));
create policy class_groups_student on class_groups for select using (in_my_class(class_id));
create policy assignments_student  on assignments  for select using (in_my_class(class_id));
create policy attendance_self    on attendance   for select using (is_my_enrollment(enrollment_id));
create policy submissions_self   on submissions  for select using (is_my_enrollment(enrollment_id));
create policy requests_self_read on requests     for select using (is_my_enrollment(enrollment_id));
create policy requests_self_insert on requests   for insert
  with check (is_my_enrollment(enrollment_id) and status = 'pending'
              and exists (select 1 from enrollments e where e.id = enrollment_id and e.class_id = requests.class_id));
create policy peer_reviews_self_read on peer_reviews for select using (is_my_enrollment(reviewer_id));
create policy grade_conf_self_read   on grade_confirmations for select using (is_my_enrollment(enrollment_id));
-- Ghi % đóng góp, xác nhận điểm, quét QR: qua hàm trong 0003 (kiểm cờ Cổng của lớp).

-- ===== VIEW ĐIỂM =====
-- v_grades (0001) đổi tên thành v_grades_all và chỉ dùng nội bộ. v_grades mới chạy với
-- quyền chủ sở hữu view (để đếm "số buổi đã học" trên cả lớp, kể cả khi SV gọi) nhưng
-- tự lọc theo người gọi: GV thấy lớp của mình; SV chỉ thấy dòng của mình khi lớp bật
-- portal.show_grades. (Cố ý KHÔNG dùng security_invoker.)
alter view v_grades rename to v_grades_all;
create view v_grades as
  select g.* from v_grades_all g
  where owns_class(g.class_id)
     or (is_my_enrollment(g.enrollment_id)
         and coalesce((select (c.portal->>'show_grades')::boolean from classes c where c.id = g.class_id), false));
revoke all on v_grades_all from public, anon, authenticated;
revoke all on v_grades from public, anon;
grant select on v_grades to authenticated;

-- ===== import_roster: security definer + kiểm quyền =====
-- (SV có thể đã có hồ sơ từ lớp của giảng viên khác; bản gốc chạy theo RLS sẽ bị chặn.)
create or replace function import_roster(p_class uuid, p_rows jsonb)
returns table (added int, existed int, invalid int)
language plpgsql security definer set search_path = public as $$
declare r jsonb; v_code text; v_sid uuid; v_added int := 0; v_existed int := 0; v_invalid int := 0;
begin
  if not owns_class(p_class) then raise exception 'Không có quyền với lớp này'; end if;
  for r in select * from jsonb_array_elements(p_rows) loop
    v_code := upper(regexp_replace(coalesce(r->>'mssv',''), '\s', '', 'g'));
    if v_code = '' or coalesce(trim(r->>'ho_ten'),'') = '' then v_invalid := v_invalid + 1; continue; end if;

    insert into students (student_code, full_name, email, phone)
    values (v_code, trim(r->>'ho_ten'), nullif(trim(r->>'email'),''), nullif(trim(r->>'sdt'),''))
    on conflict (student_code) do update
      set email = coalesce(excluded.email, students.email),
          phone = coalesce(excluded.phone, students.phone)
    returning id into v_sid;

    insert into enrollments (class_id, student_id) values (p_class, v_sid)
    on conflict (class_id, student_id) do nothing;
    if found then v_added := v_added + 1; else v_existed := v_existed + 1; end if;
  end loop;
  return query select v_added, v_existed, v_invalid;
end $$;

-- Hàm nội bộ: không cho khách (anon) gọi.
revoke execute on function import_roster(uuid, jsonb) from public, anon;
revoke execute on function clone_class(uuid, uuid, text, text, smallint) from public, anon;
grant execute on function import_roster(uuid, jsonb) to authenticated;
grant execute on function clone_class(uuid, uuid, text, text, smallint) to authenticated;

-- >>>>> 0003_functions.sql
-- =====================================================================
-- Sổ lớp mini-LMS · 0003_functions.sql
-- Hàm nghiệp vụ: tạo lớp, lịch học, gán nhóm, duyệt đơn, % đóng góp (peer review),
-- phiên QR, lớp mẫu để thử. Chạy sau 0002_rls.sql.
-- Hàm "security invoker" (mặc định) chạy theo RLS của người gọi.
-- Hàm "security definer" tự kiểm quyền bằng owns_class / is_my_enrollment.
-- =====================================================================

-- ===== HỌC KỲ & LỚP =====
create or replace function ensure_semester(p_code text) returns uuid
language plpgsql as $$
declare v_id uuid;
begin
  if not is_teacher() then raise exception 'Chỉ giảng viên được tạo học kỳ'; end if;
  insert into semesters (teacher_id, code) values (auth.uid(), trim(p_code))
  on conflict (teacher_id, code) do update set code = excluded.code
  returning id into v_id;
  return v_id;
end $$;

-- Lớp mới không chép từ lớp cũ (lớp đầu tiên của một học phần).
create or replace function create_class(
  p_semester uuid, p_course_code text, p_course_name text, p_section_code text,
  p_label text default null, p_school text default null, p_session_total smallint default 15
) returns uuid language plpgsql as $$
declare v_course uuid; v_class uuid;
begin
  if not is_teacher() then raise exception 'Chỉ giảng viên được tạo lớp'; end if;
  insert into courses (teacher_id, code, name)
  values (auth.uid(), upper(trim(p_course_code)), trim(p_course_name))
  on conflict (teacher_id, code) do update set name = coalesce(nullif(excluded.name, ''), courses.name)
  returning id into v_course;

  insert into classes (semester_id, course_id, section_code, label, school, session_total)
  values (p_semester, v_course, upper(trim(p_section_code)), nullif(trim(p_label), ''),
          nullif(trim(p_school), ''), coalesce(p_session_total, 15))
  returning id into v_class;

  insert into sessions (class_id, no)
  select v_class, g from generate_series(1, coalesce(p_session_total, 15)) g;
  return v_class;
end $$;

-- Đặt ngày cho các buổi theo thứ tự: p_dates[1] → buổi 1, ...
create or replace function set_session_dates(p_class uuid, p_dates date[]) returns void
language plpgsql as $$
begin
  if not owns_class(p_class) then raise exception 'Không có quyền với lớp này'; end if;
  update sessions s set date = p_dates[s.no]
  where s.class_id = p_class and s.no <= coalesce(array_length(p_dates, 1), 0);
end $$;

-- ===== NHÓM =====
-- Gán SV vào nhóm theo tên ("Nhóm 7" hoặc "7"); tạo nhóm nếu chưa có. Tên rỗng = bỏ nhóm.
create or replace function set_group(p_enrollment uuid, p_kind group_kind, p_name text)
returns uuid language plpgsql as $$
declare v_class uuid; v_name text; v_group uuid;
begin
  select class_id into v_class from enrollments where id = p_enrollment;
  if v_class is null or not owns_class(v_class) then raise exception 'Không có quyền với lớp này'; end if;
  v_name := nullif(trim(coalesce(p_name, '')), '');
  if v_name ~ '^\d+$' then v_name := 'Nhóm ' || v_name::int; end if;

  if v_name is not null then
    insert into class_groups (class_id, kind, name) values (v_class, p_kind, v_name)
    on conflict (class_id, kind, name) do update set name = excluded.name
    returning id into v_group;
  end if;

  if p_kind = 'TT' then update enrollments set tt_group_id = v_group where id = p_enrollment;
  else update enrollments set ck_group_id = v_group where id = p_enrollment; end if;
  return v_group;
end $$;

-- ===== ĐƠN TỪ =====
create or replace function decide_request(p_id uuid, p_status req_status) returns void
language plpgsql as $$
declare v_class uuid;
begin
  select class_id into v_class from requests where id = p_id;
  if v_class is null or not owns_class(v_class) then raise exception 'Không có quyền với đơn này'; end if;
  update requests set status = p_status,
         decided_at = case when p_status = 'pending' then null else now() end
  where id = p_id;
end $$;

-- ===== % ĐÓNG GÓP (LEGACY_LOGIC §6) =====
-- avg  = trung bình điểm các bạn KHÁC chấm cho X (không tính tự chấm), làm tròn
-- self = X tự chấm; lead = nhóm trưởng chấm X
-- warn = |self − avg| > lech_pct hoặc |lead − avg| > lech_pct
create or replace function peer_summary(p_group uuid)
returns table (enrollment_id uuid, n_reviews int, avg_pct int, self_pct numeric, lead_pct numeric, warn boolean)
language plpgsql stable security definer set search_path = public as $$
declare v_class uuid; v_kind group_kind; v_leader uuid; v_lech numeric;
begin
  select g.class_id, g.kind, g.leader_id, (c.grading->>'lech_pct')::numeric
    into v_class, v_kind, v_leader, v_lech
  from class_groups g join classes c on c.id = g.class_id where g.id = p_group;
  if v_class is null or not owns_class(v_class) then raise exception 'Không có quyền với nhóm này'; end if;

  return query
  with members as (
    select e.id from enrollments e
    where e.class_id = v_class
      and (case when v_kind = 'TT' then e.tt_group_id else e.ck_group_id end) = p_group
  ), votes as (
    select m.id as target, pr.reviewer_id, (pr.ratings->>m.id::text)::numeric as v
    from members m join peer_reviews pr on pr.group_id = p_group
    where pr.ratings ? m.id::text
  ), agg as (
    select m.id,
      count(v.v) filter (where v.reviewer_id <> m.id)::int                as n,
      round(avg(v.v) filter (where v.reviewer_id <> m.id))::int           as a,
      max(v.v) filter (where v.reviewer_id = m.id)                        as s,
      max(v.v) filter (where v.reviewer_id = v_leader)                    as l
    from members m left join votes v on v.target = m.id
    group by m.id
  )
  select agg.id, agg.n, agg.a, agg.s, agg.l,
         coalesce(abs(agg.s - agg.a) > v_lech, false) or coalesce(abs(agg.l - agg.a) > v_lech, false)
  from agg;
end $$;

-- "Áp %" cho cả nhóm: ghi avg vào tt_pct / ck_pct cho các bạn không bị cảnh báo.
-- Bạn bị cảnh báo: giảng viên chốt tay. Trả về số bạn đã áp.
create or replace function apply_peer_pct(p_group uuid) returns int
language plpgsql as $$
declare v_kind group_kind; v_n int;
begin
  select kind into v_kind from class_groups where id = p_group;
  with s as (select * from peer_summary(p_group) where not warn and avg_pct is not null)
  update enrollments e
     set tt_pct = case when v_kind = 'TT' then least(100, s.avg_pct) else e.tt_pct end,
         ck_pct = case when v_kind = 'CK' then least(100, s.avg_pct) else e.ck_pct end
  from s where e.id = s.enrollment_id;
  get diagnostics v_n = row_count;
  return v_n;
end $$;

-- SV gửi % đóng góp cho nhóm của mình (khi lớp mở peer_tt / peer_ck). Gửi lại = ghi đè.
create or replace function submit_peer_review(p_group uuid, p_ratings jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare v_class uuid; v_kind group_kind; v_me uuid; v_open boolean;
begin
  select g.class_id, g.kind,
         coalesce((c.portal->>(case when g.kind = 'TT' then 'peer_tt' else 'peer_ck' end))::boolean, false)
    into v_class, v_kind, v_open
  from class_groups g join classes c on c.id = g.class_id where g.id = p_group;
  if not coalesce(v_open, false) then raise exception 'Lớp chưa mở đánh giá'; end if;

  select e.id into v_me from enrollments e
  where e.class_id = v_class and e.student_id = my_student_id()
    and (case when v_kind = 'TT' then e.tt_group_id else e.ck_group_id end) = p_group;
  if v_me is null then raise exception 'Bạn không thuộc nhóm này'; end if;

  if exists (select 1 from jsonb_each_text(p_ratings) r
             where r.value !~ '^\d+(\.\d+)?$' or r.value::numeric > 100
                or not exists (select 1 from enrollments e where e.id::text = r.key and e.class_id = v_class
                                 and (case when v_kind = 'TT' then e.tt_group_id else e.ck_group_id end) = p_group)) then
    raise exception 'Điểm đóng góp không hợp lệ';
  end if;

  insert into peer_reviews (group_id, reviewer_id, ratings) values (p_group, v_me, p_ratings)
  on conflict (group_id, reviewer_id) do update set ratings = excluded.ratings, created_at = now();
end $$;

-- ===== ĐIỂM DANH QR (LEGACY_LOGIC §4) =====
-- slot = floor(now_ms / 60000)
-- sig  = base64url(HMAC_SHA256(key = qr_secret, msg = class_id|buổi|slot)), bỏ '=', 16 ký tự đầu
create or replace function qr_sig(p_class uuid, p_no int, p_slot bigint) returns text
language sql stable security definer set search_path = public, extensions as $$
  select left(rtrim(translate(encode(
           hmac(p_class::text || '|' || p_no::text || '|' || p_slot::text, c.qr_secret, 'sha256'),
           'base64'), '+/', '-_'), '='), 16)
  from classes c where c.id = p_class
$$;
revoke execute on function qr_sig(uuid, int, bigint) from public, anon, authenticated;

create or replace function qr_slot() returns bigint language sql stable as $$
  select floor(extract(epoch from clock_timestamp()) * 1000 / 60000)::bigint
$$;

-- Màn chiếu của GV: mã hiện tại + số bạn đã có mặt.
create or replace function qr_token(p_class uuid, p_no int)
returns table (slot bigint, sig text, present int)
language plpgsql security definer set search_path = public as $$
declare v_slot bigint := qr_slot();
begin
  if not owns_class(p_class) then raise exception 'Không có quyền với lớp này'; end if;
  return query select v_slot, qr_sig(p_class, p_no, v_slot),
    (select count(*)::int from attendance a join sessions s on s.id = a.session_id
     where s.class_id = p_class and s.no = p_no and a.present);
end $$;

-- SV quét QR. Nhận mã của phút hiện tại hoặc phút trước. Không bỏ tick nào đã có.
create or replace function qr_checkin(p_class uuid, p_no int, p_slot bigint, p_sig text) returns int
language plpgsql security definer set search_path = public as $$
declare v_now bigint := qr_slot(); v_session uuid; v_me uuid;
begin
  if not coalesce((select (portal->>'qr')::boolean from classes where id = p_class), false) then
    raise exception 'Lớp chưa bật điểm danh QR';
  end if;
  if p_slot not in (v_now, v_now - 1) or p_sig is distinct from qr_sig(p_class, p_no, p_slot) then
    raise exception 'Mã QR đã hết hạn, hãy quét lại';
  end if;
  select id into v_me from enrollments where class_id = p_class and student_id = my_student_id();
  if v_me is null then raise exception 'Bạn không có trong danh sách lớp này'; end if;
  select id into v_session from sessions where class_id = p_class and no = p_no;
  if v_session is null then raise exception 'Không có buổi %', p_no; end if;

  insert into attendance (session_id, enrollment_id, present, source)
  values (v_session, v_me, true, 'qr')
  on conflict (session_id, enrollment_id) do update
    set present = true,
        source = case when attendance.present then attendance.source else 'qr' end,
        marked_at = case when attendance.present then attendance.marked_at else now() end;
  return (select count(*)::int from attendance where session_id = v_session and present);
end $$;

-- ===== LỚP MẪU (DỮ LIỆU GIẢ) =====
-- Tạo một lớp có sẵn sinh viên giả, điểm danh, nhóm và đơn để thầy bấm thử.
-- Gọi lại thì trả về lớp mẫu đã có.
create or replace function create_demo_class() returns uuid
language plpgsql as $$
declare v_sem uuid; v_class uuid; v_rows jsonb; v_e record; v_i int := 0;
        ho  text[] := array['Nguyễn','Trần','Lê','Phạm','Hoàng','Võ','Đặng','Bùi'];
        dem text[] := array['Văn','Thị','Minh','Ngọc','Gia','Thanh'];
        ten text[] := array['An','Bình','Chi','Dũng','Giang','Hà','Khoa','Linh','My','Nam','Oanh','Phúc'];
begin
  if not is_teacher() then raise exception 'Chỉ giảng viên được tạo lớp mẫu'; end if;
  v_sem := ensure_semester('Lớp mẫu (thử)');
  select id into v_class from classes where semester_id = v_sem and section_code = 'DEMO01';
  if v_class is not null then return v_class; end if;

  v_class := create_class(v_sem, 'DEMO', 'Học phần mẫu (dữ liệu giả)', 'DEMO01', 'Lớp mẫu', 'Trường mẫu', 15::smallint);
  perform set_session_dates(v_class,
    array(select (date '2026-09-07' + (g - 1) * 7) from generate_series(1, 15) g));

  select jsonb_agg(jsonb_build_object(
           'mssv', 'DEMO' || lpad(g::text, 4, '0'),
           'ho_ten', ho[1 + g % 8] || ' ' || dem[1 + g % 6] || ' ' || ten[1 + g % 12],
           'email', 'demo' || g || '@example.com'))
    into v_rows from generate_series(1, 24) g;
  perform import_roster(v_class, v_rows);

  -- 11 buổi đã điểm danh; một số bạn vắng
  for v_e in select e.id, row_number() over (order by st.student_code) as rn
             from enrollments e join students st on st.id = e.student_id where e.class_id = v_class loop
    insert into attendance (session_id, enrollment_id, present)
    select s.id, v_e.id, not (s.no = 1 + (v_e.rn * 5) % 11 and v_e.rn % 3 = 0)
                     and not (s.no = 1 + (v_e.rn * 7) % 11 and v_e.rn % 5 = 0)
    from sessions s where s.class_id = v_class and s.no <= 11;

    perform set_group(v_e.id, 'TT', ((v_e.rn - 1) / 4 + 1)::text);
    perform set_group(v_e.id, 'CK', ((v_e.rn - 1) / 4 + 1)::text);
    if v_e.rn % 4 = 0 then
      insert into requests (class_id, enrollment_id, type, for_date, points, reason)
      values (v_class, v_e.id, 'bonus', date '2026-10-05', 2, 'Phát biểu xây dựng bài (mẫu)');
    end if;
    if v_e.rn % 3 = 0 then
      insert into requests (class_id, enrollment_id, type, for_date, reason)
      select v_class, v_e.id, 'leave', s.date, 'Xin phép (mẫu)'
      from sessions s where s.class_id = v_class and s.no = 1 + (v_e.rn * 5) % 11;
    end if;
  end loop;

  update class_groups set score = 6.5 + (substring(name from '\d+')::int % 4) * 0.7
  where class_id = v_class;
  update enrollments set bonus_kk = 0.3 where class_id = v_class
    and id in (select id from enrollments where class_id = v_class order by id limit 3);
  return v_class;
end $$;

-- ===== QUYỀN GỌI HÀM =====
revoke execute on function ensure_semester(text) from public, anon;
revoke execute on function create_class(uuid, text, text, text, text, text, smallint) from public, anon;
revoke execute on function set_session_dates(uuid, date[]) from public, anon;
revoke execute on function set_group(uuid, group_kind, text) from public, anon;
revoke execute on function decide_request(uuid, req_status) from public, anon;
revoke execute on function peer_summary(uuid) from public, anon;
revoke execute on function apply_peer_pct(uuid) from public, anon;
revoke execute on function submit_peer_review(uuid, jsonb) from public, anon;
revoke execute on function qr_token(uuid, int) from public, anon;
revoke execute on function qr_checkin(uuid, int, bigint, text) from public, anon;
revoke execute on function create_demo_class() from public, anon;
grant execute on function ensure_semester(text), create_class(uuid, text, text, text, text, text, smallint),
  set_session_dates(uuid, date[]), set_group(uuid, group_kind, text), decide_request(uuid, req_status),
  peer_summary(uuid), apply_peer_pct(uuid), submit_peer_review(uuid, jsonb), qr_token(uuid, int),
  qr_checkin(uuid, int, bigint, text), create_demo_class() to authenticated;

-- >>>>> 0004_multitenant_storage.sql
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

-- >>>>> 0005_grants.sql
-- =====================================================================
-- Sổ lớp mini-LMS · 0005_grants.sql
-- Project Supabase mới (từ 2025–2026) KHÔNG tự cấp quyền bảng trong schema public cho
-- vai trò "authenticated" (người đã đăng nhập). Cấp rõ ràng ở đây. Ai được xem / sửa
-- dòng nào vẫn do Row Level Security (0002, 0004) quyết định.
-- Khách chưa đăng nhập (anon) KHÔNG được cấp gì. Chạy lại nhiều lần không sao.
-- =====================================================================
grant usage on schema public to authenticated;

grant select, insert, update, delete on
  semesters, courses, classes, students, class_groups, enrollments, sessions, attendance,
  requests, assignments, submissions, peer_reviews, grade_confirmations, class_schedules
  to authenticated;
grant select, update on profiles to authenticated;
grant select on v_grades, v_submissions to authenticated;

-- Hàm: cấp cho người đã đăng nhập (mỗi hàm tự kiểm quyền bên trong)
grant execute on all functions in schema public to authenticated;

-- Giữ kín: bảng / view / hàm nội bộ
revoke all on lecturer_invites from anon, authenticated;
revoke all on v_grades_all from anon, authenticated;
revoke execute on function qr_sig(uuid, int, bigint) from public, anon, authenticated;
revoke execute on function handle_new_user() from public, anon, authenticated;

-- >>>>> 0006_lock_lecturer.sql
-- =====================================================================
-- 0006 — Khoá / mở khoá giảng viên cho đúng nghĩa
--  * Tài khoản bị khoá (admin_set_role → 'student') không còn đọc/ghi được
--    dữ liệu lớp cũ của mình qua API: các hàm sở hữu kiểm thêm is_teacher().
--  * admin_lecturers() vẫn liệt kê giảng viên đã bị khoá để admin mở khoá lại.
--  Không đổi bảng, không đụng dữ liệu.
-- =====================================================================

create or replace function owns_semester(p_semester uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select is_teacher() and exists (select 1 from semesters s where s.id = p_semester and s.teacher_id = auth.uid())
$$;

create or replace function owns_class(p_class uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select is_teacher() and exists (select 1 from classes c join semesters s on s.id = c.semester_id
                                  where c.id = p_class and s.teacher_id = auth.uid())
$$;

drop policy if exists semesters_teacher on semesters;
create policy semesters_teacher on semesters for all
  using (teacher_id = auth.uid() and is_teacher()) with check (teacher_id = auth.uid() and is_teacher());
drop policy if exists courses_teacher on courses;
create policy courses_teacher on courses for all
  using (teacher_id = auth.uid() and is_teacher()) with check (teacher_id = auth.uid() and is_teacher());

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
  where is_teacher() and se.teacher_id = auth.uid() and s.date between p_from and p_to
  union all
  select 'deadline', (a.due_at at time zone 'Asia/Ho_Chi_Minh')::date, null, null, null, null, null,
         c.id, c.section_code, co.name, null, a.id, a.title, a.due_at,
         (select count(*)::int from submissions sb where sb.assignment_id = a.id and sb.submitted_at is not null),
         (select count(*)::int from enrollments e where e.class_id = c.id)
  from assignments a join classes c on c.id = a.class_id join semesters se on se.id = c.semester_id
  join courses co on co.id = c.course_id
  where is_teacher() and se.teacher_id = auth.uid() and a.due_at is not null
    and (a.due_at at time zone 'Asia/Ho_Chi_Minh')::date between p_from and p_to
  order by 2, 3 nulls last
$$;

-- Giảng viên bị khoá có role = 'student' nhưng vẫn là chủ học kỳ / đã dùng lời mời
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
  from profiles p
  where p.role in ('admin', 'lecturer')
     or (p.role = 'student' and p.student_code is null and (
           exists (select 1 from semesters s where s.teacher_id = p.id)
        or exists (select 1 from lecturer_invites i where i.email = lower(p.email) and i.used_at is not null)))
  order by p.created_at;
end $$;

-- >>>>> 0007_hierarchy_groups.sql
-- =====================================================================
-- 0007 — Phân cấp Trường → Năm học → Học kỳ → Môn → Lớp, và chia nhóm tự động
--  * Bảng academic_years (năm học "2026-2027") + semesters.academic_year_id, term ("HK1").
--    semesters.code giữ nguyên dạng "2026-2027 HK1" cho tương thích.
--  * Bảng schools (danh sách trường của từng giảng viên) + classes.school_id.
--    Cột chữ classes.school vẫn giữ (phiếu điểm, hàm cũ dùng): trigger tự đồng bộ
--    hai chiều, nên create_class / clone_class cũ không phải sửa.
--  * auto_group(): tạo Nhóm 1..N và chia sinh viên (đều theo MSSV hoặc ngẫu nhiên).
--  Chỉ thêm bảng / cột / hàm, không xoá dữ liệu. Chạy trọn trong một giao dịch.
-- =====================================================================
begin;

create table if not exists schools (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null default auth.uid() references profiles(id) on delete cascade,
  name text not null check (btrim(name) <> ''),
  created_at timestamptz not null default now(),
  unique (teacher_id, name)
);
alter table schools enable row level security;
create policy schools_teacher on schools for all
  using (teacher_id = auth.uid() and is_teacher()) with check (teacher_id = auth.uid() and is_teacher());
grant select, insert, update, delete on schools to authenticated;

alter table classes add column if not exists school_id uuid references schools(id) on delete set null;
create index if not exists classes_school on classes (school_id);

-- Đồng bộ classes.school (chữ) ↔ classes.school_id
create or replace function classes_sync_school() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_teacher uuid; v_name text := nullif(btrim(coalesce(new.school, '')), '');
begin
  select teacher_id into v_teacher from semesters where id = new.semester_id;
  if new.school_id is not null and (tg_op = 'INSERT' or new.school_id is distinct from old.school_id) then
    select name into new.school from schools where id = new.school_id and teacher_id = v_teacher;
    if not found then raise exception 'Trường không thuộc giảng viên này'; end if;
  elsif v_name is null then
    new.school := null;
    new.school_id := null;
  elsif tg_op = 'INSERT' or new.school is distinct from old.school or new.school_id is null then
    insert into schools (teacher_id, name) values (v_teacher, v_name) on conflict (teacher_id, name) do nothing;
    select id into new.school_id from schools where teacher_id = v_teacher and name = v_name;
    new.school := v_name;
  end if;
  return new;
end $$;
drop trigger if exists classes_sync_school on classes;
create trigger classes_sync_school before insert or update of school, school_id, semester_id on classes
  for each row execute function classes_sync_school();

-- Đổi tên trường → đổi chữ ở mọi lớp của trường đó
create or replace function schools_rename() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update classes set school = new.name where school_id = new.id;
  return new;
end $$;
drop trigger if exists schools_rename on schools;
create trigger schools_rename after update of name on schools
  for each row when (old.name is distinct from new.name) execute function schools_rename();

-- Gắn trường cho các lớp đã có
update classes set school = school where school is not null and school_id is null;

-- ===== NĂM HỌC → HỌC KỲ =====
create table if not exists academic_years (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null default auth.uid() references profiles(id) on delete cascade,
  name text not null check (name ~ '^\d{4}-\d{4}$'),              -- '2026-2027'
  start_date date, end_date date,
  unique (teacher_id, name)
);
alter table academic_years enable row level security;
create policy academic_years_teacher on academic_years for all
  using (teacher_id = auth.uid() and is_teacher()) with check (teacher_id = auth.uid() and is_teacher());
grant select, insert, update, delete on academic_years to authenticated;

alter table semesters add column if not exists academic_year_id uuid references academic_years(id) on delete restrict;
alter table semesters add column if not exists term text;                -- 'HK1', 'HK2', 'HK hè'
create index if not exists semesters_year on semesters (academic_year_id);

-- Học kỳ đã có: tách "2026-2027 HK1" / "HK1 (2026 - 2027)" thành năm học + học kỳ
insert into academic_years (teacher_id, name)
select distinct s.teacher_id, m[1] || '-' || m[2]
from semesters s, regexp_match(s.code, '(\d{4})\s*-\s*(\d{4})') m
where m is not null
on conflict (teacher_id, name) do nothing;
update semesters s set
  academic_year_id = y.id,
  term = coalesce(nullif(btrim(regexp_replace(regexp_replace(s.code, '\(?\s*\d{4}\s*-\s*\d{4}\s*\)?', ''), '\s+', ' ', 'g')), ''), s.code)
from academic_years y
where s.academic_year_id is null and y.teacher_id = s.teacher_id
  and y.name = (select m[1] || '-' || m[2] from regexp_match(s.code, '(\d{4})\s*-\s*(\d{4})') m);

-- Tạo (hoặc lấy) năm học. p_name nhận "2026-2027", "2026 - 2027".
create or replace function ensure_academic_year(p_name text, p_start date default null, p_end date default null)
returns uuid language plpgsql as $$
declare m text[]; v_name text; v_id uuid;
begin
  if not is_teacher() then raise exception 'Chỉ giảng viên được tạo năm học'; end if;
  m := regexp_match(coalesce(p_name, ''), '^\s*(\d{4})\s*-\s*(\d{4})\s*$');
  if m is null or m[2]::int <> m[1]::int + 1 then
    raise exception 'Năm học phải có dạng 2026-2027 (năm sau hơn năm trước 1)';
  end if;
  v_name := m[1] || '-' || m[2];
  insert into academic_years (teacher_id, name, start_date, end_date) values (auth.uid(), v_name, p_start, p_end)
  on conflict (teacher_id, name) do update
    set start_date = coalesce(excluded.start_date, academic_years.start_date),
        end_date = coalesce(excluded.end_date, academic_years.end_date)
  returning id into v_id;
  return v_id;
end $$;

-- Tạo (hoặc lấy) học kỳ trong một năm học. p_term: "HK1", "hk 2", "HK hè"…
create or replace function ensure_term(p_year uuid, p_term text) returns uuid
language plpgsql as $$
declare v_year text; v_term text; v_id uuid;
begin
  select name into v_year from academic_years where id = p_year and teacher_id = auth.uid();
  if v_year is null or not is_teacher() then raise exception 'Không tìm thấy năm học'; end if;
  v_term := regexp_replace(btrim(coalesce(p_term, '')), '\s+', ' ', 'g');
  v_term := regexp_replace(v_term, '^(?:hk|học kỳ|hoc ky)\s*(\d)$', 'HK\1', 'i');
  if v_term = '' then raise exception 'Chưa nhập học kỳ'; end if;
  insert into semesters (teacher_id, code, academic_year_id, term)
  values (auth.uid(), v_year || ' ' || v_term, p_year, v_term)
  on conflict (teacher_id, code) do update set academic_year_id = excluded.academic_year_id, term = excluded.term
  returning id into v_id;
  return v_id;
end $$;

revoke execute on function ensure_academic_year(text, date, date), ensure_term(uuid, text) from public, anon;
grant execute on function ensure_academic_year(text, date, date), ensure_term(uuid, text) to authenticated;

-- Tạo Nhóm 1..p_count (nếu chưa có) rồi chia sinh viên.
--  p_only_empty = false: chia lại TẤT CẢ, liền khối theo MSSV (hoặc ngẫu nhiên), số người chênh nhau tối đa 1.
--  p_only_empty = true : chỉ xếp bạn chưa có nhóm, mỗi bạn vào nhóm đang ít người nhất.
-- Trả về số sinh viên đã xếp.
create or replace function auto_group(p_class uuid, p_kind group_kind, p_count int,
                                      p_random boolean default false, p_only_empty boolean default false)
returns int language plpgsql as $$
declare v_groups uuid[]; v_total int; v_i int := 0; v_g uuid; r record;
begin
  if not owns_class(p_class) then raise exception 'Không có quyền với lớp này'; end if;
  if p_count is null or p_count < 1 or p_count > 100 then raise exception 'Số nhóm phải từ 1 đến 100'; end if;

  insert into class_groups (class_id, kind, name)
  select p_class, p_kind, 'Nhóm ' || g from generate_series(1, p_count) g
  on conflict (class_id, kind, name) do nothing;
  select array_agg(cg.id order by g) into v_groups
  from generate_series(1, p_count) g
  join class_groups cg on cg.class_id = p_class and cg.kind = p_kind and cg.name = 'Nhóm ' || g;

  if not p_only_empty then
    select count(*) into v_total from enrollments where class_id = p_class;
    for r in select e.id from enrollments e join students s on s.id = e.student_id
             where e.class_id = p_class
             order by case when p_random then random() end, s.student_code loop
      v_g := v_groups[(v_i * p_count / v_total) + 1];
      if p_kind = 'TT' then update enrollments set tt_group_id = v_g where id = r.id;
      else update enrollments set ck_group_id = v_g where id = r.id; end if;
      v_i := v_i + 1;
    end loop;
  else
    for r in select e.id from enrollments e join students s on s.id = e.student_id
             where e.class_id = p_class
               and (case when p_kind = 'TT' then e.tt_group_id else e.ck_group_id end) is null
             order by case when p_random then random() end, s.student_code loop
      select g.id into v_g
      from unnest(v_groups) with ordinality g(id, ord)
      order by (select count(*) from enrollments e2 where e2.class_id = p_class
                  and (case when p_kind = 'TT' then e2.tt_group_id else e2.ck_group_id end) = g.id), g.ord
      limit 1;
      if p_kind = 'TT' then update enrollments set tt_group_id = v_g where id = r.id;
      else update enrollments set ck_group_id = v_g where id = r.id; end if;
      v_i := v_i + 1;
    end loop;
  end if;
  return v_i;
end $$;

revoke execute on function auto_group(uuid, group_kind, int, boolean, boolean) from public, anon;
grant execute on function auto_group(uuid, group_kind, int, boolean, boolean) to authenticated;
revoke execute on function classes_sync_school(), schools_rename() from public, anon, authenticated;

commit;

-- >>>>> 0008_student_portal.sql
-- =====================================================================
-- Sổ lớp mini-LMS · 0008_student_portal.sql
-- Cổng sinh viên + xác nhận điểm:
--   link_my_student()          SV đăng ký TRƯỚC khi có tên trong danh sách lớp: gắn MSSV sau.
--   my_classes()               Danh sách lớp của SV (kèm mã/tên môn, học kỳ, cờ Cổng).
--   my_group_members(...)      Thành viên nhóm của chính SV (để chấm % đóng góp).
--   confirm_my_grades(...)     SV xác nhận / khiếu nại điểm (khi lớp bật portal.confirm).
-- Chạy sau 0007. Bọc trong giao dịch: lỗi giữa chừng thì không thay đổi gì.
-- =====================================================================
begin;

-- SV đăng ký trước khi giảng viên nhập danh sách: lúc đó chưa gắn được MSSV.
-- Hàm này gắn lại theo email của tài khoản (email trường ưu tiên). Trả về MSSV hoặc NULL.
create or replace function link_my_student() returns text
language plpgsql security definer set search_path = public as $$
declare v_role text; v_code text; v_email text;
begin
  select role, student_code, lower(coalesce(email, '')) into v_role, v_code, v_email
  from profiles where id = auth.uid();
  if v_role is distinct from 'student' then return null; end if;
  if v_code is not null then return v_code; end if;
  if v_email = '' then return null; end if;

  select st.student_code into v_code from students st
  where (lower(st.school_email) = v_email or lower(st.email) = v_email)
    and not exists (select 1 from profiles p where p.student_code = st.student_code)
  order by (lower(st.school_email) = v_email) desc nulls last
  limit 1;
  if v_code is null then return null; end if;

  update profiles set student_code = v_code where id = auth.uid();
  return v_code;
end $$;

-- Lớp của SV đang đăng nhập (SV không đọc được bảng courses / semesters trực tiếp).
create or replace function my_classes()
returns table (class_id uuid, semester_id uuid, enrollment_id uuid, section_code text, label text, school text,
               course_code text, course_name text, semester_code text, lecturer text, portal jsonb,
               session_total smallint, tt_group_id uuid, ck_group_id uuid)
language sql stable security definer set search_path = public as $$
  select c.id, c.semester_id, e.id, c.section_code, c.label, c.school,
         co.code, co.name, s.code, p.full_name, c.portal,
         c.session_total, e.tt_group_id, e.ck_group_id
  from enrollments e
  join classes c on c.id = e.class_id
  join courses co on co.id = c.course_id
  join semesters s on s.id = c.semester_id
  left join profiles p on p.id = s.teacher_id
  where e.student_id = my_student_id()
  order by s.start_date desc nulls last, s.code desc, co.code, c.section_code
$$;

-- Thành viên nhóm (TT hoặc CK) của chính SV trong một lớp.
create or replace function my_group_members(p_class uuid, p_kind group_kind)
returns table (group_id uuid, group_name text, topic text, enrollment_id uuid,
               student_code text, full_name text, is_me boolean, is_leader boolean)
language sql stable security definer set search_path = public as $$
  with me as (
    select e.id, case when p_kind = 'TT' then e.tt_group_id else e.ck_group_id end as g
    from enrollments e where e.class_id = p_class and e.student_id = my_student_id()
  )
  select g.id, g.name, g.topic, e.id, st.student_code, st.full_name,
         e.id = me.id, e.id = g.leader_id
  from me
  join class_groups g on g.id = me.g
  join enrollments e on e.class_id = p_class
                    and (case when p_kind = 'TT' then e.tt_group_id else e.ck_group_id end) = me.g
  join students st on st.id = e.student_id
  order by st.student_code
$$;

-- SV xác nhận điểm (confirmed) hoặc khiếu nại (disputed, bắt buộc ghi lý do).
-- Lưu ảnh chụp GK/CK lúc gửi để giảng viên đối chiếu. Gửi lại = ghi đè, tăng số lần gửi.
create or replace function confirm_my_grades(p_class uuid, p_status text, p_comment text default null)
returns text
language plpgsql security definer set search_path = public as $$
declare v_portal jsonb; v_me uuid; v_gk numeric; v_ck numeric;
begin
  if p_status not in ('confirmed', 'disputed') then raise exception 'Trạng thái không hợp lệ'; end if;
  select portal into v_portal from classes where id = p_class;
  if not coalesce((v_portal->>'confirm')::boolean, false) or not coalesce((v_portal->>'show_grades')::boolean, false) then
    raise exception 'Lớp chưa mở xác nhận điểm';
  end if;
  select id into v_me from enrollments where class_id = p_class and student_id = my_student_id();
  if v_me is null then raise exception 'Bạn không có trong danh sách lớp này'; end if;
  if p_status = 'disputed' and coalesce(trim(p_comment), '') = '' then
    raise exception 'Hãy ghi rõ điểm nào chưa đúng và lý do';
  end if;
  select gk, ck into v_gk, v_ck from v_grades_all where enrollment_id = v_me;

  insert into grade_confirmations (enrollment_id, status, gk_snapshot, ck_snapshot, student_comment, submitted_at, submit_count)
  values (v_me, p_status, v_gk, v_ck, nullif(trim(p_comment), ''), now(), 1)
  on conflict (enrollment_id) do update
    set status = excluded.status, gk_snapshot = excluded.gk_snapshot, ck_snapshot = excluded.ck_snapshot,
        student_comment = excluded.student_comment, submitted_at = excluded.submitted_at,
        submit_count = grade_confirmations.submit_count + 1;
  return p_status;
end $$;

revoke execute on function link_my_student(), my_classes(), my_group_members(uuid, group_kind),
  confirm_my_grades(uuid, text, text) from public, anon;
grant execute on function link_my_student(), my_classes(), my_group_members(uuid, group_kind),
  confirm_my_grades(uuid, text, text) to authenticated;

-- Chỉ mục cho tab Điểm danh / Đơn từ của giảng viên
create index if not exists attendance_session on attendance (session_id);
create index if not exists requests_class_created on requests (class_id, created_at desc);

commit;

-- >>>>> 0009_student_login.sql
-- =====================================================================
-- Sổ lớp mini-LMS · 0009_student_login.sql
-- Sinh viên đăng nhập bằng MSSV + mật khẩu, KHÔNG dùng email (thầy chốt 08/12/2026).
--   activate_student(mssv, họ tên, mật khẩu)  Kích hoạt lần đầu: MSSV + họ tên phải khớp
--       danh sách lớp. Tạo tài khoản đăng nhập nội bộ <mssv>@sv.solop.invalid (địa chỉ
--       không có thật, không gửi thư nào), đã xác nhận sẵn.
--   reset_student_login(enrollment)            Giảng viên xoá tài khoản đăng nhập của một
--       SV trong lớp mình (quên mật khẩu / bị người khác kích hoạt nhầm). Bài nộp, điểm,
--       điểm danh gắn với danh sách lớp nên không mất. SV kích hoạt lại.
--   class_portal_accounts(class)               SV nào trong lớp đã kích hoạt.
-- Chạy sau 0008. Bọc trong giao dịch.
-- =====================================================================
begin;

create or replace function norm_name(t text) returns text
language sql immutable as $$
  select lower(regexp_replace(trim(normalize(coalesce(t, ''), NFC)), '\s+', ' ', 'g'))
$$;

create or replace function student_login_email(p_code text) returns text
language sql immutable as $$
  select lower(p_code) || '@sv.solop.invalid'
$$;

create or replace function activate_student(p_mssv text, p_name text, p_password text) returns text
language plpgsql security definer set search_path = public, extensions as $$
declare v_code text := upper(regexp_replace(coalesce(p_mssv, ''), '\s', '', 'g'));
        v_student record; v_email text; v_uid uuid := gen_random_uuid();
begin
  if length(coalesce(p_password, '')) < 6 then raise exception 'Mật khẩu cần ít nhất 6 ký tự'; end if;
  if not exists (select 1 from profiles where role = 'admin') then raise exception 'Hệ thống chưa sẵn sàng'; end if;

  select st.id, st.student_code, st.full_name into v_student
  from students st
  where st.student_code = v_code and norm_name(st.full_name) = norm_name(p_name)
    and exists (select 1 from enrollments e where e.student_id = st.id);
  if v_student.id is null then
    raise exception 'MSSV hoặc họ tên không khớp danh sách lớp. Gõ đúng họ tên có dấu như trong danh sách.';
  end if;

  v_email := student_login_email(v_code);
  if exists (select 1 from profiles where student_code = v_code) or exists (select 1 from auth.users where email = v_email) then
    raise exception 'MSSV này đã kích hoạt. Hãy đăng nhập; quên mật khẩu thì nhờ giảng viên bấm “Đặt lại”.';
  end if;

  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
                          raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
                          confirmation_token, recovery_token, email_change_token_new, email_change)
  values ('00000000-0000-0000-0000-000000000000', v_uid, 'authenticated', 'authenticated', v_email,
          crypt(p_password, gen_salt('bf')), now(),
          '{"provider":"email","providers":["email"]}', jsonb_build_object('full_name', v_student.full_name),
          now(), now(), '', '', '', '');
  insert into auth.identities (id, user_id, provider_id, provider, identity_data, created_at, updated_at, last_sign_in_at)
  values (gen_random_uuid(), v_uid, v_uid::text, 'email',
          jsonb_build_object('sub', v_uid::text, 'email', v_email, 'email_verified', true), now(), now(), now());

  -- handle_new_user đã tạo hồ sơ student; gắn MSSV
  update profiles set student_code = v_code, full_name = v_student.full_name where id = v_uid and role = 'student';
  return v_email;
end $$;

create or replace function reset_student_login(p_enrollment uuid) returns int
language plpgsql security definer set search_path = public as $$
declare v_class uuid; v_code text; v_n int;
begin
  select e.class_id, st.student_code into v_class, v_code
  from enrollments e join students st on st.id = e.student_id where e.id = p_enrollment;
  if v_class is null or not owns_class(v_class) then raise exception 'Không có quyền với sinh viên này'; end if;
  delete from auth.users u using profiles p
  where p.id = u.id and p.role = 'student' and p.student_code = v_code;
  get diagnostics v_n = row_count;
  return v_n;
end $$;

create or replace function class_portal_accounts(p_class uuid)
returns table (enrollment_id uuid, activated boolean)
language plpgsql stable security definer set search_path = public as $$
begin
  if not owns_class(p_class) then raise exception 'Không có quyền với lớp này'; end if;
  return query
  select e.id, exists (select 1 from profiles p where p.student_code = st.student_code and p.role = 'student')
  from enrollments e join students st on st.id = e.student_id where e.class_id = p_class;
end $$;

revoke execute on function activate_student(text, text, text), reset_student_login(uuid), class_portal_accounts(uuid) from public;
grant execute on function activate_student(text, text, text) to anon, authenticated;
grant execute on function reset_student_login(uuid), class_portal_accounts(uuid) to authenticated;
revoke execute on function reset_student_login(uuid), class_portal_accounts(uuid) from anon;

commit;

-- >>>>> 0010_department.sql
-- =====================================================================
-- Sổ lớp mini-LMS · 0010_department.sql
-- Không gian BỘ MÔN dùng chung giữa các giảng viên (thầy yêu cầu 09/12/2026):
--   departments / department_members   Bộ môn và thành viên (trưởng bộ môn = 'head').
--       Quản trị (admin) tạo bộ môn và là trưởng bộ môn đầu tiên; trưởng bộ môn
--       thêm / bớt thành viên trong số giảng viên đã có tài khoản.
--   task_categories                     Danh mục công việc có màu (trưởng bộ môn / quản trị quản lý;
--       5 danh mục mặc định khi tạo bộ môn).
--   dept_tasks (+ người phụ trách, bình luận, tài liệu đính kèm)   Công việc bộ môn:
--       Chưa làm → Đang thực hiện → Chờ duyệt → Hoàn thành; ưu tiên (Bình thường / Cao /
--       Khẩn cấp), hạn chót ngày + giờ, checklist. Hạn chót của việc mình phụ trách hiện
--       trên Thời khoá biểu.
--   dept_events                         Lịch làm việc: họp, sự kiện, hạn nộp.
--   dept_folders / dept_documents       Kho tài liệu: file (Storage bucket "department",
--       đường dẫn <department_id>/<uuid>_<tên file>) hoặc đường link (Drive, web…).
--       Tài liệu có task_id là file / link đính kèm của một công việc.
-- Ranh giới dữ liệu: chỉ THÀNH VIÊN bộ môn đọc/ghi (is_dept_member). Giảng viên bị khoá
-- (is_teacher() = false) mất quyền. Dữ liệu sinh viên KHÔNG nằm ở đây.
-- Chạy sau 0009. Bọc trong giao dịch.
-- =====================================================================
begin;

-- ===== 1. BỘ MÔN & THÀNH VIÊN =====
create table departments (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) > 0),
  school text,
  description text,
  created_by uuid references profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

create table department_members (
  department_id uuid not null references departments on delete cascade,
  user_id uuid not null references profiles(id) on delete cascade,
  role text not null default 'member' check (role in ('head', 'member')),
  title text,                                         -- chức danh: Phó trưởng BM, Thư ký…
  joined_at timestamptz not null default now(),
  primary key (department_id, user_id)
);
create index department_members_user on department_members (user_id);

create or replace function is_dept_member(p_dept uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select is_teacher() and exists (select 1 from department_members m where m.department_id = p_dept and m.user_id = auth.uid())
$$;

create or replace function is_dept_head(p_dept uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select is_teacher() and exists (select 1 from department_members m
                                  where m.department_id = p_dept and m.user_id = auth.uid() and m.role = 'head')
$$;

-- Người quản lý thành viên: trưởng bộ môn hoặc quản trị hệ thống
create or replace function can_manage_dept(p_dept uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select is_dept_head(p_dept) or is_admin()
$$;

alter table departments enable row level security;
alter table department_members enable row level security;
create policy departments_read on departments for select using (is_dept_member(id) or is_admin());
create policy departments_head_update on departments for update using (can_manage_dept(id)) with check (can_manage_dept(id));
create policy department_members_read on department_members for select using (is_dept_member(department_id) or is_admin());

create or replace function create_department(p_name text, p_school text default null, p_description text default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  if not is_admin() then raise exception 'Chỉ quản trị viên tạo được bộ môn'; end if;
  insert into departments (name, school, description, created_by)
  values (trim(p_name), nullif(trim(p_school), ''), nullif(trim(p_description), ''), auth.uid()) returning id into v_id;
  insert into department_members (department_id, user_id, role, title) values (v_id, auth.uid(), 'head', 'Trưởng bộ môn');
  insert into task_categories (department_id, name, color, sort_order) values
    (v_id, 'Giảng dạy & Khảo thí', 'cyan', 1), (v_id, 'Hành chính Bộ môn', 'amber', 2),
    (v_id, 'Nghiên cứu Khoa học', 'violet', 3), (v_id, 'Hướng dẫn Sinh viên', 'emerald', 4),
    (v_id, 'Sự kiện & Đối ngoại', 'fuchsia', 5);
  return v_id;
end $$;

create or replace function my_departments()
returns table (id uuid, name text, school text, description text, my_role text, my_title text, members int)
language sql stable security definer set search_path = public as $$
  select d.id, d.name, d.school, d.description, m.role, m.title,
         (select count(*)::int from department_members x where x.department_id = d.id)
  from departments d
  left join department_members m on m.department_id = d.id and m.user_id = auth.uid()
  where is_teacher() and (m.user_id is not null or is_admin())
  order by m.user_id is null, d.created_at
$$;

create or replace function dept_members(p_dept uuid)
returns table (user_id uuid, full_name text, email text, role text, title text, joined_at timestamptz, active boolean)
language plpgsql stable security definer set search_path = public as $$
begin
  if not (is_dept_member(p_dept) or is_admin()) then raise exception 'Không phải thành viên bộ môn này'; end if;
  return query
  select m.user_id, p.full_name, p.email, m.role, m.title, m.joined_at, p.role in ('admin', 'lecturer')
  from department_members m join profiles p on p.id = m.user_id
  where m.department_id = p_dept
  order by m.role = 'head' desc, p.full_name nulls last, p.email;
end $$;

-- Giảng viên có thể thêm vào bộ môn (chưa là thành viên)
create or replace function dept_candidates(p_dept uuid)
returns table (user_id uuid, full_name text, email text)
language plpgsql stable security definer set search_path = public as $$
begin
  if not can_manage_dept(p_dept) then raise exception 'Chỉ trưởng bộ môn hoặc quản trị'; end if;
  return query
  select p.id, p.full_name, p.email from profiles p
  where p.role in ('admin', 'lecturer')
    and not exists (select 1 from department_members m where m.department_id = p_dept and m.user_id = p.id)
  order by p.full_name nulls last, p.email;
end $$;

create or replace function dept_set_member(p_dept uuid, p_user uuid, p_role text default 'member', p_title text default null) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not can_manage_dept(p_dept) then raise exception 'Chỉ trưởng bộ môn hoặc quản trị'; end if;
  if p_role not in ('head', 'member') then raise exception 'Vai trò không hợp lệ'; end if;
  if not exists (select 1 from profiles where id = p_user and role in ('admin', 'lecturer')) then
    raise exception 'Chỉ thêm được giảng viên đã có tài khoản';
  end if;
  if p_role = 'member' and exists (select 1 from department_members where department_id = p_dept and user_id = p_user and role = 'head')
     and (select count(*) from department_members where department_id = p_dept and role = 'head') = 1 then
    raise exception 'Bộ môn cần ít nhất một trưởng bộ môn';
  end if;
  insert into department_members (department_id, user_id, role, title)
  values (p_dept, p_user, p_role, nullif(trim(p_title), ''))
  on conflict (department_id, user_id) do update set role = excluded.role, title = excluded.title;
end $$;

create or replace function dept_remove_member(p_dept uuid, p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not (can_manage_dept(p_dept) or (p_user = auth.uid() and is_dept_member(p_dept))) then
    raise exception 'Chỉ trưởng bộ môn hoặc quản trị';
  end if;
  if exists (select 1 from department_members where department_id = p_dept and user_id = p_user and role = 'head')
     and (select count(*) from department_members where department_id = p_dept and role = 'head') = 1 then
    raise exception 'Bộ môn cần ít nhất một trưởng bộ môn. Hãy chọn trưởng bộ môn khác trước.';
  end if;
  delete from department_members where department_id = p_dept and user_id = p_user;
  delete from dept_task_assignees a using dept_tasks t
  where a.task_id = t.id and t.department_id = p_dept and a.user_id = p_user;
end $$;

-- ===== 2. CÔNG VIỆC BỘ MÔN =====
create table task_categories (
  id uuid primary key default gen_random_uuid(),
  department_id uuid not null references departments on delete cascade,
  name text not null check (length(trim(name)) > 0),
  color text not null default 'cyan'
    check (color in ('cyan', 'violet', 'emerald', 'amber', 'rose', 'fuchsia', 'sky', 'lime')),
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  unique (department_id, name)
);

alter table task_categories enable row level security;
create policy task_categories_read on task_categories for select using (is_dept_member(department_id));
create policy task_categories_manage on task_categories for all
  using (can_manage_dept(department_id)) with check (can_manage_dept(department_id));

create table dept_tasks (
  id uuid primary key default gen_random_uuid(),
  department_id uuid not null references departments on delete cascade,
  title text not null check (length(trim(title)) > 0),
  description text,
  status text not null default 'todo' check (status in ('todo', 'doing', 'review', 'done')),
  priority text not null default 'normal' check (priority in ('normal', 'high', 'urgent')),
  category_id uuid references task_categories on delete set null,
  due_at timestamptz,                                  -- hạn chót (ngày + giờ)
  checklist jsonb not null default '[]',              -- [{id, text, done}]
  created_by uuid references profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  completed_at timestamptz,
  check (jsonb_typeof(checklist) = 'array')
);
create index dept_tasks_dept_status on dept_tasks (department_id, status);
create index dept_tasks_dept_due on dept_tasks (department_id, due_at);

create table dept_task_assignees (
  task_id uuid not null references dept_tasks on delete cascade,
  user_id uuid not null references profiles(id) on delete cascade,
  primary key (task_id, user_id)
);
create index dept_task_assignees_user on dept_task_assignees (user_id);

create table dept_task_comments (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references dept_tasks on delete cascade,
  user_id uuid references profiles(id) on delete set null default auth.uid(),
  body text not null check (length(trim(body)) > 0),
  created_at timestamptz not null default now()
);
create index dept_task_comments_task on dept_task_comments (task_id, created_at);

create or replace function dept_of_task(p_task uuid) returns uuid
language sql stable security definer set search_path = public as $$
  select department_id from dept_tasks where id = p_task
$$;

create or replace function dept_tasks_touch() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  if new.status = 'done' and (tg_op = 'INSERT' or old.status <> 'done') then new.completed_at := now(); end if;
  if new.status <> 'done' then new.completed_at := null; end if;
  if tg_op = 'UPDATE' then new.department_id := old.department_id; new.created_by := old.created_by; end if;
  if new.category_id is not null and not exists (select 1 from task_categories c where c.id = new.category_id and c.department_id = new.department_id) then
    raise exception 'Danh mục không thuộc bộ môn này';
  end if;
  return new;
end $$;
create trigger dept_tasks_touch before insert or update on dept_tasks for each row execute function dept_tasks_touch();

alter table dept_tasks enable row level security;
alter table dept_task_assignees enable row level security;
alter table dept_task_comments enable row level security;

create policy dept_tasks_read on dept_tasks for select using (is_dept_member(department_id));
create policy dept_tasks_insert on dept_tasks for insert with check (is_dept_member(department_id) and created_by = auth.uid());
create policy dept_tasks_update on dept_tasks for update using (is_dept_member(department_id)) with check (is_dept_member(department_id));
create policy dept_tasks_delete on dept_tasks for delete using (is_dept_member(department_id) and (created_by = auth.uid() or is_dept_head(department_id)));

-- Người phụ trách phải là thành viên của cùng bộ môn
create policy dept_task_assignees_read on dept_task_assignees for select using (is_dept_member(dept_of_task(task_id)));
create policy dept_task_assignees_write on dept_task_assignees for insert
  with check (is_dept_member(dept_of_task(task_id))
              and exists (select 1 from department_members m where m.department_id = dept_of_task(task_id) and m.user_id = dept_task_assignees.user_id));
create policy dept_task_assignees_delete on dept_task_assignees for delete using (is_dept_member(dept_of_task(task_id)));

create policy dept_task_comments_read on dept_task_comments for select using (is_dept_member(dept_of_task(task_id)));
create policy dept_task_comments_insert on dept_task_comments for insert
  with check (is_dept_member(dept_of_task(task_id)) and user_id = auth.uid());
create policy dept_task_comments_delete on dept_task_comments for delete
  using (is_dept_member(dept_of_task(task_id)) and (user_id = auth.uid() or is_dept_head(dept_of_task(task_id))));

-- Hạn chót công việc bộ môn mà tôi phụ trách (để hiện trên Thời khoá biểu)
create or replace function my_task_deadlines(p_from date, p_to date)
returns table (task_id uuid, department_id uuid, department text, title text, due_at timestamptz, status text, priority text)
language sql stable security definer set search_path = public as $$
  select t.id, t.department_id, d.name, t.title, t.due_at, t.status, t.priority
  from dept_tasks t join dept_task_assignees a on a.task_id = t.id and a.user_id = auth.uid()
  join departments d on d.id = t.department_id
  where is_dept_member(t.department_id) and t.due_at is not null
    and (t.due_at at time zone 'Asia/Ho_Chi_Minh')::date between p_from and p_to
  order by t.due_at
$$;

-- ===== 3. LỊCH LÀM VIỆC =====
create table dept_events (
  id uuid primary key default gen_random_uuid(),
  department_id uuid not null references departments on delete cascade,
  title text not null check (length(trim(title)) > 0),
  kind text not null default 'meeting' check (kind in ('meeting', 'event', 'deadline', 'other')),
  starts_at timestamptz not null,
  ends_at timestamptz,
  all_day boolean not null default false,
  location text,                                       -- phòng / link họp trực tuyến
  description text,
  participants uuid[],                                 -- null = cả bộ môn
  created_by uuid references profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  check (ends_at is null or ends_at >= starts_at)
);
create index dept_events_dept_start on dept_events (department_id, starts_at);

create or replace function dept_events_keep() returns trigger
language plpgsql as $$
begin
  new.department_id := old.department_id; new.created_by := old.created_by;
  return new;
end $$;
create trigger dept_events_keep before update on dept_events for each row execute function dept_events_keep();

alter table dept_events enable row level security;
create policy dept_events_read on dept_events for select using (is_dept_member(department_id));
create policy dept_events_insert on dept_events for insert with check (is_dept_member(department_id) and created_by = auth.uid());
create policy dept_events_update on dept_events for update
  using (is_dept_member(department_id) and (created_by = auth.uid() or is_dept_head(department_id)))
  with check (is_dept_member(department_id));
create policy dept_events_delete on dept_events for delete
  using (is_dept_member(department_id) and (created_by = auth.uid() or is_dept_head(department_id)));

-- ===== 4. KHO TÀI LIỆU =====
create table dept_folders (
  id uuid primary key default gen_random_uuid(),
  department_id uuid not null references departments on delete cascade,
  parent_id uuid references dept_folders on delete restrict,
  name text not null check (length(trim(name)) > 0),
  created_by uuid references profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);
create index dept_folders_dept on dept_folders (department_id, parent_id);

create table dept_documents (
  id uuid primary key default gen_random_uuid(),
  department_id uuid not null references departments on delete cascade,
  folder_id uuid references dept_folders on delete restrict,   -- thư mục còn tài liệu thì không xoá được
  task_id uuid references dept_tasks on delete cascade,        -- đính kèm của một công việc (app xoá file trước)
  kind text not null check (kind in ('file', 'link')),
  title text not null check (length(trim(title)) > 0),
  description text,
  url text,
  storage_path text unique,
  size_bytes bigint,
  mime text,
  created_by uuid references profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((kind = 'file' and storage_path is not null and url is null)
      or (kind = 'link' and storage_path is null and url ~* '^https?://'))
);
create index dept_documents_dept_folder on dept_documents (department_id, folder_id);
create index dept_documents_task on dept_documents (task_id) where task_id is not null;

create or replace function dept_folder_check() returns trigger
language plpgsql as $$
declare v_dept uuid;
begin
  if tg_table_name = 'dept_folders' then
    if tg_op = 'UPDATE' then new.department_id := old.department_id; new.created_by := old.created_by; end if;
    if new.parent_id is not null then
      select department_id into v_dept from dept_folders where id = new.parent_id;
      if v_dept is distinct from new.department_id or new.parent_id = new.id then raise exception 'Thư mục cha không hợp lệ'; end if;
    end if;
  else
    if tg_op = 'UPDATE' then
      new.department_id := old.department_id; new.created_by := old.created_by;
      new.kind := old.kind; new.storage_path := old.storage_path; new.updated_at := now();
    end if;
    if new.task_id is not null and not exists (select 1 from dept_tasks t where t.id = new.task_id and t.department_id = new.department_id) then
      raise exception 'Công việc không thuộc bộ môn này';
    end if;
    if new.folder_id is not null then
      select department_id into v_dept from dept_folders where id = new.folder_id;
      if v_dept is distinct from new.department_id then raise exception 'Thư mục không thuộc bộ môn này'; end if;
    end if;
    if new.kind = 'file' and split_part(new.storage_path, '/', 1) <> new.department_id::text then
      raise exception 'Đường dẫn file không thuộc bộ môn này';
    end if;
  end if;
  return new;
end $$;
create trigger dept_folders_check before insert or update on dept_folders for each row execute function dept_folder_check();
create trigger dept_documents_check before insert or update on dept_documents for each row execute function dept_folder_check();

alter table dept_folders enable row level security;
alter table dept_documents enable row level security;
create policy dept_folders_read on dept_folders for select using (is_dept_member(department_id));
create policy dept_folders_insert on dept_folders for insert with check (is_dept_member(department_id) and created_by = auth.uid());
create policy dept_folders_update on dept_folders for update
  using (is_dept_member(department_id) and (created_by = auth.uid() or is_dept_head(department_id)))
  with check (is_dept_member(department_id));
create policy dept_folders_delete on dept_folders for delete
  using (is_dept_member(department_id) and (created_by = auth.uid() or is_dept_head(department_id)));

create policy dept_documents_read on dept_documents for select using (is_dept_member(department_id));
create policy dept_documents_insert on dept_documents for insert with check (is_dept_member(department_id) and created_by = auth.uid());
create policy dept_documents_update on dept_documents for update
  using (is_dept_member(department_id) and (created_by = auth.uid() or is_dept_head(department_id)))
  with check (is_dept_member(department_id));
create policy dept_documents_delete on dept_documents for delete
  using (is_dept_member(department_id) and (created_by = auth.uid() or is_dept_head(department_id)));

-- Storage: bucket riêng tư "department", 50 MB/file (trần gói Free).
insert into storage.buckets (id, name, public, file_size_limit)
values ('department', 'department', false, 52428800)
on conflict (id) do nothing;

create or replace function storage_dept_of(p_name text) returns uuid
language plpgsql immutable as $$
declare parts text[] := string_to_array(p_name, '/');
begin
  if array_length(parts, 1) <> 2 then return null; end if;
  return parts[1]::uuid;
exception when invalid_text_representation then return null;
end $$;

-- Xoá file: người đã tải lên (theo dòng tài liệu) hoặc trưởng bộ môn; file mồ côi
-- (đã xoá dòng tài liệu, hoặc tải lên lỗi giữa chừng) thì thành viên nào cũng dọn được.
create or replace function storage_dept_can_delete(p_name text) returns boolean
language sql stable security definer set search_path = public as $$
  select is_dept_member(storage_dept_of(p_name)) and (
    is_dept_head(storage_dept_of(p_name))
    or not exists (select 1 from dept_documents d where d.storage_path = p_name and d.created_by is distinct from auth.uid()))
$$;

create policy department_files_read on storage.objects for select to authenticated
  using (bucket_id = 'department' and is_dept_member(storage_dept_of(name)));
create policy department_files_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'department' and is_dept_member(storage_dept_of(name)));
create policy department_files_delete on storage.objects for delete to authenticated
  using (bucket_id = 'department' and storage_dept_can_delete(name));

-- Dung lượng kho tài liệu bộ môn (MB) cho trang Quản trị
create or replace function admin_department_storage()
returns table (department_id uuid, name text, files int, storage_mb numeric)
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'Chỉ quản trị viên'; end if;
  return query
  select d.id, d.name, count(x.id)::int, round(coalesce(sum(x.size_bytes), 0)::numeric / 1048576, 1)
  from departments d left join dept_documents x on x.department_id = d.id and x.kind = 'file'
  group by d.id, d.name order by d.created_at;
end $$;

-- ===== 5. QUYỀN =====
grant select, update on departments to authenticated;
grant select on department_members to authenticated;
grant select, insert, update, delete on task_categories, dept_tasks, dept_task_assignees, dept_task_comments,
  dept_events, dept_folders, dept_documents to authenticated;

revoke execute on function create_department(text, text, text), my_departments(), dept_members(uuid), dept_candidates(uuid),
  dept_set_member(uuid, uuid, text, text), dept_remove_member(uuid, uuid), admin_department_storage(),
  my_task_deadlines(date, date) from public, anon;
grant execute on function create_department(text, text, text), my_departments(), dept_members(uuid), dept_candidates(uuid),
  dept_set_member(uuid, uuid, text, text), dept_remove_member(uuid, uuid), admin_department_storage(),
  my_task_deadlines(date, date) to authenticated;
grant execute on function is_dept_member(uuid), is_dept_head(uuid), can_manage_dept(uuid), dept_of_task(uuid),
  storage_dept_of(text), storage_dept_can_delete(text) to authenticated;

commit;

-- >>>>> 0011_calendar_notifications.sql
-- =====================================================================
-- Sổ lớp mini-LMS · 0011_calendar_notifications.sql
-- Bước 6 (thầy yêu cầu 09/12/2026):
--   calendar_feeds / calendar_events   Lịch Outlook (hoặc Google…) qua đường link .ics đã "Xuất bản".
--       Máy chủ app (/api/calendar/sync-ics) tải link, đọc bằng node-ical, mở rộng lịch lặp
--       rồi gọi sync_calendar_feed() BẰNG PHIÊN ĐĂNG NHẬP của giảng viên → chỉ ghi được
--       vào lịch của chính mình. Không cần khoá bí mật.
--   notifications                       Trung tâm thông báo (chuông). Tạo bởi:
--       · trigger: được giao việc, bình luận mới, việc chuyển "Chờ duyệt"/"Hoàn thành",
--         lịch họp bộ môn mới;
--       · refresh_my_reminders(): giảng viên mở app thì tự tạo nhắc "trong 24 giờ tới"
--         (hạn công việc, họp bộ môn, họp Outlook, buổi dạy, hạn bài tập).
--       Không gửi email. Thông báo đẩy khi tắt app (Web Push) cần khoá bí mật → chờ thầy duyệt.
-- Chỉ chủ sở hữu đọc được lịch / thông báo của mình. Giảng viên bị khoá mất quyền.
-- Chạy sau 0010. Bọc trong giao dịch.
-- =====================================================================
begin;

-- ===== 1. LỊCH NGOÀI (.ics) =====
create table calendar_feeds (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references profiles(id) on delete cascade,
  name text not null default 'Lịch Outlook' check (length(trim(name)) > 0),
  url text not null check (url ~* '^(https|webcal)://[^[:space:]]+$' and length(url) <= 2000),
  color text not null default 'sky' check (color in ('cyan', 'violet', 'emerald', 'amber', 'rose', 'fuchsia', 'sky', 'lime')),
  last_synced_at timestamptz,
  last_error text,
  event_count int not null default 0,
  created_at timestamptz not null default now(),
  unique (user_id, url)
);

create or replace function calendar_feeds_guard() returns trigger
language plpgsql as $$
begin
  if tg_op = 'INSERT' then
    if (select count(*) from calendar_feeds f where f.user_id = new.user_id) >= 5 then
      raise exception 'Tối đa 5 lịch kết nối cho mỗi giảng viên';
    end if;
  else
    new.user_id := old.user_id;
    if new.url is distinct from old.url then
      new.last_synced_at := null; new.last_error := null;
    end if;
  end if;
  return new;
end $$;
create trigger calendar_feeds_guard before insert or update on calendar_feeds
  for each row execute function calendar_feeds_guard();

alter table calendar_feeds enable row level security;
create policy calendar_feeds_own on calendar_feeds for all
  using (user_id = auth.uid() and is_teacher()) with check (user_id = auth.uid() and is_teacher());

create table calendar_events (
  id uuid primary key default gen_random_uuid(),
  feed_id uuid not null references calendar_feeds on delete cascade,
  user_id uuid not null references profiles(id) on delete cascade,
  uid text not null,
  title text not null,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  all_day boolean not null default false,
  location text,
  description text,
  unique (feed_id, uid, starts_at),
  check (ends_at >= starts_at)
);
create index calendar_events_user_start on calendar_events (user_id, starts_at);

alter table calendar_events enable row level security;
create policy calendar_events_own on calendar_events for select using (user_id = auth.uid() and is_teacher());

-- Thay toàn bộ sự kiện của 1 lịch (gọi từ /api/calendar/sync-ics bằng phiên của giảng viên).
-- p_events: [{uid, title, starts_at, ends_at, all_day, location, description}]
-- p_error khác null: chỉ ghi lỗi, giữ nguyên sự kiện cũ.
create or replace function sync_calendar_feed(p_feed uuid, p_events jsonb default '[]', p_error text default null)
returns int
language plpgsql security definer set search_path = public as $$
declare v_user uuid; n int;
begin
  select user_id into v_user from calendar_feeds where id = p_feed;
  if v_user is null or v_user <> auth.uid() or not is_teacher() then
    raise exception 'Không tìm thấy lịch này';
  end if;
  if p_error is not null then
    update calendar_feeds set last_error = left(p_error, 500) where id = p_feed;
    return null;
  end if;
  if jsonb_typeof(p_events) <> 'array' or jsonb_array_length(p_events) > 3000 then
    raise exception 'Lịch quá lớn (tối đa 3000 sự kiện trong khoảng đồng bộ)';
  end if;
  delete from calendar_events where feed_id = p_feed;
  insert into calendar_events (feed_id, user_id, uid, title, starts_at, ends_at, all_day, location, description)
  select distinct on (left(e.uid, 500), e.starts_at) p_feed, v_user, left(e.uid, 500),
         left(coalesce(nullif(trim(e.title), ''), '(Không tiêu đề)'), 300), e.starts_at,
         greatest(coalesce(e.ends_at, e.starts_at), e.starts_at), coalesce(e.all_day, false),
         left(nullif(trim(e.location), ''), 300), left(nullif(trim(e.description), ''), 2000)
  from jsonb_to_recordset(p_events) as e(uid text, title text, starts_at timestamptz, ends_at timestamptz,
                                         all_day boolean, location text, description text)
  where e.uid is not null and e.starts_at is not null;
  get diagnostics n = row_count;
  update calendar_feeds set last_synced_at = now(), last_error = null, event_count = n where id = p_feed;
  return n;
end $$;

-- ===== 2. THÔNG BÁO =====
create table notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles(id) on delete cascade,
  -- task: giao việc / bình luận / đổi trạng thái · task_due: hạn công việc
  -- event: họp bộ môn · outlook: họp Outlook · teaching: buổi dạy · deadline: hạn bài tập
  kind text not null check (kind in ('task', 'task_due', 'event', 'outlook', 'teaching', 'deadline')),
  title text not null,
  body text,
  link text,
  ref_id text,                                   -- khoá chống trùng (null = không chống trùng)
  actor_id uuid references profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  read_at timestamptz
);
create unique index notifications_dedupe on notifications (user_id, kind, ref_id) where ref_id is not null;
create index notifications_user_time on notifications (user_id, created_at desc);

alter table notifications enable row level security;
create policy notifications_read on notifications for select using (user_id = auth.uid());
create policy notifications_mark on notifications for update using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy notifications_delete on notifications for delete using (user_id = auth.uid());

-- Ghi 1 thông báo (nội bộ; không cấp quyền gọi trực tiếp).
create or replace function notify_user(p_user uuid, p_kind text, p_title text, p_body text, p_link text, p_ref text)
returns void
language sql security definer set search_path = public as $$
  insert into notifications (user_id, kind, title, body, link, ref_id, actor_id)
  select p_user, p_kind, left(p_title, 300), left(p_body, 500), p_link, p_ref, auth.uid()
  where p_user is not null and p_user is distinct from auth.uid()
  on conflict (user_id, kind, ref_id) where ref_id is not null do nothing
$$;

create or replace function vn_when(p_ts timestamptz) returns text
language sql immutable set search_path = public as $$
  select to_char(p_ts at time zone 'Asia/Ho_Chi_Minh', 'HH24:MI DD/MM')
$$;

-- Được giao việc
create or replace function notify_task_assigned() returns trigger
language plpgsql security definer set search_path = public as $$
declare t record;
begin
  select dt.id, dt.title, dt.due_at, d.name dept into t
  from dept_tasks dt join departments d on d.id = dt.department_id where dt.id = new.task_id;
  perform notify_user(new.user_id, 'task', 'Được giao việc: ' || t.title,
    t.dept || coalesce(' · hạn ' || vn_when(t.due_at), ''), '/bo-mon?task=' || t.id, 'assign:' || t.id);
  return null;
end $$;
create trigger notify_task_assigned after insert on dept_task_assignees
  for each row execute function notify_task_assigned();

-- Bình luận mới → người phụ trách + người tạo (trừ người viết)
create or replace function notify_task_comment() returns trigger
language plpgsql security definer set search_path = public as $$
declare t record; u uuid; who text;
begin
  select dt.id, dt.title, dt.created_by into t from dept_tasks dt where dt.id = new.task_id;
  select coalesce(nullif(trim(full_name), ''), 'Đồng nghiệp') into who from profiles where id = new.user_id;
  for u in select user_id from dept_task_assignees where task_id = t.id
           union select t.created_by loop
    perform notify_user(u, 'task', who || ' bình luận: ' || t.title, left(new.body, 200),
      '/bo-mon?task=' || t.id, 'comment:' || new.id);
  end loop;
  return null;
end $$;
create trigger notify_task_comment after insert on dept_task_comments
  for each row execute function notify_task_comment();

-- Chuyển "Chờ duyệt" → báo người tạo; "Hoàn thành" → báo người tạo + người phụ trách
create or replace function notify_task_status() returns trigger
language plpgsql security definer set search_path = public as $$
declare u uuid;
begin
  if new.status = 'review' then
    perform notify_user(new.created_by, 'task', 'Chờ duyệt: ' || new.title, 'Công việc đã chuyển sang Chờ duyệt',
      '/bo-mon?task=' || new.id, null);
  elsif new.status = 'done' then
    for u in select user_id from dept_task_assignees where task_id = new.id union select new.created_by loop
      perform notify_user(u, 'task', 'Hoàn thành: ' || new.title, 'Công việc đã được đánh dấu Hoàn thành',
        '/bo-mon?task=' || new.id, null);
    end loop;
  end if;
  return null;
end $$;
create trigger notify_task_status after update of status on dept_tasks
  for each row when (old.status is distinct from new.status) execute function notify_task_status();

-- Lịch họp / sự kiện bộ môn mới → thành phần tham dự (null = cả bộ môn)
create or replace function notify_dept_event() returns trigger
language plpgsql security definer set search_path = public as $$
declare u uuid; dept text;
begin
  select name into dept from departments where id = new.department_id;
  for u in select m.user_id from department_members m
           where m.department_id = new.department_id
             and (new.participants is null or m.user_id = any (new.participants)) loop
    perform notify_user(u, 'event', 'Lịch mới: ' || new.title,
      dept || ' · ' || case when new.all_day then 'cả ngày ' || to_char(new.starts_at at time zone 'Asia/Ho_Chi_Minh', 'DD/MM')
                            else vn_when(new.starts_at) end || coalesce(' · ' || new.location, ''),
      '/bo-mon?tab=lich', 'event:' || new.id);
  end loop;
  return null;
end $$;
create trigger notify_dept_event after insert on dept_events
  for each row execute function notify_dept_event();

-- Nhắc việc trong 24 giờ tới cho người đang đăng nhập (app gọi khi mở và mỗi vài phút).
-- Trả số thông báo chưa đọc.
create or replace function refresh_my_reminders() returns int
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); lim timestamptz := now() + interval '24 hours'; n int;
begin
  if me is null or not is_teacher() then return 0; end if;

  -- Hạn công việc tôi phụ trách
  insert into notifications (user_id, kind, title, body, link, ref_id)
  select me, 'task_due', 'Sắp đến hạn: ' || t.title, d.name || ' · hạn ' || vn_when(t.due_at),
         '/bo-mon?task=' || t.id, 'due:' || t.id || ':' || extract(epoch from t.due_at)::bigint
  from dept_tasks t join dept_task_assignees a on a.task_id = t.id and a.user_id = me
  join departments d on d.id = t.department_id
  where t.status <> 'done' and t.due_at > now() and t.due_at <= lim and is_dept_member(t.department_id)
  on conflict (user_id, kind, ref_id) where ref_id is not null do nothing;

  -- Họp / sự kiện bộ môn
  insert into notifications (user_id, kind, title, body, link, ref_id)
  select me, 'event', 'Sắp diễn ra: ' || e.title,
         d.name || ' · ' || case when e.all_day then 'cả ngày ' || to_char(e.starts_at at time zone 'Asia/Ho_Chi_Minh', 'DD/MM')
                                 else vn_when(e.starts_at) end || coalesce(' · ' || e.location, ''),
         '/bo-mon?tab=lich', 'remind:' || e.id || ':' || extract(epoch from e.starts_at)::bigint
  from dept_events e join departments d on d.id = e.department_id
  where e.starts_at > now() and e.starts_at <= lim and is_dept_member(e.department_id)
    and (e.participants is null or me = any (e.participants))
  on conflict (user_id, kind, ref_id) where ref_id is not null do nothing;

  -- Lịch Outlook
  insert into notifications (user_id, kind, title, body, link, ref_id)
  select me, 'outlook', 'Lịch Outlook: ' || c.title,
         case when c.all_day then 'Cả ngày ' || to_char(c.starts_at at time zone 'Asia/Ho_Chi_Minh', 'DD/MM')
              else vn_when(c.starts_at) end || coalesce(' · ' || c.location, ''),
         '/lich', 'cal:' || c.feed_id || ':' || md5(c.uid) || ':' || extract(epoch from c.starts_at)::bigint
  from calendar_events c
  where c.user_id = me and c.starts_at > now() and c.starts_at <= lim
  on conflict (user_id, kind, ref_id) where ref_id is not null do nothing;

  -- Buổi dạy (giờ bắt đầu theo lịch học cố định; không có giờ thì tính 07:00)
  insert into notifications (user_id, kind, title, body, link, ref_id)
  select me, 'teaching', 'Sắp dạy: ' || c.section_code || ' · Buổi ' || s.no,
         co.name || ' · ' || vn_when(x.at) || coalesce(' · phòng ' || coalesce(s.room, cs.room), ''),
         '/lop/' || c.id, 'teach:' || s.id || ':' || s.date
  from sessions s join classes c on c.id = s.class_id join semesters se on se.id = c.semester_id
  join courses co on co.id = c.course_id left join class_schedules cs on cs.id = s.schedule_id
  cross join lateral (select ((s.date + coalesce(cs.start_time, time '07:00')) at time zone 'Asia/Ho_Chi_Minh') at) x
  where se.teacher_id = me and s.date between current_date - 1 and current_date + 2
    and x.at > now() and x.at <= lim
  on conflict (user_id, kind, ref_id) where ref_id is not null do nothing;

  -- Hạn bài tập của lớp tôi dạy
  insert into notifications (user_id, kind, title, body, link, ref_id)
  select me, 'deadline', 'Hạn nộp bài: ' || a.title, c.section_code || ' · hạn ' || vn_when(a.due_at),
         '/lop/' || c.id, 'adue:' || a.id || ':' || extract(epoch from a.due_at)::bigint
  from assignments a join classes c on c.id = a.class_id join semesters se on se.id = c.semester_id
  where se.teacher_id = me and a.published and a.due_at > now() and a.due_at <= lim
  on conflict (user_id, kind, ref_id) where ref_id is not null do nothing;

  -- Dọn thông báo cũ hơn 60 ngày
  delete from notifications where user_id = me and created_at < now() - interval '60 days';

  select count(*)::int into n from notifications where user_id = me and read_at is null;
  return n;
end $$;

-- ===== 3. QUYỀN =====
grant select, insert, update, delete on calendar_feeds to authenticated;
grant select on calendar_events to authenticated;
grant select, delete on notifications to authenticated;
grant update (read_at) on notifications to authenticated;

revoke execute on function sync_calendar_feed(uuid, jsonb, text), refresh_my_reminders(),
  notify_user(uuid, text, text, text, text, text) from public, anon;
grant execute on function sync_calendar_feed(uuid, jsonb, text), refresh_my_reminders() to authenticated;
grant execute on function vn_when(timestamptz) to authenticated;

commit;

-- >>>>> 0012_dept_terms.sql
-- =====================================================================
-- Sổ lớp mini-LMS · 0012_dept_terms.sql
-- Bước 7 (thầy yêu cầu 09/12/2026): PHÂN CÔNG GIẢNG DẠY + TIẾN ĐỘ HỌC KỲ của bộ môn.
--   dept_terms        Học kỳ của bộ môn ("2026-2027 HK1"). Khác `semesters` (riêng từng giảng viên).
--   dept_offerings    Môn học mở trong học kỳ (mã môn để trống được; sau này nối với CTĐT).
--   dept_sections     Lớp học phần của môn + giảng viên dạy (1 môn nhiều lớp / nhiều GV;
--                     1 GV nhiều lớp). GV chưa có tài khoản: ghi tên ở lecturer_name.
--   dept_milestones   Đầu việc của học kỳ, theo phạm vi:
--                       term    = 1 việc cho cả bộ môn (Phân lớp, Phân công giảng viên…)
--                       course  = 1 việc cho mỗi môn (Nộp đề thi: đề, đáp án, biên bản, phiếu thẩm định)
--                       section = 1 việc cho mỗi lớp (Nộp điểm giữa kỳ, Chấm bài, Nộp điểm cuối kỳ…)
--   dept_sync_term_tasks(term)  Sinh / cập nhật công việc (dept_tasks) từ đầu việc × phân công,
--                     giao đúng người → hiện trên Kanban, Thời khoá biểu, chuông nhắc, bảng tiến độ.
-- Đọc: thành viên bộ môn. Sửa phân công / đầu việc: trưởng/phó bộ môn (role head) hoặc quản trị.
-- Chạy sau 0011. Bọc trong giao dịch.
-- =====================================================================
begin;

-- ===== 1. BẢNG =====
create table dept_terms (
  id uuid primary key default gen_random_uuid(),
  department_id uuid not null references departments on delete cascade,
  name text not null check (length(trim(name)) > 0),
  start_date date,
  end_date date,
  is_current boolean not null default false,
  created_by uuid references profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  unique (department_id, name),
  check (end_date is null or start_date is null or end_date >= start_date)
);

create table dept_offerings (
  id uuid primary key default gen_random_uuid(),
  term_id uuid not null references dept_terms on delete cascade,
  department_id uuid not null references departments on delete cascade,
  course_code text,                                   -- mã môn (tuỳ chọn; sau này lấy từ CTĐT)
  course_name text not null check (length(trim(course_name)) > 0),
  credits numeric(3, 1) check (credits > 0),
  coordinator_id uuid references profiles(id) on delete set null,  -- GV phụ trách môn (ra đề…); null = mọi GV dạy môn
  note text,
  created_at timestamptz not null default now()
);
create unique index dept_offerings_unique on dept_offerings (term_id, lower(coalesce(course_code, '')), lower(course_name));

create table dept_sections (
  id uuid primary key default gen_random_uuid(),
  offering_id uuid not null references dept_offerings on delete cascade,
  department_id uuid not null references departments on delete cascade,
  section_code text not null check (length(trim(section_code)) > 0),   -- mã lớp học phần
  lecturer_id uuid references profiles(id) on delete set null,
  lecturer_name text,                                  -- GV chưa có tài khoản / thỉnh giảng
  students int check (students >= 0),
  note text,
  created_at timestamptz not null default now(),
  unique (offering_id, section_code)
);
create index dept_sections_lecturer on dept_sections (lecturer_id);

create table dept_milestones (
  id uuid primary key default gen_random_uuid(),
  term_id uuid not null references dept_terms on delete cascade,
  department_id uuid not null references departments on delete cascade,
  title text not null check (length(trim(title)) > 0),
  scope text not null default 'section' check (scope in ('term', 'course', 'section')),
  checklist text[] not null default '{}',              -- các mục con, ví dụ {Đề thi, Đáp án, Biên bản, Phiếu thẩm định}
  due_at timestamptz,
  sort_order int not null default 0,
  created_at timestamptz not null default now()
);
create index dept_milestones_term on dept_milestones (term_id, sort_order);

-- Công việc sinh từ kế hoạch học kỳ (xoá lớp / môn / đầu việc / học kỳ thì xoá luôn việc tương ứng)
alter table dept_tasks
  add column term_id uuid references dept_terms on delete cascade,
  add column milestone_id uuid references dept_milestones on delete cascade,
  add column offering_id uuid references dept_offerings on delete cascade,
  add column section_id uuid references dept_sections on delete cascade;
create unique index dept_tasks_plan_unique on dept_tasks
  (milestone_id, coalesce(offering_id, '00000000-0000-0000-0000-000000000000'), coalesce(section_id, '00000000-0000-0000-0000-000000000000'))
  where milestone_id is not null;
create index dept_tasks_term on dept_tasks (term_id) where term_id is not null;

-- ===== 2. TRIGGER: department_id lấy theo cha, người được phân công phải là thành viên =====
create or replace function dept_terms_keep() returns trigger
language plpgsql as $$
begin
  if tg_op = 'UPDATE' then new.department_id := old.department_id; new.created_by := old.created_by; end if;
  if new.is_current then
    update dept_terms set is_current = false where department_id = new.department_id and id <> new.id and is_current;
  end if;
  return new;
end $$;
create trigger dept_terms_keep before insert or update on dept_terms for each row execute function dept_terms_keep();

create or replace function dept_plan_fill() returns trigger
language plpgsql as $$
declare v_dept uuid;
begin
  if tg_table_name = 'dept_sections' then
    select department_id into v_dept from dept_offerings where id = new.offering_id;
    new.section_code := trim(new.section_code);
    new.lecturer_name := nullif(trim(new.lecturer_name), '');
    if new.lecturer_id is not null and not exists (select 1 from department_members m where m.department_id = v_dept and m.user_id = new.lecturer_id) then
      raise exception 'Giảng viên này chưa là thành viên bộ môn';
    end if;
  else
    select department_id into v_dept from dept_terms where id = new.term_id;
    if tg_op = 'UPDATE' then
      if new.term_id <> old.term_id then raise exception 'Không chuyển sang học kỳ khác được'; end if;
    end if;
  end if;
  if tg_table_name = 'dept_offerings' then
    new.course_code := nullif(upper(trim(new.course_code)), '');
    new.course_name := trim(new.course_name);
    if new.coordinator_id is not null and not exists (select 1 from department_members m where m.department_id = v_dept and m.user_id = new.coordinator_id) then
      raise exception 'Giảng viên này chưa là thành viên bộ môn';
    end if;
  end if;
  if tg_table_name = 'dept_sections' and tg_op = 'UPDATE' then
    if new.offering_id <> old.offering_id then raise exception 'Không chuyển lớp sang môn khác được'; end if;
  end if;
  if v_dept is null then raise exception 'Không tìm thấy học kỳ / môn'; end if;
  new.department_id := v_dept;
  return new;
end $$;
create trigger dept_offerings_fill before insert or update on dept_offerings for each row execute function dept_plan_fill();
create trigger dept_sections_fill before insert or update on dept_sections for each row execute function dept_plan_fill();
create trigger dept_milestones_fill before insert or update on dept_milestones for each row execute function dept_plan_fill();

-- dept_tasks: thêm kiểm tra liên kết kế hoạch (cùng bộ môn) và khoá liên kết khi sửa
create or replace function dept_tasks_touch() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  if new.status = 'done' and (tg_op = 'INSERT' or old.status <> 'done') then new.completed_at := now(); end if;
  if new.status <> 'done' then new.completed_at := null; end if;
  if tg_op = 'UPDATE' then
    new.department_id := old.department_id; new.created_by := old.created_by;
    new.term_id := old.term_id; new.milestone_id := old.milestone_id;
    new.offering_id := old.offering_id; new.section_id := old.section_id;
  elsif new.term_id is not null or new.milestone_id is not null or new.offering_id is not null or new.section_id is not null then
    if (new.term_id is not null and not exists (select 1 from dept_terms x where x.id = new.term_id and x.department_id = new.department_id))
      or (new.milestone_id is not null and not exists (select 1 from dept_milestones x where x.id = new.milestone_id and x.department_id = new.department_id))
      or (new.offering_id is not null and not exists (select 1 from dept_offerings x where x.id = new.offering_id and x.department_id = new.department_id))
      or (new.section_id is not null and not exists (select 1 from dept_sections x where x.id = new.section_id and x.department_id = new.department_id)) then
      raise exception 'Liên kết học kỳ không thuộc bộ môn này';
    end if;
  end if;
  if new.category_id is not null and not exists (select 1 from task_categories c where c.id = new.category_id and c.department_id = new.department_id) then
    raise exception 'Danh mục không thuộc bộ môn này';
  end if;
  return new;
end $$;

-- ===== 3. RLS =====
alter table dept_terms enable row level security;
alter table dept_offerings enable row level security;
alter table dept_sections enable row level security;
alter table dept_milestones enable row level security;
create policy dept_terms_read on dept_terms for select using (is_dept_member(department_id) or can_manage_dept(department_id));
create policy dept_terms_manage on dept_terms for all using (can_manage_dept(department_id)) with check (can_manage_dept(department_id));
create policy dept_offerings_read on dept_offerings for select using (is_dept_member(department_id) or can_manage_dept(department_id));
create policy dept_offerings_manage on dept_offerings for all using (can_manage_dept(department_id)) with check (can_manage_dept(department_id));
create policy dept_sections_read on dept_sections for select using (is_dept_member(department_id) or can_manage_dept(department_id));
create policy dept_sections_manage on dept_sections for all using (can_manage_dept(department_id)) with check (can_manage_dept(department_id));
create policy dept_milestones_read on dept_milestones for select using (is_dept_member(department_id) or can_manage_dept(department_id));
create policy dept_milestones_manage on dept_milestones for all using (can_manage_dept(department_id)) with check (can_manage_dept(department_id));

-- ===== 4. HÀM =====
-- Tạo học kỳ (thành học kỳ hiện tại). p_copy_from: chép đầu việc (+ môn / lớp / giảng viên nếu p_copy_plan) từ học kỳ cũ;
-- không có thì tạo 6 đầu việc mặc định.
create or replace function dept_create_term(p_dept uuid, p_name text, p_start date default null, p_end date default null,
                                            p_copy_from uuid default null, p_copy_plan boolean default false)
returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid; o record; v_new uuid;
begin
  if not can_manage_dept(p_dept) then raise exception 'Chỉ trưởng / phó bộ môn hoặc quản trị tạo được học kỳ'; end if;
  insert into dept_terms (department_id, name, start_date, end_date, is_current)
  values (p_dept, trim(p_name), p_start, p_end, true) returning id into v_id;
  if p_copy_from is not null and exists (select 1 from dept_terms where id = p_copy_from and department_id = p_dept) then
    insert into dept_milestones (term_id, department_id, title, scope, checklist, sort_order)
    select v_id, p_dept, title, scope, checklist, sort_order from dept_milestones where term_id = p_copy_from;
    if p_copy_plan then
      for o in select * from dept_offerings where term_id = p_copy_from loop
        insert into dept_offerings (term_id, department_id, course_code, course_name, credits, coordinator_id, note)
        values (v_id, p_dept, o.course_code, o.course_name, o.credits, o.coordinator_id, o.note) returning id into v_new;
        insert into dept_sections (offering_id, department_id, section_code, lecturer_id, lecturer_name, students, note)
        select v_new, p_dept, s.section_code,
               case when exists (select 1 from department_members m where m.department_id = p_dept and m.user_id = s.lecturer_id) then s.lecturer_id end,
               s.lecturer_name, s.students, s.note
        from dept_sections s where s.offering_id = o.id;
      end loop;
    end if;
  else
    insert into dept_milestones (term_id, department_id, title, scope, checklist, sort_order) values
      (v_id, p_dept, 'Phân lớp', 'term', '{}', 10),
      (v_id, p_dept, 'Phân công giảng viên', 'term', '{}', 20),
      (v_id, p_dept, 'Nộp điểm giữa kỳ', 'section', '{}', 30),
      (v_id, p_dept, 'Nộp đề thi', 'course', '{"Đề thi","Đáp án","Biên bản","Phiếu thẩm định"}', 40),
      (v_id, p_dept, 'Chấm bài thi', 'section', '{}', 50),
      (v_id, p_dept, 'Nộp điểm cuối kỳ', 'section', '{}', 60);
  end if;
  return v_id;
end $$;

-- Sinh / cập nhật công việc của học kỳ. Việc đã có: cập nhật tên + hạn (nếu chưa Hoàn thành),
-- bổ sung người phụ trách; việc theo lớp thì đổi người phụ trách theo giảng viên mới của lớp.
-- Giữ nguyên trạng thái, checklist đã tick, bình luận.
create or replace function dept_sync_term_tasks(p_term uuid)
returns table (created int, updated int)
language plpgsql security definer set search_path = public as $$
declare
  t dept_terms; v_cat uuid; v_created int := 0; v_updated int := 0; n int;
begin
  select * into t from dept_terms where id = p_term;
  if t.id is null or not can_manage_dept(t.department_id) then raise exception 'Chỉ trưởng / phó bộ môn hoặc quản trị'; end if;
  select id into v_cat from task_categories where department_id = t.department_id and name = 'Giảng dạy & Khảo thí' limit 1;

  drop table if exists _plan;
  create temp table _plan on commit drop as
  select m.id milestone_id, null::uuid offering_id, null::uuid section_id, m.title || ' · ' || t.name title, m.due_at, m.checklist, m.sort_order,
         array(select user_id from department_members where department_id = t.department_id and role = 'head') who, 'term'::text scope
  from dept_milestones m where m.term_id = p_term and m.scope = 'term'
  union all
  select m.id, o.id, null, m.title || ' · ' || coalesce(o.course_code || ' ', '') || o.course_name, m.due_at, m.checklist, m.sort_order,
         case when o.coordinator_id is not null then array[o.coordinator_id]
              else array(select distinct s.lecturer_id from dept_sections s where s.offering_id = o.id and s.lecturer_id is not null) end,
         'course'
  from dept_milestones m join dept_offerings o on o.term_id = m.term_id where m.term_id = p_term and m.scope = 'course'
  union all
  select m.id, o.id, s.id, m.title || ' · ' || s.section_code || ' (' || o.course_name || ')', m.due_at, m.checklist, m.sort_order,
         case when s.lecturer_id is not null then array[s.lecturer_id] else '{}'::uuid[] end, 'section'
  from dept_milestones m join dept_offerings o on o.term_id = m.term_id join dept_sections s on s.offering_id = o.id
  where m.term_id = p_term and m.scope = 'section';

  -- việc đã có (chưa xong): cập nhật tên, hạn
  update dept_tasks d set title = p.title, due_at = p.due_at
  from _plan p
  where d.milestone_id = p.milestone_id and d.offering_id is not distinct from p.offering_id and d.section_id is not distinct from p.section_id
    and d.status <> 'done' and (d.title is distinct from p.title or d.due_at is distinct from p.due_at);
  get diagnostics v_updated = row_count;

  insert into dept_tasks (department_id, title, category_id, due_at, checklist, term_id, milestone_id, offering_id, section_id)
  select t.department_id, p.title, v_cat, p.due_at,
         coalesce((select jsonb_agg(jsonb_build_object('id', substr(md5(p.milestone_id::text || x.i), 1, 8), 'text', x.v, 'done', false) order by x.i)
                   from unnest(p.checklist) with ordinality x(v, i)), '[]'::jsonb),
         p_term, p.milestone_id, p.offering_id, p.section_id
  from _plan p order by p.sort_order
  on conflict (milestone_id, coalesce(offering_id, '00000000-0000-0000-0000-000000000000'), coalesce(section_id, '00000000-0000-0000-0000-000000000000'))
    where milestone_id is not null do nothing;
  get diagnostics v_created = row_count;

  -- việc theo lớp: bỏ người phụ trách cũ khi lớp đổi giảng viên (chỉ việc chưa xong)
  delete from dept_task_assignees a using dept_tasks d, _plan p
  where a.task_id = d.id and d.milestone_id = p.milestone_id and d.section_id = p.section_id and p.scope = 'section'
    and d.status <> 'done' and not (a.user_id = any (p.who));
  get diagnostics n = row_count;
  v_updated := v_updated + n;

  insert into dept_task_assignees (task_id, user_id)
  select d.id, w from _plan p join dept_tasks d on d.milestone_id = p.milestone_id
    and d.offering_id is not distinct from p.offering_id and d.section_id is not distinct from p.section_id
  cross join unnest(p.who) w
  where d.status <> 'done'
  on conflict do nothing;

  return query select v_created, v_updated;
end $$;

-- ===== 5. QUYỀN =====
grant select, insert, update, delete on dept_terms, dept_offerings, dept_sections, dept_milestones to authenticated;
revoke execute on function dept_create_term(uuid, text, date, date, uuid, boolean), dept_sync_term_tasks(uuid) from public, anon;
grant execute on function dept_create_term(uuid, text, date, date, uuid, boolean), dept_sync_term_tasks(uuid) to authenticated;

commit;

-- >>>>> 0013_r2_files.sql
-- =====================================================================
-- Sổ lớp mini-LMS · 0013_r2_files.sql
-- Lưu file lớn trên CLOUDFLARE R2 (thầy yêu cầu 09/12/2026) thay cho Supabase Storage (1 GB gói Free).
--   • Trình duyệt tải file THẲNG lên R2 bằng link ký tạm thời (presigned URL) do máy chủ Vercel
--     tạo (/api/files/*); file không đi qua Vercel nên không vướng giới hạn 4,5 MB.
--   • Database chỉ lưu đường dẫn (key), tên gốc, dung lượng, thời gian nộp — như cũ.
--   • Khoá R2 nằm ở biến môi trường Vercel (phía máy chủ). Máy chủ KHÔNG tự quyết quyền: nó gọi
--     r2_check() bằng phiên đăng nhập của người dùng, nên quyền vẫn do database quyết định.
--   • Đường dẫn (key) giữ nguyên dạng cũ:
--       bài nộp    <semester_id>/<class_id>/<assignment_id>/<MSSV>_<tên file>
--       bộ môn     <department_id>/<ngẫu nhiên>_<tên file>
--   • File cũ trên Supabase Storage vẫn mở được: bài nộp ghi "store":"r2" trong từng phần tử
--     submissions.files; tài liệu bộ môn có cột storage = 'supabase' | 'r2'.
-- Chạy sau 0012. Bọc trong giao dịch.
-- =====================================================================
begin;

alter table dept_documents add column storage text not null default 'supabase'
  check (storage in ('supabase', 'r2'));

-- p_action: 'write' (tải lên), 'read' (xem / tải xuống), 'delete'.
-- Trả về số byte tối đa được phép (write) hoặc 0; không có quyền thì báo lỗi.
create or replace function r2_check(p_action text, p_key text, p_size bigint default null)
returns bigint
language plpgsql stable security definer set search_path = public as $$
declare
  parts text[] := string_to_array(p_key, '/');
  n int := coalesce(array_length(parts, 1), 0);
  a record;
  v_ext text;
  v_max bigint;
begin
  if p_action not in ('write', 'read', 'delete') then raise exception 'Thao tác không hợp lệ'; end if;
  if p_key is null or p_key !~ '^[A-Za-z0-9._/-]+$' or p_key ~ '(^|/)\.\.?(/|$)' or p_key like '%//%' then
    raise exception 'Đường dẫn file không hợp lệ';
  end if;

  if n = 4 then
    -- ----- bài nộp của sinh viên -----
    if p_action = 'read' then
      if owns_class(storage_class_of(p_key)) or storage_student_can_read(p_key) then return 0; end if;
    elsif p_action = 'delete' then
      if owns_class(storage_class_of(p_key)) then return 0; end if;
    else
      if storage_student_can_write(p_key) then
        select * into a from assignments where id::text = parts[3];
        v_max := least(a.max_file_mb, 50)::bigint * 1048576;
        if p_size is null or p_size <= 0 then raise exception 'File rỗng'; end if;
        if p_size > v_max then raise exception 'File vượt giới hạn % MB', least(a.max_file_mb, 50); end if;
        v_ext := lower(substring(parts[4] from '\.([A-Za-z0-9]+)$'));
        if coalesce(array_length(a.accept, 1), 0) > 0 and (v_ext is null or not v_ext = any (a.accept)) then
          raise exception 'Bài này chỉ nhận file %', array_to_string(a.accept, ', ');
        end if;
        return v_max;
      end if;
    end if;
  elsif n = 2 then
    -- ----- kho tài liệu / đính kèm của bộ môn -----
    if p_action = 'read' then
      if is_dept_member(storage_dept_of(p_key)) then return 0; end if;
    elsif p_action = 'delete' then
      if storage_dept_can_delete(p_key) then return 0; end if;
    else
      if is_dept_member(storage_dept_of(p_key)) then
        if p_size is null or p_size <= 0 then raise exception 'File rỗng'; end if;
        if p_size > 52428800 then raise exception 'File vượt giới hạn 50 MB'; end if;
        return 52428800;
      end if;
    end if;
  end if;
  raise exception 'Không có quyền với file này';
end $$;

revoke execute on function r2_check(text, text, bigint) from public, anon;
grant execute on function r2_check(text, text, bigint) to authenticated;

commit;

-- >>>>> 0014_calendar_export.sql
-- =====================================================================
-- Sổ lớp mini-LMS · 0014_calendar_export.sql
-- XUẤT LỊCH sang app khác (thầy yêu cầu 10/12/2026): Google Calendar, Lịch iPhone/Mac, Outlook…
--   calendar_exports     Mỗi giảng viên một link bí mật (token 64 ký tự). Bật / tạo link mới / tắt.
--   calendar_export_items(token)  Trả về buổi dạy, hạn nộp bài, hạn công việc bộ môn mình phụ trách,
--                        lịch họp bộ môn (−60 → +240 ngày) cho route /api/calendar/export/<token>.ics.
--                        Gọi được KHÔNG cần đăng nhập (app lịch khác tự tải link), nên chỉ trả dữ liệu
--                        của chủ token, không có tên / MSSV sinh viên. GV bị khoá: trả rỗng.
-- Không dùng khoá bí mật: route gọi hàm này bằng khoá publishable.
-- Chạy sau 0013. Bọc trong giao dịch.
-- =====================================================================
begin;

create table calendar_exports (
  user_id uuid primary key references profiles(id) on delete cascade,
  token text not null unique check (token ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default now(),
  last_fetched_at timestamptz
);
alter table calendar_exports enable row level security;
create policy calendar_exports_own on calendar_exports for select using (user_id = auth.uid());
grant select on calendar_exports to authenticated;

-- Bật / tạo link mới (link cũ hết hiệu lực ngay). Trả về token.
create or replace function calendar_export_enable() returns text
language plpgsql security definer set search_path = public as $$
declare v_token text := replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
begin
  if not is_teacher() then raise exception 'Chỉ giảng viên'; end if;
  insert into calendar_exports (user_id, token) values (auth.uid(), v_token)
  on conflict (user_id) do update set token = excluded.token, created_at = now(), last_fetched_at = null;
  return v_token;
end $$;

create or replace function calendar_export_disable() returns void
language sql security definer set search_path = public as $$
  delete from calendar_exports where user_id = auth.uid()
$$;

create or replace function calendar_export_items(p_token text)
returns table (uid text, kind text, title text, starts_at timestamptz, ends_at timestamptz, all_day boolean,
               on_date date, location text, description text)
language plpgsql security definer set search_path = public as $$
declare
  v_user uuid;
  v_from date := (now() at time zone 'Asia/Ho_Chi_Minh')::date - 60;
  v_to date := (now() at time zone 'Asia/Ho_Chi_Minh')::date + 240;
begin
  if p_token is null or p_token !~ '^[0-9a-f]{64}$' then return; end if;
  select x.user_id into v_user from calendar_exports x join profiles p on p.id = x.user_id
  where x.token = p_token and p.role in ('admin', 'lecturer');
  if v_user is null then return; end if;
  update calendar_exports set last_fetched_at = now() where user_id = v_user;

  return query
  -- buổi dạy
  select 'session-' || s.id::text, 'session',
         'Dạy ' || c.section_code || ' · ' || co.name || coalesce(' (buổi ' || s.no || ')', ''),
         case when cs.start_time is not null then (s.date + cs.start_time) at time zone 'Asia/Ho_Chi_Minh' end,
         case when cs.start_time is not null then (s.date + coalesce(cs.end_time, cs.start_time + interval '150 minutes')) at time zone 'Asia/Ho_Chi_Minh' end,
         cs.start_time is null, s.date, coalesce(s.room, cs.room),
         concat_ws(' · ', case when cs.period_from is not null then 'Tiết ' || cs.period_from || coalesce('–' || nullif(cs.period_to, cs.period_from), '') end,
                   'Lớp ' || c.section_code)
  from sessions s join classes c on c.id = s.class_id join semesters se on se.id = c.semester_id
  join courses co on co.id = c.course_id left join class_schedules cs on cs.id = s.schedule_id
  where se.teacher_id = v_user and s.date between v_from and v_to
  union all
  -- hạn nộp bài tập của lớp mình
  select 'deadline-' || a.id::text, 'deadline', 'Hạn nộp: ' || a.title || ' · ' || c.section_code,
         a.due_at, a.due_at, false, (a.due_at at time zone 'Asia/Ho_Chi_Minh')::date, null::text,
         co.name || ' · lớp ' || c.section_code
  from assignments a join classes c on c.id = a.class_id join semesters se on se.id = c.semester_id
  join courses co on co.id = c.course_id
  where se.teacher_id = v_user and a.due_at is not null
    and (a.due_at at time zone 'Asia/Ho_Chi_Minh')::date between v_from and v_to
  union all
  -- hạn công việc bộ môn mình phụ trách
  select 'task-' || t.id::text, 'task', case when t.status = 'done' then '✓ ' else '' end || 'Việc: ' || t.title,
         t.due_at, t.due_at, false, (t.due_at at time zone 'Asia/Ho_Chi_Minh')::date, null::text, d.name
  from dept_tasks t join dept_task_assignees ta on ta.task_id = t.id and ta.user_id = v_user
  join departments d on d.id = t.department_id
  join department_members m on m.department_id = t.department_id and m.user_id = v_user
  where t.due_at is not null and (t.due_at at time zone 'Asia/Ho_Chi_Minh')::date between v_from and v_to
  union all
  -- lịch họp / sự kiện bộ môn (cả bộ môn, hoặc có tên mình trong thành phần)
  select 'event-' || e.id::text, 'event', e.title, e.starts_at, coalesce(e.ends_at, e.starts_at + interval '1 hour'),
         e.all_day, (e.starts_at at time zone 'Asia/Ho_Chi_Minh')::date, e.location,
         concat_ws(' · ', d.name, e.description)
  from dept_events e join departments d on d.id = e.department_id
  join department_members m on m.department_id = e.department_id and m.user_id = v_user
  where (e.participants is null or v_user = any (e.participants))
    and (e.starts_at at time zone 'Asia/Ho_Chi_Minh')::date between v_from and v_to;
end $$;

revoke execute on function calendar_export_enable(), calendar_export_disable(), calendar_export_items(text) from public;
grant execute on function calendar_export_enable(), calendar_export_disable() to authenticated;
grant execute on function calendar_export_items(text) to anon, authenticated;

commit;

-- >>>>> 0015_dept_roles_programs.sql
-- 0015: Vai trò bộ môn linh hoạt + Chương trình đào tạo (CTĐT).
--
-- 1. Bộ môn không bắt buộc có "trưởng bộ môn": quản trị (admin) luôn quản lý được nên
--    admin có thể chỉ là thành viên với chức danh "Giảng viên". Admin là thành viên bộ môn
--    vẫn giữ quyền sửa / xoá như người quản lý (is_dept_head).
-- 2. Mời trước vào bộ môn: dept_member_invites (email đã được mời làm giảng viên) — người đó
--    đăng ký xong là tự vào bộ môn với đúng vai trò + chức danh (vd Phó trưởng bộ môn).
-- 3. CTĐT: programs (chương trình) → program_courses (môn theo mã môn, tín chỉ, học kỳ…).
--    Thành viên bộ môn đọc; người quản lý bộ môn nhập / sửa (import từ Excel).

-- ===== 1. VAI TRÒ =====
create or replace function is_dept_head(p_dept uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select is_teacher() and exists (select 1 from department_members m
                                  where m.department_id = p_dept and m.user_id = auth.uid()
                                    and (m.role = 'head' or is_admin()))
$$;

create or replace function create_department(p_name text, p_school text default null, p_description text default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  if not is_admin() then raise exception 'Chỉ quản trị viên tạo được bộ môn'; end if;
  insert into departments (name, school, description, created_by)
  values (trim(p_name), nullif(trim(p_school), ''), nullif(trim(p_description), ''), auth.uid()) returning id into v_id;
  insert into department_members (department_id, user_id, role, title) values (v_id, auth.uid(), 'member', 'Giảng viên');
  insert into task_categories (department_id, name, color, sort_order) values
    (v_id, 'Giảng dạy & Khảo thí', 'cyan', 1), (v_id, 'Hành chính Bộ môn', 'amber', 2),
    (v_id, 'Nghiên cứu Khoa học', 'violet', 3), (v_id, 'Hướng dẫn Sinh viên', 'emerald', 4),
    (v_id, 'Sự kiện & Đối ngoại', 'fuchsia', 5);
  return v_id;
end $$;

-- Bỏ luật "luôn còn ≥ 1 trưởng bộ môn" (quản trị luôn quản lý được)
create or replace function dept_set_member(p_dept uuid, p_user uuid, p_role text default 'member', p_title text default null) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not can_manage_dept(p_dept) then raise exception 'Chỉ trưởng bộ môn hoặc quản trị'; end if;
  if p_role not in ('head', 'member') then raise exception 'Vai trò không hợp lệ'; end if;
  if not exists (select 1 from profiles where id = p_user and role in ('admin', 'lecturer')) then
    raise exception 'Chỉ thêm được giảng viên đã có tài khoản';
  end if;
  insert into department_members (department_id, user_id, role, title)
  values (p_dept, p_user, p_role, nullif(trim(p_title), ''))
  on conflict (department_id, user_id) do update set role = excluded.role, title = excluded.title;
end $$;

create or replace function dept_remove_member(p_dept uuid, p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not (can_manage_dept(p_dept) or (p_user = auth.uid() and is_dept_member(p_dept))) then
    raise exception 'Chỉ trưởng bộ môn hoặc quản trị';
  end if;
  delete from department_members where department_id = p_dept and user_id = p_user;
  delete from dept_task_assignees a using dept_tasks t
  where a.task_id = t.id and t.department_id = p_dept and a.user_id = p_user;
end $$;

-- ===== 2. MỜI TRƯỚC VÀO BỘ MÔN =====
create table dept_member_invites (
  department_id uuid not null references departments on delete cascade,
  email text not null check (email = lower(trim(email)) and email like '%@%'),
  role text not null default 'member' check (role in ('head', 'member')),
  title text,
  invited_by uuid references profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (department_id, email)
);
alter table dept_member_invites enable row level security;
create policy dept_member_invites_read on dept_member_invites for select using (can_manage_dept(department_id));
grant select on dept_member_invites to authenticated;

-- Email đã có tài khoản giảng viên → thêm thẳng; email đã được mời làm giảng viên → chờ đăng ký.
create or replace function dept_invite_member(p_dept uuid, p_email text, p_role text default 'member', p_title text default null)
returns text
language plpgsql security definer set search_path = public as $$
declare v_email text := lower(trim(p_email));
        v_user uuid;
begin
  if not can_manage_dept(p_dept) then raise exception 'Chỉ trưởng bộ môn hoặc quản trị'; end if;
  if p_role not in ('head', 'member') then raise exception 'Vai trò không hợp lệ'; end if;
  select id into v_user from profiles where email = v_email and role in ('admin', 'lecturer');
  if v_user is not null then
    perform dept_set_member(p_dept, v_user, p_role, p_title);
    return 'added';
  end if;
  if not exists (select 1 from lecturer_invites where email = v_email and used_at is null) then
    raise exception 'Email này chưa được mời làm giảng viên. Vào trang Quản trị mời bằng email trước.';
  end if;
  insert into dept_member_invites (department_id, email, role, title, invited_by)
  values (p_dept, v_email, p_role, nullif(trim(p_title), ''), auth.uid())
  on conflict (department_id, email) do update set role = excluded.role, title = excluded.title;
  return 'pending';
end $$;

create or replace function dept_cancel_invite(p_dept uuid, p_email text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not can_manage_dept(p_dept) then raise exception 'Chỉ trưởng bộ môn hoặc quản trị'; end if;
  delete from dept_member_invites where department_id = p_dept and email = lower(trim(p_email));
end $$;

-- Giảng viên đăng ký xong (hồ sơ có role lecturer/admin) → vào các bộ môn đã mời trước
create or replace function apply_dept_member_invites() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.role in ('admin', 'lecturer') and new.email is not null then
    insert into department_members (department_id, user_id, role, title)
    select i.department_id, new.id, i.role, i.title from dept_member_invites i where i.email = lower(new.email)
    on conflict (department_id, user_id) do nothing;
    delete from dept_member_invites where email = lower(new.email);
  end if;
  return new;
end $$;
create trigger profiles_dept_invites after insert or update of role on profiles
  for each row execute function apply_dept_member_invites();

-- ===== 3. CHƯƠNG TRÌNH ĐÀO TẠO =====
create table programs (
  id uuid primary key default gen_random_uuid(),
  department_id uuid not null references departments on delete cascade,
  code text,                                          -- mã CTĐT / mã ngành (tuỳ chọn)
  name text not null check (length(trim(name)) > 0),  -- vd "Marketing" / "Digital Marketing"
  cohort text,                                        -- khoá áp dụng, vd "K2025" hoặc "2025–2029"
  level text,                                         -- Đại học chính quy, Liên thông…
  note text,
  created_by uuid references profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create index programs_dept on programs (department_id);

create table program_courses (
  id uuid primary key default gen_random_uuid(),
  program_id uuid not null references programs on delete cascade,
  department_id uuid not null references departments on delete cascade,
  course_code text,
  course_name text not null check (length(trim(course_name)) > 0),
  credits numeric(4, 1) check (credits >= 0),
  semester_no smallint check (semester_no between 1 and 20),   -- học kỳ thứ mấy trong CTĐT
  kind text check (kind in ('required', 'elective')),          -- bắt buộc / tự chọn
  theory_hours smallint check (theory_hours >= 0),
  practice_hours smallint check (practice_hours >= 0),
  block text,                                                  -- khối kiến thức (đại cương, cơ sở ngành…)
  note text,
  sort_order int not null default 0
);
create index program_courses_program on program_courses (program_id, sort_order);
create unique index program_courses_code on program_courses (program_id, lower(course_code)) where course_code is not null;
create index program_courses_dept_code on program_courses (department_id, lower(course_code));

-- department_id của môn luôn theo chương trình
create or replace function program_courses_dept() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  select department_id into new.department_id from programs where id = new.program_id;
  return new;
end $$;
create trigger program_courses_dept before insert or update of program_id on program_courses
  for each row execute function program_courses_dept();

alter table programs enable row level security;
alter table program_courses enable row level security;
create policy programs_read on programs for select using (is_dept_member(department_id) or can_manage_dept(department_id));
create policy programs_manage on programs for all using (can_manage_dept(department_id)) with check (can_manage_dept(department_id));
create policy program_courses_read on program_courses for select using (is_dept_member(department_id) or can_manage_dept(department_id));
create policy program_courses_manage on program_courses for all using (can_manage_dept(department_id)) with check (can_manage_dept(department_id));
grant select, insert, update, delete on programs, program_courses to authenticated;

-- Nhập danh sách môn từ Excel: p_rows = [{course_code, course_name, credits, semester_no, kind,
-- theory_hours, practice_hours, block, note}]. Trùng mã môn → cập nhật; p_replace = xoá môn cũ trước.
create or replace function import_program_courses(p_program uuid, p_rows jsonb, p_replace boolean default false) returns int
language plpgsql security definer set search_path = public as $$
declare v_dept uuid;
        r jsonb;
        v_n int := 0;
        v_sort int;
        v_code text;
        v_name text;
begin
  select department_id into v_dept from programs where id = p_program;
  if v_dept is null or not can_manage_dept(v_dept) then raise exception 'Chỉ người quản lý bộ môn nhập được CTĐT'; end if;
  if jsonb_typeof(p_rows) <> 'array' then raise exception 'Dữ liệu không hợp lệ'; end if;
  if jsonb_array_length(p_rows) > 500 then raise exception 'Tối đa 500 môn mỗi lần nhập'; end if;
  if p_replace then delete from program_courses where program_id = p_program; end if;
  select coalesce(max(sort_order), 0) into v_sort from program_courses where program_id = p_program;
  for r in select * from jsonb_array_elements(p_rows) loop
    v_code := nullif(upper(regexp_replace(coalesce(r->>'course_code', ''), '\s+', '', 'g')), '');
    v_name := nullif(trim(coalesce(r->>'course_name', '')), '');
    continue when v_name is null;
    v_sort := v_sort + 1;
    if v_code is not null and exists (select 1 from program_courses where program_id = p_program and lower(course_code) = lower(v_code)) then
      update program_courses set
        course_name = v_name,
        credits = nullif(r->>'credits', '')::numeric,
        semester_no = nullif(r->>'semester_no', '')::smallint,
        kind = nullif(r->>'kind', ''),
        theory_hours = nullif(r->>'theory_hours', '')::smallint,
        practice_hours = nullif(r->>'practice_hours', '')::smallint,
        block = nullif(trim(coalesce(r->>'block', '')), ''),
        note = nullif(trim(coalesce(r->>'note', '')), '')
      where program_id = p_program and lower(course_code) = lower(v_code);
    else
      insert into program_courses (program_id, department_id, course_code, course_name, credits, semester_no, kind,
                                   theory_hours, practice_hours, block, note, sort_order)
      values (p_program, v_dept, v_code, v_name, nullif(r->>'credits', '')::numeric, nullif(r->>'semester_no', '')::smallint,
              nullif(r->>'kind', ''), nullif(r->>'theory_hours', '')::smallint, nullif(r->>'practice_hours', '')::smallint,
              nullif(trim(coalesce(r->>'block', '')), ''), nullif(trim(coalesce(r->>'note', '')), ''), v_sort);
    end if;
    v_n := v_n + 1;
  end loop;
  return v_n;
end $$;

-- Danh mục môn cho ô "Chọn môn" (tạo lớp / thêm môn vào học kỳ): mọi CTĐT của các bộ môn mình thuộc.
create or replace function my_program_courses()
returns table (program_id uuid, program_name text, program_code text, cohort text, department_id uuid,
               course_code text, course_name text, credits numeric, semester_no smallint, kind text)
language sql stable security definer set search_path = public as $$
  select p.id, p.name, p.code, p.cohort, p.department_id, c.course_code, c.course_name, c.credits, c.semester_no, c.kind
  from programs p join program_courses c on c.program_id = p.id
  where is_dept_member(p.department_id) or can_manage_dept(p.department_id)
  order by p.name, p.cohort nulls last, c.semester_no nulls last, c.sort_order
$$;

revoke execute on function dept_invite_member(uuid, text, text, text), dept_cancel_invite(uuid, text),
  import_program_courses(uuid, jsonb, boolean), my_program_courses(), apply_dept_member_invites(), program_courses_dept() from public, anon;
grant execute on function dept_invite_member(uuid, text, text, text), dept_cancel_invite(uuid, text),
  import_program_courses(uuid, jsonb, boolean), my_program_courses() to authenticated;

-- >>>>> 0016_grade_due_shared_schedule.sql
-- 0016: Hạn nộp điểm tự tính, lịch dạy chung bộ môn, khung "Hôm nay", tạo lớp từ phân công.
--
-- 1. grade_rules: quy định "trường × hình thức thi → nộp điểm sau N ngày (làm việc / lịch)".
--    Lớp (classes) và lớp của phân công bộ môn (dept_sections) có ngày thi + hình thức thi;
--    hạn nộp điểm = quy định áp vào ngày thi, hoặc ngày ghi tay (grade_due_override).
--    my_grade_deadlines(from, to) cho Thời khoá biểu / Dashboard; calendar_export_grade_items(token)
--    cho link lịch xuất; refresh_grade_reminders() nhắc trước 3 ngày và 1 ngày.
--    Việc "Nộp điểm cuối kỳ" sinh từ phân công tự lấy hạn này.
-- 2. department_members.share_schedule: mỗi người tự bật chia sẻ lịch dạy với bộ môn;
--    dept_teaching_schedule(dept, from, to) chỉ trả giờ, phòng, mã lớp, môn (không có sinh viên).
-- 3. my_today(): việc cần làm hôm nay (buổi chưa điểm danh, đơn chờ duyệt, bài chưa chấm, khiếu nại).
-- 4. classes.dept_section_id: lớp tạo từ phân công bộ môn.
-- 5. Chuông thông báo nhận đẩy (Supabase Realtime) thay vì hỏi máy chủ mỗi phút.
-- 6. sessions.start_time/end_time/period_from/period_to/note: giờ riêng của buổi dạy bù / đổi giờ
--    (báo nghỉ, báo bù nhập tay hoặc do AI đọc thông báo); các hàm lịch dạy ưu tiên giờ riêng này.
-- Chạy lại file này lần nữa vẫn an toàn (if not exists / create or replace).

-- ===== 1. HẠN NỘP ĐIỂM =====
create table if not exists grade_rules (
  id uuid primary key default gen_random_uuid(),
  school text not null default '',                     -- '' = mọi trường (dùng khi trường không có quy định riêng)
  exam_form text not null check (exam_form in ('tap_trung', 'tieu_luan', 'van_dap', 'thuc_hanh', 'khac')),
  days smallint not null check (days between 0 and 120),
  business_days boolean not null default true,         -- true: ngày làm việc (bỏ thứ 7, chủ nhật)
  note text,
  updated_by uuid references profiles(id) on delete set null default auth.uid(),
  updated_at timestamptz not null default now()
);
create unique index if not exists grade_rules_unique on grade_rules (lower(trim(school)), exam_form);

-- Người sửa quy định: quản trị hoặc trưởng / phó của một bộ môn
create or replace function can_edit_grade_rules() returns boolean
language sql stable security definer set search_path = public as $$
  select is_admin() or (is_teacher() and exists (select 1 from department_members where user_id = auth.uid() and role = 'head'))
$$;

alter table grade_rules enable row level security;
drop policy if exists grade_rules_read on grade_rules;
create policy grade_rules_read on grade_rules for select using (is_teacher());
drop policy if exists grade_rules_manage on grade_rules;
create policy grade_rules_manage on grade_rules for all using (can_edit_grade_rules()) with check (can_edit_grade_rules());
grant select, insert, update, delete on grade_rules to authenticated;

-- Cộng n ngày làm việc (bỏ thứ 7, chủ nhật; chưa tính ngày lễ)
create or replace function add_business_days(p_from date, p_n int) returns date
language plpgsql immutable as $$
declare d date := p_from; k int := 0;
begin
  while k < p_n loop
    d := d + 1;
    if extract(isodow from d) < 6 then k := k + 1; end if;
  end loop;
  return d;
end $$;

-- Hạn nộp điểm theo quy định (null nếu thiếu ngày thi / hình thức / quy định)
create or replace function grade_due_date(p_school text, p_form text, p_exam date) returns date
language sql stable security definer set search_path = public as $$
  select case when r.business_days then add_business_days(p_exam, r.days) else p_exam + r.days end
  from grade_rules r
  where p_exam is not null and r.exam_form = p_form
    and lower(trim(r.school)) in (lower(trim(coalesce(p_school, ''))), '')
  order by r.school = '' limit 1
$$;

alter table classes add column if not exists exam_date date;
alter table classes add column if not exists exam_form text check (exam_form in ('tap_trung', 'tieu_luan', 'van_dap', 'thuc_hanh', 'khac'));
alter table classes add column if not exists grade_due_override date;
alter table classes add column if not exists dept_section_id uuid references dept_sections(id) on delete set null;

alter table dept_terms add column if not exists school text;
alter table dept_sections add column if not exists exam_date date;
alter table dept_sections add column if not exists exam_form text check (exam_form in ('tap_trung', 'tieu_luan', 'van_dap', 'thuc_hanh', 'khac'));
alter table dept_sections add column if not exists grade_due_override date;

create or replace function class_grade_due(p_class uuid) returns date
language sql stable security definer set search_path = public as $$
  select coalesce(c.grade_due_override, grade_due_date(c.school, c.exam_form, c.exam_date)) from classes c where c.id = p_class
$$;
create or replace function section_grade_due(p_section uuid) returns date
language sql stable security definer set search_path = public as $$
  select coalesce(s.grade_due_override, grade_due_date(t.school, s.exam_form, s.exam_date))
  from dept_sections s join dept_offerings o on o.id = s.offering_id join dept_terms t on t.id = o.term_id
  where s.id = p_section
$$;

-- Việc "Nộp điểm cuối kỳ · <lớp>" lấy hạn theo ngày thi của lớp (17:00 giờ VN)
create or replace function dept_task_grade_due() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_due date;
begin
  if new.section_id is not null and new.milestone_id is not null and new.status <> 'done'
     and exists (select 1 from dept_milestones m where m.id = new.milestone_id and m.title ilike 'Nộp điểm cuối kỳ%') then
    v_due := section_grade_due(new.section_id);
    if v_due is not null then new.due_at := (v_due + time '17:00') at time zone 'Asia/Ho_Chi_Minh'; end if;
  end if;
  return new;
end $$;
drop trigger if exists dept_tasks_grade_due on dept_tasks;
create trigger dept_tasks_grade_due before insert or update on dept_tasks
  for each row execute function dept_task_grade_due();

-- Đổi ngày thi / hình thức / quy định → tính lại hạn của việc chưa xong
create or replace function touch_grade_tasks(p_section uuid) returns void
language sql security definer set search_path = public as $$
  update dept_tasks set due_at = due_at
  where status <> 'done' and section_id is not null and (p_section is null or section_id = p_section)
    and milestone_id in (select id from dept_milestones where title ilike 'Nộp điểm cuối kỳ%')
$$;
create or replace function dept_sections_exam_changed() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform touch_grade_tasks(new.id);
  return null;
end $$;
drop trigger if exists dept_sections_exam on dept_sections;
create trigger dept_sections_exam after update of exam_date, exam_form, grade_due_override on dept_sections
  for each row execute function dept_sections_exam_changed();
create or replace function grade_rules_changed() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform touch_grade_tasks(null);
  return null;
end $$;
drop trigger if exists grade_rules_touch on grade_rules;
create trigger grade_rules_touch after insert or update or delete on grade_rules
  for each statement execute function grade_rules_changed();
create or replace function dept_terms_school_changed() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update dept_tasks set due_at = due_at
  where term_id = new.id and status <> 'done' and section_id is not null
    and milestone_id in (select id from dept_milestones where title ilike 'Nộp điểm cuối kỳ%');
  return null;
end $$;
drop trigger if exists dept_terms_school on dept_terms;
create trigger dept_terms_school after update of school on dept_terms
  for each row execute function dept_terms_school_changed();

-- Hạn nộp điểm của các lớp tôi dạy (bỏ lớp đã có việc "Nộp điểm cuối kỳ" giao cho tôi ở bộ môn, tránh trùng)
create or replace function my_grade_deadlines(p_from date, p_to date)
returns table (class_id uuid, section_code text, course_name text, school text, exam_date date, exam_form text, due_date date, overridden boolean)
language sql stable security definer set search_path = public as $$
  select c.id, c.section_code, co.name, c.school, c.exam_date, c.exam_form, d.due, c.grade_due_override is not null
  from classes c join semesters se on se.id = c.semester_id join courses co on co.id = c.course_id
  cross join lateral (select class_grade_due(c.id) due) d
  where se.teacher_id = auth.uid() and is_teacher() and d.due between p_from and p_to
    and not exists (select 1 from dept_tasks t join dept_task_assignees a on a.task_id = t.id and a.user_id = auth.uid()
                    where c.dept_section_id is not null and t.section_id = c.dept_section_id and t.due_at is not null
                      and t.milestone_id in (select id from dept_milestones where title ilike 'Nộp điểm cuối kỳ%'))
  order by d.due, c.section_code
$$;

create or replace function calendar_export_grade_items(p_token text)
returns table (uid text, kind text, title text, starts_at timestamptz, ends_at timestamptz, all_day boolean,
               on_date date, location text, description text)
language plpgsql security definer set search_path = public as $$
declare v_user uuid; v_today date := (now() at time zone 'Asia/Ho_Chi_Minh')::date;
begin
  if p_token is null or p_token !~ '^[0-9a-f]{64}$' then return; end if;
  select x.user_id into v_user from calendar_exports x join profiles p on p.id = x.user_id
  where x.token = p_token and p.role in ('admin', 'lecturer');
  if v_user is null then return; end if;
  return query
  select 'grade-' || c.id::text, 'deadline', 'Hạn nộp điểm: ' || c.section_code || ' · ' || co.name,
         null::timestamptz, null::timestamptz, true, d.due, null::text,
         concat_ws(' · ', c.school, case when c.exam_date is not null then 'thi ' || to_char(c.exam_date, 'DD/MM/YYYY') end)
  from classes c join semesters se on se.id = c.semester_id join courses co on co.id = c.course_id
  cross join lateral (select class_grade_due(c.id) due) d
  where se.teacher_id = v_user and d.due between v_today - 60 and v_today + 240
    and not exists (select 1 from dept_tasks t join dept_task_assignees a on a.task_id = t.id and a.user_id = v_user
                    where c.dept_section_id is not null and t.section_id = c.dept_section_id and t.due_at is not null
                      and t.milestone_id in (select dm.id from dept_milestones dm where dm.title ilike 'Nộp điểm cuối kỳ%'));
end $$;

-- Nhắc hạn nộp điểm trước 3 ngày và 1 ngày (app gọi cùng lúc với refresh_my_reminders)
create or replace function refresh_grade_reminders() returns int
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); v_today date := (now() at time zone 'Asia/Ho_Chi_Minh')::date; n int;
begin
  if me is null or not is_teacher() then return 0; end if;
  insert into notifications (user_id, kind, title, body, link, ref_id)
  select me, 'deadline',
         case when g.due_date = v_today then 'Hôm nay hạn nộp điểm: ' else 'Sắp đến hạn nộp điểm: ' end || g.section_code,
         g.course_name || ' · hạn ' || to_char(g.due_date, 'DD/MM/YYYY'),
         '/lop/' || g.class_id, 'gdue:' || g.class_id || ':' || g.due_date || ':' || (g.due_date - v_today)
  from my_grade_deadlines(v_today, v_today + 3) g
  where g.due_date - v_today in (0, 1, 3)
  on conflict (user_id, kind, ref_id) where ref_id is not null do nothing;
  get diagnostics n = row_count;
  return n;
end $$;

-- ===== 2. LỊCH DẠY CHUNG BỘ MÔN =====
alter table department_members add column if not exists share_schedule boolean not null default false;

create or replace function dept_set_share_schedule(p_dept uuid, p_on boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_dept_member(p_dept) then raise exception 'Không phải thành viên bộ môn này'; end if;
  update department_members set share_schedule = coalesce(p_on, false) where department_id = p_dept and user_id = auth.uid();
end $$;

-- Chỉ giờ, phòng, mã lớp, tên môn của người đã bật chia sẻ; không có dữ liệu sinh viên
create or replace function dept_teaching_schedule(p_dept uuid, p_from date, p_to date)
returns table (user_id uuid, at_date date, start_time time, end_time time, period_from smallint, period_to smallint,
               room text, section_code text, course_name text, session_no smallint)
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_dept_member(p_dept) then raise exception 'Không phải thành viên bộ môn này'; end if;
  if p_to - p_from > 62 then raise exception 'Khoảng ngày quá dài'; end if;
  return query
  select m.user_id, s.date, coalesce(s.start_time, cs.start_time), coalesce(s.end_time, cs.end_time),
         coalesce(s.period_from, cs.period_from), coalesce(s.period_to, cs.period_to), coalesce(s.room, cs.room),
         c.section_code, co.name, s.no
  from department_members m join profiles p on p.id = m.user_id and p.role in ('admin', 'lecturer')
  join semesters se on se.teacher_id = m.user_id join classes c on c.semester_id = se.id
  join courses co on co.id = c.course_id join sessions s on s.class_id = c.id
  left join class_schedules cs on cs.id = s.schedule_id
  where m.department_id = p_dept and m.share_schedule and s.date between p_from and p_to
  order by s.date, coalesce(s.start_time, cs.start_time) nulls last;
end $$;

-- dept_members trả thêm share_schedule (đổi kiểu trả về nên phải drop)
drop function if exists dept_members(uuid);
create function dept_members(p_dept uuid)
returns table (user_id uuid, full_name text, email text, role text, title text, joined_at timestamptz, active boolean, share_schedule boolean)
language plpgsql stable security definer set search_path = public as $$
begin
  if not (is_dept_member(p_dept) or is_admin()) then raise exception 'Không phải thành viên bộ môn này'; end if;
  return query
  select m.user_id, p.full_name, p.email, m.role, m.title, m.joined_at, p.role in ('admin', 'lecturer'), m.share_schedule
  from department_members m join profiles p on p.id = m.user_id
  where m.department_id = p_dept
  order by m.role = 'head' desc, p.full_name nulls last, p.email;
end $$;

-- ===== 3. HÔM NAY =====
-- kind: unmarked (buổi đã qua chưa điểm danh, 21 ngày gần nhất) / request (đơn chờ duyệt) /
--       ungraded (bài đã nộp chưa chấm) / dispute (khiếu nại điểm chưa trả lời)
create or replace function my_today()
returns table (kind text, class_id uuid, section_code text, course_name text, n int, ref_date date)
language sql stable security definer set search_path = public as $$
  with mine as (
    select c.id, c.section_code, co.name from classes c join semesters se on se.id = c.semester_id
    join courses co on co.id = c.course_id where se.teacher_id = auth.uid() and is_teacher()
  ), today as (select (now() at time zone 'Asia/Ho_Chi_Minh')::date d)
  select 'unmarked', m.id, m.section_code, m.name, count(*)::int, max(s.date)
  from mine m join sessions s on s.class_id = m.id, today
  where s.counted and s.date < today.d and s.date >= today.d - 21
    and not exists (select 1 from attendance a where a.session_id = s.id)
  group by m.id, m.section_code, m.name
  union all
  select 'request', m.id, m.section_code, m.name, count(*)::int, min(r.created_at::date)
  from mine m join requests r on r.class_id = m.id where r.status = 'pending'
  group by m.id, m.section_code, m.name
  union all
  select 'ungraded', m.id, m.section_code, m.name, count(*)::int, max(sb.submitted_at::date)
  from mine m join assignments a on a.class_id = m.id and a.is_graded and a.mode <> 'offline'
  join submissions sb on sb.assignment_id = a.id
  where sb.submitted_at is not null and sb.score is null
  group by m.id, m.section_code, m.name
  union all
  select 'dispute', m.id, m.section_code, m.name, count(*)::int, max(g.submitted_at::date)
  from mine m join enrollments e on e.class_id = m.id join grade_confirmations g on g.enrollment_id = e.id
  where g.status = 'disputed'
  group by m.id, m.section_code, m.name
$$;

-- ===== 5. REALTIME CHO CHUÔNG THÔNG BÁO (RLS vẫn áp dụng: mỗi người chỉ nhận của mình) =====
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'notifications') then
    execute 'alter publication supabase_realtime add table notifications';
  end if;
end $$;

-- ===== 6. GIỜ RIÊNG CHO TỪNG BUỔI (báo nghỉ / dạy bù / đổi phòng, kể cả do AI đọc thông báo) =====
-- Buổi dạy bù có thể khác giờ, khác tiết so với lịch cố định: cột trên sessions (null = theo lịch cố định).
alter table sessions add column if not exists start_time time;
alter table sessions add column if not exists end_time time;
alter table sessions add column if not exists period_from smallint check (period_from between 1 and 20);
alter table sessions add column if not exists period_to smallint check (period_to between 1 and 20);
alter table sessions add column if not exists note text;  -- vd "Dạy bù cho 12/12", "Nghỉ 12/12 (chưa có lịch bù)"

-- Xếp lại ngày theo lịch cố định (apply_class_schedule, hoặc sửa tay chỉ ngày) thì bỏ giờ riêng + ghi chú cũ;
-- cập nhật có kèm ghi chú / giờ riêng (dạy bù, đổi phòng) thì giữ.
create or replace function sessions_clear_override() returns trigger
language plpgsql as $$
begin
  if new.date is distinct from old.date and new.note is not distinct from old.note
     and new.start_time is not distinct from old.start_time and new.period_from is not distinct from old.period_from then
    new.start_time := null; new.end_time := null; new.period_from := null; new.period_to := null; new.note := null;
  end if;
  return new;
end $$;
drop trigger if exists sessions_clear_override on sessions;
create trigger sessions_clear_override before update of date on sessions
  for each row execute function sessions_clear_override();

-- Các hàm đọc giờ buổi học: ưu tiên giờ riêng của buổi (chép nguyên từ 0006 / 0011 / 0014, chỉ đổi cột giờ)
create or replace function lecturer_agenda(p_from date, p_to date)
returns table (kind text, at_date date, start_time time, end_time time, period_from smallint, period_to smallint,
               room text, class_id uuid, section_code text, course_name text, session_no smallint,
               assignment_id uuid, title text, due_at timestamptz, submitted int, total int)
language sql stable security definer set search_path = public as $$
  select 'session', s.date, coalesce(s.start_time, cs.start_time), coalesce(s.end_time, cs.end_time), coalesce(s.period_from, cs.period_from), coalesce(s.period_to, cs.period_to),
         coalesce(s.room, cs.room), c.id, c.section_code, co.name, s.no,
         null::uuid, null::text, null::timestamptz, null::int, null::int
  from sessions s join classes c on c.id = s.class_id join semesters se on se.id = c.semester_id
  join courses co on co.id = c.course_id left join class_schedules cs on cs.id = s.schedule_id
  where is_teacher() and se.teacher_id = auth.uid() and s.date between p_from and p_to
  union all
  select 'deadline', (a.due_at at time zone 'Asia/Ho_Chi_Minh')::date, null, null, null, null, null,
         c.id, c.section_code, co.name, null, a.id, a.title, a.due_at,
         (select count(*)::int from submissions sb where sb.assignment_id = a.id and sb.submitted_at is not null),
         (select count(*)::int from enrollments e where e.class_id = c.id)
  from assignments a join classes c on c.id = a.class_id join semesters se on se.id = c.semester_id
  join courses co on co.id = c.course_id
  where is_teacher() and se.teacher_id = auth.uid() and a.due_at is not null
    and (a.due_at at time zone 'Asia/Ho_Chi_Minh')::date between p_from and p_to
  order by 2, 3 nulls last
$$;

create or replace function refresh_my_reminders() returns int
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); lim timestamptz := now() + interval '24 hours'; n int;
begin
  if me is null or not is_teacher() then return 0; end if;

  -- Hạn công việc tôi phụ trách
  insert into notifications (user_id, kind, title, body, link, ref_id)
  select me, 'task_due', 'Sắp đến hạn: ' || t.title, d.name || ' · hạn ' || vn_when(t.due_at),
         '/bo-mon?task=' || t.id, 'due:' || t.id || ':' || extract(epoch from t.due_at)::bigint
  from dept_tasks t join dept_task_assignees a on a.task_id = t.id and a.user_id = me
  join departments d on d.id = t.department_id
  where t.status <> 'done' and t.due_at > now() and t.due_at <= lim and is_dept_member(t.department_id)
  on conflict (user_id, kind, ref_id) where ref_id is not null do nothing;

  -- Họp / sự kiện bộ môn
  insert into notifications (user_id, kind, title, body, link, ref_id)
  select me, 'event', 'Sắp diễn ra: ' || e.title,
         d.name || ' · ' || case when e.all_day then 'cả ngày ' || to_char(e.starts_at at time zone 'Asia/Ho_Chi_Minh', 'DD/MM')
                                 else vn_when(e.starts_at) end || coalesce(' · ' || e.location, ''),
         '/bo-mon?tab=lich', 'remind:' || e.id || ':' || extract(epoch from e.starts_at)::bigint
  from dept_events e join departments d on d.id = e.department_id
  where e.starts_at > now() and e.starts_at <= lim and is_dept_member(e.department_id)
    and (e.participants is null or me = any (e.participants))
  on conflict (user_id, kind, ref_id) where ref_id is not null do nothing;

  -- Lịch Outlook
  insert into notifications (user_id, kind, title, body, link, ref_id)
  select me, 'outlook', 'Lịch Outlook: ' || c.title,
         case when c.all_day then 'Cả ngày ' || to_char(c.starts_at at time zone 'Asia/Ho_Chi_Minh', 'DD/MM')
              else vn_when(c.starts_at) end || coalesce(' · ' || c.location, ''),
         '/lich', 'cal:' || c.feed_id || ':' || md5(c.uid) || ':' || extract(epoch from c.starts_at)::bigint
  from calendar_events c
  where c.user_id = me and c.starts_at > now() and c.starts_at <= lim
  on conflict (user_id, kind, ref_id) where ref_id is not null do nothing;

  -- Buổi dạy (giờ bắt đầu theo lịch học cố định; không có giờ thì tính 07:00)
  insert into notifications (user_id, kind, title, body, link, ref_id)
  select me, 'teaching', 'Sắp dạy: ' || c.section_code || ' · Buổi ' || s.no,
         co.name || ' · ' || vn_when(x.at) || coalesce(' · phòng ' || coalesce(s.room, cs.room), ''),
         '/lop/' || c.id, 'teach:' || s.id || ':' || s.date
  from sessions s join classes c on c.id = s.class_id join semesters se on se.id = c.semester_id
  join courses co on co.id = c.course_id left join class_schedules cs on cs.id = s.schedule_id
  cross join lateral (select ((s.date + coalesce(coalesce(s.start_time, cs.start_time), time '07:00')) at time zone 'Asia/Ho_Chi_Minh') at) x
  where se.teacher_id = me and s.date between current_date - 1 and current_date + 2
    and x.at > now() and x.at <= lim
  on conflict (user_id, kind, ref_id) where ref_id is not null do nothing;

  -- Hạn bài tập của lớp tôi dạy
  insert into notifications (user_id, kind, title, body, link, ref_id)
  select me, 'deadline', 'Hạn nộp bài: ' || a.title, c.section_code || ' · hạn ' || vn_when(a.due_at),
         '/lop/' || c.id, 'adue:' || a.id || ':' || extract(epoch from a.due_at)::bigint
  from assignments a join classes c on c.id = a.class_id join semesters se on se.id = c.semester_id
  where se.teacher_id = me and a.published and a.due_at > now() and a.due_at <= lim
  on conflict (user_id, kind, ref_id) where ref_id is not null do nothing;

  -- Dọn thông báo cũ hơn 60 ngày
  delete from notifications where user_id = me and created_at < now() - interval '60 days';

  select count(*)::int into n from notifications where user_id = me and read_at is null;
  return n;
end $$;

create or replace function calendar_export_items(p_token text)
returns table (uid text, kind text, title text, starts_at timestamptz, ends_at timestamptz, all_day boolean,
               on_date date, location text, description text)
language plpgsql security definer set search_path = public as $$
declare
  v_user uuid;
  v_from date := (now() at time zone 'Asia/Ho_Chi_Minh')::date - 60;
  v_to date := (now() at time zone 'Asia/Ho_Chi_Minh')::date + 240;
begin
  if p_token is null or p_token !~ '^[0-9a-f]{64}$' then return; end if;
  select x.user_id into v_user from calendar_exports x join profiles p on p.id = x.user_id
  where x.token = p_token and p.role in ('admin', 'lecturer');
  if v_user is null then return; end if;
  update calendar_exports set last_fetched_at = now() where user_id = v_user;

  return query
  -- buổi dạy
  select 'session-' || s.id::text, 'session',
         'Dạy ' || c.section_code || ' · ' || co.name || coalesce(' (buổi ' || s.no || ')', ''),
         case when coalesce(s.start_time, cs.start_time) is not null then (s.date + coalesce(s.start_time, cs.start_time)) at time zone 'Asia/Ho_Chi_Minh' end,
         case when coalesce(s.start_time, cs.start_time) is not null then (s.date + coalesce(coalesce(s.end_time, cs.end_time), coalesce(s.start_time, cs.start_time) + interval '150 minutes')) at time zone 'Asia/Ho_Chi_Minh' end,
         coalesce(s.start_time, cs.start_time) is null, s.date, coalesce(s.room, cs.room),
         concat_ws(' · ', case when coalesce(s.period_from, cs.period_from) is not null then 'Tiết ' || coalesce(s.period_from, cs.period_from) || coalesce('–' || nullif(coalesce(s.period_to, cs.period_to), coalesce(s.period_from, cs.period_from)), '') end,
                   'Lớp ' || c.section_code)
  from sessions s join classes c on c.id = s.class_id join semesters se on se.id = c.semester_id
  join courses co on co.id = c.course_id left join class_schedules cs on cs.id = s.schedule_id
  where se.teacher_id = v_user and s.date between v_from and v_to
  union all
  -- hạn nộp bài tập của lớp mình
  select 'deadline-' || a.id::text, 'deadline', 'Hạn nộp: ' || a.title || ' · ' || c.section_code,
         a.due_at, a.due_at, false, (a.due_at at time zone 'Asia/Ho_Chi_Minh')::date, null::text,
         co.name || ' · lớp ' || c.section_code
  from assignments a join classes c on c.id = a.class_id join semesters se on se.id = c.semester_id
  join courses co on co.id = c.course_id
  where se.teacher_id = v_user and a.due_at is not null
    and (a.due_at at time zone 'Asia/Ho_Chi_Minh')::date between v_from and v_to
  union all
  -- hạn công việc bộ môn mình phụ trách
  select 'task-' || t.id::text, 'task', case when t.status = 'done' then '✓ ' else '' end || 'Việc: ' || t.title,
         t.due_at, t.due_at, false, (t.due_at at time zone 'Asia/Ho_Chi_Minh')::date, null::text, d.name
  from dept_tasks t join dept_task_assignees ta on ta.task_id = t.id and ta.user_id = v_user
  join departments d on d.id = t.department_id
  join department_members m on m.department_id = t.department_id and m.user_id = v_user
  where t.due_at is not null and (t.due_at at time zone 'Asia/Ho_Chi_Minh')::date between v_from and v_to
  union all
  -- lịch họp / sự kiện bộ môn (cả bộ môn, hoặc có tên mình trong thành phần)
  select 'event-' || e.id::text, 'event', e.title, e.starts_at, coalesce(e.ends_at, e.starts_at + interval '1 hour'),
         e.all_day, (e.starts_at at time zone 'Asia/Ho_Chi_Minh')::date, e.location,
         concat_ws(' · ', d.name, e.description)
  from dept_events e join departments d on d.id = e.department_id
  join department_members m on m.department_id = e.department_id and m.user_id = v_user
  where (e.participants is null or v_user = any (e.participants))
    and (e.starts_at at time zone 'Asia/Ho_Chi_Minh')::date between v_from and v_to;
end $$;

revoke execute on function can_edit_grade_rules(), add_business_days(date, int), grade_due_date(text, text, date),
  class_grade_due(uuid), section_grade_due(uuid), dept_task_grade_due(), touch_grade_tasks(uuid), dept_sections_exam_changed(),
  grade_rules_changed(), dept_terms_school_changed(), my_grade_deadlines(date, date), calendar_export_grade_items(text),
  refresh_grade_reminders(), dept_set_share_schedule(uuid, boolean), dept_teaching_schedule(uuid, date, date),
  dept_members(uuid), my_today(), sessions_clear_override() from public, anon;
grant execute on function can_edit_grade_rules(), add_business_days(date, int), grade_due_date(text, text, date),
  my_grade_deadlines(date, date), refresh_grade_reminders(),
  dept_set_share_schedule(uuid, boolean), dept_teaching_schedule(uuid, date, date), dept_members(uuid), my_today() to authenticated;
grant execute on function calendar_export_grade_items(text) to anon, authenticated;

-- >>>>> 0017_ai_dau_ky.sql
-- 0017: AI đầu kỳ: nhập phân công giảng dạy từ file, đề cương → nội dung từng buổi.
--
-- 1. sessions.topic: nội dung / chủ đề của buổi học (điền tay hoặc từ đề cương bằng AI).
-- 2. dept_sections.schedule / start_date / end_date: lịch học của lớp trong phân công bộ môn
--    (dạng giống class_schedules: [{weekday 0=CN..6=T7, period_from, period_to, start_time, end_time, room}]),
--    để "Tạo lớp trong Sổ lớp của tôi" điền sẵn cả lịch.
-- 3. dept_import_sections(term, rows): nhập hàng loạt môn + lớp + GV + lịch vào học kỳ bộ môn
--    (trùng mã môn / mã lớp thì cập nhật, không xoá gì). Chỉ trưởng / phó bộ môn hoặc quản trị.
--
-- Không có dữ liệu sinh viên. Chạy lại file này lần nữa vẫn an toàn.

alter table sessions add column if not exists topic text;

alter table dept_sections add column if not exists schedule jsonb;
alter table dept_sections add column if not exists start_date date;
alter table dept_sections add column if not exists end_date date;

-- Lịch hợp lệ: mảng tối đa 7 ca, mỗi ca có weekday 0..6.
create or replace function clean_section_schedule(p jsonb) returns jsonb
language sql immutable set search_path = public as $$
  select case when jsonb_typeof(p) <> 'array' then null else (
    select nullif(coalesce(jsonb_agg(jsonb_build_object(
      'weekday', (x->>'weekday')::int,
      'period_from', case when (x->>'period_from') ~ '^\d{1,2}$' and (x->>'period_from')::int between 1 and 16 then (x->>'period_from')::int end,
      'period_to', case when (x->>'period_to') ~ '^\d{1,2}$' and (x->>'period_to')::int between 1 and 16 then (x->>'period_to')::int end,
      'start_time', case when (x->>'start_time') ~ '^\d{2}:\d{2}$' then x->>'start_time' end,
      'end_time', case when (x->>'end_time') ~ '^\d{2}:\d{2}$' then x->>'end_time' end,
      'room', nullif(left(trim(coalesce(x->>'room', '')), 40), '')
    )), '[]'::jsonb), '[]'::jsonb)
    from (select x from jsonb_array_elements(p) x
          where jsonb_typeof(x) = 'object' and (x->>'weekday') ~ '^[0-6]$' limit 7) t
  ) end
$$;

-- p_rows: [{course_code, course_name, credits, section_code, lecturer_id, lecturer_name, students,
--           schedule, start_date, end_date, exam_date, exam_form, note}]
create or replace function dept_import_sections(p_term uuid, p_rows jsonb) returns int
language plpgsql security definer set search_path = public as $$
declare
  t dept_terms;
  r jsonb;
  v_code text;
  v_name text;
  v_sec text;
  v_off uuid;
  v_lect uuid;
  v_form text;
  n int := 0;
begin
  select * into t from dept_terms where id = p_term;
  if t.id is null or not can_manage_dept(t.department_id) then
    raise exception 'Chỉ trưởng / phó bộ môn hoặc quản trị nhập được phân công';
  end if;
  if jsonb_typeof(p_rows) <> 'array' then raise exception 'Dữ liệu phân công không hợp lệ'; end if;
  if jsonb_array_length(p_rows) > 500 then raise exception 'Tối đa 500 lớp mỗi lần nhập'; end if;

  for r in select * from jsonb_array_elements(p_rows) loop
    v_code := nullif(upper(regexp_replace(coalesce(r->>'course_code', ''), '\s', '', 'g')), '');
    v_name := nullif(trim(coalesce(r->>'course_name', '')), '');
    v_sec := nullif(upper(regexp_replace(coalesce(r->>'section_code', ''), '\s', '', 'g')), '');
    continue when v_sec is null or (v_name is null and v_code is null);

    -- Môn: khớp theo mã môn, không có mã thì theo tên
    select id into v_off from dept_offerings
     where term_id = p_term
       and ((v_code is not null and upper(course_code) = v_code)
         or (v_code is null and lower(course_name) = lower(v_name)))
     order by created_at limit 1;
    if v_off is null and v_code is not null and v_name is not null then
      -- môn đã nhập tay chưa có mã: gắn mã vào
      select id into v_off from dept_offerings
       where term_id = p_term and course_code is null and lower(course_name) = lower(v_name) limit 1;
      if v_off is not null then update dept_offerings set course_code = v_code where id = v_off; end if;
    end if;
    if v_off is null then
      insert into dept_offerings (term_id, department_id, course_code, course_name, credits)
      values (p_term, t.department_id, v_code, coalesce(v_name, v_code),
              case when (r->>'credits') ~ '^\d+(\.\d+)?$' and (r->>'credits')::numeric between 0.5 and 20 then (r->>'credits')::numeric end)
      returning id into v_off;
    else
      update dept_offerings set credits = coalesce(credits,
        case when (r->>'credits') ~ '^\d+(\.\d+)?$' and (r->>'credits')::numeric between 0.5 and 20 then (r->>'credits')::numeric end)
      where id = v_off;
    end if;

    -- GV: chỉ nhận người đang là thành viên bộ môn; không thì ghi tên
    v_lect := null;
    if (r->>'lecturer_id') ~ '^[0-9a-f-]{36}$' then
      select user_id into v_lect from department_members
       where department_id = t.department_id and user_id = (r->>'lecturer_id')::uuid;
    end if;
    v_form := case when r->>'exam_form' in ('tap_trung', 'tieu_luan', 'van_dap', 'thuc_hanh', 'khac') then r->>'exam_form' end;

    insert into dept_sections (offering_id, department_id, section_code, lecturer_id, lecturer_name, students, note,
                               schedule, start_date, end_date, exam_date, exam_form)
    values (v_off, t.department_id, v_sec, v_lect,
            case when v_lect is null then nullif(trim(coalesce(r->>'lecturer_name', '')), '') end,
            case when (r->>'students') ~ '^\d{1,4}$' then (r->>'students')::int end,
            nullif(trim(coalesce(r->>'note', '')), ''),
            clean_section_schedule(r->'schedule'),
            case when (r->>'start_date') ~ '^\d{4}-\d{2}-\d{2}$' then (r->>'start_date')::date end,
            case when (r->>'end_date') ~ '^\d{4}-\d{2}-\d{2}$' then (r->>'end_date')::date end,
            case when (r->>'exam_date') ~ '^\d{4}-\d{2}-\d{2}$' then (r->>'exam_date')::date end,
            v_form)
    on conflict (offering_id, section_code) do update set
      lecturer_id = coalesce(excluded.lecturer_id, dept_sections.lecturer_id),
      lecturer_name = case when coalesce(excluded.lecturer_id, dept_sections.lecturer_id) is not null then null
                           else coalesce(excluded.lecturer_name, dept_sections.lecturer_name) end,
      students = coalesce(excluded.students, dept_sections.students),
      note = coalesce(excluded.note, dept_sections.note),
      schedule = coalesce(excluded.schedule, dept_sections.schedule),
      start_date = coalesce(excluded.start_date, dept_sections.start_date),
      end_date = coalesce(excluded.end_date, dept_sections.end_date),
      exam_date = coalesce(excluded.exam_date, dept_sections.exam_date),
      exam_form = coalesce(excluded.exam_form, dept_sections.exam_form);
    n := n + 1;
  end loop;
  return n;
end $$;

revoke execute on function dept_import_sections(uuid, jsonb) from public, anon;
grant execute on function dept_import_sections(uuid, jsonb) to authenticated;

-- >>>>> 0018_hoan_thien.sql
-- 0018: Hoàn thiện đợt 2 (rà soát 11/12/2026).
--
-- 1. class_posts: bảng tin lớp trên Cổng sinh viên. Giảng viên đăng / ghim / xoá; sinh viên của lớp chỉ đọc.
-- 2. Kết thúc học kỳ từng bước: classes.closeout (jsonb, mỗi bước = thời điểm đánh dấu xong) +
--    class_closeout_mark(class, step, done). Thứ tự các bước:
--      gk       Nộp bảng điểm giữa kỳ + sổ lên lớp
--      he_thong Nhập điểm lên hệ thống của trường
--      de_thi   Nộp đề thi (đề, đáp án, biên bản, phiếu thẩm định)
--      cham_thi Chấm bài thi
--      ck       Nộp điểm cuối kỳ
--    Lớp tạo từ phân công bộ môn: đánh dấu xong thì tự tick việc bộ môn tương ứng mà mình phụ trách
--    (Nộp điểm giữa kỳ / Nộp đề thi / Chấm bài thi / Nộp điểm cuối kỳ).
-- 3. Nhắc việc khi đã tắt app (Web Push):
--      push_subscriptions (thiết bị đã bật nhận nhắc, chỉ chủ thấy), push_subscribe / push_unsubscribe;
--      notifications.pushed_at; push_config (mã bí mật sinh ngẫu nhiên ngay trong database, không ai đọc qua API);
--      push_run(secret): tạo nhắc 24 giờ tới cho từng giảng viên có thiết bị, trả các thông báo chưa đẩy;
--      push_drop(secret, endpoints): bỏ thiết bị đã gỡ app.
--    Lịch chạy mỗi 10 phút bằng pg_cron + pg_net gọi https://so-lop-two.vercel.app/api/push/run,
--    mã bí mật đọc từ bảng lúc chạy (không nằm trong file này). Không có pg_cron thì bỏ qua, không báo lỗi.
--    Máy chủ Vercel cần thêm VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY (tạo ở trang Quản trị).
--
-- Không có dữ liệu sinh viên. Chạy lại file này lần nữa vẫn an toàn.

-- ===== 1. BẢNG TIN LỚP =====
create table if not exists class_posts (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references classes(id) on delete cascade,
  body text not null check (length(trim(body)) between 1 and 4000),
  pinned boolean not null default false,
  created_by uuid references profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists class_posts_class on class_posts (class_id, pinned desc, created_at desc);
alter table class_posts enable row level security;
drop policy if exists class_posts_teacher on class_posts;
create policy class_posts_teacher on class_posts for all using (owns_class(class_id)) with check (owns_class(class_id));
drop policy if exists class_posts_student on class_posts;
create policy class_posts_student on class_posts for select using (in_my_class(class_id));
grant select, insert, update, delete on class_posts to authenticated;

create or replace function class_posts_touch() returns trigger
language plpgsql set search_path = public as $$
begin new.updated_at := now(); return new; end $$;
drop trigger if exists class_posts_touch on class_posts;
create trigger class_posts_touch before update on class_posts for each row execute function class_posts_touch();

-- ===== 2. KẾT THÚC HỌC KỲ =====
alter table classes add column if not exists closeout jsonb not null default '{}'::jsonb;

create or replace function class_closeout_mark(p_class uuid, p_step text, p_done boolean)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_c classes; v_off uuid; v_pat text; v_new jsonb;
begin
  if not owns_class(p_class) then raise exception 'Không có quyền với lớp này'; end if;
  if p_step not in ('gk', 'he_thong', 'de_thi', 'cham_thi', 'ck') then raise exception 'Bước không hợp lệ'; end if;
  select * into v_c from classes where id = p_class;
  v_new := case when coalesce(p_done, false)
                then coalesce(v_c.closeout, '{}'::jsonb) || jsonb_build_object(p_step, now())
                else coalesce(v_c.closeout, '{}'::jsonb) - p_step end;
  update classes set closeout = v_new where id = p_class;

  -- Việc bộ môn tương ứng (chỉ việc mình phụ trách)
  v_pat := case p_step when 'gk' then 'Nộp điểm giữa kỳ%' when 'de_thi' then 'Nộp đề thi%'
                       when 'cham_thi' then 'Chấm bài thi%' when 'ck' then 'Nộp điểm cuối kỳ%' end;
  if v_pat is not null and v_c.dept_section_id is not null then
    select offering_id into v_off from dept_sections where id = v_c.dept_section_id;
    update dept_tasks t set status = case when p_done then 'done' else 'todo' end
    where t.milestone_id in (select m.id from dept_milestones m where m.title ilike v_pat)
      and (t.section_id = v_c.dept_section_id or (t.section_id is null and t.offering_id = v_off))
      and exists (select 1 from dept_task_assignees a where a.task_id = t.id and a.user_id = auth.uid())
      and case when p_done then t.status <> 'done' else t.status = 'done' end;
  end if;
  return v_new;
end $$;

-- ===== 3. NHẮC VIỆC KHI ĐÃ TẮT APP (WEB PUSH) =====
alter table notifications add column if not exists pushed_at timestamptz;

create table if not exists push_subscriptions (
  endpoint text primary key check (endpoint ~ '^https://' and length(endpoint) < 1000),
  user_id uuid not null references profiles(id) on delete cascade,
  p256dh text not null check (length(p256dh) < 200),
  auth text not null check (length(auth) < 100),
  user_agent text,
  created_at timestamptz not null default now()
);
create index if not exists push_subscriptions_user on push_subscriptions (user_id);
alter table push_subscriptions enable row level security;
drop policy if exists push_subscriptions_own on push_subscriptions;
create policy push_subscriptions_own on push_subscriptions for select using (user_id = auth.uid());
grant select on push_subscriptions to authenticated;

create table if not exists push_config (
  id boolean primary key default true check (id),
  secret text not null default encode(extensions.gen_random_bytes(32), 'hex'),
  last_run_at timestamptz,
  last_sent int
);
alter table push_config enable row level security;          -- không có policy: không ai đọc qua API
revoke all on push_config from anon, authenticated;
insert into push_config (id) values (true) on conflict (id) do nothing;

create or replace function push_subscribe(p_endpoint text, p_p256dh text, p_auth text, p_ua text default null)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or not is_teacher() then raise exception 'Chỉ giảng viên bật được nhắc việc'; end if;
  insert into push_subscriptions (endpoint, user_id, p256dh, auth, user_agent)
  values (p_endpoint, auth.uid(), p_p256dh, p_auth, left(p_ua, 200))
  on conflict (endpoint) do update set user_id = excluded.user_id, p256dh = excluded.p256dh,
    auth = excluded.auth, user_agent = excluded.user_agent, created_at = now();
  -- Tối đa 10 thiết bị / người: bỏ thiết bị cũ nhất
  delete from push_subscriptions where endpoint in (
    select endpoint from push_subscriptions where user_id = auth.uid() order by created_at desc offset 10);
end $$;

create or replace function push_unsubscribe(p_endpoint text) returns void
language sql security definer set search_path = public as $$
  delete from push_subscriptions where endpoint = p_endpoint and user_id = auth.uid()
$$;

-- Gọi bởi /api/push/run (không đăng nhập) kèm mã bí mật trong push_config.
create or replace function push_run(p_secret text)
returns table (notification_id uuid, endpoint text, p256dh text, auth text, title text, body text, link text)
language plpgsql security definer set search_path = public as $$
declare
  v_user uuid; v_sub text := current_setting('request.jwt.claim.sub', true);
  v_claims text := current_setting('request.jwt.claims', true); v_ids uuid[];
begin
  if p_secret is null or not exists (select 1 from push_config where secret = p_secret) then
    raise exception 'Sai mã';
  end if;
  -- Tạo nhắc 24 giờ tới cho từng giảng viên có thiết bị (giống khi giảng viên mở app)
  for v_user in select distinct s.user_id from push_subscriptions s join profiles p on p.id = s.user_id
                where p.role in ('admin', 'lecturer') loop
    perform set_config('request.jwt.claim.sub', v_user::text, true);
    perform set_config('request.jwt.claims', json_build_object('sub', v_user, 'role', 'authenticated')::text, true);
    perform refresh_my_reminders();
    perform refresh_grade_reminders();
  end loop;
  perform set_config('request.jwt.claim.sub', coalesce(v_sub, ''), true);
  perform set_config('request.jwt.claims', coalesce(v_claims, ''), true);

  -- Thông báo chưa đẩy, chưa đọc, trong 6 giờ qua (bật nhắc lần đầu không bị dồn tin cũ)
  select coalesce(array_agg(n.id), '{}') into v_ids from notifications n
  where n.pushed_at is null and n.read_at is null and n.created_at > now() - interval '6 hours'
    and exists (select 1 from push_subscriptions s where s.user_id = n.user_id);
  update notifications set pushed_at = now() where id = any (v_ids);
  update push_config set last_run_at = now(), last_sent = coalesce(array_length(v_ids, 1), 0);

  return query
  select n.id, s.endpoint, s.p256dh, s.auth, n.title, n.body, n.link
  from notifications n join push_subscriptions s on s.user_id = n.user_id
  where n.id = any (v_ids)
  order by n.created_at;
end $$;

create or replace function push_drop(p_secret text, p_endpoints text[]) returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if p_secret is null or not exists (select 1 from push_config where secret = p_secret) then
    raise exception 'Sai mã';
  end if;
  delete from push_subscriptions where endpoint = any (p_endpoints);
  get diagnostics n = row_count;
  return n;
end $$;

-- Trang Quản trị: lịch chạy đã bật chưa, lần chạy gần nhất, số thiết bị
create or replace function admin_push_status()
returns table (cron boolean, last_run_at timestamptz, last_sent int, devices int, my_devices int)
language plpgsql stable security definer set search_path = public as $$
declare v_cron boolean := false;
begin
  if not exists (select 1 from profiles where id = auth.uid() and role = 'admin') then
    raise exception 'Chỉ quản trị app';
  end if;
  begin
    execute 'select exists (select 1 from cron.job where jobname = ''so-lop-push'')' into v_cron;
  exception when others then v_cron := false;
  end;
  return query select v_cron, c.last_run_at, c.last_sent,
    (select count(*)::int from push_subscriptions),
    (select count(*)::int from push_subscriptions where user_id = auth.uid())
  from push_config c;
end $$;

revoke execute on function class_closeout_mark(uuid, text, boolean), push_subscribe(text, text, text, text),
  push_unsubscribe(text), push_run(text), push_drop(text, text[]), admin_push_status(), class_posts_touch()
  from public, anon;
grant execute on function class_closeout_mark(uuid, text, boolean), push_subscribe(text, text, text, text),
  push_unsubscribe(text), admin_push_status() to authenticated;
grant execute on function push_run(text), push_drop(text, text[]) to anon, authenticated;

-- Lịch chạy 10 phút / lần (Supabase có sẵn pg_cron + pg_net; nơi khác không có thì bỏ qua)
do $do$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron')
     and exists (select 1 from pg_available_extensions where name = 'pg_net') then
    begin
      create extension if not exists pg_cron;
      create extension if not exists pg_net;
      perform cron.unschedule(jobid) from cron.job where jobname = 'so-lop-push';
      perform cron.schedule('so-lop-push', '*/10 * * * *', $job$
        select net.http_post(
          url := 'https://so-lop-two.vercel.app/api/push/run',
          headers := jsonb_build_object('Content-Type', 'application/json',
                                        'x-push-secret', (select secret from public.push_config limit 1)),
          body := '{}'::jsonb)
      $job$);
    exception when others then
      raise notice 'Chưa bật được lịch nhắc tự động (pg_cron / pg_net): %', sqlerrm;
    end;
  end if;
end $do$;

-- >>>>> 0019_lich_mail_tu_dong.sql
-- 0019: Lịch + email tự động (yêu cầu 14/12/2026).
--
-- 1. Lịch ngoài (.ics: Outlook trường, Google cá nhân, lịch sự kiện của trường) tự đồng bộ 30 phút / lần
--    ngay cả khi không ai mở app: lịch pg_cron 'so-lop-calendar' gọi POST /api/calendar/cron kèm mã bí mật
--    (bảng push_config của 0018). cal_cron_feeds(mã) trả các lịch đã cũ; cal_cron_store(mã, …) lưu thay
--    chủ lịch. Tối đa 10 lịch / giảng viên (trước đây 5).
-- 2. Việc của tôi (my_items): việc cá nhân (có / không có hạn) và sự kiện cá nhân (họp, hội thảo…), tạo tay
--    hoặc tự tạo từ email. Hiện trên Thời khoá biểu, được nhắc trước 24 giờ (chuông + Web Push).
-- 3. Hộp thư việc: mỗi giảng viên có 1 mã nhận email riêng (mail_inboxes). Script trong Gmail của chính
--    giảng viên (Google Apps Script, 15 phút / lần) gửi email mới tới POST /api/mail/inbound kèm mã;
--    máy chủ cho Gemini đọc → việc + hạn chót + sự kiện → tự tạo (hoặc chờ duyệt nếu tắt "tự tạo").
--    mail_items chỉ giữ người gửi, tiêu đề, tóm tắt; nội dung email chỉ giữ tạm khi chưa đọc xong.
--
-- Không có dữ liệu sinh viên. Chạy sau 0018 (lỡ chạy lại 0018 sau file này thì chạy lại file này, vì push_run
-- của 0018 không có nhắc Việc của tôi). Chạy lại file này lần nữa vẫn an toàn.

-- ===== 0. Mã bí mật của lịch chạy nền (dùng chung với Web Push, 0018) =====
create or replace function cron_secret_ok(p_secret text) returns boolean
language sql stable security definer set search_path = public as $$
  select p_secret is not null and exists (select 1 from push_config where secret = p_secret)
$$;
revoke execute on function cron_secret_ok(text) from public, anon, authenticated;

-- Chạy 1 lệnh "thay" giảng viên (giống khi giảng viên đó đăng nhập) trong cùng giao dịch.
create or replace function act_as(p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform set_config('request.jwt.claim.sub', coalesce(p_user::text, ''), true);
  perform set_config('request.jwt.claims',
    case when p_user is null then '' else json_build_object('sub', p_user, 'role', 'authenticated')::text end, true);
end $$;
revoke execute on function act_as(uuid) from public, anon, authenticated;

-- ===== 1. LỊCH NGOÀI ĐỒNG BỘ NỀN =====
create or replace function calendar_feeds_guard() returns trigger
language plpgsql as $$
begin
  if tg_op = 'INSERT' then
    if (select count(*) from calendar_feeds f where f.user_id = new.user_id) >= 10 then
      raise exception 'Tối đa 10 lịch kết nối cho mỗi giảng viên';
    end if;
  else
    new.user_id := old.user_id;
    if new.url is distinct from old.url then
      new.last_synced_at := null; new.last_error := null;
    end if;
  end if;
  return new;
end $$;

create or replace function cal_cron_feeds(p_secret text, p_limit int default 30)
returns table (id uuid, url text)
language plpgsql security definer set search_path = public as $$
begin
  if not cron_secret_ok(p_secret) then raise exception 'Sai mã'; end if;
  return query
  select f.id, f.url from calendar_feeds f join profiles p on p.id = f.user_id
  where p.role in ('admin', 'lecturer')
    and (f.last_synced_at is null or f.last_synced_at < now() - interval '25 minutes')
  order by f.last_synced_at nulls first
  limit least(greatest(coalesce(p_limit, 30), 1), 60);
end $$;

create or replace function cal_cron_store(p_secret text, p_feed uuid, p_events jsonb default '[]', p_error text default null)
returns int
language plpgsql security definer set search_path = public as $$
declare v_user uuid; n int;
begin
  if not cron_secret_ok(p_secret) then raise exception 'Sai mã'; end if;
  select user_id into v_user from calendar_feeds where id = p_feed;
  if v_user is null then raise exception 'Không tìm thấy lịch này'; end if;
  perform act_as(v_user);
  n := sync_calendar_feed(p_feed, p_events, p_error);
  perform act_as(null);
  return n;
end $$;

-- ===== 2. VIỆC CỦA TÔI =====
create table if not exists mail_inboxes (
  user_id uuid primary key default auth.uid() references profiles(id) on delete cascade,
  token text not null unique default encode(extensions.gen_random_bytes(32), 'hex'),
  auto_create boolean not null default true,
  created_at timestamptz not null default now(),
  last_received_at timestamptz,
  received int not null default 0
);
alter table mail_inboxes enable row level security;
drop policy if exists mail_inboxes_own on mail_inboxes;
create policy mail_inboxes_own on mail_inboxes for select using (user_id = auth.uid() and is_teacher());
revoke insert, update, delete on mail_inboxes from anon, authenticated;
grant select on mail_inboxes to authenticated;

create table if not exists mail_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles(id) on delete cascade,
  message_id text not null,
  source text not null default 'gmail' check (source in ('gmail', 'outlook', 'manual', 'other')),
  sender text,
  subject text,
  received_at timestamptz,
  body text,                                   -- chỉ giữ khi chưa đọc xong (queued / error)
  summary text,
  -- queued: chờ AI đọc · pending: AI đã đọc, chờ giảng viên duyệt · done: đã tạo việc / không có việc
  -- ignored: giảng viên bỏ qua · error: AI lỗi (đọc lại được)
  status text not null default 'queued' check (status in ('queued', 'pending', 'done', 'ignored', 'error')),
  suggestions jsonb not null default '[]'::jsonb,
  created_count int not null default 0,
  error text,
  created_at timestamptz not null default now(),
  unique (user_id, message_id)
);
create index if not exists mail_items_user_time on mail_items (user_id, created_at desc);
alter table mail_items enable row level security;
drop policy if exists mail_items_own on mail_items;
create policy mail_items_own on mail_items for all
  using (user_id = auth.uid() and is_teacher()) with check (user_id = auth.uid() and is_teacher());
grant select, update, delete on mail_items to authenticated;

create table if not exists my_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references profiles(id) on delete cascade,
  kind text not null check (kind in ('task', 'event')),
  title text not null check (length(trim(title)) between 1 and 300),
  notes text check (notes is null or length(notes) <= 4000),
  starts_at timestamptz,                       -- việc: hạn chót (null = chưa có hạn) · sự kiện: bắt đầu
  ends_at timestamptz,
  all_day boolean not null default false,
  location text check (location is null or length(location) <= 300),
  priority text not null default 'normal' check (priority in ('normal', 'high', 'urgent')),
  done_at timestamptz,
  source text not null default 'manual' check (source in ('manual', 'mail', 'ics')),
  mail_id uuid references mail_items(id) on delete set null,
  created_at timestamptz not null default now(),
  check (kind = 'task' or starts_at is not null),
  check (ends_at is null or starts_at is null or ends_at >= starts_at)
);
create index if not exists my_items_user_start on my_items (user_id, starts_at);
alter table my_items enable row level security;
drop policy if exists my_items_own on my_items;
create policy my_items_own on my_items for all
  using (user_id = auth.uid() and is_teacher()) with check (user_id = auth.uid() and is_teacher());
grant select, insert, update, delete on my_items to authenticated;

-- Mã nhận email: tạo / tạo lại (mã cũ hết hiệu lực) / tắt / bật-tắt tự tạo việc.
create or replace function mail_inbox_enable() returns text
language plpgsql security definer set search_path = public as $$
declare v text;
begin
  if not is_teacher() then raise exception 'Chỉ giảng viên dùng được'; end if;
  insert into mail_inboxes (user_id) values (auth.uid())
  on conflict (user_id) do update set token = encode(extensions.gen_random_bytes(32), 'hex')
  returning token into v;
  return v;
end $$;

create or replace function mail_inbox_disable() returns void
language sql security definer set search_path = public as $$
  delete from mail_inboxes where user_id = auth.uid()
$$;

create or replace function mail_inbox_set_auto(p_auto boolean) returns void
language sql security definer set search_path = public as $$
  update mail_inboxes set auto_create = coalesce(p_auto, true) where user_id = auth.uid()
$$;

-- Nhận email từ script (không cần đăng nhập, kiểm bằng mã). Trùng message_id thì bỏ.
-- p_messages: [{id, from, subject, date, text}] (tối đa 20). Trả các email mới để máy chủ đọc.
create or replace function mail_ingest(p_token text, p_messages jsonb, p_source text default 'gmail')
returns table (mail_id uuid, message_id text, auto_create boolean)
language plpgsql security definer set search_path = public as $$
#variable_conflict use_column
declare v_box mail_inboxes; n int;
begin
  select b.* into v_box from mail_inboxes b join profiles p on p.id = b.user_id
  where b.token = p_token and p.role in ('admin', 'lecturer');
  if v_box.user_id is null then raise exception 'Sai mã'; end if;
  if jsonb_typeof(p_messages) <> 'array' or jsonb_array_length(p_messages) > 20 then
    raise exception 'Tối đa 20 email mỗi lần';
  end if;
  return query
  with ins as (
    insert into mail_items (user_id, message_id, source, sender, subject, received_at, body)
    select v_box.user_id, left(m.id, 300),
           case when p_source in ('gmail', 'outlook', 'other') then p_source else 'other' end,
           left(nullif(trim(m."from"), ''), 300), left(coalesce(nullif(trim(m.subject), ''), '(Không tiêu đề)'), 500),
           coalesce(m.date, now()), left(m.text, 20000)
    from jsonb_to_recordset(p_messages) as m(id text, "from" text, subject text, date timestamptz, text text)
    where nullif(trim(m.id), '') is not null
    on conflict (user_id, message_id) do nothing
    returning id, mail_items.message_id
  )
  select ins.id, ins.message_id, v_box.auto_create from ins;
  get diagnostics n = row_count;
  update mail_inboxes set last_received_at = now(), received = received + n where user_id = v_box.user_id;
end $$;

-- Lưu kết quả đọc 1 email. Gọi bằng mã (script) hoặc bằng phiên của chủ email (đọc lại trong app).
-- p_items: [{kind, title, notes, starts_at, ends_at, all_day, location, priority}]
-- p_auto = true: tạo luôn vào Việc của tôi + báo chuông; false: để ở "chờ duyệt".
create or replace function mail_store(p_mail uuid, p_summary text, p_items jsonb, p_error text default null,
                                      p_auto boolean default null, p_token text default null)
returns int
language plpgsql security definer set search_path = public as $$
declare v_m mail_items; v_auto boolean; n int := 0;
begin
  select * into v_m from mail_items where id = p_mail;
  if v_m.id is null then raise exception 'Không tìm thấy email'; end if;
  if not coalesce(v_m.user_id = auth.uid() and is_teacher(), false)
     and not exists (select 1 from mail_inboxes b where b.user_id = v_m.user_id and b.token = p_token) then
    raise exception 'Không có quyền';
  end if;
  if p_error is not null then
    update mail_items set status = 'error', error = left(p_error, 500) where id = p_mail;
    return 0;
  end if;
  if jsonb_typeof(coalesce(p_items, '[]'::jsonb)) <> 'array' then raise exception 'Dữ liệu không hợp lệ'; end if;
  v_auto := coalesce(p_auto, (select b.auto_create from mail_inboxes b where b.user_id = v_m.user_id), true);

  if v_auto or jsonb_array_length(coalesce(p_items, '[]'::jsonb)) = 0 then
    insert into my_items (user_id, kind, title, notes, starts_at, ends_at, all_day, location, priority, source, mail_id)
    select v_m.user_id, i.kind, left(trim(i.title), 300), left(nullif(trim(i.notes), ''), 4000), i.starts_at,
           case when i.ends_at >= i.starts_at then i.ends_at end, coalesce(i.all_day, false),
           left(nullif(trim(i.location), ''), 300),
           case when i.priority in ('high', 'urgent') then i.priority else 'normal' end,
           case when i.source = 'ics' then 'ics' else 'mail' end, v_m.id
    from jsonb_to_recordset(coalesce(p_items, '[]'::jsonb)) as i(kind text, title text, notes text, starts_at timestamptz,
         ends_at timestamptz, all_day boolean, location text, priority text, source text)
    where i.kind in ('task', 'event') and length(trim(coalesce(i.title, ''))) > 0
      and (i.kind = 'task' or i.starts_at is not null)
    limit 20;
    get diagnostics n = row_count;
    update mail_items set status = 'done', summary = left(p_summary, 1000), suggestions = '[]', body = null,
                          error = null, created_count = n
    where id = p_mail;
    if n > 0 and v_m.user_id is distinct from auth.uid() then
      insert into notifications (user_id, kind, title, body, link, ref_id)
      values (v_m.user_id, 'task', left('Từ email: ' || coalesce(v_m.subject, ''), 300),
              n || ' việc / lịch mới đã thêm vào Việc của tôi', '/viec', 'mail:' || v_m.id)
      on conflict (user_id, kind, ref_id) where ref_id is not null do nothing;
    end if;
  else
    update mail_items set status = 'pending', summary = left(p_summary, 1000), suggestions = p_items, body = null, error = null
    where id = p_mail;
    insert into notifications (user_id, kind, title, body, link, ref_id)
    select v_m.user_id, 'task', left('Email cần duyệt: ' || coalesce(v_m.subject, ''), 300),
           jsonb_array_length(p_items) || ' việc / lịch AI đề xuất', '/viec', 'mail:' || v_m.id
    where v_m.user_id is distinct from auth.uid()
    on conflict (user_id, kind, ref_id) where ref_id is not null do nothing;
  end if;
  return n;
end $$;

-- Nhắc 24 giờ tới cho Việc của tôi (app gọi khi mở; lịch Web Push gọi thay giảng viên).
create or replace function refresh_item_reminders() returns int
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); lim timestamptz := now() + interval '24 hours'; n int;
begin
  if me is null or not is_teacher() then return 0; end if;
  insert into notifications (user_id, kind, title, body, link, ref_id)
  select me, case when i.kind = 'event' then 'outlook' else 'task_due' end,
         case when i.kind = 'event' then 'Sắp tới: ' else 'Hạn việc: ' end || i.title,
         case when i.all_day then 'Cả ngày ' || to_char(i.starts_at at time zone 'Asia/Ho_Chi_Minh', 'DD/MM')
              else vn_when(i.starts_at) end || coalesce(' · ' || i.location, ''),
         '/viec', 'item:' || i.id || ':' || extract(epoch from i.starts_at)::bigint
  from my_items i
  where i.user_id = me and i.done_at is null and i.starts_at > now() and i.starts_at <= lim
  on conflict (user_id, kind, ref_id) where ref_id is not null do nothing;
  get diagnostics n = row_count;
  return n;
end $$;

-- Web Push (0018) chạy thêm nhắc Việc của tôi.
create or replace function push_run(p_secret text)
returns table (notification_id uuid, endpoint text, p256dh text, auth text, title text, body text, link text)
language plpgsql security definer set search_path = public as $$
declare
  v_user uuid; v_sub text := current_setting('request.jwt.claim.sub', true);
  v_claims text := current_setting('request.jwt.claims', true); v_ids uuid[];
begin
  if p_secret is null or not exists (select 1 from push_config where secret = p_secret) then
    raise exception 'Sai mã';
  end if;
  for v_user in select distinct s.user_id from push_subscriptions s join profiles p on p.id = s.user_id
                where p.role in ('admin', 'lecturer') loop
    perform set_config('request.jwt.claim.sub', v_user::text, true);
    perform set_config('request.jwt.claims', json_build_object('sub', v_user, 'role', 'authenticated')::text, true);
    perform refresh_my_reminders();
    perform refresh_grade_reminders();
    perform refresh_item_reminders();
  end loop;
  perform set_config('request.jwt.claim.sub', coalesce(v_sub, ''), true);
  perform set_config('request.jwt.claims', coalesce(v_claims, ''), true);

  select coalesce(array_agg(n.id), '{}') into v_ids from notifications n
  where n.pushed_at is null and n.read_at is null and n.created_at > now() - interval '6 hours'
    and exists (select 1 from push_subscriptions s where s.user_id = n.user_id);
  update notifications set pushed_at = now() where id = any (v_ids);
  update push_config set last_run_at = now(), last_sent = coalesce(array_length(v_ids, 1), 0);

  return query
  select n.id, s.endpoint, s.p256dh, s.auth, n.title, n.body, n.link
  from notifications n join push_subscriptions s on s.user_id = n.user_id
  where n.id = any (v_ids)
  order by n.created_at;
end $$;

-- Trạng thái cho trang Quản trị / Việc của tôi: có lịch đồng bộ nền chưa.
create or replace function calendar_cron_status() returns boolean
language plpgsql security definer set search_path = public as $$
declare v boolean := false;
begin
  if not is_teacher() then return false; end if;
  begin
    execute 'select exists (select 1 from cron.job where jobname = ''so-lop-calendar'')' into v;
  exception when others then v := false;
  end;
  return v;
end $$;

revoke execute on function cal_cron_feeds(text, int), cal_cron_store(text, uuid, jsonb, text),
  mail_ingest(text, jsonb, text), mail_store(uuid, text, jsonb, text, boolean, text),
  mail_inbox_enable(), mail_inbox_disable(), mail_inbox_set_auto(boolean), refresh_item_reminders(),
  calendar_cron_status(), push_run(text) from public;
grant execute on function cal_cron_feeds(text, int), cal_cron_store(text, uuid, jsonb, text),
  mail_ingest(text, jsonb, text), mail_store(uuid, text, jsonb, text, boolean, text), push_run(text) to anon, authenticated;
grant execute on function mail_inbox_enable(), mail_inbox_disable(), mail_inbox_set_auto(boolean),
  refresh_item_reminders(), calendar_cron_status() to authenticated;

-- Lịch đồng bộ 30 phút / lần (cần pg_cron + pg_net như 0018; không có thì bỏ qua)
do $do$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron')
     and exists (select 1 from pg_available_extensions where name = 'pg_net') then
    begin
      create extension if not exists pg_cron;
      create extension if not exists pg_net;
      perform cron.unschedule(jobid) from cron.job where jobname = 'so-lop-calendar';
      perform cron.schedule('so-lop-calendar', '7,37 * * * *', $job$
        select net.http_post(
          url := 'https://so-lop-two.vercel.app/api/calendar/cron',
          headers := jsonb_build_object('Content-Type', 'application/json',
                                        'x-push-secret', (select secret from public.push_config limit 1)),
          body := '{}'::jsonb,
          timeout_milliseconds := 60000)
      $job$);
    exception when others then
      raise notice 'Chưa bật được lịch đồng bộ tự động (pg_cron / pg_net): %', sqlerrm;
    end;
  end if;
end $do$;

-- >>>>> 0020_email_tu_doc_lai.sql
-- 0020: Email tự đọc lại khi Gemini lỗi / quá tải (yêu cầu 14/12/2026).
--
-- Trước đây email "chờ đọc" (máy chủ hết giờ) hoặc "lỗi" (Gemini quá tải 503, hết lượt 429…) chỉ được đọc lại khi
-- giảng viên bấm "Đọc lại". Nay lịch pg_cron 'so-lop-mail' (10 phút / lần) gọi POST /api/mail/cron kèm mã bí mật
-- (push_config, 0018): mail_cron_pending(mã) trả email cần đọc lại, mail_cron_store(mã, …) lưu kết quả bằng mã nhận
-- email của chủ email (như script Gmail). Lỗi thì giãn cách 5, 10, 20, 40, 80 phút… (tối đa 6 giờ); sau 8 lần lỗi
-- thì thôi tự đọc, giảng viên vẫn bấm "Đọc lại" được. Email nhận quá 7 ngày cũng thôi tự đọc.
--
-- Không có dữ liệu sinh viên. Chạy sau 0019. Chạy lại file này lần nữa vẫn an toàn.

alter table mail_items add column if not exists attempts int not null default 0;
alter table mail_items add column if not exists next_try_at timestamptz;
create index if not exists mail_items_retry on mail_items (next_try_at) where status in ('queued', 'error') and body is not null;

-- mail_store như 0019, thêm: lỗi → tăng lượt + hẹn giờ đọc lại; đọc được → xoá hẹn giờ.
create or replace function mail_store(p_mail uuid, p_summary text, p_items jsonb, p_error text default null,
                                      p_auto boolean default null, p_token text default null)
returns int
language plpgsql security definer set search_path = public as $$
declare v_m mail_items; v_auto boolean; n int := 0;
begin
  select * into v_m from mail_items where id = p_mail;
  if v_m.id is null then raise exception 'Không tìm thấy email'; end if;
  if not coalesce(v_m.user_id = auth.uid() and is_teacher(), false)
     and not exists (select 1 from mail_inboxes b where b.user_id = v_m.user_id and b.token = p_token) then
    raise exception 'Không có quyền';
  end if;
  if p_error is not null then
    update mail_items set status = 'error', error = left(p_error, 500), attempts = attempts + 1,
                          next_try_at = case when attempts + 1 >= 8 then null
                                             else now() + make_interval(mins => least(5 * (2 ^ attempts)::int, 360)) end
    where id = p_mail;
    return 0;
  end if;
  if jsonb_typeof(coalesce(p_items, '[]'::jsonb)) <> 'array' then raise exception 'Dữ liệu không hợp lệ'; end if;
  v_auto := coalesce(p_auto, (select b.auto_create from mail_inboxes b where b.user_id = v_m.user_id), true);

  if v_auto or jsonb_array_length(coalesce(p_items, '[]'::jsonb)) = 0 then
    insert into my_items (user_id, kind, title, notes, starts_at, ends_at, all_day, location, priority, source, mail_id)
    select v_m.user_id, i.kind, left(trim(i.title), 300), left(nullif(trim(i.notes), ''), 4000), i.starts_at,
           case when i.ends_at >= i.starts_at then i.ends_at end, coalesce(i.all_day, false),
           left(nullif(trim(i.location), ''), 300),
           case when i.priority in ('high', 'urgent') then i.priority else 'normal' end,
           case when i.source = 'ics' then 'ics' else 'mail' end, v_m.id
    from jsonb_to_recordset(coalesce(p_items, '[]'::jsonb)) as i(kind text, title text, notes text, starts_at timestamptz,
         ends_at timestamptz, all_day boolean, location text, priority text, source text)
    where i.kind in ('task', 'event') and length(trim(coalesce(i.title, ''))) > 0
      and (i.kind = 'task' or i.starts_at is not null)
    limit 20;
    get diagnostics n = row_count;
    update mail_items set status = 'done', summary = left(p_summary, 1000), suggestions = '[]', body = null,
                          error = null, created_count = n, next_try_at = null
    where id = p_mail;
    if n > 0 and v_m.user_id is distinct from auth.uid() then
      insert into notifications (user_id, kind, title, body, link, ref_id)
      values (v_m.user_id, 'task', left('Từ email: ' || coalesce(v_m.subject, ''), 300),
              n || ' việc / lịch mới đã thêm vào Việc của tôi', '/viec', 'mail:' || v_m.id)
      on conflict (user_id, kind, ref_id) where ref_id is not null do nothing;
    end if;
  else
    update mail_items set status = 'pending', summary = left(p_summary, 1000), suggestions = p_items, body = null, error = null,
                          next_try_at = null
    where id = p_mail;
    insert into notifications (user_id, kind, title, body, link, ref_id)
    select v_m.user_id, 'task', left('Email cần duyệt: ' || coalesce(v_m.subject, ''), 300),
           jsonb_array_length(p_items) || ' việc / lịch AI đề xuất', '/viec', 'mail:' || v_m.id
    where v_m.user_id is distinct from auth.uid()
    on conflict (user_id, kind, ref_id) where ref_id is not null do nothing;
  end if;
  return n;
end $$;

-- Email cần đọc lại (chưa đọc xong, còn nội dung, đến giờ hẹn, nhận trong 7 ngày, hộp thư còn bật, chủ là giảng viên).
-- Giữ chỗ 15 phút để 2 lần chạy chồng nhau không đọc trùng.
create or replace function mail_cron_pending(p_secret text, p_limit int default 20)
returns table (id uuid, sender text, subject text, received_at timestamptz, body text)
language plpgsql security definer set search_path = public as $$
begin
  if not cron_secret_ok(p_secret) then raise exception 'Sai mã'; end if;
  return query
  with picked as (
    select m.id from mail_items m
    join mail_inboxes b on b.user_id = m.user_id
    join profiles p on p.id = m.user_id and p.role in ('admin', 'lecturer')
    where m.status in ('queued', 'error') and m.body is not null and m.attempts < 8
      and m.created_at > now() - interval '7 days'
      and (m.next_try_at is null or m.next_try_at <= now())
    order by m.next_try_at nulls first, m.created_at
    limit least(greatest(coalesce(p_limit, 20), 1), 50)
    for update of m skip locked
  ), held as (
    update mail_items m set next_try_at = now() + interval '15 minutes' from picked where m.id = picked.id
    returning m.id, m.sender, m.subject, m.received_at, m.body
  )
  select held.id, held.sender, held.subject, held.received_at, held.body from held;
end $$;

create or replace function mail_cron_store(p_secret text, p_mail uuid, p_summary text, p_items jsonb, p_error text default null)
returns int
language plpgsql security definer set search_path = public as $$
declare v_token text;
begin
  if not cron_secret_ok(p_secret) then raise exception 'Sai mã'; end if;
  select b.token into v_token from mail_items m join mail_inboxes b on b.user_id = m.user_id where m.id = p_mail;
  if v_token is null then return 0; end if; -- hộp thư đã tắt: bỏ qua
  return mail_store(p_mail, p_summary, p_items, p_error, null, v_token);
end $$;

revoke execute on function mail_cron_pending(text, int), mail_cron_store(text, uuid, text, jsonb, text) from public;
grant execute on function mail_cron_pending(text, int), mail_cron_store(text, uuid, text, jsonb, text) to anon, authenticated;

-- Lịch đọc lại email 10 phút / lần (cần pg_cron + pg_net như 0018; không có thì bỏ qua)
do $do$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron')
     and exists (select 1 from pg_available_extensions where name = 'pg_net') then
    begin
      create extension if not exists pg_cron;
      create extension if not exists pg_net;
      perform cron.unschedule(jobid) from cron.job where jobname = 'so-lop-mail';
      perform cron.schedule('so-lop-mail', '3,13,23,33,43,53 * * * *', $job$
        select net.http_post(
          url := 'https://so-lop-two.vercel.app/api/mail/cron',
          headers := jsonb_build_object('Content-Type', 'application/json',
                                        'x-push-secret', (select secret from public.push_config limit 1)),
          body := '{}'::jsonb,
          timeout_milliseconds := 300000)
      $job$);
    exception when others then
      raise notice 'Chưa bật được lịch đọc lại email (pg_cron / pg_net): %', sqlerrm;
    end;
  end if;
end $do$;

-- >>>>> 0021_hoi_dap.sql
-- 0021: Hỏi đáp tự động cho sinh viên cố vấn học tập (yêu cầu 14/12/2026).
--
-- Giảng viên tạo một "trang hỏi đáp" (qa_channels), gắn với Bộ môn để các giảng viên trong bộ môn cùng trả lời,
-- rồi gửi đường link /hoi/<mã> cho sinh viên. Sinh viên KHÔNG cần tài khoản:
--   · xem danh sách câu hỏi thường gặp (qa_faqs) giảng viên đã đăng;
--   · gửi câu hỏi → máy chủ app (/api/hoi/ask) nhờ Gemini trả lời CHỈ dựa trên câu hỏi thường gặp + tài liệu nguồn
--     (qa_sources: quy chế, thông báo… giảng viên dán vào). Không đủ căn cứ / hỏi việc riêng (điểm, hồ sơ, xin phép)
--     → câu hỏi vào hàng chờ, báo chuông cho giảng viên của trang; giảng viên nào rảnh thì nhận và trả lời;
--   · xem lại câu trả lời bằng mã riêng của câu hỏi (lưu trên máy sinh viên). Sinh viên không thấy câu hỏi của người khác.
-- Câu trả lời hay của giảng viên có thể lưu thành câu hỏi thường gặp để lần sau AI trả lời được.
-- AI không bao giờ nhận điểm, danh sách lớp hay dữ liệu sinh viên: chỉ nhận câu hỏi (đã che MSSV, email, số điện thoại)
-- và tài liệu giảng viên đăng. Thông tin liên hệ sinh viên tự ghi (không bắt buộc) chỉ giảng viên của trang thấy.
--
-- Không có dữ liệu sinh viên trong file. Chạy sau 0020. Chạy lại file này lần nữa vẫn an toàn.

-- ===== 1. BẢNG =====
create table if not exists qa_channels (
  id uuid primary key default gen_random_uuid(),
  code text not null unique default encode(extensions.gen_random_bytes(5), 'hex') check (code ~ '^[a-z0-9]{6,16}$'),
  name text not null check (length(trim(name)) between 1 and 120),
  intro text check (length(intro) <= 2000),
  department_id uuid references departments on delete set null,
  owner_id uuid not null default auth.uid() references profiles(id) on delete cascade,
  is_open boolean not null default true,
  ai_enabled boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists qa_faqs (
  id uuid primary key default gen_random_uuid(),
  channel_id uuid not null references qa_channels on delete cascade,
  question text not null check (length(trim(question)) between 3 and 500),
  answer text not null check (length(trim(answer)) between 1 and 4000),
  topic text check (length(topic) <= 80),
  published boolean not null default true,
  source text not null default 'manual' check (source in ('manual', 'answer', 'import')),
  from_question uuid,
  hits int not null default 0,
  created_by uuid default auth.uid() references profiles(id) on delete set null,
  updated_by uuid references profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists qa_faqs_channel on qa_faqs (channel_id);

create table if not exists qa_sources (
  id uuid primary key default gen_random_uuid(),
  channel_id uuid not null references qa_channels on delete cascade,
  title text not null check (length(trim(title)) between 1 and 200),
  content text not null check (length(trim(content)) between 1 and 60000),
  published boolean not null default true,
  created_by uuid default auth.uid() references profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists qa_sources_channel on qa_sources (channel_id);

-- ai_wait: vừa gửi, AI đang đọc · auto: AI đã trả lời · pending: chờ giảng viên
-- answered: giảng viên đã trả lời · closed: đã xong (sinh viên bấm "Đã rõ" hoặc giảng viên đóng)
create table if not exists qa_questions (
  id uuid primary key default gen_random_uuid(),
  channel_id uuid not null references qa_channels on delete cascade,
  token text not null unique default encode(extensions.gen_random_bytes(24), 'hex'),
  question text not null check (length(question) between 5 and 2500),
  contact text check (length(contact) <= 120),
  status text not null default 'ai_wait' check (status in ('ai_wait', 'auto', 'pending', 'answered', 'closed')),
  ai_answer text,
  ai_note text,
  ai_faq_ids uuid[] not null default '{}',
  answer text,
  answered_by uuid references profiles(id) on delete set null,
  answered_at timestamptz,
  claimed_by uuid references profiles(id) on delete set null,
  claimed_at timestamptz,
  helpful boolean,
  followups int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists qa_questions_channel on qa_questions (channel_id, created_at desc);

-- Giảng viên tắt chuông của một trang
create table if not exists qa_mutes (
  channel_id uuid not null references qa_channels on delete cascade,
  user_id uuid not null references profiles(id) on delete cascade,
  primary key (channel_id, user_id)
);

-- Chuông: thêm loại 'qa'
alter table notifications drop constraint if exists notifications_kind_check;
alter table notifications add constraint notifications_kind_check
  check (kind in ('task', 'task_due', 'event', 'outlook', 'teaching', 'deadline', 'qa'));

-- ===== 2. QUYỀN =====
-- Trả lời: chủ trang hoặc thành viên bộ môn của trang. Quản lý (đổi tên, link, bật/tắt): chủ trang hoặc trưởng bộ môn.
create or replace function qa_can_answer(p_channel uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select is_teacher() and exists (select 1 from qa_channels c where c.id = p_channel
    and (c.owner_id = auth.uid() or (c.department_id is not null and is_dept_member(c.department_id))))
$$;

create or replace function qa_can_manage(p_channel uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select is_teacher() and exists (select 1 from qa_channels c where c.id = p_channel
    and (c.owner_id = auth.uid() or (c.department_id is not null and can_manage_dept(c.department_id))))
$$;

alter table qa_channels enable row level security;
alter table qa_faqs enable row level security;
alter table qa_sources enable row level security;
alter table qa_questions enable row level security;
alter table qa_mutes enable row level security;

drop policy if exists qa_channels_read on qa_channels;
create policy qa_channels_read on qa_channels for select using (qa_can_answer(id));
drop policy if exists qa_channels_delete on qa_channels;
create policy qa_channels_delete on qa_channels for delete using (qa_can_manage(id));

drop policy if exists qa_faqs_all on qa_faqs;
create policy qa_faqs_all on qa_faqs for all using (qa_can_answer(channel_id)) with check (qa_can_answer(channel_id));
drop policy if exists qa_sources_all on qa_sources;
create policy qa_sources_all on qa_sources for all using (qa_can_answer(channel_id)) with check (qa_can_answer(channel_id));
-- qa_questions, qa_mutes: chỉ qua hàm (không cấp quyền bảng)

-- Giữ trang, người tạo; ghi giờ sửa. Lượt dùng (hits) chỉ hàm qa_store_ai tăng.
create or replace function qa_touch() returns trigger
language plpgsql as $$
begin
  if tg_op = 'INSERT' then
    if tg_table_name = 'qa_faqs' then new.hits := 0; end if;
  else
    new.channel_id := old.channel_id;
    new.created_by := old.created_by;
    if auth.uid() is null then return new; end if; -- qa_store_ai (sinh viên) chỉ tăng lượt dùng
    if tg_table_name = 'qa_faqs' then new.hits := old.hits; new.source := old.source; end if;
  end if;
  new.updated_at := now();
  if tg_table_name = 'qa_faqs' then new.updated_by := auth.uid(); end if;
  return new;
end $$;
drop trigger if exists qa_faqs_touch on qa_faqs;
create trigger qa_faqs_touch before insert or update on qa_faqs for each row execute function qa_touch();
drop trigger if exists qa_sources_touch on qa_sources;
create trigger qa_sources_touch before insert or update on qa_sources for each row execute function qa_touch();

-- ===== 3. THÔNG BÁO (nội bộ) =====
-- Báo chủ trang + thành viên bộ môn (trừ người tắt chuông). Mỗi lần câu hỏi vào hàng chờ một mã chống trùng riêng.
create or replace function qa_notify(p_q uuid) returns void
language sql security definer set search_path = public as $$
  insert into notifications (user_id, kind, title, body, link, ref_id)
  select distinct u.uid, 'qa', 'Sinh viên hỏi: ' || left(regexp_replace(q.question, '\s+', ' ', 'g'), 140),
         c.name || coalesce(' · ' || nullif(trim(q.contact), ''), '') || coalesce(' · AI: ' || q.ai_note, ''),
         '/hoi-dap?q=' || q.id, 'qa:' || q.id || ':' || q.followups
  from qa_questions q
  join qa_channels c on c.id = q.channel_id
  join lateral (select c.owner_id uid
                union select m.user_id from department_members m where m.department_id = c.department_id) u on true
  join profiles p on p.id = u.uid and p.role in ('admin', 'lecturer')
  where q.id = p_q
    and not exists (select 1 from qa_mutes x where x.channel_id = c.id and x.user_id = u.uid)
  on conflict (user_id, kind, ref_id) where ref_id is not null do nothing
$$;

-- Câu hỏi kẹt ở "AI đang đọc" quá 3 phút (máy chủ hết giờ / lỗi mạng) → chuyển chờ giảng viên.
create or replace function qa_release_stuck(p_channel uuid default null) returns int
language plpgsql security definer set search_path = public as $$
declare r record; n int := 0;
begin
  for r in update qa_questions q set status = 'pending', ai_note = coalesce(q.ai_note, 'không kịp trả lời tự động'), updated_at = now()
           where q.status = 'ai_wait' and q.created_at < now() - interval '3 minutes'
             and (p_channel is null or q.channel_id = p_channel)
           returning q.id loop
    perform qa_notify(r.id);
    n := n + 1;
  end loop;
  return n;
end $$;

-- ===== 4. SINH VIÊN (không đăng nhập) =====
create or replace function qa_channel_public(p_code text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'name', c.name, 'intro', c.intro, 'ai_enabled', c.ai_enabled,
    'faqs', coalesce((select jsonb_agg(jsonb_build_object('id', f.id, 'question', f.question, 'answer', f.answer, 'topic', f.topic)
                                       order by f.hits desc, f.created_at)
                      from qa_faqs f where f.channel_id = c.id and f.published), '[]'::jsonb))
  from qa_channels c where c.code = lower(trim(p_code)) and c.is_open
$$;

create or replace function qa_ask(p_code text, p_question text, p_contact text default null)
returns table (id uuid, token text, status text)
language plpgsql security definer set search_path = public as $$
declare v_c qa_channels; v_q text := trim(coalesce(p_question, '')); v_row qa_questions;
begin
  select * into v_c from qa_channels c where c.code = lower(trim(p_code)) and c.is_open;
  if v_c.id is null then raise exception 'Không tìm thấy trang hỏi đáp hoặc trang đã đóng'; end if;
  if length(v_q) < 5 then raise exception 'Câu hỏi quá ngắn'; end if;
  if length(v_q) > 1000 then raise exception 'Câu hỏi quá dài (tối đa 1000 ký tự)'; end if;
  if (select count(*) from qa_questions x where x.channel_id = v_c.id and x.created_at > now() - interval '10 minutes') >= 40 then
    raise exception 'Đang có nhiều câu hỏi, bạn thử lại sau ít phút';
  end if;
  perform qa_release_stuck(v_c.id);
  insert into qa_questions (channel_id, question, contact, status)
  values (v_c.id, v_q, nullif(left(trim(coalesce(p_contact, '')), 120), ''),
          case when v_c.ai_enabled then 'ai_wait' else 'pending' end)
  returning * into v_row;
  if v_row.status = 'pending' then perform qa_notify(v_row.id); end if;
  return query select v_row.id, v_row.token, v_row.status;
end $$;

-- Máy chủ app lấy tài liệu cho AI bằng mã của câu hỏi (chỉ khi câu hỏi đang chờ AI, trong 5 phút).
create or replace function qa_kb(p_token text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'channel', c.name, 'question', q.question,
    'faqs', coalesce((select jsonb_agg(jsonb_build_object('id', f.id, 'question', f.question, 'answer', f.answer, 'topic', f.topic)
                                       order by f.hits desc, f.created_at)
                      from qa_faqs f where f.channel_id = c.id and f.published), '[]'::jsonb),
    'sources', coalesce((select jsonb_agg(jsonb_build_object('title', s.title, 'content', s.content) order by s.created_at)
                         from qa_sources s where s.channel_id = c.id and s.published), '[]'::jsonb))
  from qa_questions q join qa_channels c on c.id = q.channel_id
  where q.token = p_token and q.status = 'ai_wait' and q.created_at > now() - interval '5 minutes'
$$;

create or replace function qa_store_ai(p_token text, p_answerable boolean, p_answer text default null,
                                       p_faq_ids uuid[] default '{}', p_note text default null)
returns text
language plpgsql security definer set search_path = public as $$
declare v_q qa_questions; v_ids uuid[];
begin
  select * into v_q from qa_questions q where q.token = p_token;
  if v_q.id is null then raise exception 'Không tìm thấy câu hỏi'; end if;
  if v_q.status <> 'ai_wait' then return v_q.status; end if;
  if coalesce(p_answerable, false) and length(trim(coalesce(p_answer, ''))) > 0 then
    select coalesce(array_agg(f.id), '{}') into v_ids from qa_faqs f
    where f.channel_id = v_q.channel_id and f.id = any (coalesce(p_faq_ids, '{}'));
    update qa_faqs set hits = hits + 1 where id = any (v_ids);
    update qa_questions set status = 'auto', ai_answer = left(trim(p_answer), 4000), ai_faq_ids = v_ids,
                            ai_note = null, updated_at = now() where id = v_q.id;
    return 'auto';
  end if;
  update qa_questions set status = 'pending', ai_note = left(nullif(trim(coalesce(p_note, '')), ''), 200), updated_at = now()
  where id = v_q.id;
  perform qa_notify(v_q.id);
  return 'pending';
end $$;

-- Sinh viên xem lại các câu hỏi của mình (mã lưu trên máy)
create or replace function qa_tickets(p_tokens text[])
returns table (token text, id uuid, channel_code text, question text, status text, ai_answer text, answer text,
               answered_by_name text, answered_at timestamptz, helpful boolean, created_at timestamptz)
language plpgsql security definer set search_path = public as $$
declare v_tokens text[] := (select coalesce(array_agg(t), '{}') from (select unnest(p_tokens) t limit 50) x);
begin
  perform qa_release_stuck(q.channel_id) from qa_questions q
  where q.token = any (v_tokens) and q.status = 'ai_wait' and q.created_at < now() - interval '3 minutes';
  return query
  select q.token, q.id, c.code, q.question, q.status, q.ai_answer, q.answer, p.full_name, q.answered_at, q.helpful, q.created_at
  from qa_questions q join qa_channels c on c.id = q.channel_id
  left join profiles p on p.id = q.answered_by
  where q.token = any (v_tokens)
  order by q.created_at desc;
end $$;

-- "Đã rõ" → xong. "Chưa rõ" (+ hỏi thêm) → quay lại hàng chờ giảng viên.
create or replace function qa_feedback(p_token text, p_helpful boolean, p_more text default null) returns text
language plpgsql security definer set search_path = public as $$
declare v_q qa_questions; v_more text := trim(coalesce(p_more, ''));
begin
  select * into v_q from qa_questions q where q.token = p_token;
  if v_q.id is null then raise exception 'Không tìm thấy câu hỏi'; end if;
  if v_q.status not in ('auto', 'answered') then raise exception 'Câu hỏi này chưa có câu trả lời'; end if;
  if p_helpful then
    update qa_questions set helpful = true, status = 'closed', updated_at = now() where id = v_q.id;
    return 'closed';
  end if;
  if v_q.followups >= 3 then raise exception 'Bạn đã hỏi thêm nhiều lần; vui lòng gặp trực tiếp giảng viên cố vấn'; end if;
  if length(v_more) > 1000 then raise exception 'Nội dung hỏi thêm quá dài (tối đa 1000 ký tự)'; end if;
  update qa_questions set helpful = false, status = 'pending', followups = followups + 1, claimed_by = null, claimed_at = null,
         question = case when v_more = '' then question else question || E'\n\nHỏi thêm: ' || v_more end,
         ai_note = case when status = 'auto' then 'sinh viên chưa rõ câu trả lời tự động' else 'sinh viên hỏi thêm' end,
         updated_at = now()
  where id = v_q.id;
  perform qa_notify(v_q.id);
  return 'pending';
end $$;

-- ===== 5. GIẢNG VIÊN =====
create or replace function qa_create_channel(p_name text, p_dept uuid default null, p_intro text default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  if not is_teacher() then raise exception 'Chỉ giảng viên tạo được trang hỏi đáp'; end if;
  if p_dept is not null and not is_dept_member(p_dept) then raise exception 'Bạn không thuộc bộ môn này'; end if;
  insert into qa_channels (name, department_id, intro, owner_id)
  values (trim(p_name), p_dept, nullif(trim(coalesce(p_intro, '')), ''), auth.uid())
  returning id into v_id;
  return v_id;
end $$;

create or replace function qa_update_channel(p_id uuid, p_name text, p_intro text, p_open boolean, p_ai boolean, p_dept uuid)
returns void
language plpgsql security definer set search_path = public as $$
declare v_c qa_channels;
begin
  if not qa_can_manage(p_id) then raise exception 'Chỉ người tạo trang hoặc trưởng bộ môn được sửa'; end if;
  select * into v_c from qa_channels where id = p_id;
  if p_dept is distinct from v_c.department_id and p_dept is not null and not is_dept_member(p_dept) then
    raise exception 'Bạn không thuộc bộ môn này';
  end if;
  update qa_channels set name = trim(p_name), intro = nullif(trim(coalesce(p_intro, '')), ''),
         is_open = coalesce(p_open, is_open), ai_enabled = coalesce(p_ai, ai_enabled), department_id = p_dept
  where id = p_id;
end $$;

-- Đổi link (link cũ hết dùng được). Câu hỏi cũ sinh viên vẫn xem lại được bằng mã riêng.
create or replace function qa_regen_code(p_id uuid) returns text
language plpgsql security definer set search_path = public as $$
declare v_code text;
begin
  if not qa_can_manage(p_id) then raise exception 'Chỉ người tạo trang hoặc trưởng bộ môn được đổi link'; end if;
  update qa_channels set code = encode(extensions.gen_random_bytes(5), 'hex') where id = p_id returning code into v_code;
  return v_code;
end $$;

create or replace function qa_my_channels()
returns table (id uuid, code text, name text, intro text, department_id uuid, department_name text, is_open boolean,
               ai_enabled boolean, can_manage boolean, notify boolean, pending int, total int, created_at timestamptz)
language plpgsql security definer set search_path = public as $$
begin
  if not is_teacher() then return; end if;
  perform qa_release_stuck(c.id) from qa_channels c where qa_can_answer(c.id);
  return query
  select c.id, c.code, c.name, c.intro, c.department_id, d.name, c.is_open, c.ai_enabled, qa_can_manage(c.id),
         not exists (select 1 from qa_mutes x where x.channel_id = c.id and x.user_id = auth.uid()),
         (select count(*)::int from qa_questions q where q.channel_id = c.id and q.status = 'pending'),
         (select count(*)::int from qa_questions q where q.channel_id = c.id),
         c.created_at
  from qa_channels c left join departments d on d.id = c.department_id
  where qa_can_answer(c.id)
  order by c.created_at;
end $$;

-- p_scope: 'pending' (chờ giảng viên) · 'done' (AI / giảng viên đã trả lời, đã đóng)
create or replace function qa_list(p_channel uuid, p_scope text default 'pending')
returns table (id uuid, question text, contact text, status text, ai_answer text, ai_note text, answer text,
               answered_by_name text, answered_at timestamptz, claimed_by uuid, claimed_by_name text, claimed_at timestamptz,
               helpful boolean, followups int, created_at timestamptz)
language plpgsql security definer set search_path = public as $$
begin
  if not qa_can_answer(p_channel) then raise exception 'Bạn không phải giảng viên của trang hỏi đáp này'; end if;
  return query
  select q.id, q.question, q.contact, q.status, q.ai_answer, q.ai_note, q.answer, a.full_name, q.answered_at,
         case when q.claimed_at > now() - interval '30 minutes' then q.claimed_by end,
         case when q.claimed_at > now() - interval '30 minutes' then k.full_name end,
         q.claimed_at, q.helpful, q.followups, q.created_at
  from qa_questions q
  left join profiles a on a.id = q.answered_by
  left join profiles k on k.id = q.claimed_by
  where q.channel_id = p_channel
    and case when p_scope = 'pending' then q.status = 'pending' else q.status in ('auto', 'answered', 'closed') end
  order by case when p_scope = 'pending' then q.created_at end asc, q.created_at desc
  limit 300;
end $$;

-- Nhận trả lời (giữ chỗ 30 phút để giảng viên khác không trả lời trùng)
create or replace function qa_claim(p_q uuid, p_take boolean default true) returns void
language plpgsql security definer set search_path = public as $$
declare v_q qa_questions; v_name text;
begin
  select * into v_q from qa_questions where id = p_q;
  if v_q.id is null or not qa_can_answer(v_q.channel_id) then raise exception 'Không tìm thấy câu hỏi'; end if;
  if not p_take then
    update qa_questions set claimed_by = null, claimed_at = null where id = p_q and claimed_by = auth.uid();
    return;
  end if;
  if v_q.claimed_by is not null and v_q.claimed_by <> auth.uid() and v_q.claimed_at > now() - interval '30 minutes' then
    select full_name into v_name from profiles where id = v_q.claimed_by;
    raise exception '% đang trả lời câu này', coalesce(v_name, 'Giảng viên khác');
  end if;
  update qa_questions set claimed_by = auth.uid(), claimed_at = now() where id = p_q;
end $$;

-- Trả lời; tuỳ chọn lưu thành câu hỏi thường gặp (để lần sau AI trả lời được). Trả về id câu hỏi thường gặp (nếu lưu).
create or replace function qa_answer(p_q uuid, p_answer text, p_save_faq boolean default false,
                                     p_faq_question text default null, p_topic text default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_q qa_questions; v_faq uuid;
begin
  select * into v_q from qa_questions where id = p_q;
  if v_q.id is null or not qa_can_answer(v_q.channel_id) then raise exception 'Không tìm thấy câu hỏi'; end if;
  if length(trim(coalesce(p_answer, ''))) = 0 then raise exception 'Chưa nhập câu trả lời'; end if;
  if length(trim(p_answer)) > 4000 then raise exception 'Câu trả lời quá dài (tối đa 4000 ký tự)'; end if;
  update qa_questions set status = 'answered', answer = trim(p_answer), answered_by = auth.uid(), answered_at = now(),
         claimed_by = null, claimed_at = null, helpful = null, updated_at = now()
  where id = p_q;
  if p_save_faq then
    insert into qa_faqs (channel_id, question, answer, topic, source, from_question)
    values (v_q.channel_id, left(coalesce(nullif(trim(coalesce(p_faq_question, '')), ''), v_q.question), 500), trim(p_answer),
            nullif(left(trim(coalesce(p_topic, '')), 80), ''), 'answer', v_q.id)
    returning id into v_faq;
  end if;
  update notifications set read_at = now()
  where kind = 'qa' and read_at is null and ref_id like 'qa:' || p_q || ':%';
  return v_faq;
end $$;

-- Đóng (câu hỏi rác / đã giải quyết ngoài app) hoặc mở lại vào hàng chờ
create or replace function qa_set_status(p_q uuid, p_status text) returns void
language plpgsql security definer set search_path = public as $$
declare v_q qa_questions;
begin
  select * into v_q from qa_questions where id = p_q;
  if v_q.id is null or not qa_can_answer(v_q.channel_id) then raise exception 'Không tìm thấy câu hỏi'; end if;
  if p_status not in ('pending', 'closed') then raise exception 'Trạng thái không hợp lệ'; end if;
  update qa_questions set status = p_status, claimed_by = null, claimed_at = null, updated_at = now() where id = p_q;
  if p_status = 'closed' then
    update notifications set read_at = now() where kind = 'qa' and read_at is null and ref_id like 'qa:' || p_q || ':%';
  end if;
end $$;

create or replace function qa_set_notify(p_channel uuid, p_on boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not qa_can_answer(p_channel) then raise exception 'Bạn không phải giảng viên của trang hỏi đáp này'; end if;
  if p_on then
    delete from qa_mutes where channel_id = p_channel and user_id = auth.uid();
  else
    insert into qa_mutes (channel_id, user_id) values (p_channel, auth.uid()) on conflict do nothing;
  end if;
end $$;

-- ===== 6. CẤP QUYỀN =====
grant select, delete on qa_channels to authenticated;
grant select, insert, update, delete on qa_faqs, qa_sources to authenticated;

revoke execute on function qa_notify(uuid), qa_release_stuck(uuid) from public;
revoke execute on function qa_can_answer(uuid), qa_can_manage(uuid), qa_channel_public(text), qa_ask(text, text, text),
  qa_kb(text), qa_store_ai(text, boolean, text, uuid[], text), qa_tickets(text[]), qa_feedback(text, boolean, text),
  qa_create_channel(text, uuid, text), qa_update_channel(uuid, text, text, boolean, boolean, uuid), qa_regen_code(uuid),
  qa_my_channels(), qa_list(uuid, text), qa_claim(uuid, boolean), qa_answer(uuid, text, boolean, text, text),
  qa_set_status(uuid, text), qa_set_notify(uuid, boolean) from public;
grant execute on function qa_channel_public(text), qa_ask(text, text, text), qa_kb(text),
  qa_store_ai(text, boolean, text, uuid[], text), qa_tickets(text[]), qa_feedback(text, boolean, text) to anon, authenticated;
grant execute on function qa_can_answer(uuid), qa_can_manage(uuid), qa_create_channel(text, uuid, text),
  qa_update_channel(uuid, text, text, boolean, boolean, uuid), qa_regen_code(uuid), qa_my_channels(), qa_list(uuid, text),
  qa_claim(uuid, boolean), qa_answer(uuid, text, boolean, text, text), qa_set_status(uuid, text),
  qa_set_notify(uuid, boolean) to authenticated;

-- >>>>> 0022_an_toan_hieu_nang.sql
-- 0022: Dọn theo cảnh báo an toàn / hiệu năng của Supabase (rà soát 14/12/2026).
--
-- 1. Hàm chưa cố định search_path (cảnh báo "Function Search Path Mutable"): đặt search_path = public, extensions,
--    pg_temp cho mọi hàm trong schema public chưa có, trừ hàm của extension. Giữ cả "extensions" như mặc định của
--    Supabase, nên hàm nào đang gọi pgcrypto không đổi hành vi.
-- 2. Chỉ mục cho khoá ngoại chưa có chỉ mục (cảnh báo "Unindexed foreign keys", 32 chỗ): xoá / lọc theo các cột này nhanh hơn.
-- 3. Hàm trigger thông báo (notify_*) không ai cần gọi thẳng qua API: thu quyền EXECUTE của anon / authenticated
--    (trigger vẫn chạy bình thường, quyền chỉ kiểm lúc tạo trigger).
-- 4. app_schema_version(): trang Quản trị đọc để biết database đã chạy tới file nào.
--
-- Không đổi dữ liệu, không đụng dữ liệu sinh viên. Không phụ thuộc 0021 (hỏi đáp). Nếu chạy file hỏi đáp SAU file này
-- thì chạy lại file này một lần nữa để phủ cả các bảng / hàm hỏi đáp.
-- Chạy lại file này lần nữa vẫn an toàn.

-- 1. search_path cố định
do $do$
declare r record;
begin
  for r in
    select p.oid::regprocedure as sig
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.prokind in ('f', 'p')
      and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')
      and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) c where c like 'search_path=%')
  loop
    begin
      execute format('alter function %s set search_path = public, extensions, pg_temp', r.sig);
    exception when others then
      raise notice 'Bỏ qua hàm % (%)', r.sig, sqlerrm;
    end;
  end loop;
end $do$;

-- 2. Chỉ mục cho mọi khoá ngoại chưa có (kể cả bảng của file sau, nếu chạy lại file này sau khi chạy file đó).
--    Tên chỉ mục: <bảng>_<cột>_fk_idx.
do $do$
declare r record;
begin
  for r in
    select c.conrelid::regclass as tbl, c.conrelid::regclass::text as tname,
           string_agg(quote_ident(a.attname), ', ' order by k.ord) as cols,
           string_agg(a.attname, '_' order by k.ord) as colnames
    from pg_constraint c
    cross join lateral unnest(c.conkey) with ordinality k(attnum, ord)
    join pg_attribute a on a.attrelid = c.conrelid and a.attnum = k.attnum
    where c.contype = 'f' and c.connamespace = 'public'::regnamespace
      and not exists (
        select 1 from pg_index i
        where i.indrelid = c.conrelid
          and (i.indkey::int2[])[0:array_length(c.conkey, 1) - 1] @> c.conkey)
    group by c.oid, c.conrelid
  loop
    execute format('create index if not exists %I on %s (%s)', left(r.tname || '_' || r.colnames, 56) || '_fk_idx', r.tbl, r.cols);
  end loop;
end $do$;

-- 3. Hàm trigger: không gọi thẳng qua API
revoke execute on function notify_dept_event(), notify_task_assigned(), notify_task_comment(), notify_task_status()
  from public, anon, authenticated;

-- 4. Phiên bản database (file migration mới nhất đã chạy). File sau nâng số này.
create or replace function app_schema_version() returns int
language sql stable set search_path = public, extensions, pg_temp as $$ select 22 $$;
revoke execute on function app_schema_version() from public;
grant execute on function app_schema_version() to authenticated;

-- >>>>> 0023_viec_bao_cao.sql
-- 0023: Việc của tôi kiểu Notion + báo cáo tháng (14/12/2026).
--
-- 1. my_item_types: mỗi giảng viên tự tạo loại việc riêng (vd "Học cá nhân", "Nghiên cứu", "Việc khoa").
--    Chỉ người tạo thấy. in_report = việc mới thuộc loại này tự được tick "đưa vào báo cáo" (app đặt sẵn, sửa được).
-- 2. my_items: thêm loại (type_id), trạng thái (todo / doing / done, khớp với done_at sẵn có) và in_report.
-- 3. dept_task_assignees.in_report: mỗi người phụ trách tự tick việc bộ môn của mình vào báo cáo
--    (qua hàm dept_task_set_report, chỉ sửa được dòng của chính mình).
-- 4. my_report(p_from, p_to): dữ liệu báo cáo tháng của người đang đăng nhập: các buổi đã dạy trong kỳ
--    (bỏ buổi ghi "Nghỉ"), việc bộ môn và việc cá nhân đã tick "đưa vào báo cáo" (xong trong kỳ hoặc còn đang làm).
-- 5. app_schema_version() = 23.
--
-- Không đổi dữ liệu cũ (chỉ đặt status = 'done' cho việc đã có done_at). Không đụng dữ liệu sinh viên.
-- Cần chạy sau file 2026-12-14-an-toan-hieu-nang.sql (0022). Chạy lại file này lần nữa vẫn an toàn.

-- 1. Loại việc riêng
create table if not exists my_item_types (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references profiles(id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 60),
  color text not null default 'cyan'
    check (color in ('cyan', 'violet', 'emerald', 'amber', 'rose', 'fuchsia', 'sky', 'lime')),
  in_report boolean not null default false,
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  unique (user_id, name)
);
alter table my_item_types enable row level security;
drop policy if exists my_item_types_own on my_item_types;
create policy my_item_types_own on my_item_types for all
  using (user_id = (select auth.uid()) and is_teacher()) with check (user_id = (select auth.uid()) and is_teacher());
grant select, insert, update, delete on my_item_types to authenticated;

-- 2. Loại, trạng thái, đưa vào báo cáo cho Việc của tôi
alter table my_items add column if not exists type_id uuid references my_item_types(id) on delete set null;
alter table my_items add column if not exists status text not null default 'todo';
alter table my_items add column if not exists in_report boolean not null default false;
do $do$
begin
  if not exists (select 1 from pg_constraint where conname = 'my_items_status_check' and conrelid = 'my_items'::regclass) then
    alter table my_items add constraint my_items_status_check check (status in ('todo', 'doing', 'done'));
  end if;
end $do$;
create index if not exists my_items_type_id_fk_idx on my_items (type_id);
update my_items set status = 'done' where done_at is not null and status <> 'done';

-- Giữ status và done_at khớp nhau: app cũ chỉ đổi done_at, app mới đổi status.
create or replace function my_items_status_sync() returns trigger
language plpgsql set search_path = public, extensions, pg_temp as $$
begin
  if tg_op = 'UPDATE' and new.status is not distinct from old.status and new.done_at is distinct from old.done_at then
    new.status := case when new.done_at is not null then 'done' when old.status = 'done' then 'todo' else old.status end;
  elsif tg_op = 'INSERT' and new.done_at is not null and new.status = 'todo' then
    new.status := 'done';
  end if;
  if new.status = 'done' then new.done_at := coalesce(new.done_at, now()); else new.done_at := null; end if;
  if new.type_id is not null and not exists (select 1 from my_item_types t where t.id = new.type_id and t.user_id = new.user_id) then
    raise exception 'Loại việc không phải của thầy/cô';
  end if;
  return new;
end $$;
drop trigger if exists my_items_status_sync on my_items;
create trigger my_items_status_sync before insert or update on my_items for each row execute function my_items_status_sync();
revoke execute on function my_items_status_sync() from public, anon, authenticated;

-- 3. Việc bộ môn: người phụ trách tự tick vào báo cáo của mình
alter table dept_task_assignees add column if not exists in_report boolean not null default false;

create or replace function dept_task_set_report(p_task uuid, p_on boolean) returns void
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
begin
  update dept_task_assignees set in_report = coalesce(p_on, false) where task_id = p_task and user_id = auth.uid();
  if not found then raise exception 'Chỉ người phụ trách việc này mới đưa vào báo cáo của mình được'; end if;
end $$;
revoke execute on function dept_task_set_report(uuid, boolean) from public, anon;
grant execute on function dept_task_set_report(uuid, boolean) to authenticated;

-- 4. Dữ liệu báo cáo tháng
create or replace function my_report(p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = public, extensions, pg_temp as $$
declare
  me uuid := auth.uid();
  v_today date := (now() at time zone 'Asia/Ho_Chi_Minh')::date;
  lo timestamptz := (p_from::timestamp at time zone 'Asia/Ho_Chi_Minh');
  hi timestamptz := ((p_to + 1)::timestamp at time zone 'Asia/Ho_Chi_Minh');
begin
  if me is null or not is_teacher() then raise exception 'Chỉ giảng viên dùng được'; end if;
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 92 then
    raise exception 'Chọn khoảng thời gian tối đa 3 tháng';
  end if;
  return jsonb_build_object(
    'sessions', coalesce((
      select jsonb_agg(jsonb_build_object(
               'date', s.date, 'no', s.no, 'class_id', c.id, 'section_code', c.section_code, 'school', c.school,
               'course_name', co.name, 'period_from', coalesce(s.period_from, cs.period_from),
               'period_to', coalesce(s.period_to, cs.period_to), 'topic', s.topic, 'note', s.note)
             order by s.date, c.section_code, s.no)
      from sessions s
      join classes c on c.id = s.class_id
      join semesters se on se.id = c.semester_id
      join courses co on co.id = c.course_id
      left join class_schedules cs on cs.id = s.schedule_id
      where se.teacher_id = me and s.date between p_from and least(p_to, v_today)
        and coalesce(s.note, '') !~* '^\s*nghỉ'), '[]'::jsonb),
    'dept_tasks', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', t.id, 'title', t.title, 'status', t.status, 'due_at', t.due_at, 'completed_at', t.completed_at,
               'department', d.name, 'category', tc.name)
             order by t.completed_at nulls last, t.due_at nulls last, t.title)
      from dept_tasks t
      join dept_task_assignees a on a.task_id = t.id and a.user_id = me and a.in_report
      join departments d on d.id = t.department_id
      left join task_categories tc on tc.id = t.category_id
      where (t.status = 'done' and t.completed_at >= lo and t.completed_at < hi)
         or (t.status <> 'done' and t.created_at < hi)), '[]'::jsonb),
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', i.id, 'kind', i.kind, 'title', i.title, 'notes', i.notes, 'status', i.status, 'starts_at', i.starts_at,
               'done_at', i.done_at, 'type', ty.name)
             order by ty.sort_order nulls last, ty.name nulls last, i.done_at nulls last, i.starts_at nulls last, i.title)
      from my_items i
      left join my_item_types ty on ty.id = i.type_id
      where i.user_id = me and i.in_report
        and ((i.kind = 'event' and i.starts_at >= lo and i.starts_at < hi)
          or (i.kind = 'task' and i.status = 'done' and i.done_at >= lo and i.done_at < hi)
          or (i.kind = 'task' and i.status <> 'done' and i.created_at < hi))), '[]'::jsonb)
  );
end $$;
revoke execute on function my_report(date, date) from public, anon;
grant execute on function my_report(date, date) to authenticated;

-- 5. Phiên bản database
create or replace function app_schema_version() returns int
language sql stable set search_path = public, extensions, pg_temp as $$ select 23 $$;
revoke execute on function app_schema_version() from public, anon;
grant execute on function app_schema_version() to authenticated;

-- >>>>> 0024_rls_nhanh_hon.sql
-- 0024: Chính sách RLS chạy nhanh hơn (tối ưu 14/12/2026, theo cảnh báo "Auth RLS Initialization Plan" của Supabase).
--
-- Trong chính sách RLS, auth.uid() và các hàm không tham số (is_teacher(), is_admin(), my_student_id(),
-- can_edit_grade_rules()) bị tính lại cho TỪNG dòng. Bọc thành (select …) thì Postgres tính một lần cho cả câu truy vấn.
-- Kết quả lọc y hệt, chỉ nhanh hơn khi bảng nhiều dòng (danh sách lớp, điểm danh, thông báo…).
--
-- Cách làm: duyệt mọi chính sách trong schema public, viết lại biểu thức USING / WITH CHECK bằng ALTER POLICY
-- (không xoá chính sách, không đổi dữ liệu). Chỗ nào đã bọc (select …) thì giữ nguyên.
-- Chạy lại file này lần nữa vẫn an toàn (lần sau không còn gì để đổi).

do $do$
declare
  r record;
  q text;
  c text;
  stmt text;
  -- auth.uid() và hàm không tham số, chưa đứng sau "select "
  pat constant text := '(?<![Ss][Ee][Ll][Ee][Cc][Tt] )(\m(auth\.uid|is_teacher|is_admin|my_student_id|can_edit_grade_rules)\(\))';
begin
  for r in
    select tablename, policyname, cmd, qual, with_check
    from pg_policies
    where schemaname = 'public'
  loop
    q := case when r.qual is null then null else regexp_replace(r.qual, pat, '(select \1)', 'g') end;
    c := case when r.with_check is null then null else regexp_replace(r.with_check, pat, '(select \1)', 'g') end;
    if q is not distinct from r.qual and c is not distinct from r.with_check then
      continue;
    end if;
    stmt := format('alter policy %I on public.%I', r.policyname, r.tablename);
    if q is not null and r.cmd <> 'INSERT' then
      stmt := stmt || format(' using (%s)', q);
    end if;
    if c is not null and r.cmd not in ('SELECT', 'DELETE') then
      stmt := stmt || format(' with check (%s)', c);
    end if;
    execute stmt;
  end loop;
end $do$;

-- Phiên bản database
create or replace function app_schema_version() returns int
language sql stable set search_path = public, extensions, pg_temp as $$ select 24 $$;
revoke execute on function app_schema_version() from public, anon;
grant execute on function app_schema_version() to authenticated;

-- >>>>> 0025_danh_muc_menu.sql
-- 0025: Danh mục việc tự đặt + menu riêng của từng giảng viên (15/12/2026).
--
-- 1. my_item_types.parent_id: mục con trong danh mục việc (2 cấp: danh mục → mục con), vd Nghiên cứu → Bài báo.
--    Tên chỉ cần khác nhau trong cùng một danh mục (hai danh mục khác nhau có thể cùng có mục "Khác").
--    Xoá danh mục thì xoá luôn các mục con của nó; việc đã gắn vẫn giữ, chỉ thành chưa phân loại (như trước).
-- 2. my_item_types_reorder(ids): đổi thứ tự danh mục / mục con trong một lần gọi (chỉ sửa được của mình).
-- 3. user_prefs: tuỳ chọn riêng của từng người (hiện có: thứ tự và các mục ẩn trên menu). Chỉ chính người đó đọc / sửa.
-- 4. my_report(): tên loại kèm danh mục cha.
-- 5. app_schema_version() = 25.
--
-- Chỉ thêm cột / bảng / hàm, không xoá dữ liệu. Ràng buộc tên cũ (user_id, name) được thay bằng chỉ mục
-- duy nhất theo (user_id, danh mục cha, name), lỏng hơn nên dữ liệu cũ luôn hợp lệ.
-- Cần chạy sau 0024. Chạy lại file này lần nữa vẫn an toàn.

-- 1. Mục con
alter table my_item_types add column if not exists parent_id uuid references my_item_types(id) on delete cascade;
create index if not exists my_item_types_parent_id_fk_idx on my_item_types (parent_id);
alter table my_item_types drop constraint if exists my_item_types_user_id_name_key;
create unique index if not exists my_item_types_name_uq
  on my_item_types (user_id, coalesce(parent_id, '00000000-0000-0000-0000-000000000000'::uuid), name);

-- Chỉ 2 cấp; mục cha phải là danh mục chính của chính người đó.
create or replace function my_item_types_check() returns trigger
language plpgsql set search_path = public, extensions, pg_temp as $$
begin
  new.name := trim(new.name);
  if new.parent_id is not null then
    if new.parent_id = new.id then raise exception 'Danh mục không thể là mục con của chính nó'; end if;
    if not exists (select 1 from my_item_types p where p.id = new.parent_id and p.user_id = new.user_id and p.parent_id is null) then
      raise exception 'Mục con chỉ đặt được dưới một danh mục chính của thầy/cô';
    end if;
    if tg_op = 'UPDATE' and exists (select 1 from my_item_types c where c.parent_id = new.id) then
      raise exception 'Danh mục này đang có mục con nên không chuyển thành mục con được';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists my_item_types_check on my_item_types;
create trigger my_item_types_check before insert or update on my_item_types for each row execute function my_item_types_check();
revoke execute on function my_item_types_check() from public, anon, authenticated;

-- 2. Đổi thứ tự (chạy với quyền người gọi: RLS chỉ cho sửa dòng của mình)
create or replace function my_item_types_reorder(p_ids uuid[]) returns void
language sql security invoker set search_path = public, extensions, pg_temp as $$
  update my_item_types t set sort_order = o.ord - 1
  from unnest(p_ids) with ordinality as o(id, ord)
  where t.id = o.id and t.sort_order is distinct from o.ord - 1;
$$;
revoke execute on function my_item_types_reorder(uuid[]) from public, anon;
grant execute on function my_item_types_reorder(uuid[]) to authenticated;

-- 3. Tuỳ chọn riêng
create table if not exists user_prefs (
  user_id uuid primary key default auth.uid() references profiles(id) on delete cascade,
  nav jsonb not null default '{}'::jsonb check (jsonb_typeof(nav) = 'object' and length(nav::text) <= 2000),
  updated_at timestamptz not null default now()
);
alter table user_prefs enable row level security;
drop policy if exists user_prefs_own on user_prefs;
create policy user_prefs_own on user_prefs for all
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
grant select, insert, update, delete on user_prefs to authenticated;

-- 4. Báo cáo tháng: tên loại có cả danh mục cha ("Nghiên cứu › Bài báo"), xếp theo thứ tự thầy/cô đặt
create or replace function my_report(p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = public, extensions, pg_temp as $$
declare
  me uuid := auth.uid();
  v_today date := (now() at time zone 'Asia/Ho_Chi_Minh')::date;
  lo timestamptz := (p_from::timestamp at time zone 'Asia/Ho_Chi_Minh');
  hi timestamptz := ((p_to + 1)::timestamp at time zone 'Asia/Ho_Chi_Minh');
begin
  if me is null or not is_teacher() then raise exception 'Chỉ giảng viên dùng được'; end if;
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 92 then
    raise exception 'Chọn khoảng thời gian tối đa 3 tháng';
  end if;
  return jsonb_build_object(
    'sessions', coalesce((
      select jsonb_agg(jsonb_build_object(
               'date', s.date, 'no', s.no, 'class_id', c.id, 'section_code', c.section_code, 'school', c.school,
               'course_name', co.name, 'period_from', coalesce(s.period_from, cs.period_from),
               'period_to', coalesce(s.period_to, cs.period_to), 'topic', s.topic, 'note', s.note)
             order by s.date, c.section_code, s.no)
      from sessions s
      join classes c on c.id = s.class_id
      join semesters se on se.id = c.semester_id
      join courses co on co.id = c.course_id
      left join class_schedules cs on cs.id = s.schedule_id
      where se.teacher_id = me and s.date between p_from and least(p_to, v_today)
        and coalesce(s.note, '') !~* '^\s*nghỉ'), '[]'::jsonb),
    'dept_tasks', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', t.id, 'title', t.title, 'status', t.status, 'due_at', t.due_at, 'completed_at', t.completed_at,
               'department', d.name, 'category', tc.name)
             order by t.completed_at nulls last, t.due_at nulls last, t.title)
      from dept_tasks t
      join dept_task_assignees a on a.task_id = t.id and a.user_id = me and a.in_report
      join departments d on d.id = t.department_id
      left join task_categories tc on tc.id = t.category_id
      where (t.status = 'done' and t.completed_at >= lo and t.completed_at < hi)
         or (t.status <> 'done' and t.created_at < hi)), '[]'::jsonb),
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', i.id, 'kind', i.kind, 'title', i.title, 'notes', i.notes, 'status', i.status, 'starts_at', i.starts_at,
               'done_at', i.done_at,
               'type', case when tp.id is null then ty.name else tp.name || ' › ' || ty.name end)
             order by coalesce(tp.sort_order, ty.sort_order) nulls last, coalesce(tp.name, ty.name) nulls last, tp.id is not null,
               ty.sort_order, ty.name, i.done_at nulls last, i.starts_at nulls last, i.title)
      from my_items i
      left join my_item_types ty on ty.id = i.type_id
      left join my_item_types tp on tp.id = ty.parent_id
      where i.user_id = me and i.in_report
        and ((i.kind = 'event' and i.starts_at >= lo and i.starts_at < hi)
          or (i.kind = 'task' and i.status = 'done' and i.done_at >= lo and i.done_at < hi)
          or (i.kind = 'task' and i.status <> 'done' and i.created_at < hi))), '[]'::jsonb)
  );
end $$;
revoke execute on function my_report(date, date) from public, anon;
grant execute on function my_report(date, date) to authenticated;

-- 5. Phiên bản database
create or replace function app_schema_version() returns int
language sql stable set search_path = public, extensions, pg_temp as $$ select 25 $$;
revoke execute on function app_schema_version() from public, anon;
grant execute on function app_schema_version() to authenticated;

-- >>>>> 0026_dau_muc_nhieu_cap.sql
-- 0026: Đầu mục nhiều cấp, tự đặt theo từng giảng viên (15/12/2026).
--
-- 1. tree_guard(): kiểm tra chung cho mọi bảng đầu mục dạng cây: không vòng lặp, tối đa 5 cấp,
--    mục cha phải cùng "chủ" (cùng người / cùng bộ môn / cùng lớp).
-- 2. my_item_types: bỏ giới hạn 2 cấp (nay tối đa 5 cấp, chuyển được cả nhánh), thêm cột hidden (ẩn khỏi bộ lọc / ô chọn).
--    my_item_type_path(): tên đầy đủ "Nghiên cứu › Bài báo › Hội thảo" cho báo cáo tháng.
-- 3. task_categories (nhóm việc bộ môn): thêm parent_id, hidden, đổi thứ tự một lần; tên chỉ cần khác trong cùng mục cha.
-- 4. class_sections: mục riêng của giảng viên trong từng lớp (ghi chú, tài liệu, kế hoạch…), cây nhiều cấp.
--    Chỉ giảng viên của lớp đọc / sửa.
-- 5. user_prefs.layout: tuỳ chọn bố cục riêng (đổi tên, thứ tự, ẩn các thẻ trong trang lớp).
-- 6. my_report(): tên loại đầy đủ theo cây. app_schema_version() = 26.
--
-- Chỉ thêm cột / bảng / hàm; ràng buộc tên cũ của task_categories được thay bằng chỉ mục lỏng hơn
-- (theo mục cha), nên dữ liệu cũ luôn hợp lệ. Không xoá dữ liệu. Chạy lại file này lần nữa vẫn an toàn.

-- 1. Kiểm tra cây dùng chung. Tham số trigger: tên cột "chủ" phải trùng giữa mục và mục cha.
create or replace function tree_guard() returns trigger
language plpgsql set search_path = public, extensions, pg_temp as $$
declare
  tbl text := tg_table_name;
  owner_col text := tg_argv[0];
  max_depth constant int := 5;
  v_owner uuid;
  p_owner uuid;
  up_depth int := 1;
  down_height int := 0;
  loops boolean := false;
begin
  new.name := trim(new.name);
  if new.parent_id is not null then
    if new.parent_id = new.id then raise exception 'Đầu mục không thể nằm trong chính nó'; end if;
    execute format('select ($1).%I', owner_col) into v_owner using new;
    execute format('select %I from %I where id = $1', owner_col, tbl) into p_owner using new.parent_id;
    if p_owner is null or p_owner is distinct from v_owner then
      raise exception 'Mục cha không thuộc cùng chỗ với mục này';
    end if;
    -- tổ tiên của mục cha (cả mục cha): số cấp phía trên, và có gặp lại chính mục này không (vòng lặp)
    execute format($q$
      with recursive up(id, parent_id, d) as (
        select id, parent_id, 1 from %1$I where id = $1
        union all
        select t.id, t.parent_id, up.d + 1 from %1$I t join up on t.id = up.parent_id where up.d < 50)
      select max(d) + 1, coalesce(bool_or(id = $2), false) from up$q$, tbl)
      into up_depth, loops using new.parent_id, new.id;
    if loops then raise exception 'Không chuyển được đầu mục vào bên trong mục con của chính nó'; end if;
  end if;
  if tg_op = 'UPDATE' then
    execute format($q$
      with recursive down(id, h) as (
        select id, 1 from %1$I where parent_id = $1
        union all
        select t.id, down.h + 1 from %1$I t join down on t.parent_id = down.id where down.h < 50)
      select coalesce(max(h), 0) from down$q$, tbl)
      into down_height using new.id;
  end if;
  if up_depth + down_height > max_depth then
    raise exception 'Tối đa % cấp đầu mục', max_depth;
  end if;
  return new;
end $$;
revoke execute on function tree_guard() from public, anon, authenticated;

-- 2. Danh mục việc của tôi: nhiều cấp, ẩn được
alter table my_item_types add column if not exists hidden boolean not null default false;
drop trigger if exists my_item_types_check on my_item_types;
create trigger my_item_types_check before insert or update of parent_id, name on my_item_types
  for each row execute function tree_guard('user_id');

-- Tên đầy đủ + khoá sắp xếp theo cây (để báo cáo xếp đúng thứ tự thầy/cô đặt)
create or replace function my_item_type_path(p_id uuid) returns table (path text, sort_key text)
language sql stable set search_path = public, extensions, pg_temp as $$
  with recursive up(id, parent_id, name, sort_order, d) as (
    select id, parent_id, name, sort_order, 1 from my_item_types where id = p_id
    union all
    select t.id, t.parent_id, t.name, t.sort_order, up.d + 1 from my_item_types t join up on t.id = up.parent_id where up.d < 10)
  select string_agg(name, ' › ' order by d desc),
         string_agg(lpad(sort_order::text, 6, '0') || lower(name), '/' order by d desc)
  from up having count(*) > 0
$$;
revoke execute on function my_item_type_path(uuid) from public, anon;
grant execute on function my_item_type_path(uuid) to authenticated;

-- 3. Nhóm việc bộ môn: nhiều cấp
alter table task_categories add column if not exists parent_id uuid references task_categories(id) on delete cascade;
alter table task_categories add column if not exists hidden boolean not null default false;
create index if not exists task_categories_parent_id_fk_idx on task_categories (parent_id);
alter table task_categories drop constraint if exists task_categories_department_id_name_key;
create unique index if not exists task_categories_name_uq
  on task_categories (department_id, coalesce(parent_id, '00000000-0000-0000-0000-000000000000'::uuid), name);
drop trigger if exists task_categories_tree on task_categories;
create trigger task_categories_tree before insert or update of parent_id, name on task_categories
  for each row execute function tree_guard('department_id');

create or replace function task_categories_reorder(p_ids uuid[]) returns void
language sql security invoker set search_path = public, extensions, pg_temp as $$
  update task_categories t set sort_order = o.ord - 1
  from unnest(p_ids) with ordinality as o(id, ord)
  where t.id = o.id and t.sort_order is distinct from o.ord - 1;
$$;
revoke execute on function task_categories_reorder(uuid[]) from public, anon;
grant execute on function task_categories_reorder(uuid[]) to authenticated;

-- 4. Mục riêng trong lớp
create table if not exists class_sections (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references classes(id) on delete cascade,
  parent_id uuid references class_sections(id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 120),
  body text not null default '' check (length(body) <= 20000),
  color text not null default 'violet'
    check (color in ('cyan', 'violet', 'emerald', 'amber', 'rose', 'fuchsia', 'sky', 'lime')),
  sort_order int not null default 0,
  hidden boolean not null default false,
  created_by uuid references profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists class_sections_class on class_sections (class_id, parent_id, sort_order);
create index if not exists class_sections_parent_id_fk_idx on class_sections (parent_id);
create index if not exists class_sections_created_by_fk_idx on class_sections (created_by);
alter table class_sections enable row level security;
drop policy if exists class_sections_teacher on class_sections;
create policy class_sections_teacher on class_sections for all
  using (owns_class(class_id)) with check (owns_class(class_id));
grant select, insert, update, delete on class_sections to authenticated;
drop trigger if exists class_sections_tree on class_sections;
create trigger class_sections_tree before insert or update of parent_id, name on class_sections
  for each row execute function tree_guard('class_id');

create or replace function class_sections_reorder(p_ids uuid[]) returns void
language sql security invoker set search_path = public, extensions, pg_temp as $$
  update class_sections t set sort_order = o.ord - 1
  from unnest(p_ids) with ordinality as o(id, ord)
  where t.id = o.id and t.sort_order is distinct from o.ord - 1;
$$;
revoke execute on function class_sections_reorder(uuid[]) from public, anon;
grant execute on function class_sections_reorder(uuid[]) to authenticated;

-- 5. Bố cục riêng
alter table user_prefs add column if not exists layout jsonb not null default '{}'::jsonb;
alter table user_prefs drop constraint if exists user_prefs_layout_check;
alter table user_prefs add constraint user_prefs_layout_check
  check (jsonb_typeof(layout) = 'object' and length(layout::text) <= 8000);

-- 6. Báo cáo tháng: tên loại đầy đủ theo cây
create or replace function my_report(p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = public, extensions, pg_temp as $$
declare
  me uuid := auth.uid();
  v_today date := (now() at time zone 'Asia/Ho_Chi_Minh')::date;
  lo timestamptz := (p_from::timestamp at time zone 'Asia/Ho_Chi_Minh');
  hi timestamptz := ((p_to + 1)::timestamp at time zone 'Asia/Ho_Chi_Minh');
begin
  if me is null or not is_teacher() then raise exception 'Chỉ giảng viên dùng được'; end if;
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 92 then
    raise exception 'Chọn khoảng thời gian tối đa 3 tháng';
  end if;
  return jsonb_build_object(
    'sessions', coalesce((
      select jsonb_agg(jsonb_build_object(
               'date', s.date, 'no', s.no, 'class_id', c.id, 'section_code', c.section_code, 'school', c.school,
               'course_name', co.name, 'period_from', coalesce(s.period_from, cs.period_from),
               'period_to', coalesce(s.period_to, cs.period_to), 'topic', s.topic, 'note', s.note)
             order by s.date, c.section_code, s.no)
      from sessions s
      join classes c on c.id = s.class_id
      join semesters se on se.id = c.semester_id
      join courses co on co.id = c.course_id
      left join class_schedules cs on cs.id = s.schedule_id
      where se.teacher_id = me and s.date between p_from and least(p_to, v_today)
        and coalesce(s.note, '') !~* '^\s*nghỉ'), '[]'::jsonb),
    'dept_tasks', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', t.id, 'title', t.title, 'status', t.status, 'due_at', t.due_at, 'completed_at', t.completed_at,
               'department', d.name, 'category', tc.name)
             order by t.completed_at nulls last, t.due_at nulls last, t.title)
      from dept_tasks t
      join dept_task_assignees a on a.task_id = t.id and a.user_id = me and a.in_report
      join departments d on d.id = t.department_id
      left join task_categories tc on tc.id = t.category_id
      where (t.status = 'done' and t.completed_at >= lo and t.completed_at < hi)
         or (t.status <> 'done' and t.created_at < hi)), '[]'::jsonb),
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', i.id, 'kind', i.kind, 'title', i.title, 'notes', i.notes, 'status', i.status, 'starts_at', i.starts_at,
               'done_at', i.done_at,
               'type', tp.path)
             order by tp.sort_key nulls last, i.done_at nulls last, i.starts_at nulls last, i.title)
      from my_items i
      left join lateral my_item_type_path(i.type_id) tp on true
      where i.user_id = me and i.in_report
        and ((i.kind = 'event' and i.starts_at >= lo and i.starts_at < hi)
          or (i.kind = 'task' and i.status = 'done' and i.done_at >= lo and i.done_at < hi)
          or (i.kind = 'task' and i.status <> 'done' and i.created_at < hi))), '[]'::jsonb)
  );
end $$;
revoke execute on function my_report(date, date) from public, anon;
grant execute on function my_report(date, date) to authenticated;

-- 7. Phiên bản database
create or replace function app_schema_version() returns int
language sql stable set search_path = public, extensions, pg_temp as $$ select 26 $$;
revoke execute on function app_schema_version() from public, anon;
grant execute on function app_schema_version() to authenticated;

-- >>>>> 0027_kho_minh_chung.sql
-- 0027: Kho minh chứng gắn với công việc (17/12/2026).
--
-- Thầy muốn quản lý công việc là chính, mỗi việc lưu được file, ảnh làm minh chứng để sau này dùng lại
-- (kê khai cuối năm, báo cáo, hồ sơ). Một minh chứng gắn với:
--   • một việc của tôi (my_items, việc riêng: chỉ chủ việc thấy), hoặc
--   • một công việc bộ môn (dept_tasks), hoặc
--   • không gắn việc nào (để riêng trong kho).
-- Quyền xem (theo yêu cầu của thầy: mỗi người chỉ thấy minh chứng mình tải lên, trưởng bộ môn xem được tổng hợp):
--   • người tải lên luôn thấy, sửa, xoá minh chứng của mình;
--   • minh chứng của công việc bộ môn: trưởng / phó bộ môn (role head) và quản trị xem được, không sửa, không xoá;
--   • minh chứng của việc riêng hoặc để riêng trong kho: chỉ người tải lên. Thành viên khác không thấy.
--   (Gắn thẻ người cùng làm và xác nhận sẽ thêm ở bước sau.)
-- Xoá việc KHÔNG xoá minh chứng: minh chứng còn trong kho, chỉ bỏ liên kết với việc.
-- File: Cloudflare R2 (hoặc bucket riêng tư "evidence" trên Supabase khi chưa có R2), đường dẫn
--   mc/<id người tải lên>/<ngẫu nhiên>_<tên file>, tối đa 50 MB / file.
-- Không có cột nào cho số CCCD, số tài khoản hay dữ liệu nhạy cảm; không có dữ liệu sinh viên.
--
-- Chỉ thêm bảng / hàm / chính sách; r2_check() được viết lại, giữ nguyên luật cũ và thêm nhánh minh chứng.
-- app_schema_version() = 27. Cần chạy sau 0026. Chạy lại file này lần nữa vẫn an toàn.

-- 1. Bảng minh chứng
create table if not exists evidence (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references profiles(id) on delete cascade,
  item_id uuid references my_items(id) on delete set null,
  task_id uuid references dept_tasks(id) on delete set null,
  kind text not null check (kind in ('file', 'link')),
  category text not null default 'khac'
    check (category in ('quyet_dinh', 'giay_moi', 'anh', 'xuat_ban', 'toan_van', 'chung_nhan', 'bien_ban', 'khac')),
  title text not null check (length(trim(title)) between 1 and 300),
  note text check (note is null or length(note) <= 2000),
  happened_on date,
  storage text check (storage is null or storage in ('supabase', 'r2')),
  storage_path text unique,
  size_bytes bigint check (size_bytes is null or size_bytes between 0 and 52428800),
  mime text check (mime is null or length(mime) <= 200),
  url text check (url is null or (url ~* '^https?://' and length(url) <= 2000)),
  created_at timestamptz not null default now(),
  check (item_id is null or task_id is null),
  check ((kind = 'file' and storage_path is not null and storage is not null and url is null)
      or (kind = 'link' and url is not null and storage_path is null)),
  check (storage_path is null or storage_path like 'mc/' || owner_id::text || '/%')
);
create index if not exists evidence_owner_id_fk_idx on evidence (owner_id, created_at desc);
create index if not exists evidence_item_id_fk_idx on evidence (item_id);
create index if not exists evidence_task_id_fk_idx on evidence (task_id);

-- Ai đọc được một minh chứng (dùng cho RLS của bảng và của file).
create or replace function evidence_visible(p_owner uuid, p_task uuid) returns boolean
language sql stable security definer set search_path = public, extensions, pg_temp as $$
  select is_teacher() and (p_owner = auth.uid() or (p_task is not null and can_manage_dept(dept_of_task(p_task))))
$$;

alter table evidence enable row level security;
drop policy if exists evidence_read on evidence;
drop policy if exists evidence_insert on evidence;
drop policy if exists evidence_update on evidence;
drop policy if exists evidence_delete on evidence;
create policy evidence_read on evidence for select
  using (owner_id = (select auth.uid()) and (select is_teacher())
         or task_id is not null and evidence_visible(owner_id, task_id));
-- Chỉ gắn vào việc riêng của chính mình, hoặc công việc của bộ môn mình là thành viên.
create policy evidence_insert on evidence for insert
  with check (owner_id = (select auth.uid()) and (select is_teacher())
    and (item_id is null or exists (select 1 from my_items i where i.id = item_id and i.user_id = (select auth.uid())))
    and (task_id is null or is_dept_member(dept_of_task(task_id))));
create policy evidence_update on evidence for update
  using (owner_id = (select auth.uid()) and (select is_teacher()))
  with check (owner_id = (select auth.uid()) and (select is_teacher())
    and (item_id is null or exists (select 1 from my_items i where i.id = item_id and i.user_id = (select auth.uid())))
    and (task_id is null or is_dept_member(dept_of_task(task_id))));
create policy evidence_delete on evidence for delete
  using (owner_id = (select auth.uid()) and (select is_teacher()));
grant select, insert, delete on evidence to authenticated;
-- Không cho đổi người tải lên, loại, đường dẫn file: chỉ sửa thông tin mô tả và việc gắn kèm.
revoke update on evidence from authenticated;
grant update (item_id, task_id, category, title, note, happened_on, url) on evidence to authenticated;

-- 2. File: người tải lên (phần thứ 2 của đường dẫn mc/<id>/<tên>)
create or replace function storage_evidence_owner(p_name text) returns uuid
language sql immutable set search_path = public, extensions, pg_temp as $$
  select case when split_part(p_name, '/', 1) = 'mc'
               and split_part(p_name, '/', 2) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
              then split_part(p_name, '/', 2)::uuid end
$$;

create or replace function evidence_can_read(p_name text) returns boolean
language sql stable security definer set search_path = public, extensions, pg_temp as $$
  select is_teacher() and (
    storage_evidence_owner(p_name) = auth.uid()
    or exists (select 1 from evidence e where e.storage_path = p_name and e.task_id is not null
               and evidence_visible(e.owner_id, e.task_id)))
$$;

create or replace function evidence_can_write(p_name text) returns boolean
language sql stable security definer set search_path = public, extensions, pg_temp as $$
  select is_teacher() and storage_evidence_owner(p_name) = auth.uid()
$$;

-- Bucket riêng tư khi chưa cấu hình R2.
insert into storage.buckets (id, name, public, file_size_limit)
values ('evidence', 'evidence', false, 52428800)
on conflict (id) do nothing;
drop policy if exists evidence_files_read on storage.objects;
drop policy if exists evidence_files_insert on storage.objects;
drop policy if exists evidence_files_delete on storage.objects;
create policy evidence_files_read on storage.objects for select to authenticated
  using (bucket_id = 'evidence' and evidence_can_read(name));
create policy evidence_files_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'evidence' and evidence_can_write(name));
create policy evidence_files_delete on storage.objects for delete to authenticated
  using (bucket_id = 'evidence' and evidence_can_write(name));

-- 3. r2_check: giữ nguyên luật của 0013, thêm đường dẫn minh chứng mc/<id>/<tên file> (3 phần).
create or replace function r2_check(p_action text, p_key text, p_size bigint default null)
returns bigint
language plpgsql stable security definer set search_path = public, extensions, pg_temp as $$
declare
  parts text[] := string_to_array(p_key, '/');
  n int := coalesce(array_length(parts, 1), 0);
  a record;
  v_ext text;
  v_max bigint;
begin
  if p_action not in ('write', 'read', 'delete') then raise exception 'Thao tác không hợp lệ'; end if;
  if p_key is null or p_key !~ '^[A-Za-z0-9._/-]+$' or p_key ~ '(^|/)\.\.?(/|$)' or p_key like '%//%' then
    raise exception 'Đường dẫn file không hợp lệ';
  end if;

  if n = 4 then
    -- ----- bài nộp của sinh viên -----
    if p_action = 'read' then
      if owns_class(storage_class_of(p_key)) or storage_student_can_read(p_key) then return 0; end if;
    elsif p_action = 'delete' then
      if owns_class(storage_class_of(p_key)) then return 0; end if;
    else
      if storage_student_can_write(p_key) then
        select * into a from assignments where id::text = parts[3];
        v_max := least(a.max_file_mb, 50)::bigint * 1048576;
        if p_size is null or p_size <= 0 then raise exception 'File rỗng'; end if;
        if p_size > v_max then raise exception 'File vượt giới hạn % MB', least(a.max_file_mb, 50); end if;
        v_ext := lower(substring(parts[4] from '\.([A-Za-z0-9]+)$'));
        if coalesce(array_length(a.accept, 1), 0) > 0 and (v_ext is null or not v_ext = any (a.accept)) then
          raise exception 'Bài này chỉ nhận file %', array_to_string(a.accept, ', ');
        end if;
        return v_max;
      end if;
    end if;
  elsif n = 3 and parts[1] = 'mc' then
    -- ----- minh chứng (0027) -----
    if p_action = 'read' then
      if evidence_can_read(p_key) then return 0; end if;
    elsif p_action = 'delete' then
      if evidence_can_write(p_key) then return 0; end if;
    else
      if evidence_can_write(p_key) then
        if p_size is null or p_size <= 0 then raise exception 'File rỗng'; end if;
        if p_size > 52428800 then raise exception 'File vượt giới hạn 50 MB'; end if;
        return 52428800;
      end if;
    end if;
  elsif n = 2 then
    -- ----- kho tài liệu / đính kèm của bộ môn -----
    if p_action = 'read' then
      if is_dept_member(storage_dept_of(p_key)) then return 0; end if;
    elsif p_action = 'delete' then
      if storage_dept_can_delete(p_key) then return 0; end if;
    else
      if is_dept_member(storage_dept_of(p_key)) then
        if p_size is null or p_size <= 0 then raise exception 'File rỗng'; end if;
        if p_size > 52428800 then raise exception 'File vượt giới hạn 50 MB'; end if;
        return 52428800;
      end if;
    end if;
  end if;
  raise exception 'Không có quyền với file này';
end $$;

revoke execute on function evidence_visible(uuid, uuid), storage_evidence_owner(text), evidence_can_read(text),
  evidence_can_write(text), r2_check(text, text, bigint) from public, anon;
grant execute on function evidence_visible(uuid, uuid), storage_evidence_owner(text), evidence_can_read(text),
  evidence_can_write(text), r2_check(text, text, bigint) to authenticated;

-- 4. Phiên bản database
create or replace function app_schema_version() returns int
language sql stable set search_path = public, extensions, pg_temp as $$ select 27 $$;
revoke execute on function app_schema_version() from public, anon;
grant execute on function app_schema_version() to authenticated;

-- >>>>> 0028_gan_the_minh_chung.sql
-- 0028: Gắn thẻ người cùng làm vào minh chứng và xác nhận (17/12/2026).
--
-- Việc chung (hội thảo, coi thi, bài báo nhiều tác giả…): một người tải minh chứng lên rồi gắn thẻ người cùng làm.
--   • Người được gắn thẻ là giảng viên cùng bộ môn với người tải lên. Người ngoài (sinh viên, đồng tác giả trường khác)
--     ghi bằng tên, không có tài khoản, không cần xác nhận.
--   • Người được gắn thẻ nhận thông báo trong app (không gửi email) và thấy minh chứng trong mục "Chờ xác nhận":
--     chỉ thấy tên, loại, ngày, người tải lên. Bấm "Đúng là tôi" thì minh chứng (cả file) vào kho của họ;
--     bấm "Không phải tôi" thì người tải lên được báo.
--   • Mỗi thẻ có vai trò (chủ trì, tác giả chính, đồng tác giả, hướng dẫn, thành viên, khác) và tỷ lệ % (không bắt buộc)
--     để dùng khi kê khai. Người tải lên cũng ghi được vai trò, tỷ lệ của mình (cột mới trên evidence).
-- Quyền: người tải lên thêm / xoá / sửa vai trò thẻ; người được gắn thẻ đổi trạng thái, vai trò, tỷ lệ của chính mình.
-- Người đã xác nhận xem được minh chứng và danh sách người cùng làm, không sửa, không xoá minh chứng.
-- Không có cột CCCD, số tài khoản; không có dữ liệu sinh viên ngoài tên người ngoài do giảng viên tự ghi.
--
-- Chỉ thêm bảng / cột / hàm / chính sách; viết lại evidence_read, evidence_can_read() và ràng buộc loại thông báo
-- (giữ nguyên các loại cũ, thêm 'evidence'). app_schema_version() = 28. Cần chạy sau 0027. Chạy lại vẫn an toàn.

-- 1. Vai trò, tỷ lệ của người tải lên
alter table evidence add column if not exists owner_role text;
alter table evidence add column if not exists owner_share numeric(5, 2);
alter table evidence drop constraint if exists evidence_owner_role_check;
alter table evidence add constraint evidence_owner_role_check
  check (owner_role is null or owner_role in ('chu_tri', 'tac_gia_chinh', 'dong_tac_gia', 'huong_dan', 'thanh_vien', 'khac'));
alter table evidence drop constraint if exists evidence_owner_share_check;
alter table evidence add constraint evidence_owner_share_check check (owner_share is null or owner_share between 0 and 100);
grant update (owner_role, owner_share) on evidence to authenticated;

-- 2. Bảng thẻ
create table if not exists evidence_tags (
  id uuid primary key default gen_random_uuid(),
  evidence_id uuid not null references evidence(id) on delete cascade,
  user_id uuid references profiles(id) on delete cascade,
  name text check (name is null or length(trim(name)) between 1 and 120),
  role text not null default 'thanh_vien'
    check (role in ('chu_tri', 'tac_gia_chinh', 'dong_tac_gia', 'huong_dan', 'thanh_vien', 'khac')),
  share numeric(5, 2) check (share is null or share between 0 and 100),
  status text check (status is null or status in ('cho', 'xac_nhan', 'tu_choi')),
  tagged_by uuid not null default auth.uid() references profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  check ((user_id is not null and name is null and status is not null)
      or (user_id is null and name is not null and status is null))
);
create unique index if not exists evidence_tags_user_uniq on evidence_tags (evidence_id, user_id) where user_id is not null;
create unique index if not exists evidence_tags_name_uniq on evidence_tags (evidence_id, lower(name)) where name is not null;
create index if not exists evidence_tags_evidence_id_fk_idx on evidence_tags (evidence_id);
create index if not exists evidence_tags_user_id_fk_idx on evidence_tags (user_id, status);
create index if not exists evidence_tags_tagged_by_fk_idx on evidence_tags (tagged_by);

-- Hai giảng viên cùng ít nhất một bộ môn.
create or replace function shares_dept_with(p_user uuid) returns boolean
language sql stable security definer set search_path = public, extensions, pg_temp as $$
  select is_teacher() and exists (
    select 1 from department_members a join department_members b on b.department_id = a.department_id
    join profiles p on p.id = b.user_id
    where a.user_id = auth.uid() and b.user_id = p_user and p.role in ('admin', 'lecturer'))
$$;

-- Tôi là người tải lên minh chứng này?
create or replace function evidence_is_mine(p_evidence uuid) returns boolean
language sql stable security definer set search_path = public, extensions, pg_temp as $$
  select is_teacher() and exists (select 1 from evidence e where e.id = p_evidence and e.owner_id = auth.uid())
$$;

-- Tôi đã xác nhận thẻ của minh chứng này?
create or replace function evidence_tagged_me(p_evidence uuid) returns boolean
language sql stable security definer set search_path = public, extensions, pg_temp as $$
  select is_teacher() and exists (select 1 from evidence_tags t
    where t.evidence_id = p_evidence and t.user_id = auth.uid() and t.status = 'xac_nhan')
$$;

-- Tôi xem được minh chứng này (người tải lên, người đã xác nhận, trưởng / phó bộ môn với minh chứng công việc bộ môn)?
create or replace function evidence_can_see(p_evidence uuid) returns boolean
language sql stable security definer set search_path = public, extensions, pg_temp as $$
  select is_teacher() and exists (select 1 from evidence e where e.id = p_evidence
    and (e.owner_id = auth.uid() or (e.task_id is not null and evidence_visible(e.owner_id, e.task_id))
         or evidence_tagged_me(e.id)))
$$;

-- 3. Quyền xem minh chứng: thêm người được gắn thẻ đã xác nhận
drop policy if exists evidence_read on evidence;
create policy evidence_read on evidence for select
  using (owner_id = (select auth.uid()) and (select is_teacher())
         or task_id is not null and evidence_visible(owner_id, task_id)
         or evidence_tagged_me(id));

create or replace function evidence_can_read(p_name text) returns boolean
language sql stable security definer set search_path = public, extensions, pg_temp as $$
  select is_teacher() and (
    storage_evidence_owner(p_name) = auth.uid()
    or exists (select 1 from evidence e where e.storage_path = p_name
               and ((e.task_id is not null and evidence_visible(e.owner_id, e.task_id)) or evidence_tagged_me(e.id))))
$$;

-- 4. Quyền trên thẻ
alter table evidence_tags enable row level security;
drop policy if exists evidence_tags_read on evidence_tags;
drop policy if exists evidence_tags_insert on evidence_tags;
drop policy if exists evidence_tags_update on evidence_tags;
drop policy if exists evidence_tags_delete on evidence_tags;
-- Đọc: thẻ của chính mình, hoặc thẻ của minh chứng mình xem được (người tải lên, người đã xác nhận, trưởng bộ môn).
create policy evidence_tags_read on evidence_tags for select
  using (user_id = (select auth.uid()) and (select is_teacher()) or evidence_can_see(evidence_id));
create policy evidence_tags_insert on evidence_tags for insert
  with check (tagged_by = (select auth.uid()) and evidence_is_mine(evidence_id)
              and (user_id is null or (user_id <> (select auth.uid()) and shares_dept_with(user_id))));
create policy evidence_tags_update on evidence_tags for update
  using (user_id = (select auth.uid()) and (select is_teacher()) or evidence_is_mine(evidence_id))
  with check (user_id = (select auth.uid()) and (select is_teacher()) or evidence_is_mine(evidence_id));
create policy evidence_tags_delete on evidence_tags for delete
  using (evidence_is_mine(evidence_id));
grant select, insert, delete on evidence_tags to authenticated;
revoke update on evidence_tags from authenticated;
grant update (role, share, status, name) on evidence_tags to authenticated;

-- Luật ghi: thẻ mới luôn "chờ"; chỉ người được gắn thẻ đổi trạng thái; người tải lên không đổi trạng thái hộ.
create or replace function evidence_tags_guard() returns trigger
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
begin
  if tg_op = 'INSERT' then
    new.tagged_by := auth.uid();
    new.created_at := now();
    new.decided_at := null;
    new.status := case when new.user_id is null then null else 'cho' end;
    return new;
  end if;
  if new.evidence_id <> old.evidence_id or new.user_id is distinct from old.user_id or new.tagged_by <> old.tagged_by then
    raise exception 'Không đổi được người được gắn thẻ';
  end if;
  if new.status is distinct from old.status then
    if old.user_id is null or old.user_id <> auth.uid() then raise exception 'Chỉ người được gắn thẻ mới xác nhận được'; end if;
    new.decided_at := now();
  end if;
  if new.name is distinct from old.name and old.user_id is not null then raise exception 'Không đổi được tên người có tài khoản'; end if;
  return new;
end $$;
drop trigger if exists evidence_tags_guard on evidence_tags;
create trigger evidence_tags_guard before insert or update on evidence_tags
  for each row execute function evidence_tags_guard();

-- 5. Thông báo trong app (không gửi email)
alter table notifications drop constraint if exists notifications_kind_check;
alter table notifications add constraint notifications_kind_check
  check (kind in ('task', 'task_due', 'event', 'outlook', 'teaching', 'deadline', 'qa', 'evidence'));

create or replace function evidence_tags_notify() returns trigger
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare v_title text; v_owner uuid; v_who text;
begin
  select e.title, e.owner_id into v_title, v_owner from evidence e where e.id = new.evidence_id;
  if tg_op = 'INSERT' and new.user_id is not null then
    select coalesce(nullif(trim(p.full_name), ''), p.email) into v_who from profiles p where p.id = new.tagged_by;
    perform notify_user(new.user_id, 'evidence', 'Được gắn thẻ minh chứng: ' || v_title,
      coalesce(v_who, 'Đồng nghiệp') || ' gắn thẻ thầy/cô. Mở Kho minh chứng để xác nhận.',
      '/viec/minh-chung', 'ev-tag:' || new.id);
  elsif tg_op = 'UPDATE' and new.status is distinct from old.status and new.status in ('xac_nhan', 'tu_choi') then
    select coalesce(nullif(trim(p.full_name), ''), p.email) into v_who from profiles p where p.id = new.user_id;
    perform notify_user(v_owner, 'evidence',
      case when new.status = 'xac_nhan' then 'Đã xác nhận: ' else 'Không phải tôi: ' end || v_title,
      coalesce(v_who, 'Đồng nghiệp') || case when new.status = 'xac_nhan' then ' đã xác nhận cùng làm.' else ' báo không phải mình. Kiểm tra lại thẻ.' end,
      '/viec/minh-chung', 'ev-tag:' || new.id || ':' || new.status || ':' || extract(epoch from now())::bigint);
  end if;
  return null;
end $$;
drop trigger if exists evidence_tags_notify on evidence_tags;
create trigger evidence_tags_notify after insert or update of status on evidence_tags
  for each row execute function evidence_tags_notify();

-- 6. Đồng nghiệp để gắn thẻ: giảng viên cùng bộ môn với tôi (tên, email; không có số điện thoại hay dữ liệu khác).
create or replace function my_colleagues()
returns table (user_id uuid, full_name text, email text)
language sql stable security definer set search_path = public, extensions, pg_temp as $$
  select distinct p.id, p.full_name, p.email
  from department_members a join department_members b on b.department_id = a.department_id
  join profiles p on p.id = b.user_id
  where is_teacher() and a.user_id = auth.uid() and b.user_id <> auth.uid() and p.role in ('admin', 'lecturer')
  order by p.full_name nulls last, p.email
$$;

-- Minh chứng chờ tôi xác nhận: chỉ thông tin tóm tắt, chưa mở được file.
create or replace function my_pending_evidence()
returns table (tag_id uuid, evidence_id uuid, title text, category text, happened_on date, role text,
               owner_name text, task_title text, created_at timestamptz)
language sql stable security definer set search_path = public, extensions, pg_temp as $$
  select t.id, e.id, e.title, e.category, e.happened_on, t.role,
         coalesce(nullif(trim(p.full_name), ''), p.email), d.title, t.created_at
  from evidence_tags t join evidence e on e.id = t.evidence_id join profiles p on p.id = e.owner_id
  left join dept_tasks d on d.id = e.task_id
  where is_teacher() and t.user_id = auth.uid() and t.status = 'cho'
  order by t.created_at desc
  limit 200
$$;

-- Tên người được gắn thẻ (để người tải lên và người cùng làm thấy danh sách): chỉ trả cho thẻ mình được đọc.
create or replace function evidence_tag_names(p_evidence uuid)
returns table (tag_id uuid, user_id uuid, name text, role text, share numeric, status text)
language sql stable security definer set search_path = public, extensions, pg_temp as $$
  select t.id, t.user_id, coalesce(t.name, nullif(trim(p.full_name), ''), p.email), t.role, t.share, t.status
  from evidence_tags t left join profiles p on p.id = t.user_id
  where t.evidence_id = p_evidence and is_teacher()
    and (evidence_can_see(p_evidence) or t.user_id = auth.uid())
  order by t.created_at
$$;

revoke execute on function shares_dept_with(uuid), evidence_is_mine(uuid), evidence_tagged_me(uuid), evidence_can_see(uuid), evidence_can_read(text),
  evidence_tags_guard(), evidence_tags_notify(), my_colleagues(), my_pending_evidence(), evidence_tag_names(uuid) from public, anon;
grant execute on function shares_dept_with(uuid), evidence_is_mine(uuid), evidence_tagged_me(uuid), evidence_can_see(uuid), evidence_can_read(text),
  my_colleagues(), my_pending_evidence(), evidence_tag_names(uuid) to authenticated;

-- 7. Phiên bản database
create or replace function app_schema_version() returns int
language sql stable set search_path = public, extensions, pg_temp as $$ select 28 $$;
revoke execute on function app_schema_version() from public, anon;
grant execute on function app_schema_version() to authenticated;

-- >>>>> 0029_dot_ke_khai.sql
-- 0029: Đợt kê khai và tính giờ (17/12/2026).
--
-- Cuối năm mỗi giảng viên kê khai BM01 (giờ giảng, hướng dẫn, NCKH, giờ hành chính) kèm minh chứng.
-- Mỗi giảng viên tự lập một hoặc nhiều đợt kê khai (vd "Năm 2026, 01/01–31/12"). Mỗi dòng thuộc một phần:
--   • giang_day  : I. Khối lượng giảng dạy (giờ chuẩn, nhập tay theo bảng PĐT gửi)
--   • nckh       : II. Nghiên cứu khoa học (giờ NCKH, nhập tay theo Phụ lục II; 3 giờ NCKH = 1 giờ chuẩn)
--   • huong_dan  : III. Hướng dẫn TT, KLTN, hội đồng, CTĐT (số lượng × định mức giờ chuẩn)
--   • hanh_chinh : IV. Hoạt động khác (số lượng × định mức giờ hành chính; 3 giờ HC = 1 giờ chuẩn)
-- Dòng gắn được nhiều minh chứng trong Kho (evidence_ids). App chỉ tính tham khảo; số chốt vẫn do Khoa xác nhận.
-- Quyền: chỉ chủ đợt xem / sửa / xoá (riêng tư). Không có cột Mã CBGD, CCCD, số tài khoản.
-- app_schema_version() = 29. Cần chạy sau 0028. Chạy lại vẫn an toàn.

create table if not exists declarations (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references profiles(id) on delete cascade,
  title text not null check (length(trim(title)) between 1 and 200),
  from_date date not null,
  to_date date not null,
  note text check (note is null or length(note) <= 2000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (to_date >= from_date)
);
create index if not exists declarations_owner_id_fk_idx on declarations (owner_id, from_date desc);
alter table declarations enable row level security;
drop policy if exists declarations_own on declarations;
create policy declarations_own on declarations for all
  using (owner_id = auth.uid() and is_teacher()) with check (owner_id = auth.uid() and is_teacher());
grant select, insert, update, delete on declarations to authenticated;

create table if not exists declaration_lines (
  id uuid primary key default gen_random_uuid(),
  declaration_id uuid not null references declarations(id) on delete cascade,
  owner_id uuid not null default auth.uid() references profiles(id) on delete cascade,
  section text not null check (section in ('giang_day', 'nckh', 'huong_dan', 'hanh_chinh')),
  code text check (code is null or length(code) <= 20),
  content text not null check (length(trim(content)) between 1 and 1000),
  unit text check (unit is null or length(unit) <= 40),
  quantity numeric(10, 3) check (quantity is null or quantity >= 0),
  rate numeric(10, 3) check (rate is null or rate >= 0),
  hours numeric(10, 3) not null default 0 check (hours >= 0),
  evidence_note text check (evidence_note is null or length(evidence_note) <= 2000),
  evidence_ids uuid[] not null default '{}' check (cardinality(evidence_ids) <= 50),
  position int not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists declaration_lines_declaration_id_fk_idx on declaration_lines (declaration_id, section, position);
create index if not exists declaration_lines_owner_id_fk_idx on declaration_lines (owner_id);
alter table declaration_lines enable row level security;
drop policy if exists declaration_lines_own on declaration_lines;
create policy declaration_lines_own on declaration_lines for all
  using (owner_id = auth.uid() and is_teacher())
  with check (owner_id = auth.uid() and is_teacher()
    and exists (select 1 from declarations d where d.id = declaration_id and d.owner_id = auth.uid()));
grant select, insert, update, delete on declaration_lines to authenticated;

-- Sửa dòng thì cập nhật thời điểm sửa của đợt; không cho đổi chủ / đổi đợt.
create or replace function declaration_lines_touch() returns trigger
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
begin
  if tg_op = 'UPDATE' and (new.owner_id <> old.owner_id or new.declaration_id <> old.declaration_id) then
    raise exception 'Không đổi được chủ hoặc đợt của dòng kê khai';
  end if;
  update declarations set updated_at = now() where id = coalesce(new.declaration_id, old.declaration_id);
  return coalesce(new, old);
end $$;
drop trigger if exists declaration_lines_touch on declaration_lines;
create trigger declaration_lines_touch after insert or update or delete on declaration_lines
  for each row execute function declaration_lines_touch();

create or replace function declarations_guard() returns trigger
language plpgsql set search_path = public, extensions, pg_temp as $$
begin
  if new.owner_id <> old.owner_id then raise exception 'Không đổi được chủ đợt kê khai'; end if;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists declarations_guard on declarations;
create trigger declarations_guard before update on declarations for each row execute function declarations_guard();

revoke execute on function declaration_lines_touch(), declarations_guard() from public, anon;

create or replace function app_schema_version() returns int
language sql stable set search_path = public, extensions, pg_temp as $$ select 29 $$;
revoke execute on function app_schema_version() from public, anon;
grant execute on function app_schema_version() to authenticated;

-- >>>>> 0030_tong_hop_bo_mon.sql
-- 0030: Trang tổng hợp minh chứng và kê khai cho trưởng bộ môn (17/12/2026).
--
-- Trưởng bộ môn (hoặc quản trị) xem SỐ LIỆU tổng hợp theo từng thành viên trong một khoảng ngày:
-- số minh chứng tự tải lên, số lần được gắn thẻ đã xác nhận / đang chờ, số minh chứng theo loại,
-- và tổng giờ của đợt kê khai gần nhất (I, II, III, IV, tổng giờ chuẩn). Không trả tên file, ghi chú hay nội dung dòng kê khai:
-- muốn xem minh chứng cụ thể vẫn phải được gắn thẻ hoặc là việc bộ môn như trước.
-- app_schema_version() = 30. Cần chạy sau 0029. Chạy lại vẫn an toàn.

create or replace function dept_evidence_summary(p_dept uuid, p_from date, p_to date)
returns table (
  user_id uuid, full_name text, email text, role text,
  evidence_count int, by_category jsonb, tags_confirmed int, tags_pending int,
  declaration_title text, declaration_updated timestamptz,
  h_giang_day numeric, h_nckh numeric, h_huong_dan numeric, h_hanh_chinh numeric, h_tong numeric
)
language plpgsql stable security definer set search_path = public, extensions, pg_temp as $$
begin
  if not (is_dept_head(p_dept) or is_admin()) then raise exception 'Chỉ trưởng bộ môn xem được tổng hợp'; end if;
  if p_from is null or p_to is null or p_to < p_from then raise exception 'Khoảng ngày không hợp lệ'; end if;
  return query
  with mem as (
    select m.user_id as uid, p.full_name as fname, p.email as mail, m.role as mrole
    from department_members m join profiles p on p.id = m.user_id
    where m.department_id = p_dept
  ),
  ev as (
    select e.owner_id, e.category from evidence e
    where e.owner_id in (select uid from mem)
      and coalesce(e.happened_on, (e.created_at at time zone 'Asia/Ho_Chi_Minh')::date) between p_from and p_to
  ),
  tg as (
    select t.user_id as uid, count(*) filter (where t.status = 'xac_nhan')::int as ok, count(*) filter (where t.status = 'cho')::int as wait
    from evidence_tags t join evidence e on e.id = t.evidence_id
    where t.user_id in (select uid from mem)
      and coalesce(e.happened_on, (e.created_at at time zone 'Asia/Ho_Chi_Minh')::date) between p_from and p_to
    group by t.user_id
  ),
  dc as (
    select distinct on (d.owner_id) d.owner_id, d.id, d.title, d.updated_at
    from declarations d
    where d.owner_id in (select uid from mem) and d.from_date <= p_to and d.to_date >= p_from
    order by d.owner_id, d.updated_at desc
  ),
  hrs as (
    select l.declaration_id,
      sum(x.h) filter (where l.section = 'giang_day') as g, sum(x.h) filter (where l.section = 'nckh') as n,
      sum(x.h) filter (where l.section = 'huong_dan') as hd, sum(x.h) filter (where l.section = 'hanh_chinh') as hc
    from declaration_lines l
    cross join lateral (select case when l.quantity is not null and l.rate is not null then l.quantity * l.rate else l.hours end as h) x
    where l.declaration_id in (select id from dc)
    group by l.declaration_id
  )
  select mem.uid, mem.fname, mem.mail, mem.mrole,
    (select count(*)::int from ev where ev.owner_id = mem.uid),
    coalesce((select jsonb_object_agg(c.category, c.n) from (select ev.category, count(*) as n from ev where ev.owner_id = mem.uid group by ev.category) c), '{}'::jsonb),
    coalesce(tg.ok, 0), coalesce(tg.wait, 0),
    dc.title, dc.updated_at,
    round(coalesce(hrs.g, 0), 2), round(coalesce(hrs.n, 0), 2), round(coalesce(hrs.hd, 0), 2), round(coalesce(hrs.hc, 0), 2),
    round(coalesce(hrs.g, 0) + coalesce(hrs.n, 0) / 3 + coalesce(hrs.hd, 0) + coalesce(hrs.hc, 0) / 3, 2)
  from mem
  left join tg on tg.uid = mem.uid
  left join dc on dc.owner_id = mem.uid
  left join hrs on hrs.declaration_id = dc.id
  order by mem.mrole = 'head' desc, mem.fname nulls last, mem.mail;
end $$;
revoke execute on function dept_evidence_summary(uuid, date, date) from public, anon;
grant execute on function dept_evidence_summary(uuid, date, date) to authenticated;

create or replace function app_schema_version() returns int
language sql stable set search_path = public, extensions, pg_temp as $$ select 30 $$;
revoke execute on function app_schema_version() from public, anon;
grant execute on function app_schema_version() to authenticated;

-- >>>>> 0031_lich_xuat_them.sql
-- 0031: Lịch xuất .ics có thêm Việc của tôi, ngày thi và hạn nộp điểm (17/12/2026).
--
-- Link lịch riêng ở Cài đặt (0014) nay đưa sang Google Calendar / Lịch iPhone thêm:
--   • Việc của tôi có hạn và lịch cá nhân (my_items), không kèm ghi chú;
--   • ngày thi của từng lớp (classes.exam_date);
--   • hạn nộp điểm của từng lớp (class_grade_due, theo quy định hoặc ghi tay).
-- Vẫn không có tên / MSSV sinh viên. Chỉ thay hàm calendar_export_items, không đổi bảng hay dữ liệu.
-- app_schema_version() = 31. Cần chạy sau 2026-12-17-tong-hop-bo-mon.sql (0030). Chạy lại vẫn an toàn.

create or replace function calendar_export_items(p_token text)
returns table (uid text, kind text, title text, starts_at timestamptz, ends_at timestamptz, all_day boolean,
               on_date date, location text, description text)
language plpgsql security definer set search_path = public as $$
declare
  v_user uuid;
  v_from date := (now() at time zone 'Asia/Ho_Chi_Minh')::date - 60;
  v_to date := (now() at time zone 'Asia/Ho_Chi_Minh')::date + 240;
begin
  if p_token is null or p_token !~ '^[0-9a-f]{64}$' then return; end if;
  select x.user_id into v_user from calendar_exports x join profiles p on p.id = x.user_id
  where x.token = p_token and p.role in ('admin', 'lecturer');
  if v_user is null then return; end if;
  update calendar_exports set last_fetched_at = now() where user_id = v_user;

  return query
  -- buổi dạy
  select 'session-' || s.id::text, 'session',
         'Dạy ' || c.section_code || ' · ' || co.name || coalesce(' (buổi ' || s.no || ')', ''),
         case when coalesce(s.start_time, cs.start_time) is not null then (s.date + coalesce(s.start_time, cs.start_time)) at time zone 'Asia/Ho_Chi_Minh' end,
         case when coalesce(s.start_time, cs.start_time) is not null then (s.date + coalesce(coalesce(s.end_time, cs.end_time), coalesce(s.start_time, cs.start_time) + interval '150 minutes')) at time zone 'Asia/Ho_Chi_Minh' end,
         coalesce(s.start_time, cs.start_time) is null, s.date, coalesce(s.room, cs.room),
         concat_ws(' · ', case when coalesce(s.period_from, cs.period_from) is not null then 'Tiết ' || coalesce(s.period_from, cs.period_from) || coalesce('–' || nullif(coalesce(s.period_to, cs.period_to), coalesce(s.period_from, cs.period_from)), '') end,
                   'Lớp ' || c.section_code)
  from sessions s join classes c on c.id = s.class_id join semesters se on se.id = c.semester_id
  join courses co on co.id = c.course_id left join class_schedules cs on cs.id = s.schedule_id
  where se.teacher_id = v_user and s.date between v_from and v_to
  union all
  -- hạn nộp bài tập của lớp mình
  select 'deadline-' || a.id::text, 'deadline', 'Hạn nộp: ' || a.title || ' · ' || c.section_code,
         a.due_at, a.due_at, false, (a.due_at at time zone 'Asia/Ho_Chi_Minh')::date, null::text,
         co.name || ' · lớp ' || c.section_code
  from assignments a join classes c on c.id = a.class_id join semesters se on se.id = c.semester_id
  join courses co on co.id = c.course_id
  where se.teacher_id = v_user and a.due_at is not null
    and (a.due_at at time zone 'Asia/Ho_Chi_Minh')::date between v_from and v_to
  union all
  -- hạn công việc bộ môn mình phụ trách
  select 'task-' || t.id::text, 'task', case when t.status = 'done' then '✓ ' else '' end || 'Việc: ' || t.title,
         t.due_at, t.due_at, false, (t.due_at at time zone 'Asia/Ho_Chi_Minh')::date, null::text, d.name
  from dept_tasks t join dept_task_assignees ta on ta.task_id = t.id and ta.user_id = v_user
  join departments d on d.id = t.department_id
  join department_members m on m.department_id = t.department_id and m.user_id = v_user
  where t.due_at is not null and (t.due_at at time zone 'Asia/Ho_Chi_Minh')::date between v_from and v_to
  union all
  -- lịch họp / sự kiện bộ môn (cả bộ môn, hoặc có tên mình trong thành phần)
  select 'event-' || e.id::text, 'event', e.title, e.starts_at, coalesce(e.ends_at, e.starts_at + interval '1 hour'),
         e.all_day, (e.starts_at at time zone 'Asia/Ho_Chi_Minh')::date, e.location,
         concat_ws(' · ', d.name, e.description)
  from dept_events e join departments d on d.id = e.department_id
  join department_members m on m.department_id = e.department_id and m.user_id = v_user
  where (e.participants is null or v_user = any (e.participants))
    and (e.starts_at at time zone 'Asia/Ho_Chi_Minh')::date between v_from and v_to
  union all
  -- Việc của tôi có hạn / lịch cá nhân (0031). Không xuất ghi chú: có thể chép từ email.
  select 'item-' || i.id::text, i.kind, case when i.kind = 'task' then case when i.done_at is not null then '✓ ' else '' end || 'Việc: ' || i.title else i.title end,
         i.starts_at, coalesce(i.ends_at, case when i.kind = 'event' then i.starts_at + interval '1 hour' else i.starts_at end),
         i.all_day, (i.starts_at at time zone 'Asia/Ho_Chi_Minh')::date, i.location, null::text
  from my_items i
  where i.user_id = v_user and i.starts_at is not null
    and (i.starts_at at time zone 'Asia/Ho_Chi_Minh')::date between v_from and v_to
  union all
  -- ngày thi của lớp mình (0031)
  select 'exam-' || c.id::text, 'event', 'Thi ' || c.section_code || ' · ' || co.name,
         null::timestamptz, null::timestamptz, true, c.exam_date, null::text, 'Lớp ' || c.section_code
  from classes c join semesters se on se.id = c.semester_id join courses co on co.id = c.course_id
  where se.teacher_id = v_user and c.exam_date between v_from and v_to
  union all
  -- hạn nộp điểm của lớp mình: theo quy định trường × hình thức thi, hoặc ngày ghi tay (0031)
  select 'gradedue-' || c.id::text, 'deadline', 'Hạn nộp điểm: ' || c.section_code || ' · ' || co.name,
         null::timestamptz, null::timestamptz, true, d.due, null::text, 'Lớp ' || c.section_code
  from classes c join semesters se on se.id = c.semester_id join courses co on co.id = c.course_id
  cross join lateral (select class_grade_due(c.id) due) d
  where se.teacher_id = v_user and d.due between v_from and v_to;
end $$;

revoke execute on function calendar_export_items(text) from public;
grant execute on function calendar_export_items(text) to anon, authenticated;

create or replace function app_schema_version() returns int
language sql stable set search_path = public, extensions, pg_temp as $$ select 31 $$;
revoke execute on function app_schema_version() from public, anon;
grant execute on function app_schema_version() to authenticated;

-- >>>>> 0032_lich_bo_trung.sql
-- 0032: Bỏ hạn nộp điểm bị lặp trong lịch xuất .ics (17/12/2026).
--
-- Route /api/calendar/export đã lấy hạn nộp điểm qua calendar_export_grade_items (0016, có bỏ lớp đã có
-- việc bộ môn "Nộp điểm cuối kỳ"). 0031 thêm nhánh gradedue- trong calendar_export_items nên mỗi hạn hiện 2 lần.
-- File này viết lại calendar_export_items như 0031 nhưng không có nhánh hạn nộp điểm. Giữ Việc của tôi và ngày thi.
-- app_schema_version() = 32. Cần chạy sau 2026-12-17-lich-xuat-them.sql (0031). Chạy lại vẫn an toàn.

create or replace function calendar_export_items(p_token text)
returns table (uid text, kind text, title text, starts_at timestamptz, ends_at timestamptz, all_day boolean,
               on_date date, location text, description text)
language plpgsql security definer set search_path = public as $$
declare
  v_user uuid;
  v_from date := (now() at time zone 'Asia/Ho_Chi_Minh')::date - 60;
  v_to date := (now() at time zone 'Asia/Ho_Chi_Minh')::date + 240;
begin
  if p_token is null or p_token !~ '^[0-9a-f]{64}$' then return; end if;
  select x.user_id into v_user from calendar_exports x join profiles p on p.id = x.user_id
  where x.token = p_token and p.role in ('admin', 'lecturer');
  if v_user is null then return; end if;
  update calendar_exports set last_fetched_at = now() where user_id = v_user;

  return query
  -- buổi dạy
  select 'session-' || s.id::text, 'session',
         'Dạy ' || c.section_code || ' · ' || co.name || coalesce(' (buổi ' || s.no || ')', ''),
         case when coalesce(s.start_time, cs.start_time) is not null then (s.date + coalesce(s.start_time, cs.start_time)) at time zone 'Asia/Ho_Chi_Minh' end,
         case when coalesce(s.start_time, cs.start_time) is not null then (s.date + coalesce(coalesce(s.end_time, cs.end_time), coalesce(s.start_time, cs.start_time) + interval '150 minutes')) at time zone 'Asia/Ho_Chi_Minh' end,
         coalesce(s.start_time, cs.start_time) is null, s.date, coalesce(s.room, cs.room),
         concat_ws(' · ', case when coalesce(s.period_from, cs.period_from) is not null then 'Tiết ' || coalesce(s.period_from, cs.period_from) || coalesce('–' || nullif(coalesce(s.period_to, cs.period_to), coalesce(s.period_from, cs.period_from)), '') end,
                   'Lớp ' || c.section_code)
  from sessions s join classes c on c.id = s.class_id join semesters se on se.id = c.semester_id
  join courses co on co.id = c.course_id left join class_schedules cs on cs.id = s.schedule_id
  where se.teacher_id = v_user and s.date between v_from and v_to
  union all
  -- hạn nộp bài tập của lớp mình
  select 'deadline-' || a.id::text, 'deadline', 'Hạn nộp: ' || a.title || ' · ' || c.section_code,
         a.due_at, a.due_at, false, (a.due_at at time zone 'Asia/Ho_Chi_Minh')::date, null::text,
         co.name || ' · lớp ' || c.section_code
  from assignments a join classes c on c.id = a.class_id join semesters se on se.id = c.semester_id
  join courses co on co.id = c.course_id
  where se.teacher_id = v_user and a.due_at is not null
    and (a.due_at at time zone 'Asia/Ho_Chi_Minh')::date between v_from and v_to
  union all
  -- hạn công việc bộ môn mình phụ trách
  select 'task-' || t.id::text, 'task', case when t.status = 'done' then '✓ ' else '' end || 'Việc: ' || t.title,
         t.due_at, t.due_at, false, (t.due_at at time zone 'Asia/Ho_Chi_Minh')::date, null::text, d.name
  from dept_tasks t join dept_task_assignees ta on ta.task_id = t.id and ta.user_id = v_user
  join departments d on d.id = t.department_id
  join department_members m on m.department_id = t.department_id and m.user_id = v_user
  where t.due_at is not null and (t.due_at at time zone 'Asia/Ho_Chi_Minh')::date between v_from and v_to
  union all
  -- lịch họp / sự kiện bộ môn (cả bộ môn, hoặc có tên mình trong thành phần)
  select 'event-' || e.id::text, 'event', e.title, e.starts_at, coalesce(e.ends_at, e.starts_at + interval '1 hour'),
         e.all_day, (e.starts_at at time zone 'Asia/Ho_Chi_Minh')::date, e.location,
         concat_ws(' · ', d.name, e.description)
  from dept_events e join departments d on d.id = e.department_id
  join department_members m on m.department_id = e.department_id and m.user_id = v_user
  where (e.participants is null or v_user = any (e.participants))
    and (e.starts_at at time zone 'Asia/Ho_Chi_Minh')::date between v_from and v_to
  union all
  -- Việc của tôi có hạn / lịch cá nhân (0031). Không xuất ghi chú: có thể chép từ email.
  select 'item-' || i.id::text, i.kind, case when i.kind = 'task' then case when i.done_at is not null then '✓ ' else '' end || 'Việc: ' || i.title else i.title end,
         i.starts_at, coalesce(i.ends_at, case when i.kind = 'event' then i.starts_at + interval '1 hour' else i.starts_at end),
         i.all_day, (i.starts_at at time zone 'Asia/Ho_Chi_Minh')::date, i.location, null::text
  from my_items i
  where i.user_id = v_user and i.starts_at is not null
    and (i.starts_at at time zone 'Asia/Ho_Chi_Minh')::date between v_from and v_to
  union all
  -- ngày thi của lớp mình (0031)
  select 'exam-' || c.id::text, 'event', 'Thi ' || c.section_code || ' · ' || co.name,
         null::timestamptz, null::timestamptz, true, c.exam_date, null::text, 'Lớp ' || c.section_code
  from classes c join semesters se on se.id = c.semester_id join courses co on co.id = c.course_id
  where se.teacher_id = v_user and c.exam_date between v_from and v_to;
end $$;

revoke execute on function calendar_export_items(text) from public;
grant execute on function calendar_export_items(text) to anon, authenticated;

create or replace function app_schema_version() returns int
language sql stable set search_path = public, extensions, pg_temp as $$ select 32 $$;
revoke execute on function app_schema_version() from public, anon;
grant execute on function app_schema_version() to authenticated;

-- >>>>> 0033_nhac_viec_gui_lai.sql
-- 0033: Nhắc việc (Web Push) chỉ đánh dấu "đã đẩy" sau khi gửi được (17/12/2026).
--
-- push_run (0019) đánh dấu pushed_at trước khi máy chủ gửi; gửi lỗi tạm thời (hết giờ, 5xx) là mất nhắc.
-- File này viết lại push_run y như 0019 nhưng bỏ dòng đánh dấu, và thêm push_mark_sent(secret, ids) để
-- route /api/push/run đánh dấu các thông báo đã gửi được. Nhắc chưa gửi được thì lần chạy sau (10 phút) gửi lại,
-- trong 6 giờ như cũ. app_schema_version() = 33. Cần chạy sau 0032. Chạy lại vẫn an toàn.

create or replace function push_run(p_secret text)
returns table (notification_id uuid, endpoint text, p256dh text, auth text, title text, body text, link text)
language plpgsql security definer set search_path = public as $$
declare
  v_user uuid; v_sub text := current_setting('request.jwt.claim.sub', true);
  v_claims text := current_setting('request.jwt.claims', true); v_ids uuid[];
begin
  if p_secret is null or not exists (select 1 from push_config where secret = p_secret) then
    raise exception 'Sai mã';
  end if;
  for v_user in select distinct s.user_id from push_subscriptions s join profiles p on p.id = s.user_id
                where p.role in ('admin', 'lecturer') loop
    perform set_config('request.jwt.claim.sub', v_user::text, true);
    perform set_config('request.jwt.claims', json_build_object('sub', v_user, 'role', 'authenticated')::text, true);
    perform refresh_my_reminders();
    perform refresh_grade_reminders();
    perform refresh_item_reminders();
  end loop;
  perform set_config('request.jwt.claim.sub', coalesce(v_sub, ''), true);
  perform set_config('request.jwt.claims', coalesce(v_claims, ''), true);

  select coalesce(array_agg(n.id), '{}') into v_ids from notifications n
  where n.pushed_at is null and n.read_at is null and n.created_at > now() - interval '6 hours'
    and exists (select 1 from push_subscriptions s where s.user_id = n.user_id);
  update push_config set last_run_at = now(), last_sent = coalesce(array_length(v_ids, 1), 0);

  return query
  select n.id, s.endpoint, s.p256dh, s.auth, n.title, n.body, n.link
  from notifications n join push_subscriptions s on s.user_id = n.user_id
  where n.id = any (v_ids)
  order by n.created_at;
end $$;

create or replace function push_mark_sent(p_secret text, p_ids uuid[])
returns int
language plpgsql security definer set search_path = public as $$
declare v_n int;
begin
  if p_secret is null or not exists (select 1 from push_config where secret = p_secret) then
    raise exception 'Sai mã';
  end if;
  update notifications set pushed_at = now() where id = any (coalesce(p_ids, '{}')) and pushed_at is null;
  get diagnostics v_n = row_count;
  return v_n;
end $$;

revoke execute on function push_run(text) from public;
grant execute on function push_run(text) to anon, authenticated;
revoke execute on function push_mark_sent(text, uuid[]) from public;
grant execute on function push_mark_sent(text, uuid[]) to anon, authenticated;

create or replace function app_schema_version() returns int
language sql stable set search_path = public, extensions, pg_temp as $$ select 33 $$;
revoke execute on function app_schema_version() from public, anon;
grant execute on function app_schema_version() to authenticated;

-- >>>>> 0034_widget.sql
-- 0034: Widget màn hình chính (18/12/2026, thầy yêu cầu: widget iPhone gom lịch dạy, việc, hạn chót, thời tiết).
--
-- widget_keys          Mỗi giảng viên một khoá widget riêng (64 ký tự hex), khác link xuất lịch (0014),
--                      để thu hồi riêng. Chỉ chủ đọc được. Bật / tạo khoá mới (khoá cũ hết hiệu lực) / tắt.
-- widget_feed(token)   Gọi được không cần đăng nhập (app widget trên điện thoại tự tải), trả jsonb gọn:
--                      agenda  = buổi dạy, lịch họp bộ môn, lịch cá nhân, ngày thi, lịch Outlook/Google đã nhập,
--                                từ hôm nay đến 7 ngày tới (bỏ buổi ghi chú "Nghỉ…", bỏ lịch Outlook trùng giờ buổi dạy);
--                      tasks   = việc chưa xong (Việc của tôi + việc bộ môn mình phụ trách), hạn nộp bài của lớp mình
--                                (−1 → +14 ngày), hạn nộp điểm từng lớp (−7 → +30 ngày, bỏ lớp đã xong bước điểm CK);
--                      counts  = số việc mở, số quá hạn, số buổi dạy hôm nay.
--                      Không có tên / MSSV sinh viên, không có ghi chú việc, không có mô tả sự kiện.
--                      Khoá sai / đã tắt / GV bị khoá: trả null.
-- Route: GET /api/widget/<token>. app_schema_version() = 34. Cần chạy sau 0033. Chạy lại vẫn an toàn.

create table if not exists widget_keys (
  user_id uuid primary key references profiles(id) on delete cascade,
  token text not null unique check (token ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default now(),
  last_fetched_at timestamptz
);
alter table widget_keys enable row level security;
drop policy if exists widget_keys_own on widget_keys;
create policy widget_keys_own on widget_keys for select using (user_id = auth.uid());
grant select on widget_keys to authenticated;

create or replace function widget_key_enable() returns text
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare v_token text := replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
begin
  if not is_teacher() then raise exception 'Chỉ giảng viên'; end if;
  insert into widget_keys (user_id, token) values (auth.uid(), v_token)
  on conflict (user_id) do update set token = excluded.token, created_at = now(), last_fetched_at = null;
  return v_token;
end $$;

create or replace function widget_key_disable() returns void
language sql security definer set search_path = public, extensions, pg_temp as $$
  delete from widget_keys where user_id = auth.uid()
$$;

create or replace function widget_feed(p_token text) returns jsonb
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare
  v_user uuid;
  v_today date := (now() at time zone 'Asia/Ho_Chi_Minh')::date;
  v_agenda jsonb; v_tasks jsonb;
begin
  if p_token is null or p_token !~ '^[0-9a-f]{64}$' then return null; end if;
  select k.user_id into v_user from widget_keys k join profiles p on p.id = k.user_id
  where k.token = p_token and p.role in ('admin', 'lecturer');
  if v_user is null then return null; end if;
  update widget_keys set last_fetched_at = now() where user_id = v_user;

  -- ===== Lịch 8 ngày (hôm nay → +7) =====
  with a as (
    -- buổi dạy
    select 'teach' kind, c.section_code code, co.name title,
           case when coalesce(s.start_time, cs.start_time) is not null then (s.date + coalesce(s.start_time, cs.start_time)) at time zone 'Asia/Ho_Chi_Minh' end starts_at,
           case when coalesce(s.start_time, cs.start_time) is not null then (s.date + coalesce(coalesce(s.end_time, cs.end_time), coalesce(s.start_time, cs.start_time) + interval '150 minutes')) at time zone 'Asia/Ho_Chi_Minh' end ends_at,
           coalesce(s.start_time, cs.start_time) is null all_day, s.date on_date, coalesce(s.room, cs.room) place,
           case when coalesce(s.period_from, cs.period_from) is not null then 'Tiết ' || coalesce(s.period_from, cs.period_from) || coalesce('–' || nullif(coalesce(s.period_to, cs.period_to), coalesce(s.period_from, cs.period_from)), '') end detail,
           nullif(trim(c.school), '') school
    from sessions s join classes c on c.id = s.class_id join semesters se on se.id = c.semester_id
    join courses co on co.id = c.course_id left join class_schedules cs on cs.id = s.schedule_id
    where se.teacher_id = v_user and s.date between v_today and v_today + 7
      and coalesce(s.note, '') !~* '^\s*nghỉ'
    union all
    -- lịch họp / sự kiện bộ môn
    select 'meet', null, e.title, e.starts_at, coalesce(e.ends_at, e.starts_at + interval '1 hour'), e.all_day,
           (e.starts_at at time zone 'Asia/Ho_Chi_Minh')::date, e.location, d.name, null
    from dept_events e join departments d on d.id = e.department_id
    join department_members m on m.department_id = e.department_id and m.user_id = v_user
    where (e.participants is null or v_user = any (e.participants))
      and (e.starts_at at time zone 'Asia/Ho_Chi_Minh')::date between v_today - 1 and v_today + 7
    union all
    -- lịch cá nhân (Việc của tôi, loại sự kiện)
    select 'event', null, i.title, i.starts_at, coalesce(i.ends_at, i.starts_at + interval '1 hour'), i.all_day,
           (i.starts_at at time zone 'Asia/Ho_Chi_Minh')::date, i.location, null, null
    from my_items i
    where i.user_id = v_user and i.kind = 'event'
      and (i.starts_at at time zone 'Asia/Ho_Chi_Minh')::date between v_today - 1 and v_today + 7
    union all
    -- ngày thi
    select 'exam', c.section_code, co.name, null::timestamptz, null::timestamptz, true, c.exam_date, null::text, 'Ngày thi', nullif(trim(c.school), '')
    from classes c join semesters se on se.id = c.semester_id join courses co on co.id = c.course_id
    where se.teacher_id = v_user and c.exam_date between v_today and v_today + 7
    union all
    -- lịch Outlook / Google đã nhập (bỏ chính lịch Sổ lớp nếu có nhập lại)
    select 'cal', null, ce.title, ce.starts_at, ce.ends_at, ce.all_day,
           (ce.starts_at at time zone 'Asia/Ho_Chi_Minh')::date, ce.location, f.name, null
    from calendar_events ce join calendar_feeds f on f.id = ce.feed_id
    where ce.user_id = v_user and ce.uid !~* '@so-lop'
      and ce.ends_at >= (v_today::timestamp at time zone 'Asia/Ho_Chi_Minh')
      and (ce.starts_at at time zone 'Asia/Ho_Chi_Minh')::date <= v_today + 7
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'kind', a.kind, 'code', a.code, 'title', left(a.title, 120), 'start', a.starts_at, 'end', a.ends_at,
           'allDay', a.all_day, 'date', greatest(a.on_date, v_today), 'place', left(a.place, 60), 'detail', left(a.detail, 60),
           'school', left(a.school, 40))
         order by greatest(a.on_date, v_today), a.all_day desc, a.starts_at nulls first), '[]'::jsonb)
  into v_agenda
  from (select * from a x
        where case when x.all_day then x.on_date >= v_today or x.ends_at > (v_today::timestamp at time zone 'Asia/Ho_Chi_Minh')
                   else x.ends_at >= now() - interval '10 minutes' end
          -- lịch Outlook trùng giờ một buổi dạy (lịch dạy đã chép sang Outlook): chỉ giữ buổi dạy
          and not (x.kind = 'cal' and not x.all_day and exists (
                select 1 from a y where y.kind = 'teach' and y.starts_at is not null
                  and abs(extract(epoch from (y.starts_at - x.starts_at))) <= 1800))
        order by greatest(x.on_date, v_today), x.starts_at nulls first limit 60) a;

  -- ===== Việc & hạn chót =====
  with t as (
    select 'item' kind, i.title, i.starts_at due_at, i.all_day, (i.starts_at at time zone 'Asia/Ho_Chi_Minh')::date on_date,
           i.priority, coalesce(i.status, 'todo') status, null::text detail
    from my_items i
    where i.user_id = v_user and i.kind = 'task' and i.done_at is null
    union all
    select 'dept', t.title, t.due_at, false, (t.due_at at time zone 'Asia/Ho_Chi_Minh')::date, t.priority, t.status, d.name
    from dept_tasks t join dept_task_assignees ta on ta.task_id = t.id and ta.user_id = v_user
    join departments d on d.id = t.department_id
    join department_members m on m.department_id = t.department_id and m.user_id = v_user
    where t.status <> 'done'
    union all
    -- hạn nộp bài của sinh viên ở lớp mình (số liệu nộp không kèm tên)
    select 'assign', a.title || ' · ' || c.section_code, a.due_at, false, (a.due_at at time zone 'Asia/Ho_Chi_Minh')::date, 'normal', 'todo', co.name
    from assignments a join classes c on c.id = a.class_id join semesters se on se.id = c.semester_id
    join courses co on co.id = c.course_id
    where se.teacher_id = v_user and a.published and a.due_at is not null
      and (a.due_at at time zone 'Asia/Ho_Chi_Minh')::date between v_today - 1 and v_today + 14
    union all
    -- hạn nộp điểm từng lớp (bỏ lớp đã có việc bộ môn "Nộp điểm cuối kỳ" và lớp đã xong bước điểm CK)
    select 'grade', 'Nộp điểm ' || c.section_code, null::timestamptz, true, g.due, 'high', 'todo', co.name
    from classes c join semesters se on se.id = c.semester_id join courses co on co.id = c.course_id
    cross join lateral (select class_grade_due(c.id) due) g
    where se.teacher_id = v_user and g.due between v_today - 7 and v_today + 30
      and not (coalesce(c.closeout, '{}'::jsonb) ? 'ck')
      and not exists (select 1 from dept_tasks dt join dept_task_assignees da on da.task_id = dt.id and da.user_id = v_user
                      where c.dept_section_id is not null and dt.section_id = c.dept_section_id
                        and dt.milestone_id in (select dm.id from dept_milestones dm where dm.title ilike 'Nộp điểm cuối kỳ%'))
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'kind', t.kind, 'title', left(t.title, 120), 'due', t.due_at, 'allDay', t.all_day, 'date', t.on_date,
           'priority', t.priority, 'status', t.status, 'detail', left(t.detail, 60),
           'overdue', t.on_date is not null and (case when t.all_day or t.due_at is null then t.on_date < v_today else t.due_at < now() end))
         order by t.on_date nulls last, t.due_at nulls last, t.priority = 'urgent' desc, t.priority = 'high' desc), '[]'::jsonb)
  into v_tasks
  from (select * from t order by on_date nulls last, due_at nulls last limit 40) t;

  return jsonb_build_object(
    'v', 1, 'now', now(), 'today', v_today, 'tz', 'Asia/Ho_Chi_Minh',
    'agenda', v_agenda, 'tasks', v_tasks,
    'counts', jsonb_build_object(
      'open', (select count(*) from jsonb_array_elements(v_tasks) x where x->>'kind' in ('item', 'dept')),
      'overdue', (select count(*) from jsonb_array_elements(v_tasks) x where (x->>'overdue')::boolean),
      'teachToday', (select count(*) from jsonb_array_elements(v_agenda) x where x->>'kind' = 'teach' and (x->>'date')::date = v_today)));
end $$;

revoke execute on function widget_key_enable(), widget_key_disable(), widget_feed(text) from public;
grant execute on function widget_key_enable(), widget_key_disable() to authenticated;
grant execute on function widget_feed(text) to anon, authenticated;

create or replace function app_schema_version() returns int
language sql stable set search_path = public, extensions, pg_temp as $$ select 34 $$;
revoke execute on function app_schema_version() from public, anon;
grant execute on function app_schema_version() to authenticated;

-- >>>>> 0035_so_theo_doi_chuyen_lop.sql
-- 0035: Sổ theo dõi buổi học tuỳ chỉnh + chuyển lớp sang giảng viên khác (21/12/2026; anh Hải nhờ qua thầy Kiên:
-- lớp 5 buổi, mỗi buổi 2 cột điểm danh 3 trạng thái, 2 cột kết quả hoạt động 3 mức màu, 1 cột ghi chú).
--
-- classes.tracker   jsonb, cấu hình các cột lặp lại ở MỖI buổi, giảng viên chủ lớp tự đặt (null = lớp chưa dùng):
--                     {"cols":[{"id":"dd1","label":"Điểm danh đầu giờ","kind":"state","options":[{"v":"cm","label":"Có mặt","color":"emerald"},…]},
--                              {"id":"gc","label":"Ghi chú","kind":"note"}]}
--                   kind: state (trạng thái chữ) | level (mức theo màu) | note (ghi chú tự do). Tối đa 12 cột, 8 lựa chọn / cột.
--                   Sửa qua quyền sửa lớp có sẵn (classes_teacher). Trình duyệt chuẩn hoá (web/lib/tracker.ts), database chỉ chặn hình dạng sai.
-- tracker_marks     (buổi, sinh viên, cột) → giá trị: mã lựa chọn, hoặc chữ ghi chú (≤ 500 ký tự). Chỉ chủ lớp đọc / ghi.
--                   KHÔNG đụng bảng attendance và KHÔNG vào công thức điểm (CLAUDE.md §5.2). Xoá buổi / sinh viên → xoá ô.
-- transfer_class(class, to_user)
--                   Chuyển hẳn 1 lớp (sinh viên, buổi, điểm danh, sổ theo dõi, bài tập, bài nộp, nhóm, đơn, điểm) sang giảng viên khác
--                   cùng bộ môn (quản trị: giảng viên bất kỳ). Lớp sang học kỳ cùng tên + môn cùng mã của người nhận (chưa có thì tạo).
--                   Người chuyển mất quyền với lớp ngay; người nhận có chuông (kind 'class'). File bài nộp giữ nguyên chỗ
--                   (quyền file theo mã lớp nên người nhận mở được). Lớp đang nối với phân công bộ môn thì đổi luôn GV của lớp học phần đó.
-- app_schema_version() = 35. Cần chạy sau 0034. Chạy lại vẫn an toàn.

-- ---------- Sổ theo dõi ----------
create or replace function tracker_valid(p jsonb) returns boolean
language sql immutable set search_path = public, extensions, pg_temp as $$
  select p is null or (
    jsonb_typeof(p) = 'object'
    and jsonb_typeof(p->'cols') = 'array'
    and jsonb_array_length(p->'cols') <= 12
    and not exists (
      select 1 from jsonb_array_elements(p->'cols') c
      where jsonb_typeof(c) <> 'object'
         or coalesce(c->>'id', '') !~ '^[a-z0-9_-]{1,20}$'
         or coalesce(c->>'kind', '') not in ('state', 'level', 'note')
         or length(coalesce(c->>'label', '')) not between 1 and 40
         or (c->>'kind' <> 'note' and (jsonb_typeof(c->'options') <> 'array' or jsonb_array_length(c->'options') not between 1 and 8))
    )
  )
$$;

alter table classes add column if not exists tracker jsonb;
alter table classes drop constraint if exists classes_tracker_check;
alter table classes add constraint classes_tracker_check check (tracker_valid(tracker));

create table if not exists tracker_marks (
  session_id uuid not null references sessions(id) on delete cascade,
  enrollment_id uuid not null references enrollments(id) on delete cascade,
  col text not null check (col ~ '^[a-z0-9_-]{1,20}$'),
  value text not null check (length(value) between 1 and 500),
  updated_at timestamptz not null default now(),
  primary key (session_id, enrollment_id, col)
);
create index if not exists tracker_marks_enrollment_id_fk_idx on tracker_marks (enrollment_id);

alter table tracker_marks enable row level security;
drop policy if exists tracker_marks_teacher on tracker_marks;
create policy tracker_marks_teacher on tracker_marks for all
  using (exists (select 1 from sessions s where s.id = session_id and owns_class(s.class_id)))
  with check (exists (select 1 from sessions s join enrollments e on e.class_id = s.class_id
                      where s.id = session_id and e.id = enrollment_id and owns_class(s.class_id)));
grant select, insert, update, delete on tracker_marks to authenticated;

-- ---------- Chuông thông báo: thêm loại 'class' ----------
alter table notifications drop constraint if exists notifications_kind_check;
alter table notifications add constraint notifications_kind_check
  check (kind in ('task', 'task_due', 'event', 'outlook', 'teaching', 'deadline', 'qa', 'evidence', 'class'));

-- ---------- Chuyển lớp ----------
-- Người nhận hợp lệ: giảng viên / quản trị chưa bị khoá, khác mình, cùng ít nhất 1 bộ môn (quản trị thì không cần).
create or replace function class_transfer_targets()
returns table (user_id uuid, full_name text, email text)
language sql stable security definer set search_path = public, extensions, pg_temp as $$
  select p.id, p.full_name, p.email from profiles p
  where is_teacher() and p.id <> auth.uid() and p.role in ('admin', 'lecturer')
    and (exists (select 1 from profiles me where me.id = auth.uid() and me.role = 'admin')
         or exists (select 1 from department_members a join department_members b on b.department_id = a.department_id
                    where a.user_id = auth.uid() and b.user_id = p.id))
  order by p.full_name nulls last, p.email
$$;

create or replace function transfer_class(p_class uuid, p_to uuid) returns uuid
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare
  v_sem semesters%rowtype; v_course courses%rowtype; v_year academic_years%rowtype;
  v_new_year uuid; v_new_sem uuid; v_new_course uuid; v_section text; v_dept_section uuid; v_who text;
begin
  if not owns_class(p_class) then raise exception 'Không có quyền với lớp này'; end if;
  if p_to is null or p_to = auth.uid() then raise exception 'Chọn giảng viên nhận lớp'; end if;
  if not exists (select 1 from class_transfer_targets() t where t.user_id = p_to) then
    raise exception 'Chỉ chuyển được cho giảng viên cùng bộ môn';
  end if;

  select s.* into v_sem from classes c join semesters s on s.id = c.semester_id where c.id = p_class;
  select co.* into v_course from classes c join courses co on co.id = c.course_id where c.id = p_class;
  select c.section_code, c.dept_section_id into v_section, v_dept_section from classes c where c.id = p_class;

  -- Năm học + học kỳ cùng tên của người nhận
  if v_sem.academic_year_id is not null then
    select * into v_year from academic_years where id = v_sem.academic_year_id;
    select id into v_new_year from academic_years where teacher_id = p_to and name = v_year.name;
    if v_new_year is null then
      insert into academic_years (teacher_id, name, start_date, end_date)
      values (p_to, v_year.name, v_year.start_date, v_year.end_date) returning id into v_new_year;
    end if;
  end if;
  insert into semesters (teacher_id, code, start_date, end_date, academic_year_id, term)
  values (p_to, v_sem.code, v_sem.start_date, v_sem.end_date, v_new_year, v_sem.term)
  on conflict (teacher_id, code) do update set academic_year_id = coalesce(semesters.academic_year_id, excluded.academic_year_id)
  returning id into v_new_sem;

  -- Môn cùng mã của người nhận
  if v_course.id is not null then
    insert into courses (teacher_id, code, name, credits)
    values (p_to, v_course.code, v_course.name, v_course.credits)
    on conflict (teacher_id, code) do update set name = coalesce(nullif(courses.name, ''), excluded.name)
    returning id into v_new_course;
  end if;

  -- school_id = null: trigger classes_sync_school tạo / nối trường cùng tên của người nhận theo cột chữ classes.school
  update classes set semester_id = v_new_sem, course_id = coalesce(v_new_course, course_id), school_id = null
  where id = p_class;

  if v_dept_section is not null then
    update dept_sections set lecturer_id = p_to where id = v_dept_section;
  end if;

  select coalesce(nullif(trim(full_name), ''), email) into v_who from profiles where id = auth.uid();
  perform notify_user(p_to, 'class', 'Nhận lớp ' || coalesce(v_course.name || ' · ', '') || v_section,
    coalesce(v_who, 'Đồng nghiệp') || ' đã chuyển lớp này sang thầy/cô, kèm danh sách, điểm danh và điểm.',
    '/lop/' || p_class, 'class-transfer:' || p_class || ':' || extract(epoch from now())::bigint);
  return v_new_sem;
end $$;

revoke execute on function transfer_class(uuid, uuid), class_transfer_targets() from public, anon;
grant execute on function transfer_class(uuid, uuid), class_transfer_targets() to authenticated;

create or replace function app_schema_version() returns int
language sql stable set search_path = public, extensions, pg_temp as $$ select 35 $$;
revoke execute on function app_schema_version() from public, anon;
grant execute on function app_schema_version() to authenticated;

-- >>>>> 0036_tao_san_tai_khoan_sv.sql
-- 0036: Giảng viên tạo sẵn tài khoản Cổng sinh viên cho cả lớp (21/12/2026, thầy Kiên chọn):
-- đăng nhập bằng MSSV, mật khẩu ban đầu cũng là MSSV, không bắt đổi (sinh viên tự đổi được trong Cổng).
--
-- create_class_portal_accounts(class) → số tài khoản vừa tạo
--   Chỉ chủ lớp. Chỉ THÊM tài khoản cho MSSV chưa có tài khoản; MSSV đã tự kích hoạt (hoặc đã tạo ở lớp khác) giữ nguyên
--   mật khẩu. Không sửa, không xoá dữ liệu cũ. Mật khẩu = MSSV viết như trong danh sách (đã bỏ khoảng trắng, chữ in hoa).
--   Rủi ro đã nói với thầy: ai biết MSSV là vào được tài khoản đó cho tới khi sinh viên tự đổi mật khẩu.
-- app_schema_version() = 36. Cần chạy sau 0035. Chạy lại vẫn an toàn.

create or replace function create_class_portal_accounts(p_class uuid) returns int
language plpgsql security definer set search_path = public, extensions as $$
declare v_st record; v_uid uuid; v_email text; v_n int := 0;
begin
  if not owns_class(p_class) then raise exception 'Không có quyền với lớp này'; end if;
  for v_st in
    select distinct st.student_code as code, st.full_name
    from enrollments e join students st on st.id = e.student_id
    where e.class_id = p_class and coalesce(st.student_code, '') <> ''
  loop
    v_email := student_login_email(v_st.code);
    continue when exists (select 1 from profiles where student_code = v_st.code and role = 'student')
               or exists (select 1 from auth.users where email = v_email);
    v_uid := gen_random_uuid();
    insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
                            raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
                            confirmation_token, recovery_token, email_change_token_new, email_change)
    values ('00000000-0000-0000-0000-000000000000', v_uid, 'authenticated', 'authenticated', v_email,
            crypt(v_st.code, gen_salt('bf')), now(),
            '{"provider":"email","providers":["email"]}', jsonb_build_object('full_name', v_st.full_name),
            now(), now(), '', '', '', '');
    insert into auth.identities (id, user_id, provider_id, provider, identity_data, created_at, updated_at, last_sign_in_at)
    values (gen_random_uuid(), v_uid, v_uid::text, 'email',
            jsonb_build_object('sub', v_uid::text, 'email', v_email, 'email_verified', true), now(), now(), null);
    update profiles set student_code = v_st.code, full_name = v_st.full_name where id = v_uid and role = 'student';
    v_n := v_n + 1;
  end loop;
  return v_n;
end $$;

revoke execute on function create_class_portal_accounts(uuid) from public, anon;
grant execute on function create_class_portal_accounts(uuid) to authenticated;

create or replace function app_schema_version() returns int
language sql stable set search_path = public, extensions, pg_temp as $$ select 36 $$;
revoke execute on function app_schema_version() from public, anon;
grant execute on function app_schema_version() to authenticated;

-- >>>>> 0037_day_thay.sql
-- 0037: Dạy thay (22/12/2026, thầy Kiên yêu cầu): giảng viên chọn một hoặc vài buổi của lớp mình, chọn giảng viên khác
-- cùng bộ môn dạy thay. Lớp vẫn là của người nhờ; người dạy thay chỉ được làm việc của buổi đó.
--
-- session_substitutes (buổi → người dạy thay). Đọc: chủ lớp hoặc chính người dạy thay. Ghi: chỉ qua hàm bên dưới.
-- Không mở RLS của classes / enrollments / students / attendance cho người dạy thay: mọi việc đi qua hàm security definer,
-- mỗi hàm tự kiểm đúng buổi đó.
--   session_substitute_set(buổi[], người, ghi chú)  chủ lớp nhờ (người nhận: như chuyển lớp, cùng bộ môn) → chuông cho người dạy thay
--   session_substitute_clear(buổi[])                 chủ lớp huỷ, hoặc người dạy thay từ chối → chuông cho bên kia
--   my_substitutions(từ, đến)                        buổi tôi dạy thay ('in') + buổi tôi nhờ người khác ('out'), có tiết để kê khai
--   sub_session_roster(buổi)                         danh sách lớp + điểm danh của buổi đó (MSSV, họ tên; không email / điểm)
--   sub_mark_attendance(buổi, [{e, p}])              điểm danh buổi đó (p = true / false / null = xoá)
--   sub_set_session_topic(buổi, nội dung)            ghi nội dung buổi
-- Không đổi bảng cũ, không đổi công thức điểm. app_schema_version() = 37. Chạy lại vẫn an toàn.

create table if not exists session_substitutes (
  session_id uuid primary key references sessions(id) on delete cascade,
  class_id uuid not null references classes(id) on delete cascade,
  substitute_id uuid not null references profiles(id) on delete cascade,
  assigned_by uuid references profiles(id) on delete set null,
  note text check (note is null or char_length(note) <= 300),
  created_at timestamptz not null default now()
);
create index if not exists session_substitutes_substitute_idx on session_substitutes (substitute_id);
create index if not exists session_substitutes_class_idx on session_substitutes (class_id);
create index if not exists session_substitutes_assigned_by_fk_idx on session_substitutes (assigned_by);

alter table session_substitutes enable row level security;
drop policy if exists session_substitutes_read on session_substitutes;
create policy session_substitutes_read on session_substitutes for select
  using (substitute_id = (select auth.uid()) or owns_class(class_id));
revoke all on session_substitutes from anon;
grant select on session_substitutes to authenticated;

-- Tôi có đang được nhờ dạy thay buổi này không (giảng viên chưa bị khoá).
create or replace function is_my_substitute_session(p_session uuid) returns boolean
language sql stable security definer set search_path = public, extensions, pg_temp as $$
  select is_teacher() and exists (select 1 from session_substitutes where session_id = p_session and substitute_id = auth.uid())
$$;

-- Tên hiển thị: họ tên, chưa có thì email.
create or replace function sub_person_name(p_user uuid) returns text
language sql stable security definer set search_path = public, extensions, pg_temp as $$
  select coalesce(nullif(trim(full_name), ''), email, 'Đồng nghiệp') from profiles where id = p_user
$$;

-- "Tiếp thị nội dung · 2621701901 · buổi 1 (22/12)"
create or replace function sub_session_label(p_session uuid) returns text
language sql stable security definer set search_path = public, extensions, pg_temp as $$
  select coalesce(co.name || ' · ', '') || c.section_code || ' · buổi ' || s.no
         || coalesce(' (' || to_char(s.date, 'DD/MM') || ')', '')
  from sessions s join classes c on c.id = s.class_id left join courses co on co.id = c.course_id
  where s.id = p_session
$$;

create or replace function session_substitute_set(p_sessions uuid[], p_to uuid, p_note text default null) returns int
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare v_s record; v_old uuid; v_n int := 0; v_list text := ''; v_me text; v_note text := nullif(trim(coalesce(p_note, '')), '');
begin
  if not is_teacher() then raise exception 'Không có quyền'; end if;
  if p_sessions is null or cardinality(p_sessions) = 0 then raise exception 'Chọn ít nhất 1 buổi'; end if;
  if p_to is null or p_to = auth.uid() then raise exception 'Chọn giảng viên dạy thay'; end if;
  if not exists (select 1 from class_transfer_targets() t where t.user_id = p_to) then
    raise exception 'Chỉ nhờ được giảng viên cùng bộ môn đã có tài khoản Sổ lớp';
  end if;
  if char_length(coalesce(v_note, '')) > 300 then raise exception 'Ghi chú tối đa 300 ký tự'; end if;
  v_me := sub_person_name(auth.uid());

  for v_s in select s.id, s.class_id from sessions s where s.id = any(p_sessions) order by s.date nulls last, s.no loop
    if not owns_class(v_s.class_id) then raise exception 'Không có quyền với lớp này'; end if;
    select substitute_id into v_old from session_substitutes where session_id = v_s.id;
    if v_old is not null and v_old <> p_to then
      perform notify_user(v_old, 'class', 'Huỷ dạy thay: ' || sub_session_label(v_s.id),
        v_me || ' đã nhờ người khác dạy buổi này.', '/day-thay', 'sub-off:' || v_s.id || ':' || extract(epoch from clock_timestamp())::bigint);
    end if;
    insert into session_substitutes (session_id, class_id, substitute_id, assigned_by, note)
    values (v_s.id, v_s.class_id, p_to, auth.uid(), v_note)
    on conflict (session_id) do update
      set substitute_id = excluded.substitute_id, assigned_by = excluded.assigned_by, note = excluded.note,
          created_at = case when session_substitutes.substitute_id = excluded.substitute_id then session_substitutes.created_at else now() end;
    v_n := v_n + 1;
    if v_n <= 5 then v_list := v_list || case when v_n > 1 then '; ' else '' end || sub_session_label(v_s.id); end if;
  end loop;
  if v_n < (select count(distinct x) from unnest(p_sessions) x) then raise exception 'Có buổi không tồn tại'; end if;

  perform notify_user(p_to, 'class',
    case when v_n = 1 then 'Nhờ dạy thay: ' || v_list else 'Nhờ dạy thay ' || v_n || ' buổi' end,
    v_me || ' nhờ thầy/cô dạy thay' || case when v_n > 1 then ': ' || v_list || case when v_n > 5 then '…' else '' end else '' end
      || coalesce('. Ghi chú: ' || v_note, '') || '. Mở Dạy thay để xem danh sách lớp và điểm danh.',
    '/day-thay', 'sub-on:' || p_to || ':' || extract(epoch from clock_timestamp())::bigint);
  return v_n;
end $$;

create or replace function session_substitute_clear(p_sessions uuid[]) returns int
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare v_r record; v_n int := 0; v_me text;
begin
  if not is_teacher() then raise exception 'Không có quyền'; end if;
  v_me := sub_person_name(auth.uid());
  for v_r in select ss.*, owns_class(ss.class_id) as mine from session_substitutes ss where ss.session_id = any(coalesce(p_sessions, '{}')) loop
    if v_r.mine then
      perform notify_user(v_r.substitute_id, 'class', 'Huỷ dạy thay: ' || sub_session_label(v_r.session_id),
        v_me || ' đã huỷ nhờ dạy thay buổi này.', '/day-thay', 'sub-off:' || v_r.session_id || ':' || extract(epoch from clock_timestamp())::bigint);
    elsif v_r.substitute_id = auth.uid() then
      perform notify_user((select se.teacher_id from classes c join semesters se on se.id = c.semester_id where c.id = v_r.class_id), 'class',
        'Không nhận dạy thay: ' || sub_session_label(v_r.session_id),
        v_me || ' báo không dạy thay được buổi này.', '/lop/' || v_r.class_id || '?tab=buoi',
        'sub-no:' || v_r.session_id || ':' || extract(epoch from clock_timestamp())::bigint);
    else
      raise exception 'Không có quyền với buổi này';
    end if;
    delete from session_substitutes where session_id = v_r.session_id;
    v_n := v_n + 1;
  end loop;
  return v_n;
end $$;

create or replace function my_substitutions(p_from date default null, p_to date default null)
returns table (role text, session_id uuid, class_id uuid, section_code text, course_name text, session_no smallint, at_date date,
               start_time time, end_time time, period_from smallint, period_to smallint, room text,
               other_id uuid, other_name text, note text, topic text, session_note text, marked int, total int, created_at timestamptz)
language sql stable security definer set search_path = public, extensions, pg_temp as $$
  select case when ss.substitute_id = auth.uid() then 'in' else 'out' end,
         s.id, c.id, c.section_code, co.name, s.no, s.date,
         coalesce(s.start_time, cs.start_time), coalesce(s.end_time, cs.end_time),
         coalesce(s.period_from, cs.period_from), coalesce(s.period_to, cs.period_to), coalesce(s.room, cs.room),
         case when ss.substitute_id = auth.uid() then se.teacher_id else ss.substitute_id end,
         sub_person_name(case when ss.substitute_id = auth.uid() then se.teacher_id else ss.substitute_id end),
         ss.note, s.topic, s.note,
         (select count(*)::int from attendance a where a.session_id = s.id),
         (select count(*)::int from enrollments e where e.class_id = c.id),
         ss.created_at
  from session_substitutes ss
  join sessions s on s.id = ss.session_id
  join classes c on c.id = ss.class_id
  join semesters se on se.id = c.semester_id
  left join courses co on co.id = c.course_id
  left join class_schedules cs on cs.id = s.schedule_id
  where is_teacher() and (ss.substitute_id = auth.uid() or se.teacher_id = auth.uid())
    and ss.substitute_id <> se.teacher_id
    and (p_from is null or s.date >= p_from) and (p_to is null or s.date <= p_to)
  order by s.date nulls last, coalesce(s.start_time, cs.start_time) nulls last, c.section_code, s.no
$$;

create or replace function sub_session_roster(p_session uuid)
returns table (enrollment_id uuid, student_code text, full_name text, present boolean)
language plpgsql stable security definer set search_path = public, extensions, pg_temp as $$
begin
  if not (is_my_substitute_session(p_session) or exists (select 1 from sessions s where s.id = p_session and owns_class(s.class_id))) then
    raise exception 'Không có quyền với buổi này';
  end if;
  return query
    select e.id, st.student_code, st.full_name, a.present
    from sessions s join enrollments e on e.class_id = s.class_id join students st on st.id = e.student_id
    left join attendance a on a.session_id = s.id and a.enrollment_id = e.id
    where s.id = p_session
    order by st.student_code;
end $$;

create or replace function sub_mark_attendance(p_session uuid, p_rows jsonb) returns int
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare v_class uuid; v_r jsonb; v_e uuid; v_n int := 0;
begin
  select class_id into v_class from sessions where id = p_session;
  if v_class is null or not (is_my_substitute_session(p_session) or owns_class(v_class)) then
    raise exception 'Không có quyền với buổi này';
  end if;
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) > 500 then raise exception 'Dữ liệu điểm danh không hợp lệ'; end if;
  for v_r in select * from jsonb_array_elements(p_rows) loop
    v_e := (v_r ->> 'e')::uuid;
    if not exists (select 1 from enrollments where id = v_e and class_id = v_class) then
      raise exception 'Sinh viên không thuộc lớp này';
    end if;
    if v_r -> 'p' is null or jsonb_typeof(v_r -> 'p') = 'null' then
      delete from attendance where session_id = p_session and enrollment_id = v_e;
    elsif jsonb_typeof(v_r -> 'p') = 'boolean' then
      insert into attendance (session_id, enrollment_id, present, source, marked_at)
      values (p_session, v_e, (v_r ->> 'p')::boolean, 'teacher', now())
      on conflict (session_id, enrollment_id) do update set present = excluded.present, source = 'teacher', marked_at = now();
    else
      raise exception 'Dữ liệu điểm danh không hợp lệ';
    end if;
    v_n := v_n + 1;
  end loop;
  return v_n;
end $$;

create or replace function sub_set_session_topic(p_session uuid, p_topic text) returns void
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
begin
  if not is_my_substitute_session(p_session) then raise exception 'Không có quyền với buổi này'; end if;
  update sessions set topic = left(nullif(trim(coalesce(p_topic, '')), ''), 2000) where id = p_session;
end $$;

revoke execute on function is_my_substitute_session(uuid), sub_person_name(uuid), sub_session_label(uuid),
  session_substitute_set(uuid[], uuid, text), session_substitute_clear(uuid[]), my_substitutions(date, date),
  sub_session_roster(uuid), sub_mark_attendance(uuid, jsonb), sub_set_session_topic(uuid, text) from public, anon;
grant execute on function is_my_substitute_session(uuid),
  session_substitute_set(uuid[], uuid, text), session_substitute_clear(uuid[]), my_substitutions(date, date),
  sub_session_roster(uuid), sub_mark_attendance(uuid, jsonb), sub_set_session_topic(uuid, text) to authenticated;

create or replace function app_schema_version() returns int
language sql stable set search_path = public, extensions, pg_temp as $$ select 37 $$;
revoke execute on function app_schema_version() from public, anon;
grant execute on function app_schema_version() to authenticated;

-- >>>>> 0038_dinh_kem_bai_tap.sql
-- 0038: File đề đính kèm bài tập (22/12/2026, thầy Kiên yêu cầu): giảng viên đính file đề / tài liệu vào bài tập,
-- sinh viên tải về ở Cổng sinh viên. Trước đây phải chép nguyên văn đề vào ô hướng dẫn.
--
-- assignments.attachments jsonb: [{path, name, size, type, store}] (giống submissions.files).
-- Đường dẫn: de/<class_id>/<assignment_id>/<ngẫu nhiên>_<tên file>, 50 MB/file, trên R2 hoặc bucket riêng tư `assignment-files`.
-- Quyền: chủ lớp đọc / ghi / xoá. Sinh viên của lớp chỉ đọc khi bài đã công bố VÀ file có trong attachments của bài
-- (file đã gỡ khỏi bài thì sinh viên không mở được nữa). Mọi file đính kèm đều là file sinh viên xem được:
-- không đính đáp án.
-- r2_check: giữ nguyên luật của 0027, thêm nhánh de/… (đặt trước nhánh bài nộp 4 phần).
-- Không đổi công thức điểm. app_schema_version() = 38. Chạy lại vẫn an toàn.

alter table assignments add column if not exists attachments jsonb not null default '[]'::jsonb;
do $$ begin
  alter table assignments add constraint assignments_attachments_array check (jsonb_typeof(attachments) = 'array' and jsonb_array_length(attachments) <= 20);
exception when duplicate_object then null; end $$;

-- 1. Quyền theo đường dẫn
create or replace function storage_assignment_file_parts(p_name text, out class_id uuid, out assignment_id uuid)
language plpgsql immutable set search_path = public, extensions, pg_temp as $$
declare parts text[] := string_to_array(p_name, '/');
begin
  if coalesce(array_length(parts, 1), 0) <> 4 or parts[1] <> 'de' then return; end if;
  class_id := parts[2]::uuid;
  assignment_id := parts[3]::uuid;
exception when invalid_text_representation then class_id := null; assignment_id := null;
end $$;

create or replace function assignment_file_can_write(p_name text) returns boolean
language plpgsql stable security definer set search_path = public, extensions, pg_temp as $$
declare p record;
begin
  select * into p from storage_assignment_file_parts(p_name);
  if p.class_id is null then return false; end if;
  return owns_class(p.class_id) and exists (select 1 from assignments a where a.id = p.assignment_id and a.class_id = p.class_id);
end $$;

create or replace function assignment_file_can_read(p_name text) returns boolean
language plpgsql stable security definer set search_path = public, extensions, pg_temp as $$
declare p record;
begin
  select * into p from storage_assignment_file_parts(p_name);
  if p.class_id is null then return false; end if;
  if owns_class(p.class_id) then return true; end if;
  return in_my_class(p.class_id) and exists (
    select 1 from assignments a
    where a.id = p.assignment_id and a.class_id = p.class_id and a.published
      and a.attachments @> jsonb_build_array(jsonb_build_object('path', p_name)));
end $$;

revoke execute on function storage_assignment_file_parts(text), assignment_file_can_write(text), assignment_file_can_read(text) from public, anon;
grant execute on function storage_assignment_file_parts(text), assignment_file_can_write(text), assignment_file_can_read(text) to authenticated;

-- 2. Bucket riêng tư khi chưa có R2 (hoặc khi trình duyệt không gửi được tới R2)
insert into storage.buckets (id, name, public, file_size_limit)
values ('assignment-files', 'assignment-files', false, 52428800)
on conflict (id) do nothing;
drop policy if exists assignment_files_read on storage.objects;
drop policy if exists assignment_files_insert on storage.objects;
drop policy if exists assignment_files_update on storage.objects;
drop policy if exists assignment_files_delete on storage.objects;
create policy assignment_files_read on storage.objects for select to authenticated
  using (bucket_id = 'assignment-files' and assignment_file_can_read(name));
create policy assignment_files_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'assignment-files' and assignment_file_can_write(name));
create policy assignment_files_update on storage.objects for update to authenticated
  using (bucket_id = 'assignment-files' and assignment_file_can_write(name))
  with check (bucket_id = 'assignment-files' and assignment_file_can_write(name));
create policy assignment_files_delete on storage.objects for delete to authenticated
  using (bucket_id = 'assignment-files' and assignment_file_can_write(name));

-- 3. r2_check
create or replace function r2_check(p_action text, p_key text, p_size bigint default null)
returns bigint
language plpgsql stable security definer set search_path = public, extensions, pg_temp as $$
declare
  parts text[] := string_to_array(p_key, '/');
  n int := coalesce(array_length(parts, 1), 0);
  a record;
  v_ext text;
  v_max bigint;
begin
  if p_action not in ('write', 'read', 'delete') then raise exception 'Thao tác không hợp lệ'; end if;
  if p_key is null or p_key !~ '^[A-Za-z0-9._/-]+$' or p_key ~ '(^|/)\.\.?(/|$)' or p_key like '%//%' then
    raise exception 'Đường dẫn file không hợp lệ';
  end if;

  if n = 4 and parts[1] = 'de' then
    -- ----- file đề / tài liệu của bài tập (0038): de/<class_id>/<assignment_id>/<ngẫu nhiên>_<tên file> -----
    if p_action = 'read' then
      if assignment_file_can_read(p_key) then return 0; end if;
    elsif p_action = 'delete' then
      if assignment_file_can_write(p_key) then return 0; end if;
    else
      if assignment_file_can_write(p_key) then
        if p_size is null or p_size <= 0 then raise exception 'File rỗng'; end if;
        if p_size > 52428800 then raise exception 'File vượt giới hạn 50 MB'; end if;
        return 52428800;
      end if;
    end if;
  elsif n = 4 then
    -- ----- bài nộp của sinh viên -----
    if p_action = 'read' then
      if owns_class(storage_class_of(p_key)) or storage_student_can_read(p_key) then return 0; end if;
    elsif p_action = 'delete' then
      if owns_class(storage_class_of(p_key)) then return 0; end if;
    else
      if storage_student_can_write(p_key) then
        select * into a from assignments where id::text = parts[3];
        v_max := least(a.max_file_mb, 50)::bigint * 1048576;
        if p_size is null or p_size <= 0 then raise exception 'File rỗng'; end if;
        if p_size > v_max then raise exception 'File vượt giới hạn % MB', least(a.max_file_mb, 50); end if;
        v_ext := lower(substring(parts[4] from '\.([A-Za-z0-9]+)$'));
        if coalesce(array_length(a.accept, 1), 0) > 0 and (v_ext is null or not v_ext = any (a.accept)) then
          raise exception 'Bài này chỉ nhận file %', array_to_string(a.accept, ', ');
        end if;
        return v_max;
      end if;
    end if;
  elsif n = 3 and parts[1] = 'mc' then
    -- ----- minh chứng (0027) -----
    if p_action = 'read' then
      if evidence_can_read(p_key) then return 0; end if;
    elsif p_action = 'delete' then
      if evidence_can_write(p_key) then return 0; end if;
    else
      if evidence_can_write(p_key) then
        if p_size is null or p_size <= 0 then raise exception 'File rỗng'; end if;
        if p_size > 52428800 then raise exception 'File vượt giới hạn 50 MB'; end if;
        return 52428800;
      end if;
    end if;
  elsif n = 2 then
    -- ----- kho tài liệu / đính kèm của bộ môn -----
    if p_action = 'read' then
      if is_dept_member(storage_dept_of(p_key)) then return 0; end if;
    elsif p_action = 'delete' then
      if storage_dept_can_delete(p_key) then return 0; end if;
    else
      if is_dept_member(storage_dept_of(p_key)) then
        if p_size is null or p_size <= 0 then raise exception 'File rỗng'; end if;
        if p_size > 52428800 then raise exception 'File vượt giới hạn 50 MB'; end if;
        return 52428800;
      end if;
    end if;
  end if;
  raise exception 'Không có quyền với file này';
end $$;

revoke execute on function r2_check(text, text, bigint) from public, anon;
grant execute on function r2_check(text, text, bigint) to authenticated;

-- 4. Phiên bản database
create or replace function app_schema_version() returns int
language sql stable set search_path = public, extensions, pg_temp as $$ select 38 $$;
revoke execute on function app_schema_version() from public, anon;
grant execute on function app_schema_version() to authenticated;

-- >>>>> 0039_tu_chon_nhom.sql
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

-- >>>>> 0041_hoc_ghep.sql
-- 0041: Sinh viên học ghép (24/12/2026, thầy Kiên yêu cầu).
-- Sinh viên đăng ký ở lớp học phần A (lớp gốc, nơi nộp điểm) nhưng học thực tế ở lớp B cùng giảng viên
-- (lớp học ghép: điểm danh, nhóm, bài nộp, đơn từ đều ở lớp B).
--
--   enrollments.host_enrollment_id  ghi ở dòng của lớp gốc, trỏ tới ghi danh của chính bạn đó ở lớp học ghép.
--   v_grades_all                    dòng của lớp gốc lấy toàn bộ số liệu của dòng lớp học ghép (có mặt, vắng,
--                                   TX, TT, BT, GK, CK, chuyên cần) → lớp gốc không tính vắng, không báo cấm thi
--                                   sai, phiếu điểm / xuất cả lớp của lớp gốc ra đúng điểm ở lớp học ghép.
--                                   Công thức điểm không đổi; dòng không học ghép tính y như cũ.
--   set_hoc_ghep(ghi danh, lớp)     giảng viên ghi nhận / bỏ học ghép; bạn chưa có ở lớp kia thì tự thêm vào.
--   hoc_ghep_list(lớp)              bạn nào của lớp này học ghép ở đâu, bạn nào từ lớp khác sang.
-- Ràng buộc (trigger): cùng sinh viên, khác lớp, hai lớp cùng một giảng viên, không học ghép nối tiếp.
-- Xoá ghi danh ở lớp học ghép → lớp gốc tự về như cũ (on delete set null).
-- app_schema_version() = 41. Chạy lại vẫn an toàn.
begin;

-- 1. Cột + chỉ mục
alter table enrollments add column if not exists host_enrollment_id uuid references enrollments(id) on delete set null;
create index if not exists enrollments_host_enrollment_id_fk_idx on enrollments (host_enrollment_id);

-- 2. Kiểm tra hợp lệ (chạy với quyền chủ hàm để đọc được lớp / học kỳ bất kể RLS)
create or replace function enrollments_host_check() returns trigger
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare h enrollments%rowtype; t_home uuid; t_host uuid;
begin
  if new.host_enrollment_id is null then return new; end if;
  if tg_op = 'UPDATE' and new.host_enrollment_id is not distinct from old.host_enrollment_id
     and new.student_id = old.student_id and new.class_id = old.class_id then
    return new;
  end if;
  select * into h from enrollments where id = new.host_enrollment_id;
  if not found then raise exception 'Không tìm thấy ghi danh ở lớp học ghép'; end if;
  if h.student_id <> new.student_id then raise exception 'Lớp học ghép phải là ghi danh của cùng sinh viên'; end if;
  if h.class_id = new.class_id then raise exception 'Lớp học ghép phải khác lớp gốc'; end if;
  if h.host_enrollment_id is not null then
    raise exception 'Bạn này ở lớp kia cũng đang học ghép nơi khác, không ghép nối tiếp được';
  end if;
  if exists (select 1 from enrollments x where x.host_enrollment_id = new.id) then
    raise exception 'Lớp này đang là lớp học ghép của bạn này, không ghép nối tiếp được';
  end if;
  select s.teacher_id into t_home from classes c join semesters s on s.id = c.semester_id where c.id = new.class_id;
  select s.teacher_id into t_host from classes c join semesters s on s.id = c.semester_id where c.id = h.class_id;
  if t_home is distinct from t_host then raise exception 'Chỉ ghép được giữa hai lớp của cùng một giảng viên'; end if;
  return new;
end $$;
revoke execute on function enrollments_host_check() from public, anon, authenticated;

drop trigger if exists enrollments_host_check on enrollments;
create trigger enrollments_host_check before insert or update of host_enrollment_id, student_id, class_id on enrollments
  for each row execute function enrollments_host_check();

-- 3. Điểm: dòng học ghép lấy số liệu của ghi danh ở lớp học ghép.
-- Giống hệt 0004, chỉ thêm bước ens: mọi số liệu đọc từ "ghi danh nguồn" (lớp học ghép nếu có, không thì chính nó);
-- enrollment_id / class_id / student_id xuất ra vẫn là của dòng lớp gốc. Tên và thứ tự cột giữ nguyên.
create or replace view v_grades_all as
with held as (
  select c.id as class_id, c.grading as g, c.session_total,
    case when c.grading->>'dem_buoi' = 'total' then c.session_total::int
         else (select count(*)::int from sessions s
               where s.class_id = c.id and s.counted
                 and exists (select 1 from attendance a where a.session_id = s.id and a.present)) end as held
  from classes c
), ens as (
  select e0.id as out_id, e0.class_id as out_class, e0.student_id as out_student,
         x.id, x.class_id, x.tt_group_id, x.ck_group_id, x.tt_pct, x.ck_pct, x.bonus_kk, x.minus_pts
  from enrollments e0
  join enrollments x on x.id = coalesce(e0.host_enrollment_id, e0.id)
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
  from ens e join held h on h.class_id = e.class_id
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
  c.out_id as enrollment_id, c.out_class as class_id, c.out_student as student_id,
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

-- 4. Ghi nhận / bỏ học ghép. p_host_class null = bỏ (giữ nguyên ghi danh ở lớp kia).
-- Trả về id ghi danh ở lớp học ghép (null khi bỏ).
create or replace function set_hoc_ghep(p_enrollment uuid, p_host_class uuid) returns uuid
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare v_class uuid; v_student uuid; v_code text; v_host uuid;
begin
  select e.class_id, e.student_id, c.section_code into v_class, v_student, v_code
  from enrollments e join classes c on c.id = e.class_id where e.id = p_enrollment;
  if v_class is null or not owns_class(v_class) then raise exception 'Không có quyền với sinh viên này'; end if;

  if p_host_class is null then
    update enrollments set host_enrollment_id = null where id = p_enrollment;
    return null;
  end if;
  if not owns_class(p_host_class) then raise exception 'Không có quyền với lớp học ghép'; end if;
  if p_host_class = v_class then raise exception 'Lớp học ghép phải khác lớp gốc'; end if;

  select id into v_host from enrollments where class_id = p_host_class and student_id = v_student;
  if v_host is null then
    insert into enrollments (class_id, student_id, note)
    values (p_host_class, v_student, 'Học ghép từ lớp ' || v_code)
    returning id into v_host;
  end if;
  update enrollments set host_enrollment_id = v_host where id = p_enrollment;
  return v_host;
end $$;
revoke execute on function set_hoc_ghep(uuid, uuid) from public, anon;
grant execute on function set_hoc_ghep(uuid, uuid) to authenticated;

-- 5. Danh sách học ghép của một lớp (chủ lớp).
--   role 'home': bạn của lớp này đang học ở lớp khác; 'host': bạn từ lớp khác sang học ở lớp này.
create or replace function hoc_ghep_list(p_class uuid)
returns table (enrollment_id uuid, role text, other_enrollment_id uuid, other_class_id uuid, other_section_code text, other_label text)
language sql stable security definer set search_path = public, extensions, pg_temp as $$
  select e.id, 'home', h.id, c.id, c.section_code, c.label
  from enrollments e join enrollments h on h.id = e.host_enrollment_id join classes c on c.id = h.class_id
  where owns_class(p_class) and e.class_id = p_class
  union all
  select h.id, 'host', e.id, c.id, c.section_code, c.label
  from enrollments h join enrollments e on e.host_enrollment_id = h.id join classes c on c.id = e.class_id
  where owns_class(p_class) and h.class_id = p_class
$$;
revoke execute on function hoc_ghep_list(uuid) from public, anon;
grant execute on function hoc_ghep_list(uuid) to authenticated;

-- 6. Phiên bản database
create or replace function app_schema_version() returns int
language sql stable set search_path = public, extensions, pg_temp as $$ select 41 $$;
revoke execute on function app_schema_version() from public, anon;
grant execute on function app_schema_version() to authenticated;

commit;

-- >>>>> 0042_sv_ghi_de_tai.sql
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

-- >>>>> 0043_lich_nghi_bu.sql
-- 0043: Lịch nghỉ / bù (24/12/2026, thầy Kiên yêu cầu): mỗi lần báo nghỉ, dạy bù, đổi phòng, đổi giờ (bằng AI hoặc tự nhập)
-- ghi lại trạng thái gốc của buổi để Thời khoá biểu vẽ buổi nghỉ (gạch ngang, không còn hiện lịch trường trùng giờ),
-- và để giảng viên xem, sửa, huỷ ở trang Lịch nghỉ / bù.
--
-- session_moves: 1 dòng / buổi (buổi đổi nhiều lần vẫn giữ trạng thái gốc lần đầu).
--   kind: 'nghi' (nghỉ; sessions.date null = chờ bù, có ngày = đã xếp bù) | 'doi_phong' | 'doi_gio'.
--   Đọc: chủ lớp. Ghi: chỉ qua hàm bên dưới.
--   session_move_apply(buổi, kind, patch jsonb, lý do, nguồn)  sửa buổi (date / room / giờ / tiết / note) + ghi trạng thái gốc
--   session_move_undo(dòng)                                      trả buổi về như cũ, xoá dòng
--   my_session_moves(từ, đến)                                    danh sách (null = tất cả) kèm giờ / phòng gốc và mới
-- Ghi lại các buổi đã báo nghỉ trước khi có file này (ghi chú "Nghỉ dd/mm…" / "Dạy bù cho buổi nghỉ dd/mm").
-- Không đổi bảng cũ, không đổi công thức điểm. app_schema_version() = 43. Chạy lại vẫn an toàn.

create table if not exists session_moves (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null unique references sessions(id) on delete cascade,
  class_id uuid not null references classes(id) on delete cascade,
  kind text not null check (kind in ('nghi', 'doi_phong', 'doi_gio')),
  orig_date date,
  orig_room text,
  orig_start_time time,
  orig_end_time time,
  orig_period_from smallint,
  orig_period_to smallint,
  orig_note text,
  reason text check (reason is null or char_length(reason) <= 300),
  source text not null default 'tay' check (source in ('ai', 'tay')),
  created_by uuid references profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists session_moves_class_idx on session_moves (class_id);
create index if not exists session_moves_orig_date_idx on session_moves (orig_date);
create index if not exists session_moves_created_by_fk_idx on session_moves (created_by);

alter table session_moves enable row level security;
drop policy if exists session_moves_read on session_moves;
create policy session_moves_read on session_moves for select using (owns_class(class_id));
revoke all on session_moves from anon;
grant select on session_moves to authenticated;

-- Sửa 1 buổi + ghi trạng thái gốc. p_patch chỉ đổi các khoá có mặt: date, room, start_time, end_time,
-- period_from, period_to, note (chuỗi rỗng = null). Đổi ngày mà không kèm giờ → buổi về giờ lịch cố định (trigger 0016).
create or replace function session_move_apply(p_session uuid, p_kind text, p_patch jsonb,
  p_reason text default null, p_source text default 'tay') returns uuid
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare
  v_s sessions%rowtype;
  v_id uuid;
  v_p jsonb := coalesce(p_patch, '{}'::jsonb);
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
  v_date date;
  t text;
begin
  if not is_teacher() then raise exception 'Không có quyền'; end if;
  select * into v_s from sessions where id = p_session for update;
  if not found or not owns_class(v_s.class_id) then raise exception 'Không có quyền với buổi học này'; end if;
  if p_kind not in ('nghi', 'doi_phong', 'doi_gio') then raise exception 'Loại thay đổi không hợp lệ'; end if;
  if coalesce(p_source, 'tay') not in ('ai', 'tay') then raise exception 'Nguồn không hợp lệ'; end if;
  if char_length(coalesce(v_reason, '')) > 300 then raise exception 'Lý do tối đa 300 ký tự'; end if;
  for t in select jsonb_object_keys(v_p) loop
    if t not in ('date', 'room', 'start_time', 'end_time', 'period_from', 'period_to', 'note') then
      raise exception 'Không sửa được trường %', t;
    end if;
  end loop;
  v_date := nullif(v_p->>'date', '')::date;
  if v_p ? 'date' and v_date is null and p_kind <> 'nghi' then raise exception 'Chỉ buổi nghỉ mới được để trống ngày'; end if;

  insert into session_moves (session_id, class_id, kind, orig_date, orig_room, orig_start_time, orig_end_time,
                             orig_period_from, orig_period_to, orig_note, reason, source, created_by)
  values (v_s.id, v_s.class_id, p_kind, v_s.date, v_s.room, v_s.start_time, v_s.end_time,
          v_s.period_from, v_s.period_to, v_s.note, v_reason, coalesce(p_source, 'tay'), auth.uid())
  on conflict (session_id) do update
    set kind = case when session_moves.kind = 'nghi' or excluded.kind = 'nghi' then 'nghi'
                    when session_moves.kind = 'doi_gio' or excluded.kind = 'doi_gio' then 'doi_gio'
                    else excluded.kind end,
        reason = coalesce(excluded.reason, session_moves.reason),
        source = excluded.source,
        updated_at = now()
  returning id into v_id;

  -- Đổi ngày trước (trigger sessions_clear_override có thể xoá giờ / ghi chú riêng), rồi mới ghi các trường còn lại.
  if v_p ? 'date' then
    update sessions set date = v_date where id = v_s.id;
  end if;
  update sessions set
    room        = case when v_p ? 'room'        then nullif(btrim(v_p->>'room'), '') else room end,
    start_time  = case when v_p ? 'start_time'  then nullif(v_p->>'start_time', '')::time else start_time end,
    end_time    = case when v_p ? 'end_time'    then nullif(v_p->>'end_time', '')::time else end_time end,
    period_from = case when v_p ? 'period_from' then nullif(v_p->>'period_from', '')::smallint else period_from end,
    period_to   = case when v_p ? 'period_to'   then nullif(v_p->>'period_to', '')::smallint else period_to end,
    note        = case when v_p ? 'note'        then nullif(btrim(v_p->>'note'), '') else note end
  where id = v_s.id;
  return v_id;
end $$;
revoke execute on function session_move_apply(uuid, text, jsonb, text, text) from public, anon;
grant execute on function session_move_apply(uuid, text, jsonb, text, text) to authenticated;

-- Huỷ thay đổi: buổi về đúng ngày / phòng / giờ / ghi chú gốc.
create or replace function session_move_undo(p_move uuid) returns void
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare v_m session_moves%rowtype;
begin
  if not is_teacher() then raise exception 'Không có quyền'; end if;
  select * into v_m from session_moves where id = p_move for update;
  if not found or not owns_class(v_m.class_id) then raise exception 'Không tìm thấy lịch nghỉ / bù này'; end if;
  update sessions set date = v_m.orig_date where id = v_m.session_id;
  update sessions set room = v_m.orig_room, start_time = v_m.orig_start_time, end_time = v_m.orig_end_time,
         period_from = v_m.orig_period_from, period_to = v_m.orig_period_to, note = v_m.orig_note
  where id = v_m.session_id;
  delete from session_moves where id = v_m.id;
end $$;
revoke execute on function session_move_undo(uuid) from public, anon;
grant execute on function session_move_undo(uuid) to authenticated;

-- Danh sách lịch nghỉ / bù của tôi. Có khoảng ngày thì lấy dòng có ngày gốc hoặc ngày mới (hoặc đang chờ bù) trong khoảng.
create or replace function my_session_moves(p_from date default null, p_to date default null)
returns table (id uuid, session_id uuid, class_id uuid, section_code text, course_name text, session_no smallint,
               kind text, reason text, source text, created_at timestamptz, updated_at timestamptz,
               orig_date date, orig_start_time time, orig_end_time time, orig_period_from smallint, orig_period_to smallint, orig_room text,
               new_date date, new_start_time time, new_end_time time, new_period_from smallint, new_period_to smallint, new_room text,
               note text, attendance_n int)
language sql stable security definer set search_path = public, extensions, pg_temp as $$
  select m.id, m.session_id, m.class_id, c.section_code, co.name, s.no,
         m.kind, m.reason, m.source, m.created_at, m.updated_at,
         m.orig_date, coalesce(m.orig_start_time, cs.start_time), coalesce(m.orig_end_time, cs.end_time),
         coalesce(m.orig_period_from, cs.period_from), coalesce(m.orig_period_to, cs.period_to), coalesce(m.orig_room, cs.room),
         s.date, coalesce(s.start_time, cs.start_time), coalesce(s.end_time, cs.end_time),
         coalesce(s.period_from, cs.period_from), coalesce(s.period_to, cs.period_to), coalesce(s.room, cs.room),
         s.note, (select count(*)::int from attendance a where a.session_id = s.id)
  from session_moves m join sessions s on s.id = m.session_id join classes c on c.id = m.class_id
  join semesters se on se.id = c.semester_id left join courses co on co.id = c.course_id
  left join class_schedules cs on cs.id = s.schedule_id
  where is_teacher() and se.teacher_id = auth.uid()
    and (p_from is null or m.orig_date between p_from and coalesce(p_to, p_from + 366)
         or s.date between p_from and coalesce(p_to, p_from + 366) or s.date is null)
  order by coalesce(m.orig_date, s.date), c.section_code, s.no
$$;
revoke execute on function my_session_moves(date, date) from public, anon;
grant execute on function my_session_moves(date, date) to authenticated;

-- Ghi lại buổi đã báo nghỉ / bù trước khi có bảng này (ghi chú do "Báo nghỉ / bù (AI)" đặt).
insert into session_moves (session_id, class_id, kind, orig_date, orig_room, source)
select s.id, s.class_id, 'nghi',
       case when d < coalesce(c.start_date, current_date) - 60 then (d + interval '1 year')::date else d end,
       s.room, 'ai'
from sessions s join classes c on c.id = s.class_id,
     lateral (select regexp_match(s.note, '[Nn]ghỉ (\d{2})/(\d{2})') m) r,
     lateral (select make_date(extract(year from coalesce(c.start_date, current_date))::int, r.m[2]::int, r.m[1]::int) d) x
where (s.note like 'Nghỉ %' or s.note like 'Dạy bù%') and r.m is not null
  and r.m[2]::int between 1 and 12 and r.m[1]::int between 1 and 31
  and not exists (select 1 from session_moves sm where sm.session_id = s.id)
on conflict (session_id) do nothing;

create or replace function app_schema_version() returns int
language sql stable set search_path = public, extensions, pg_temp as $$ select 43 $$;
revoke execute on function app_schema_version() from public, anon;
grant execute on function app_schema_version() to authenticated;

-- >>>>> 0044_nop_bo_sung.sql
-- 0044: Nộp bổ sung (24/12/2026, thầy Kiên yêu cầu; 0043 là lịch nghỉ / bù ở PR #87).
-- Sinh viên đã nộp bài dạng file có thể thêm file vào bài đã nộp, giữ nguyên các file cũ:
--   append_submission(bài, files)   files = [{path, name, size, type, store}] như submit_assignment.
-- Luật:
--   - Chỉ bài 'file' đã công bố, đã có bài nộp (bấm Nộp bài trước). Bài nhóm: thêm cho cả nhóm.
--   - Đường dẫn file kiểm như submit_assignment (đúng thư mục bài, mang MSSV người nộp, không vượt dung lượng).
--   - Hết hạn mà bài không cho nộp trễ thì khoá, như nộp lại.
--   - Không đổi submitted_at / submit_count, nên không tính lại trễ hạn cho cả bài.
--     Mỗi file thêm vào ghi "added_at" để giảng viên thấy file nào bổ sung lúc nào (sau hạn thì hiện là trễ).
--   - Mỗi lần thêm tối đa max_files file; cả bài tối đa 20 file.
-- Chỉ thêm 1 hàm; không đổi bảng, công thức điểm hay app_schema_version(). Chạy lại vẫn an toàn.

create or replace function append_submission(p_assignment uuid, p_files jsonb)
returns table (files_total int, appended_at timestamptz)
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare a record; v_me uuid; v_group uuid; v_now timestamptz := now(); v_code text; v_prefix text; f jsonb;
  v_old jsonb; v_add jsonb := '[]'::jsonb; v_total int;
begin
  select * into a from assignments where id = p_assignment;
  if a.id is null or not a.published then raise exception 'Không tìm thấy bài tập'; end if;
  if a.mode <> 'file' then raise exception 'Chỉ bài nộp file mới nộp bổ sung được'; end if;
  select e.id, case a.kind when 'group_mid' then e.tt_group_id when 'group_final' then e.ck_group_id end, st.student_code
    into v_me, v_group, v_code
  from enrollments e join students st on st.id = e.student_id
  where e.class_id = a.class_id and e.student_id = my_student_id();
  if v_me is null then raise exception 'Bạn không có trong danh sách lớp này'; end if;
  if a.kind <> 'individual' and v_group is null then raise exception 'Bạn chưa có nhóm cho bài này'; end if;
  if a.due_at is not null and v_now > a.due_at and not a.allow_late then raise exception 'Đã quá hạn nộp'; end if;

  select s.files into v_old from submissions s
  where s.assignment_id = a.id and s.enrollment_id = v_me and s.submitted;
  if not found then raise exception 'Bạn chưa nộp bài này. Bấm Nộp bài trước'; end if;

  if p_files is null or jsonb_typeof(p_files) <> 'array' or jsonb_array_length(p_files) = 0 then
    raise exception 'Chưa có file nào';
  end if;
  if jsonb_array_length(p_files) > a.max_files then raise exception 'Mỗi lần thêm tối đa % file', a.max_files; end if;
  v_prefix := (select c.semester_id::text from classes c where c.id = a.class_id) || '/' || a.class_id || '/' || a.id || '/' || v_code || '_';
  for f in select * from jsonb_array_elements(p_files) loop
    if not starts_with(coalesce(f->>'path', ''), v_prefix)
       or position('/' in substr(f->>'path', length(v_prefix) + 1)) > 0
       or length(f->>'path') = length(v_prefix)
       or coalesce((f->>'size')::bigint, 0) > a.max_file_mb::bigint * 1048576 then
      raise exception 'File không hợp lệ: %', coalesce(f->>'name', f->>'path');
    end if;
    if exists (select 1 from jsonb_array_elements(coalesce(v_old, '[]'::jsonb)) o where o->>'path' = f->>'path') then
      raise exception 'File đã có trong bài nộp: %', coalesce(f->>'name', f->>'path');
    end if;
    v_add := v_add || jsonb_build_array(f || jsonb_build_object('added_at', v_now));
  end loop;
  v_total := jsonb_array_length(coalesce(v_old, '[]'::jsonb)) + jsonb_array_length(v_add);
  if v_total > 20 then raise exception 'Bài nộp tối đa 20 file'; end if;

  update submissions s
     set files = coalesce(s.files, '[]'::jsonb) || v_add, checked_at = v_now
   where s.assignment_id = a.id
     and s.enrollment_id in (
       select e.id from enrollments e
       where e.class_id = a.class_id
         and (e.id = v_me or (a.kind = 'group_mid' and e.tt_group_id = v_group) or (a.kind = 'group_final' and e.ck_group_id = v_group)));

  return query select v_total, v_now;
end $$;
revoke execute on function append_submission(uuid, jsonb) from public, anon;
grant execute on function append_submission(uuid, jsonb) to authenticated;

-- >>>>> 0045_thu_vien_hoc_phan.sql
-- 0045: Thư viện học phần (25/12/2026, thầy Kiên yêu cầu): mỗi môn (courses: giảng viên × mã môn) có một bộ
-- slide / tài liệu theo buổi và bài tập mẫu dùng chung. Mọi lớp của môn đó (học kỳ này và các học kỳ sau, vì
-- create_class dùng lại môn cùng mã) thấy cùng thư viện; bài tập mẫu "giao" sang lớp thành bài tập thật của lớp.
--
-- course_materials: kind 'slide' | 'tai_lieu' (sinh viên xem ở Cổng khi visible) | 'bai_tap' (mẫu, sinh viên không thấy).
--   session_no (buổi, null = cả môn), title, description, files [{path, name, size, type, store}] (≤ 20), url (link ngoài),
--   template jsonb của bài mẫu: {kind: individual|group_mid|group_final, mode: file|form|offline, is_graded, due_session}.
--   Chỉ giảng viên chủ môn đọc / ghi (owns_course).
-- assignments.material_id: bài giao từ mẫu nào (xoá mẫu → set null, bài của lớp vẫn còn).
-- course_material_assign(mẫu, lớp, hạn, công bố): tạo bài tập ở cuối danh sách của lớp, file đề dùng chung file của
--   thư viện (không chép file). Lớp đã có bài từ mẫu này thì báo lỗi.
-- my_course_materials(lớp): Cổng sinh viên đọc slide / tài liệu đang hiện của môn.
-- File: hp/<course_id>/<ngẫu nhiên>_<tên file>, 100 MB/file, trên R2 (nhánh mới của r2_check) hoặc bucket riêng tư
--   `course-library`. Giảng viên chủ môn đọc / ghi / xoá. Sinh viên của một lớp thuộc môn chỉ đọc file của slide /
--   tài liệu đang hiện, hoặc file của bài tập đã công bố trong lớp mình.
-- Không đổi bảng cũ (chỉ thêm cột), không đổi công thức điểm. app_schema_version() = 45. Chạy lại vẫn an toàn.

create or replace function owns_course(p_course uuid) returns boolean
language sql stable security definer set search_path = public, extensions, pg_temp as $$
  select is_teacher() and exists (select 1 from courses c where c.id = p_course and c.teacher_id = auth.uid())
$$;
revoke execute on function owns_course(uuid) from public, anon;
grant execute on function owns_course(uuid) to authenticated;

create table if not exists course_materials (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references courses(id) on delete cascade,
  kind text not null default 'slide' check (kind in ('slide', 'tai_lieu', 'bai_tap')),
  session_no smallint check (session_no between 1 and 60),
  title text not null check (char_length(btrim(title)) between 1 and 300),
  description text check (description is null or char_length(description) <= 20000),
  files jsonb not null default '[]'::jsonb check (jsonb_typeof(files) = 'array' and jsonb_array_length(files) <= 20),
  url text check (url is null or (url ~* '^https?://' and char_length(url) <= 2000)),
  visible boolean not null default true,
  template jsonb not null default '{}'::jsonb check (jsonb_typeof(template) = 'object'),
  position int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists course_materials_course_idx on course_materials (course_id, session_no, position);

alter table course_materials enable row level security;
drop policy if exists course_materials_teacher on course_materials;
create policy course_materials_teacher on course_materials for all
  using (owns_course(course_id)) with check (owns_course(course_id));
revoke all on course_materials from anon;
grant select, insert, update, delete on course_materials to authenticated;

create or replace function course_materials_touch() returns trigger
language plpgsql set search_path = public, extensions, pg_temp as $$
begin
  if tg_op = 'UPDATE' and new.course_id <> old.course_id then raise exception 'Không chuyển học liệu sang môn khác'; end if;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists course_materials_touch on course_materials;
create trigger course_materials_touch before update on course_materials for each row execute function course_materials_touch();

alter table assignments add column if not exists material_id uuid references course_materials(id) on delete set null;
create index if not exists assignments_material_id_fk_idx on assignments (material_id);

-- 1. Quyền file theo đường dẫn
create or replace function storage_course_of(p_name text) returns uuid
language plpgsql immutable set search_path = public, extensions, pg_temp as $$
declare parts text[] := string_to_array(p_name, '/');
begin
  if coalesce(array_length(parts, 1), 0) <> 3 or parts[1] <> 'hp' then return null; end if;
  return parts[2]::uuid;
exception when invalid_text_representation then return null;
end $$;

create or replace function course_file_can_write(p_name text) returns boolean
language plpgsql stable security definer set search_path = public, extensions, pg_temp as $$
declare c uuid := storage_course_of(p_name);
begin
  return c is not null and owns_course(c);
end $$;

create or replace function course_file_can_read(p_name text) returns boolean
language plpgsql stable security definer set search_path = public, extensions, pg_temp as $$
declare
  c uuid := storage_course_of(p_name);
  ref jsonb := jsonb_build_array(jsonb_build_object('path', p_name));
begin
  if c is null then return false; end if;
  if owns_course(c) then return true; end if;
  return exists (
      select 1 from course_materials m
      where m.course_id = c and m.kind <> 'bai_tap' and m.visible and m.files @> ref
        and exists (select 1 from classes k where k.course_id = c and in_my_class(k.id)))
    or exists (
      select 1 from assignments a join classes k on k.id = a.class_id
      where k.course_id = c and a.published and a.attachments @> ref and in_my_class(k.id));
end $$;

revoke execute on function storage_course_of(text), course_file_can_write(text), course_file_can_read(text) from public, anon;
grant execute on function storage_course_of(text), course_file_can_write(text), course_file_can_read(text) to authenticated;

-- 2. Bucket riêng tư khi chưa có R2 (hoặc khi trình duyệt không gửi được tới R2)
insert into storage.buckets (id, name, public, file_size_limit)
values ('course-library', 'course-library', false, 104857600)
on conflict (id) do nothing;
drop policy if exists course_library_read on storage.objects;
drop policy if exists course_library_insert on storage.objects;
drop policy if exists course_library_update on storage.objects;
drop policy if exists course_library_delete on storage.objects;
create policy course_library_read on storage.objects for select to authenticated
  using (bucket_id = 'course-library' and course_file_can_read(name));
create policy course_library_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'course-library' and course_file_can_write(name));
create policy course_library_update on storage.objects for update to authenticated
  using (bucket_id = 'course-library' and course_file_can_write(name))
  with check (bucket_id = 'course-library' and course_file_can_write(name));
create policy course_library_delete on storage.objects for delete to authenticated
  using (bucket_id = 'course-library' and course_file_can_write(name));

-- 3. r2_check: giữ nguyên luật của 0038, thêm nhánh hp/… (trước nhánh minh chứng)
create or replace function r2_check(p_action text, p_key text, p_size bigint default null)
returns bigint
language plpgsql stable security definer set search_path = public, extensions, pg_temp as $$
declare
  parts text[] := string_to_array(p_key, '/');
  n int := coalesce(array_length(parts, 1), 0);
  a record;
  v_ext text;
  v_max bigint;
begin
  if p_action not in ('write', 'read', 'delete') then raise exception 'Thao tác không hợp lệ'; end if;
  if p_key is null or p_key !~ '^[A-Za-z0-9._/-]+$' or p_key ~ '(^|/)\.\.?(/|$)' or p_key like '%//%' then
    raise exception 'Đường dẫn file không hợp lệ';
  end if;

  if n = 4 and parts[1] = 'de' then
    -- ----- file đề / tài liệu của bài tập (0038): de/<class_id>/<assignment_id>/<ngẫu nhiên>_<tên file> -----
    if p_action = 'read' then
      if assignment_file_can_read(p_key) then return 0; end if;
    elsif p_action = 'delete' then
      if assignment_file_can_write(p_key) then return 0; end if;
    else
      if assignment_file_can_write(p_key) then
        if p_size is null or p_size <= 0 then raise exception 'File rỗng'; end if;
        if p_size > 52428800 then raise exception 'File vượt giới hạn 50 MB'; end if;
        return 52428800;
      end if;
    end if;
  elsif n = 4 then
    -- ----- bài nộp của sinh viên -----
    if p_action = 'read' then
      if owns_class(storage_class_of(p_key)) or storage_student_can_read(p_key) then return 0; end if;
    elsif p_action = 'delete' then
      if owns_class(storage_class_of(p_key)) then return 0; end if;
    else
      if storage_student_can_write(p_key) then
        select * into a from assignments where id::text = parts[3];
        v_max := least(a.max_file_mb, 50)::bigint * 1048576;
        if p_size is null or p_size <= 0 then raise exception 'File rỗng'; end if;
        if p_size > v_max then raise exception 'File vượt giới hạn % MB', least(a.max_file_mb, 50); end if;
        v_ext := lower(substring(parts[4] from '\.([A-Za-z0-9]+)$'));
        if coalesce(array_length(a.accept, 1), 0) > 0 and (v_ext is null or not v_ext = any (a.accept)) then
          raise exception 'Bài này chỉ nhận file %', array_to_string(a.accept, ', ');
        end if;
        return v_max;
      end if;
    end if;
  elsif n = 3 and parts[1] = 'hp' then
    -- ----- thư viện học phần (0045): hp/<course_id>/<ngẫu nhiên>_<tên file> -----
    if p_action = 'read' then
      if course_file_can_read(p_key) then return 0; end if;
    elsif p_action = 'delete' then
      if course_file_can_write(p_key) then return 0; end if;
    else
      if course_file_can_write(p_key) then
        if p_size is null or p_size <= 0 then raise exception 'File rỗng'; end if;
        if p_size > 104857600 then raise exception 'File vượt giới hạn 100 MB'; end if;
        return 104857600;
      end if;
    end if;
  elsif n = 3 and parts[1] = 'mc' then
    -- ----- minh chứng (0027) -----
    if p_action = 'read' then
      if evidence_can_read(p_key) then return 0; end if;
    elsif p_action = 'delete' then
      if evidence_can_write(p_key) then return 0; end if;
    else
      if evidence_can_write(p_key) then
        if p_size is null or p_size <= 0 then raise exception 'File rỗng'; end if;
        if p_size > 52428800 then raise exception 'File vượt giới hạn 50 MB'; end if;
        return 52428800;
      end if;
    end if;
  elsif n = 2 then
    -- ----- kho tài liệu / đính kèm của bộ môn -----
    if p_action = 'read' then
      if is_dept_member(storage_dept_of(p_key)) then return 0; end if;
    elsif p_action = 'delete' then
      if storage_dept_can_delete(p_key) then return 0; end if;
    else
      if is_dept_member(storage_dept_of(p_key)) then
        if p_size is null or p_size <= 0 then raise exception 'File rỗng'; end if;
        if p_size > 52428800 then raise exception 'File vượt giới hạn 50 MB'; end if;
        return 52428800;
      end if;
    end if;
  end if;
  raise exception 'Không có quyền với file này';
end $$;

revoke execute on function r2_check(text, text, bigint) from public, anon;
grant execute on function r2_check(text, text, bigint) to authenticated;

-- 4. Giao bài tập mẫu cho lớp
create or replace function course_material_assign(p_material uuid, p_class uuid, p_due_at timestamptz default null, p_published boolean default false)
returns uuid
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare
  m course_materials;
  v_course uuid;
  v_kind text;
  v_mode text;
  v_id uuid;
begin
  select * into m from course_materials where id = p_material;
  if m.id is null or not owns_course(m.course_id) then raise exception 'Không tìm thấy bài mẫu hoặc không có quyền'; end if;
  select course_id into v_course from classes where id = p_class;
  if v_course is null or not owns_class(p_class) then raise exception 'Không có quyền với lớp này'; end if;
  if v_course <> m.course_id then raise exception 'Lớp này không thuộc môn của thư viện'; end if;
  if m.kind <> 'bai_tap' then raise exception 'Chỉ giao được bài tập mẫu'; end if;
  if exists (select 1 from assignments where class_id = p_class and material_id = m.id) then
    raise exception 'Lớp đã có bài “%” từ thư viện', m.title;
  end if;
  v_kind := coalesce(m.template->>'kind', 'individual');
  if v_kind not in ('individual', 'group_mid', 'group_final') then v_kind := 'individual'; end if;
  v_mode := coalesce(m.template->>'mode', 'file');
  if v_mode not in ('file', 'form', 'offline') then v_mode := 'file'; end if;
  insert into assignments (class_id, no, title, kind, mode, description, due_at, allow_late, is_graded, published, attachments, material_id,
                           form_schema)
  values (p_class, coalesce((select max(no) from assignments where class_id = p_class), 0) + 1, m.title, v_kind::asg_kind, v_mode,
          m.description, p_due_at, true, coalesce((m.template->>'is_graded')::boolean, false), coalesce(p_published, false),
          m.files, m.id, case when v_mode = 'form' then m.template->'form_schema' end)
  returning id into v_id;
  return v_id;
end $$;
revoke execute on function course_material_assign(uuid, uuid, timestamptz, boolean) from public, anon;
grant execute on function course_material_assign(uuid, uuid, timestamptz, boolean) to authenticated;

-- 5. Cổng sinh viên: slide / tài liệu đang hiện của môn
create or replace function my_course_materials(p_class uuid)
returns table (id uuid, kind text, session_no smallint, title text, description text, files jsonb, url text, "position" int)
language sql stable security definer set search_path = public, extensions, pg_temp as $$
  select m.id, m.kind, m.session_no, m.title, m.description, m.files, m.url, m.position
  from classes k join course_materials m on m.course_id = k.course_id
  where k.id = p_class and (in_my_class(p_class) or owns_class(p_class)) and m.kind <> 'bai_tap' and m.visible
  order by m.session_no nulls first, m.position, m.title
$$;
revoke execute on function my_course_materials(uuid) from public, anon;
grant execute on function my_course_materials(uuid) to authenticated;

-- 6. Phiên bản database
create or replace function app_schema_version() returns int
language sql stable set search_path = public, extensions, pg_temp as $$ select 45 $$;
revoke execute on function app_schema_version() from public, anon;
grant execute on function app_schema_version() to authenticated;

-- >>>>> 0046_thu_muc_mon.sql
-- 0046: Thư mục môn cho thư viện học phần (25/12/2026, thầy Kiên chỉnh lại 0045): học liệu nằm trong THƯ MỤC MÔN riêng của
-- giảng viên, không tự gắn vào lớp nào. Lớp nào dạy môn đó thì giảng viên tích chọn thư mục cho lớp (classes.library_id);
-- chỉ lớp đã chọn mới thấy học liệu, giao được bài mẫu, và sinh viên của lớp đó mới xem được slide.
--
-- library_folders: thư mục môn (mã môn tuỳ chọn, tên, trường, số buổi), chỉ người tạo đọc / ghi.
-- course_materials.folder_id (bắt buộc) thay cho course_id (0045; cột cũ giữ lại, không dùng nữa, cho phép null).
--   Học liệu đã có theo môn (0045) được chuyển sang một thư mục mới cùng mã / tên môn; KHÔNG tự gắn vào lớp nào.
-- classes.library_id: thư mục học liệu lớp đang dùng (null = chưa chọn). Chỉ chọn được thư mục của chính chủ lớp.
-- File: hp/<folder_id>/<ngẫu nhiên>_<tên file> (đường dẫn như 0045, phần giữa nay là id thư mục).
-- course_material_assign: lớp phải đã chọn thư mục của bài mẫu. my_course_materials: theo thư mục lớp đã chọn.
-- Không xoá dữ liệu, không đổi công thức điểm. app_schema_version() = 46. Chạy lại vẫn an toàn.

create table if not exists library_folders (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null default auth.uid() references profiles(id) on delete cascade,
  code text check (code is null or char_length(code) <= 40),
  name text not null check (char_length(btrim(name)) between 1 and 300),
  school text check (school is null or char_length(school) <= 200),
  session_count smallint not null default 15 check (session_count between 1 and 60),
  note text check (note is null or char_length(note) <= 5000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists library_folders_teacher_id_fk_idx on library_folders (teacher_id);

alter table library_folders enable row level security;
drop policy if exists library_folders_own on library_folders;
create policy library_folders_own on library_folders for all
  using (teacher_id = auth.uid() and is_teacher()) with check (teacher_id = auth.uid() and is_teacher());
revoke all on library_folders from anon;
grant select, insert, update, delete on library_folders to authenticated;

create or replace function library_folders_touch() returns trigger
language plpgsql set search_path = public, extensions, pg_temp as $$
begin
  if tg_op = 'UPDATE' and new.teacher_id <> old.teacher_id then raise exception 'Không chuyển thư mục sang người khác'; end if;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists library_folders_touch on library_folders;
create trigger library_folders_touch before update on library_folders for each row execute function library_folders_touch();

create or replace function owns_library(p_folder uuid) returns boolean
language sql stable security definer set search_path = public, extensions, pg_temp as $$
  select is_teacher() and exists (select 1 from library_folders f where f.id = p_folder and f.teacher_id = auth.uid())
$$;
revoke execute on function owns_library(uuid) from public, anon;
grant execute on function owns_library(uuid) to authenticated;

-- 1. Học liệu thuộc thư mục
alter table course_materials add column if not exists folder_id uuid references library_folders(id) on delete cascade;
alter table course_materials alter column course_id drop not null;
create index if not exists course_materials_folder_idx on course_materials (folder_id, session_no, position);

-- chuyển học liệu theo môn (0045) sang thư mục mới cùng mã / tên môn
do $$
declare r record; v_folder uuid;
begin
  for r in
    select c.id, c.teacher_id, c.code, c.name,
           (select k.school from classes k where k.course_id = c.id and k.school is not null limit 1) school,
           greatest(coalesce((select max(k.session_total) from classes k where k.course_id = c.id), 0),
                    coalesce((select max(m.session_no) from course_materials m where m.course_id = c.id), 0), 1) n
    from courses c
    where exists (select 1 from course_materials m where m.course_id = c.id and m.folder_id is null)
  loop
    insert into library_folders (teacher_id, code, name, school, session_count)
    values (r.teacher_id, r.code, r.name, r.school, least(r.n, 60)) returning id into v_folder;
    update course_materials set folder_id = v_folder where course_id = r.id and folder_id is null;
  end loop;
end $$;
alter table course_materials alter column folder_id set not null;

drop policy if exists course_materials_teacher on course_materials;
create policy course_materials_teacher on course_materials for all
  using (owns_library(folder_id)) with check (owns_library(folder_id));

create or replace function course_materials_touch() returns trigger
language plpgsql set search_path = public, extensions, pg_temp as $$
begin
  if tg_op = 'UPDATE' and new.folder_id <> old.folder_id then raise exception 'Không chuyển học liệu sang thư mục khác'; end if;
  new.updated_at := now();
  return new;
end $$;

-- 2. Lớp tích chọn thư mục
alter table classes add column if not exists library_id uuid references library_folders(id) on delete set null;
create index if not exists classes_library_id_fk_idx on classes (library_id);

create or replace function classes_library_guard() returns trigger
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
begin
  if new.library_id is not null and not exists (
       select 1 from library_folders f join semesters s on s.teacher_id = f.teacher_id
       where f.id = new.library_id and s.id = new.semester_id) then
    -- lớp chuyển sang giảng viên khác (transfer_class đổi học kỳ): bỏ chọn thư mục của người cũ
    if tg_op = 'UPDATE' and new.library_id is not distinct from old.library_id then
      new.library_id := null;
    else
      raise exception 'Chỉ chọn được thư mục học liệu của chính giảng viên dạy lớp';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists classes_library_guard on classes;
create trigger classes_library_guard before insert or update of library_id, semester_id on classes
  for each row execute function classes_library_guard();

-- 3. Quyền file: hp/<folder_id>/…
create or replace function storage_course_of(p_name text) returns uuid
language plpgsql immutable set search_path = public, extensions, pg_temp as $$
declare parts text[] := string_to_array(p_name, '/');
begin
  if coalesce(array_length(parts, 1), 0) <> 3 or parts[1] <> 'hp' then return null; end if;
  return parts[2]::uuid;
exception when invalid_text_representation then return null;
end $$;

create or replace function course_file_can_write(p_name text) returns boolean
language plpgsql stable security definer set search_path = public, extensions, pg_temp as $$
declare f uuid := storage_course_of(p_name);
begin
  return f is not null and owns_library(f);
end $$;

create or replace function course_file_can_read(p_name text) returns boolean
language plpgsql stable security definer set search_path = public, extensions, pg_temp as $$
declare
  f uuid := storage_course_of(p_name);
  ref jsonb := jsonb_build_array(jsonb_build_object('path', p_name));
begin
  if f is null then return false; end if;
  if owns_library(f) then return true; end if;
  return exists (
      select 1 from course_materials m
      where m.folder_id = f and m.kind <> 'bai_tap' and m.visible and m.files @> ref
        and exists (select 1 from classes k where k.library_id = f and in_my_class(k.id)))
    or exists (
      select 1 from assignments a
        join classes k on k.id = a.class_id
        join semesters s on s.id = k.semester_id
        join library_folders lf on lf.id = f and lf.teacher_id = s.teacher_id
      where a.published and a.attachments @> ref and in_my_class(k.id));
end $$;

-- 4. Giao bài mẫu: lớp phải đã chọn thư mục của bài
create or replace function course_material_assign(p_material uuid, p_class uuid, p_due_at timestamptz default null, p_published boolean default false)
returns uuid
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare
  m course_materials;
  v_lib uuid;
  v_kind text;
  v_mode text;
  v_id uuid;
begin
  select * into m from course_materials where id = p_material;
  if m.id is null or not owns_library(m.folder_id) then raise exception 'Không tìm thấy bài mẫu hoặc không có quyền'; end if;
  if not owns_class(p_class) then raise exception 'Không có quyền với lớp này'; end if;
  select library_id into v_lib from classes where id = p_class;
  if v_lib is distinct from m.folder_id then raise exception 'Lớp chưa chọn thư mục học liệu này'; end if;
  if m.kind <> 'bai_tap' then raise exception 'Chỉ giao được bài tập mẫu'; end if;
  if exists (select 1 from assignments where class_id = p_class and material_id = m.id) then
    raise exception 'Lớp đã có bài “%” từ thư viện', m.title;
  end if;
  v_kind := coalesce(m.template->>'kind', 'individual');
  if v_kind not in ('individual', 'group_mid', 'group_final') then v_kind := 'individual'; end if;
  v_mode := coalesce(m.template->>'mode', 'file');
  if v_mode not in ('file', 'form', 'offline') then v_mode := 'file'; end if;
  insert into assignments (class_id, no, title, kind, mode, description, due_at, allow_late, is_graded, published, attachments, material_id,
                           form_schema)
  values (p_class, coalesce((select max(no) from assignments where class_id = p_class), 0) + 1, m.title, v_kind::asg_kind, v_mode,
          m.description, p_due_at, true, coalesce((m.template->>'is_graded')::boolean, false), coalesce(p_published, false),
          m.files, m.id, case when v_mode = 'form' then m.template->'form_schema' end)
  returning id into v_id;
  return v_id;
end $$;
revoke execute on function course_material_assign(uuid, uuid, timestamptz, boolean) from public, anon;
grant execute on function course_material_assign(uuid, uuid, timestamptz, boolean) to authenticated;

-- 5. Cổng sinh viên: học liệu của thư mục lớp đã chọn
create or replace function my_course_materials(p_class uuid)
returns table (id uuid, kind text, session_no smallint, title text, description text, files jsonb, url text, "position" int)
language sql stable security definer set search_path = public, extensions, pg_temp as $$
  select m.id, m.kind, m.session_no, m.title, m.description, m.files, m.url, m.position
  from classes k join course_materials m on m.folder_id = k.library_id
  where k.id = p_class and (in_my_class(p_class) or owns_class(p_class)) and m.kind <> 'bai_tap' and m.visible
  order by m.session_no nulls first, m.position, m.title
$$;

-- 6. Phiên bản database
create or replace function app_schema_version() returns int
language sql stable set search_path = public, extensions, pg_temp as $$ select 46 $$;
revoke execute on function app_schema_version() from public, anon;
grant execute on function app_schema_version() to authenticated;

-- >>>>> 0047_rubric.sql
-- 0047: Chấm theo tiêu chí (rubric) + chấm lần lượt từng bài (26/12/2026, tự đề xuất cho thầy Kiên: chấm tiểu luận,
-- thuyết trình, báo cáo thực tập theo tiêu chí mà không phải cộng tay).
--
-- assignments.rubric jsonb (null = không dùng rubric):
--   {criteria: [{id, name, max, desc?}] (1–20 tiêu chí, max > 0), levels: [{label, pct}] (mức chấm nhanh, 0–100%),
--    comments: [text] (nhận xét mẫu bấm để chèn), show: bool (sinh viên thấy tiêu chí khi xem bài)}.
--   Tổng max có thể là 10 (thang 10) hay 100 (vd báo cáo thực tập theo CLO); điểm bài = tổng điểm tiêu chí × 10 / tổng max,
--   app ghi vào submissions.score như nhập tay → công thức điểm KHÔNG đổi.
-- submissions.rubric_marks jsonb: {<id tiêu chí>: điểm} của lần chấm gần nhất (để mở lại sửa, sinh viên xem chi tiết
--   khi lớp cho xem điểm). Quyền đọc / ghi theo chính sách submissions sẵn có (giảng viên chủ lớp ghi, sinh viên chỉ đọc
--   bài của mình).
-- Không xoá dữ liệu, không đổi bảng cũ (chỉ thêm cột). app_schema_version() = 47. Chạy lại vẫn an toàn.

alter table assignments add column if not exists rubric jsonb;
alter table assignments drop constraint if exists assignments_rubric_valid;
alter table assignments add constraint assignments_rubric_valid check (
  rubric is null or (
    jsonb_typeof(rubric) = 'object'
    and jsonb_typeof(rubric -> 'criteria') = 'array'
    and jsonb_array_length(rubric -> 'criteria') between 1 and 20
    and octet_length(rubric::text) <= 20000
  )
);

alter table submissions add column if not exists rubric_marks jsonb;
alter table submissions drop constraint if exists submissions_rubric_marks_valid;
alter table submissions add constraint submissions_rubric_marks_valid check (
  rubric_marks is null or (jsonb_typeof(rubric_marks) = 'object' and octet_length(rubric_marks::text) <= 4000)
);

-- Phiên bản database
create or replace function app_schema_version() returns int
language sql stable set search_path = public, extensions, pg_temp as $$ select 47 $$;
revoke execute on function app_schema_version() from public, anon;
grant execute on function app_schema_version() to authenticated;

-- >>>>> 0048_viec_lap_lai.sql
-- 0048: Việc lặp lại cho "Việc của tôi" (27/12/2026, thầy Kiên yêu cầu: thẻ việc thiếu nút sửa, lặp lại…).
--
-- my_items.repeat jsonb (null = không lặp): {freq: 'day' | 'weekday' | 'week' | 'month', every: 1–99, until?: 'yyyy-mm-dd'}.
--   'weekday' = mỗi ngày làm việc (T2–T6). Chỉ việc (kind = 'task') có hạn mới lặp được.
-- Trigger my_items_repeat_next: khi một việc lặp được tick xong (done_at từ null → có giá trị), database tự tạo việc kỳ sau:
--   chép tên, ghi chú, địa điểm / link, mức độ, danh mục, cờ báo cáo, cách lặp; hạn = hạn cũ + chu kỳ (giữ giờ theo giờ VN),
--   nếu vẫn ở quá khứ thì cộng tiếp tới khi sau lúc tick; quá ngày `until` thì thôi. Đã có việc cùng tên, cùng hạn chưa xong
--   (tick rồi bỏ tick rồi tick lại) thì không tạo trùng. Chạy bằng quyền người tick (RLS my_items_own vẫn áp).
-- Không xoá dữ liệu, không đổi bảng cũ (chỉ thêm cột + trigger). app_schema_version() = 48. Chạy lại vẫn an toàn.

alter table my_items add column if not exists repeat jsonb;
alter table my_items drop constraint if exists my_items_repeat_valid;
alter table my_items add constraint my_items_repeat_valid check (
  repeat is null or (
    jsonb_typeof(repeat) = 'object'
    and repeat ->> 'freq' in ('day', 'weekday', 'week', 'month')
    and coalesce((repeat ->> 'every')::int, 1) between 1 and 99
    and (repeat ->> 'until' is null or (repeat ->> 'until') ~ '^\d{4}-\d{2}-\d{2}$')
  )
);

create or replace function my_items_next_due(p_due timestamptz, p_repeat jsonb, p_after timestamptz) returns timestamptz
language plpgsql immutable set search_path = public, extensions, pg_temp as $$
declare
  v_local timestamp := p_due at time zone 'Asia/Ho_Chi_Minh';
  v_every int := greatest(1, least(99, coalesce((p_repeat ->> 'every')::int, 1)));
  v_freq text := p_repeat ->> 'freq';
  v_i int := 0;
begin
  if p_due is null or v_freq is null then return null; end if;
  loop
    v_i := v_i + 1;
    if v_freq = 'day' then v_local := v_local + make_interval(days => v_every);
    elsif v_freq = 'week' then v_local := v_local + make_interval(weeks => v_every);
    elsif v_freq = 'month' then v_local := v_local + make_interval(months => v_every);
    elsif v_freq = 'weekday' then
      v_local := v_local + interval '1 day';
      while extract(isodow from v_local) > 5 loop v_local := v_local + interval '1 day'; end loop;
    else return null;
    end if;
    exit when (v_local at time zone 'Asia/Ho_Chi_Minh') > coalesce(p_after, '-infinity'::timestamptz) or v_i >= 1000;
  end loop;
  return v_local at time zone 'Asia/Ho_Chi_Minh';
end $$;
revoke execute on function my_items_next_due(timestamptz, jsonb, timestamptz) from public, anon;
grant execute on function my_items_next_due(timestamptz, jsonb, timestamptz) to authenticated;

create or replace function my_items_repeat_next() returns trigger
language plpgsql set search_path = public, extensions, pg_temp as $$
declare
  v_next timestamptz;
  v_until date;
begin
  if new.kind <> 'task' or new.repeat is null or new.starts_at is null or old.done_at is not null or new.done_at is null then
    return null;
  end if;
  v_next := my_items_next_due(new.starts_at, new.repeat, greatest(new.done_at, new.starts_at));
  if v_next is null then return null; end if;
  v_until := nullif(new.repeat ->> 'until', '')::date;
  if v_until is not null and (v_next at time zone 'Asia/Ho_Chi_Minh')::date > v_until then return null; end if;
  if exists (select 1 from my_items m where m.user_id = new.user_id and m.kind = 'task' and m.title = new.title
             and m.starts_at = v_next and m.done_at is null) then
    return null;
  end if;
  insert into my_items (user_id, kind, title, notes, starts_at, ends_at, all_day, location, priority, source, type_id, in_report, repeat)
  values (new.user_id, 'task', new.title, new.notes, v_next,
          case when new.ends_at is null then null else v_next + (new.ends_at - new.starts_at) end,
          new.all_day, new.location, new.priority, 'manual', new.type_id, new.in_report, new.repeat);
  return null;
end $$;
drop trigger if exists my_items_repeat_next on my_items;
create trigger my_items_repeat_next after update of done_at, status on my_items for each row execute function my_items_repeat_next();
revoke execute on function my_items_repeat_next() from public, anon, authenticated;

-- Phiên bản database
create or replace function app_schema_version() returns int
language sql stable set search_path = public, extensions, pg_temp as $$ select 48 $$;
revoke execute on function app_schema_version() from public, anon;
grant execute on function app_schema_version() to authenticated;

-- >>>>> 0049_chi_tieu.sql
-- 0049: Chỉ tiêu cho danh mục việc (27/12/2026, thầy Kiên: việc NCS phân cấp Nhóm lớn › Hạng mục › Việc con,
-- và chỉ tiêu kiểu "tham gia đủ 8 hội thảo" tick dần từng lần).
--
-- my_item_types.target (1–999, null = không có chỉ tiêu): số việc đã xong cần đạt trong danh mục (tính cả mục con).
-- my_item_types.target_due (date, tuỳ chọn): hạn đạt chỉ tiêu.
-- Phân cấp dùng danh mục nhiều cấp sẵn có (0025 / 0026); tiến độ (%) và "còn thiếu bao nhiêu" do app tính từ my_items.
-- Mỗi lần ghi (vd dự một hội thảo) là một việc đã xong trong danh mục, minh chứng gắn qua Kho minh chứng (0027).
-- Không xoá dữ liệu, không đổi bảng cũ (chỉ thêm cột). app_schema_version() = 49. Chạy lại vẫn an toàn.

alter table my_item_types add column if not exists target int;
alter table my_item_types add column if not exists target_due date;
alter table my_item_types drop constraint if exists my_item_types_target_valid;
alter table my_item_types add constraint my_item_types_target_valid check (target is null or target between 1 and 999);

-- Phiên bản database
create or replace function app_schema_version() returns int
language sql stable set search_path = public, extensions, pg_temp as $$ select 49 $$;
revoke execute on function app_schema_version() from public, anon;
grant execute on function app_schema_version() to authenticated;

-- >>>>> 0050_muc_tham_gia.sql
-- 0050: Hoạt động không cần nộp bài, chấm mức tham gia (28/12/2026, thầy Kiên: tab Bài tập tạo "Bài tập / Hoạt động",
-- có đề bài / tiêu đề hoạt động, chọn "Không cần nộp bài" thì giảng viên chấm mức tham gia từng bạn:
-- Có tham gia (xanh lá), Tích cực (xanh ngọc), Đỉnh (xanh dương)).
--
-- assignments.participation: true = hoạt động chấm mức tham gia (app lưu kèm mode 'offline', không tính điểm).
-- submissions.level: 1 = Có tham gia, 2 = Tích cực, 3 = Đỉnh, null = chưa chấm.
-- Quyền giữ nguyên chính sách cũ của submissions: giảng viên chủ lớp ghi, sinh viên chỉ đọc dòng của mình.
-- Không xoá dữ liệu, không đổi công thức điểm (mức tham gia không thành điểm). app_schema_version() = 50. Chạy lại vẫn an toàn.

alter table assignments add column if not exists participation boolean not null default false;
alter table submissions add column if not exists level smallint;
alter table submissions drop constraint if exists submissions_level_valid;
alter table submissions add constraint submissions_level_valid check (level is null or level between 1 and 3);

-- Phiên bản database
create or replace function app_schema_version() returns int
language sql stable set search_path = public, extensions, pg_temp as $$ select 50 $$;
revoke execute on function app_schema_version() from public, anon;
grant execute on function app_schema_version() to authenticated;

-- >>>>> 0051_nhom_tu_khop_si_so.sql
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

-- >>>>> 0052_co_cau_danh_gia.sql
-- 0052: Cơ cấu đánh giá của lớp (29/12/2026, thầy Kiên: "check các hình thức thi các môn trong học kỳ này và cập nhật
-- lên thông tin trong môn học"). Hình thức thi cuối kỳ đã có ở classes.exam_form (0016, dùng để tính hạn nộp điểm);
-- cột mới giữ phần còn lại theo ĐCCT: hình thức giữa kỳ, tỷ trọng quá trình / cuối kỳ, thời gian làm bài, điểm cần chốt.
--
-- classes.exam_note: chữ tự do, tối đa 2000 ký tự, hiện ở Cài đặt lớp → "Thi & hạn nộp điểm".
-- Chỉ là ghi chú: KHÔNG đổi công thức điểm (classes.grading giữ nguyên). Quyền theo chính sách cũ của classes
-- (giảng viên chủ lớp đọc / sửa). app_schema_version() = 52. Chạy lại vẫn an toàn.

alter table classes add column if not exists exam_note text;
alter table classes drop constraint if exists classes_exam_note_len;
alter table classes add constraint classes_exam_note_len check (exam_note is null or char_length(exam_note) <= 2000);

-- Phiên bản database
create or replace function app_schema_version() returns int
language sql stable set search_path = public, extensions, pg_temp as $$ select 52 $$;
revoke execute on function app_schema_version() from public, anon;
grant execute on function app_schema_version() to authenticated;

-- >>>>> 0053_sv_khong_xem_hoc_lieu.sql
-- 0053: Sinh viên không xem học liệu môn học (29/12/2026, thầy Kiên: "Không cho svien check học liệu môn học
-- trên sổ lớp. Cho svien check chủ đề thuyết trình thôi").
--
-- Cổng sinh viên đã bỏ mục Học liệu (thay bằng mục Thuyết trình). File này khoá luôn ở database, để không ai
-- gọi thẳng API mà lấy được slide / tài liệu của thư mục môn:
--   my_course_materials(lớp): chỉ giảng viên chủ lớp nhận được danh sách (sinh viên nhận rỗng).
--   course_file_can_read(đường dẫn): người không sở hữu thư mục chỉ đọc được file ĐỀ đính kèm bài tập đã công bố
--     (nhánh assignments giữ nguyên như 0046), không đọc được file slide / tài liệu của thư mục.
-- Bài tập, file đề đính kèm bài tập, nội dung buổi (Lịch học), chủ đề thuyết trình: không đổi.
-- Cần 0046 (chạy sau 0052). Không đổi bảng, không xoá dữ liệu. app_schema_version() = 53. Chạy lại vẫn an toàn.

-- 1. Danh sách học liệu: chỉ giảng viên chủ lớp
create or replace function my_course_materials(p_class uuid)
returns table (id uuid, kind text, session_no smallint, title text, description text, files jsonb, url text, "position" int)
language sql stable security definer set search_path = public, extensions, pg_temp as $$
  select m.id, m.kind, m.session_no, m.title, m.description, m.files, m.url, m.position
  from classes k join course_materials m on m.folder_id = k.library_id
  where k.id = p_class and owns_class(p_class) and m.kind <> 'bai_tap' and m.visible
  order by m.session_no nulls first, m.position, m.title
$$;
revoke execute on function my_course_materials(uuid) from public, anon;
grant execute on function my_course_materials(uuid) to authenticated;

-- 2. File của thư mục môn: chủ thư mục đọc mọi file; sinh viên chỉ đọc file đề của bài đã công bố trong lớp mình
create or replace function course_file_can_read(p_name text) returns boolean
language plpgsql stable security definer set search_path = public, extensions, pg_temp as $$
declare
  f uuid := storage_course_of(p_name);
  ref jsonb := jsonb_build_array(jsonb_build_object('path', p_name));
begin
  if f is null then return false; end if;
  if owns_library(f) then return true; end if;
  return exists (
    select 1 from assignments a
      join classes k on k.id = a.class_id
      join semesters s on s.id = k.semester_id
      join library_folders lf on lf.id = f and lf.teacher_id = s.teacher_id
    where a.published and a.attachments @> ref and in_my_class(k.id));
end $$;
revoke execute on function course_file_can_read(text) from public, anon;
grant execute on function course_file_can_read(text) to authenticated;

-- Phiên bản database
create or replace function app_schema_version() returns int
language sql stable set search_path = public, extensions, pg_temp as $$ select 53 $$;
revoke execute on function app_schema_version() from public, anon;
grant execute on function app_schema_version() to authenticated;

-- >>>>> 0054_nhom_cham_cheo.sql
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

-- >>>>> 0055_tuong_tac.sql
-- 0055: Tương tác trực tiếp trên lớp kiểu Mentimeter (29/12/2026, thầy Kiên: "mình có thêm tính năng như mentimeter cho app
-- sổ lớp được không?"). Giảng viên tạo phiên (live_decks) gồm các câu (live_slides): bình chọn (poll), đám mây từ (cloud),
-- câu đố có đáp án đúng + bảng xếp hạng (quiz), câu hỏi mở (open), hỏi đáp (qa: sinh viên gửi câu hỏi, bấm thích câu của bạn).
-- Màn chiếu có mã 6 số + QR; sinh viên vào /vao (không cần đăng nhập), ghi tên hiển thị, trả lời trên điện thoại.
--
-- Quyền: giảng viên chủ phiên đọc / ghi mọi bảng của phiên mình (RLS). Sinh viên không đọc bảng trực tiếp, chỉ qua các hàm
-- live_join / live_view / live_answer / live_ask / live_vote, nhận ra nhau bằng mã riêng (token) lưu trên điện thoại.
-- Chỉ trả lời được câu đang chiếu, khi phiên đang chạy và đang mở nhận trả lời. Mỗi bạn 1 câu trả lời / câu (không sửa),
-- hỏi đáp tối đa 3 câu hỏi / bạn / câu. Câu đố: hết giờ thì không nhận; đúng được 500–1000 điểm (trả lời càng nhanh càng nhiều).
-- Kết quả lưu lại để xem sau; giảng viên xoá phiên thì xoá hết. Không đổi điểm của lớp.
-- live_answers, live_questions vào publication Realtime (màn chiếu cập nhật ngay); số người vào màn chiếu tự đếm lại vài giây / lần.
-- app_schema_version() = 55. Chạy lại vẫn an toàn.

-- 1. Phiên tương tác
create table if not exists live_decks (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null default auth.uid() references profiles(id) on delete cascade,
  class_id uuid references classes(id) on delete set null,
  title text not null check (char_length(btrim(title)) between 1 and 200),
  code text not null unique check (code ~ '^[0-9]{6}$'),
  status text not null default 'draft' check (status in ('draft', 'live', 'ended')),
  current_slide uuid,
  accepting boolean not null default true,
  show_results boolean not null default true,
  nonce int not null default 0,
  started_at timestamptz,
  ended_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists live_decks_teacher_idx on live_decks (teacher_id, created_at desc);
create index if not exists live_decks_class_idx on live_decks (class_id);

-- 2. Các câu trong phiên
create table if not exists live_slides (
  id uuid primary key default gen_random_uuid(),
  deck_id uuid not null references live_decks(id) on delete cascade,
  position int not null default 0,
  kind text not null check (kind in ('poll', 'cloud', 'quiz', 'open', 'qa')),
  prompt text not null check (char_length(btrim(prompt)) between 1 and 300),
  options jsonb not null default '[]' check (jsonb_typeof(options) = 'array' and jsonb_array_length(options) <= 8),
  correct jsonb not null default '[]' check (jsonb_typeof(correct) = 'array'),
  multi boolean not null default false,
  time_limit int not null default 20 check (time_limit between 5 and 300),
  opened_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists live_slides_deck_idx on live_slides (deck_id, position);

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'live_decks_current_slide_fkey') then
    alter table live_decks add constraint live_decks_current_slide_fkey foreign key (current_slide) references live_slides(id) on delete set null;
  end if;
end $$;
create index if not exists live_decks_current_slide_fk_idx on live_decks (current_slide);

-- 3. Người tham gia (sinh viên, không cần tài khoản)
create table if not exists live_players (
  id uuid primary key default gen_random_uuid(),
  deck_id uuid not null references live_decks(id) on delete cascade,
  token text not null unique default encode(extensions.gen_random_bytes(18), 'hex'),
  name text not null check (char_length(btrim(name)) between 1 and 40),
  created_at timestamptz not null default now()
);
create unique index if not exists live_players_name_uq on live_players (deck_id, lower(btrim(name)));

-- 4. Câu trả lời: poll / quiz = id lựa chọn; cloud = tối đa 3 từ; open = 1 đoạn
create table if not exists live_answers (
  id uuid primary key default gen_random_uuid(),
  deck_id uuid not null references live_decks(id) on delete cascade,
  slide_id uuid not null references live_slides(id) on delete cascade,
  player_id uuid not null references live_players(id) on delete cascade,
  value text[] not null,
  correct boolean,
  points int not null default 0,
  created_at timestamptz not null default now(),
  unique (slide_id, player_id)
);
create index if not exists live_answers_deck_idx on live_answers (deck_id);
create index if not exists live_answers_player_fk_idx on live_answers (player_id);

-- 5. Hỏi đáp
create table if not exists live_questions (
  id uuid primary key default gen_random_uuid(),
  deck_id uuid not null references live_decks(id) on delete cascade,
  slide_id uuid not null references live_slides(id) on delete cascade,
  player_id uuid not null references live_players(id) on delete cascade,
  body text not null check (char_length(btrim(body)) between 1 and 300),
  votes int not null default 0,
  answered boolean not null default false,
  hidden boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists live_questions_deck_idx on live_questions (deck_id);
create index if not exists live_questions_slide_idx on live_questions (slide_id);
create index if not exists live_questions_player_fk_idx on live_questions (player_id);

create table if not exists live_votes (
  question_id uuid not null references live_questions(id) on delete cascade,
  player_id uuid not null references live_players(id) on delete cascade,
  primary key (question_id, player_id)
);
create index if not exists live_votes_player_fk_idx on live_votes (player_id);

-- 6. Quyền giảng viên
create or replace function owns_live_deck(p_deck uuid) returns boolean
language sql stable security definer set search_path = public, extensions, pg_temp as $$
  select is_teacher() and exists (select 1 from live_decks d where d.id = p_deck and d.teacher_id = auth.uid())
$$;
revoke execute on function owns_live_deck(uuid) from public, anon;
grant execute on function owns_live_deck(uuid) to authenticated;

alter table live_decks enable row level security;
alter table live_slides enable row level security;
alter table live_players enable row level security;
alter table live_answers enable row level security;
alter table live_questions enable row level security;
alter table live_votes enable row level security;

drop policy if exists live_decks_owner on live_decks;
create policy live_decks_owner on live_decks for all
  using (teacher_id = (select auth.uid()) and is_teacher())
  with check (teacher_id = (select auth.uid()) and is_teacher() and (class_id is null or owns_class(class_id)));
drop policy if exists live_slides_owner on live_slides;
create policy live_slides_owner on live_slides for all using (owns_live_deck(deck_id)) with check (owns_live_deck(deck_id));
drop policy if exists live_players_owner on live_players;
create policy live_players_owner on live_players for select using (owns_live_deck(deck_id));
drop policy if exists live_players_owner_del on live_players;
create policy live_players_owner_del on live_players for delete using (owns_live_deck(deck_id));
drop policy if exists live_answers_owner on live_answers;
create policy live_answers_owner on live_answers for select using (owns_live_deck(deck_id));
drop policy if exists live_answers_owner_del on live_answers;
create policy live_answers_owner_del on live_answers for delete using (owns_live_deck(deck_id));
drop policy if exists live_questions_owner on live_questions;
create policy live_questions_owner on live_questions for select using (owns_live_deck(deck_id));
drop policy if exists live_questions_owner_upd on live_questions;
create policy live_questions_owner_upd on live_questions for update using (owns_live_deck(deck_id)) with check (owns_live_deck(deck_id));
drop policy if exists live_questions_owner_del on live_questions;
create policy live_questions_owner_del on live_questions for delete using (owns_live_deck(deck_id));

-- project cũ có thể tự cấp mọi quyền bảng mới cho anon / authenticated: thu hết rồi cấp đúng phần cần
revoke all on live_decks, live_slides, live_players, live_answers, live_questions, live_votes from anon, authenticated;
grant select, insert, update, delete on live_decks, live_slides to authenticated;
grant select (id, deck_id, name, created_at), delete on live_players to authenticated; -- không cho đọc mã riêng (token)
grant select, delete on live_answers to authenticated;
grant select, update (answered, hidden), delete on live_questions to authenticated;

-- 7. Mã 6 số, trạng thái phiên, mở câu
create or replace function live_decks_before() returns trigger
language plpgsql set search_path = public, extensions, pg_temp as $$
declare v text; i int := 0;
begin
  if tg_op = 'INSERT' then
    if new.code is null or new.code = '' then
      loop
        v := lpad((floor(random() * 1000000))::int::text, 6, '0');
        exit when v <> '000000' and not exists (select 1 from live_decks where code = v);
        i := i + 1;
        if i > 50 then raise exception 'Không tạo được mã phiên, thầy/cô thử lại'; end if;
      end loop;
      new.code := v;
    end if;
  else
    new.code := old.code;
    new.teacher_id := old.teacher_id;
    if new.current_slide is distinct from old.current_slide or new.status is distinct from old.status
       or new.accepting is distinct from old.accepting or new.show_results is distinct from old.show_results then
      new.nonce := old.nonce + 1;
    end if;
    new.updated_at := now();
  end if;
  if new.current_slide is not null and not exists (select 1 from live_slides s where s.id = new.current_slide and s.deck_id = new.id) then
    raise exception 'Câu này không thuộc phiên';
  end if;
  if new.status = 'live' and new.started_at is null then new.started_at := now(); end if;
  if new.status = 'ended' and (tg_op = 'INSERT' or old.status <> 'ended') then new.ended_at := now(); end if;
  if new.status <> 'ended' then new.ended_at := null; end if;
  return new;
end $$;
drop trigger if exists live_decks_before on live_decks;
create trigger live_decks_before before insert or update on live_decks for each row execute function live_decks_before();

-- Chuyển sang câu nào thì câu đó bắt đầu tính giờ (lần đầu được chiếu)
create or replace function live_decks_after() returns trigger
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
begin
  if new.current_slide is not null and new.status = 'live'
     and (tg_op = 'INSERT' or new.current_slide is distinct from old.current_slide or old.status <> 'live') then
    update live_slides set opened_at = now() where id = new.current_slide and opened_at is null;
  end if;
  return null;
end $$;
revoke execute on function live_decks_after() from public, anon, authenticated;
drop trigger if exists live_decks_after on live_decks;
create trigger live_decks_after after insert or update on live_decks for each row execute function live_decks_after();

-- Kiểm nội dung câu: lựa chọn {id, label}, câu đố có ít nhất 1 đáp án đúng nằm trong lựa chọn
create or replace function live_slides_check() returns trigger
language plpgsql set search_path = public, extensions, pg_temp as $$
declare n int; ids text[];
begin
  new.prompt := btrim(new.prompt);
  if new.kind in ('poll', 'quiz') then
    select count(*), array_agg(o->>'id') into n, ids from jsonb_array_elements(new.options) o
      where coalesce(btrim(o->>'id'), '') <> '' and coalesce(btrim(o->>'label'), '') <> '' and char_length(o->>'label') <= 120;
    if n < 2 or n <> jsonb_array_length(new.options) then raise exception 'Câu này cần 2–8 lựa chọn, mỗi lựa chọn có chữ (≤ 120 ký tự)'; end if;
    if (select count(distinct x) from unnest(ids) x) <> n then raise exception 'Lựa chọn bị trùng mã'; end if;
  else
    new.options := '[]';
  end if;
  if new.kind = 'quiz' then
    if jsonb_array_length(new.correct) < 1 or exists (select 1 from jsonb_array_elements_text(new.correct) c where c <> all (ids)) then
      raise exception 'Câu đố cần chọn ít nhất 1 đáp án đúng';
    end if;
    new.multi := false;
  else
    new.correct := '[]';
  end if;
  if new.kind <> 'poll' then new.multi := false; end if;
  return new;
end $$;
drop trigger if exists live_slides_check on live_slides;
create trigger live_slides_check before insert or update on live_slides for each row execute function live_slides_check();

-- Giảng viên làm lại một câu: xoá câu trả lời / câu hỏi của câu đó, tính giờ lại
create or replace function live_reset_slide(p_slide uuid) returns void
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare v_deck uuid;
begin
  select deck_id into v_deck from live_slides where id = p_slide;
  if v_deck is null or not owns_live_deck(v_deck) then raise exception 'Không có quyền với câu này'; end if;
  delete from live_answers where slide_id = p_slide;
  delete from live_questions where slide_id = p_slide;
  update live_slides set opened_at = case when exists (select 1 from live_decks d where d.id = v_deck and d.current_slide = p_slide and d.status = 'live') then now() end
    where id = p_slide;
  update live_decks set nonce = nonce + 1 where id = v_deck;
end $$;
revoke execute on function live_reset_slide(uuid) from public, anon;
grant execute on function live_reset_slide(uuid) to authenticated;

-- 8. Sinh viên: vào phiên, xem, trả lời
create or replace function live_player(p_code text, p_token text) returns live_players
language sql stable security definer set search_path = public, extensions, pg_temp as $$
  select p.* from live_players p join live_decks d on d.id = p.deck_id
  where d.code = btrim(coalesce(p_code, '')) and p.token = coalesce(p_token, '')
$$;
revoke execute on function live_player(text, text) from public, anon, authenticated;

create or replace function live_join(p_code text, p_name text, p_token text default null) returns jsonb
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare d live_decks; p live_players; v_name text := regexp_replace(btrim(coalesce(p_name, '')), '\s+', ' ', 'g');
begin
  select * into d from live_decks where code = btrim(coalesce(p_code, ''));
  if d.id is null then raise exception 'Không có phiên nào mang mã này. Bạn xem lại mã trên màn chiếu'; end if;
  select * into p from live_player(p_code, p_token);
  if p.id is not null then
    return jsonb_build_object('token', p.token, 'name', p.name, 'title', d.title);
  end if;
  if d.status = 'ended' then raise exception 'Phiên này đã kết thúc'; end if;
  if char_length(v_name) < 1 then raise exception 'Bạn ghi tên để vào phiên'; end if;
  if char_length(v_name) > 40 then raise exception 'Tên dài quá 40 ký tự'; end if;
  if (select count(*) from live_players where deck_id = d.id) >= 500 then raise exception 'Phiên đã đủ 500 người'; end if;
  if exists (select 1 from live_players where deck_id = d.id and lower(btrim(name)) = lower(v_name)) then
    raise exception 'Tên này đã có bạn dùng. Bạn thêm họ hoặc số cuối MSSV';
  end if;
  insert into live_players (deck_id, name) values (d.id, v_name) returning * into p;
  return jsonb_build_object('token', p.token, 'name', p.name, 'title', d.title);
end $$;
revoke execute on function live_join(text, text, text) from public;
grant execute on function live_join(text, text, text) to anon, authenticated;

create or replace function live_view(p_code text, p_token text) returns jsonb
language plpgsql stable security definer set search_path = public, extensions, pg_temp as $$
declare d live_decks; p live_players; s live_slides; a live_answers; v_total int; v_pos int; v_res jsonb; v_q jsonb;
        v_me jsonb; v_slide jsonb := null; v_points int; v_rank int; v_players int;
begin
  select * into p from live_player(p_code, p_token);
  if p.id is null then raise exception 'Bạn vào lại phiên bằng mã trên màn chiếu'; end if;
  select * into d from live_decks where id = p.deck_id;
  select count(*) into v_total from live_slides where deck_id = d.id;
  select coalesce(sum(points), 0) into v_points from live_answers where player_id = p.id;
  if d.status = 'live' and d.current_slide is not null then
    select * into s from live_slides where id = d.current_slide;
    select count(*) + 1 into v_pos from live_slides where deck_id = d.id and (position, created_at) < (s.position, s.created_at);
    select * into a from live_answers where slide_id = s.id and player_id = p.id;
    if d.show_results and s.kind in ('poll', 'quiz') and (s.kind = 'poll' or not d.accepting
        or s.opened_at + make_interval(secs => s.time_limit) < now()) then
      select coalesce(jsonb_object_agg(x, n), '{}') into v_res from (
        select x, count(*) n from live_answers la cross join unnest(la.value) x where la.slide_id = s.id group by x) t;
    end if;
    if s.kind = 'qa' then
      select coalesce(jsonb_agg(jsonb_build_object('id', q.id, 'body', q.body, 'votes', q.votes, 'answered', q.answered,
               'mine', q.player_id = p.id, 'voted', exists (select 1 from live_votes v where v.question_id = q.id and v.player_id = p.id))
             order by q.answered, q.votes desc, q.created_at), '[]') into v_q
      from (select * from live_questions where slide_id = s.id and not hidden order by answered, votes desc, created_at limit 100) q;
    end if;
    v_slide := jsonb_build_object('id', s.id, 'kind', s.kind, 'prompt', s.prompt, 'multi', s.multi, 'time_limit', s.time_limit,
      'opened_at', s.opened_at, 'pos', v_pos, 'total', v_total,
      'options', (select coalesce(jsonb_agg(jsonb_build_object('id', o->>'id', 'label', o->>'label')), '[]') from jsonb_array_elements(s.options) o),
      'results', v_res, 'questions', v_q,
      'voters', case when v_res is not null then (select count(*) from live_answers where slide_id = s.id) end,
      'reveal', case when s.kind = 'quiz' and v_res is not null then s.correct end);
    v_me := jsonb_build_object('value', a.value,
      'correct', case when s.kind = 'quiz' and v_res is not null then a.correct end,
      'points', case when s.kind = 'quiz' and v_res is not null then a.points end);
  end if;
  if d.status = 'ended' or (d.status = 'live' and s.kind = 'quiz' and v_res is not null) then
    select count(*) into v_players from live_players where deck_id = d.id;
    select count(*) + 1 into v_rank from (select player_id, sum(points) t from live_answers where deck_id = d.id group by player_id) x where x.t > v_points;
  end if;
  return jsonb_build_object('title', d.title, 'status', d.status, 'accepting', d.accepting, 'show_results', d.show_results,
    'nonce', d.nonce, 'now', now(), 'name', p.name, 'points', v_points, 'rank', v_rank, 'players', v_players,
    'slide', v_slide, 'me', v_me);
end $$;
revoke execute on function live_view(text, text) from public;
grant execute on function live_view(text, text) to anon, authenticated;

-- Phiên đang chạy + câu đang chiếu + đang nhận trả lời (nội bộ)
create or replace function live_open_slide(p live_players, p_slide uuid) returns live_slides
language plpgsql stable security definer set search_path = public, extensions, pg_temp as $$
declare d live_decks; s live_slides;
begin
  if p.id is null then raise exception 'Bạn vào lại phiên bằng mã trên màn chiếu'; end if;
  select * into d from live_decks where id = p.deck_id;
  if d.status <> 'live' then raise exception 'Phiên chưa bắt đầu hoặc đã kết thúc'; end if;
  if d.current_slide is distinct from p_slide then raise exception 'Câu này đã qua, bạn xem câu đang chiếu'; end if;
  if not d.accepting then raise exception 'Giảng viên đã khoá trả lời câu này'; end if;
  select * into s from live_slides where id = p_slide;
  return s;
end $$;
revoke execute on function live_open_slide(live_players, uuid) from public, anon, authenticated;

create or replace function live_answer(p_code text, p_token text, p_slide uuid, p_value text[]) returns void
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare p live_players; s live_slides; v text[]; v_ok boolean; v_pts int := 0; v_ids text[]; v_ms numeric;
begin
  select * into p from live_player(p_code, p_token);
  s := live_open_slide(p, p_slide);
  select coalesce(array_agg(x), '{}') into v from (
    select distinct on (lower(t)) t x from unnest(coalesce(p_value, '{}')) with ordinality u(raw, ord)
    cross join lateral (select regexp_replace(btrim(raw), '\s+', ' ', 'g') t) c where t <> '' order by lower(t), ord) z;
  if cardinality(v) = 0 then raise exception 'Bạn chưa chọn / chưa ghi câu trả lời'; end if;
  if s.kind = 'qa' then raise exception 'Câu này là hỏi đáp: bạn gửi câu hỏi'; end if;
  if s.kind in ('poll', 'quiz') then
    select array_agg(o->>'id') into v_ids from jsonb_array_elements(s.options) o;
    if exists (select 1 from unnest(v) x where x <> all (v_ids)) then raise exception 'Lựa chọn không có trong câu'; end if;
    if cardinality(v) > 1 and not s.multi then raise exception 'Câu này chỉ chọn 1'; end if;
  elsif s.kind = 'cloud' then
    if cardinality(v) > 3 then raise exception 'Tối đa 3 từ'; end if;
    if exists (select 1 from unnest(v) x where char_length(x) > 30) then raise exception 'Mỗi từ / cụm từ tối đa 30 ký tự'; end if;
  elsif s.kind = 'open' then
    v := array[array_to_string(v, ' ')];
    if char_length(v[1]) > 500 then raise exception 'Câu trả lời dài quá 500 ký tự'; end if;
  end if;
  if s.kind = 'quiz' then
    v_ms := extract(epoch from (now() - coalesce(s.opened_at, now())));
    if v_ms > s.time_limit + 1 then raise exception 'Hết giờ trả lời câu này'; end if;
    v_ok := v[1] = any (array(select jsonb_array_elements_text(s.correct)));
    if v_ok then v_pts := 500 + round(500 * greatest(0, 1 - v_ms / s.time_limit))::int; end if;
  end if;
  insert into live_answers (deck_id, slide_id, player_id, value, correct, points)
  values (p.deck_id, s.id, p.id, v, v_ok, v_pts)
  on conflict (slide_id, player_id) do nothing;
  if not found then raise exception 'Bạn đã trả lời câu này rồi'; end if;
end $$;
revoke execute on function live_answer(text, text, uuid, text[]) from public;
grant execute on function live_answer(text, text, uuid, text[]) to anon, authenticated;

create or replace function live_ask(p_code text, p_token text, p_slide uuid, p_body text) returns void
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare p live_players; s live_slides; v text := regexp_replace(btrim(coalesce(p_body, '')), '\s+', ' ', 'g');
begin
  select * into p from live_player(p_code, p_token);
  s := live_open_slide(p, p_slide);
  if s.kind <> 'qa' then raise exception 'Câu này không nhận câu hỏi'; end if;
  if v = '' then raise exception 'Bạn ghi câu hỏi'; end if;
  if char_length(v) > 300 then raise exception 'Câu hỏi dài quá 300 ký tự'; end if;
  if (select count(*) from live_questions where slide_id = s.id and player_id = p.id) >= 3 then
    raise exception 'Mỗi bạn gửi tối đa 3 câu hỏi';
  end if;
  insert into live_questions (deck_id, slide_id, player_id, body) values (p.deck_id, s.id, p.id, v);
end $$;
revoke execute on function live_ask(text, text, uuid, text) from public;
grant execute on function live_ask(text, text, uuid, text) to anon, authenticated;

-- Thích / bỏ thích câu hỏi (không thích câu của chính mình)
create or replace function live_vote(p_code text, p_token text, p_question uuid) returns void
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare p live_players; q live_questions;
begin
  select * into p from live_player(p_code, p_token);
  select * into q from live_questions where id = p_question and deck_id = p.deck_id and not hidden;
  if q.id is null then raise exception 'Không thấy câu hỏi này'; end if;
  perform live_open_slide(p, q.slide_id);
  if q.player_id = p.id then raise exception 'Đây là câu hỏi của bạn'; end if;
  delete from live_votes where question_id = q.id and player_id = p.id;
  if not found then insert into live_votes (question_id, player_id) values (q.id, p.id); end if;
  update live_questions set votes = (select count(*) from live_votes where question_id = q.id) where id = q.id;
end $$;
revoke execute on function live_vote(text, text, uuid) from public;
grant execute on function live_vote(text, text, uuid) to anon, authenticated;

-- 9. Realtime cho màn chiếu
do $$
declare t text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach t in array array['live_answers', 'live_questions'] loop
      if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = t) then
        execute format('alter publication supabase_realtime add table %I', t);
      end if;
    end loop;
  end if;
end $$;

-- Phiên bản database
create or replace function app_schema_version() returns int
language sql stable set search_path = public, extensions, pg_temp as $$ select 55 $$;
revoke execute on function app_schema_version() from public, anon;
grant execute on function app_schema_version() to authenticated;

-- >>>>> 0056_nop_bai_thuyet_trinh.sql
-- 0056: Nộp bài thuyết trình nhóm (29/12/2026, thầy Kiên: "tạo chỗ cho sinh viên nộp bài thuyết trình của nhóm lên luôn,
-- bài thuyết trình này có thể cho các nhóm khác xem để theo dõi, yêu cầu nộp trước 3 ngày trước khi tới ngày thuyết trình").
--
-- Mỗi nhóm thuyết trình (class_groups kind 'TT') có 1 bài nộp ở bảng group_decks: file (pptx, ppt, pdf, key, odp; ≤ 5 file,
-- 50 MB/file) và / hoặc 1 link (Canva, Google Slides…). Bạn nào trong nhóm nộp / sửa cũng được (ghi bạn sửa sau cùng).
-- Hạn nộp tự tính: 23:59 (giờ VN) của ngày thuyết trình − 3 ngày; ngày thuyết trình = ngày buổi present_session của nhóm.
-- Chưa xếp buổi / buổi chưa có ngày → chưa có hạn. Nộp sau hạn vẫn nhận, ghi "Nộp trễ" theo lần nộp ĐẦU TIÊN (first_at);
-- sửa sau hạn thì giảng viên thấy "sửa lần cuối …".
-- Ai xem được: giảng viên chủ lớp; sinh viên cùng lớp (mọi nhóm) qua class_decks(lớp), mở file bằng link ký sẵn.
-- Sinh viên nộp khi Cổng sinh viên của lớp đang mở. Giảng viên nộp / sửa / xoá hộ được.
-- File: tt/<class_id>/<group_id>/<ngẫu nhiên>_<tên file> trên R2 (nhánh mới của r2_check) hoặc bucket riêng tư 'presentations'.
-- Không đổi công thức điểm. app_schema_version() = 56. Chạy lại vẫn an toàn.

-- 1. Bảng bài nộp
create table if not exists group_decks (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references classes(id) on delete cascade,
  group_id uuid not null unique references class_groups(id) on delete cascade,
  files jsonb not null default '[]'::jsonb check (jsonb_typeof(files) = 'array' and jsonb_array_length(files) <= 5),
  url text check (url is null or (url ~* '^https?://[^\s]+$' and char_length(url) <= 1000)),
  first_at timestamptz not null default now(),
  submitted_at timestamptz not null default now(),
  submitted_by uuid references enrollments(id) on delete set null,
  check (jsonb_array_length(files) > 0 or url is not null)
);
create index if not exists group_decks_class_idx on group_decks (class_id);
create index if not exists group_decks_submitted_by_fk_idx on group_decks (submitted_by);

alter table group_decks enable row level security;
drop policy if exists group_decks_teacher_read on group_decks;
create policy group_decks_teacher_read on group_decks for select using (owns_class(class_id));
drop policy if exists group_decks_teacher_delete on group_decks;
create policy group_decks_teacher_delete on group_decks for delete using (owns_class(class_id));
grant select, delete on group_decks to authenticated;

-- 2. Đuôi file nhận + hạn nộp của một nhóm
create or replace function deck_exts() returns text[]
language sql immutable set search_path = public, extensions, pg_temp as $$ select array['pptx', 'ppt', 'pdf', 'key', 'odp'] $$;

create or replace function deck_due_at(p_group uuid) returns timestamptz
language sql stable security definer set search_path = public, extensions, pg_temp as $$
  select ((s.date - 3)::timestamp + time '23:59') at time zone 'Asia/Ho_Chi_Minh'
  from class_groups g join sessions s on s.class_id = g.class_id and s.no = g.present_session
  where g.id = p_group and s.date is not null
$$;
revoke execute on function deck_due_at(uuid) from public, anon;
grant execute on function deck_due_at(uuid) to authenticated;

-- 3. Quyền ghi: giảng viên chủ lớp, hoặc thành viên nhóm TT đó khi Cổng của lớp đang mở (nội bộ)
create or replace function deck_can_write_group(p_group uuid) returns boolean
language sql stable security definer set search_path = public, extensions, pg_temp as $$
  select exists (
    select 1 from class_groups g join classes c on c.id = g.class_id
    where g.id = p_group and g.kind = 'TT'
      and (owns_class(c.id)
        or (coalesce((c.portal->>'open')::boolean, false)
            and exists (select 1 from enrollments e where e.class_id = c.id and e.student_id = my_student_id() and e.tt_group_id = g.id)))
  )
$$;
revoke execute on function deck_can_write_group(uuid) from public, anon;
grant execute on function deck_can_write_group(uuid) to authenticated;

create or replace function deck_file_can_write(p_key text) returns boolean
language plpgsql stable security definer set search_path = public, extensions, pg_temp as $$
declare parts text[] := string_to_array(p_key, '/'); v_group uuid;
begin
  if coalesce(array_length(parts, 1), 0) <> 4 or parts[1] <> 'tt' then return false; end if;
  begin v_group := parts[3]::uuid; exception when invalid_text_representation then return false; end;
  return exists (select 1 from class_groups g where g.id = v_group and g.class_id::text = parts[2]) and deck_can_write_group(v_group);
end $$;
revoke execute on function deck_file_can_write(text) from public, anon;
grant execute on function deck_file_can_write(text) to authenticated;

-- Quyền đọc: giảng viên chủ lớp, hoặc sinh viên cùng lớp với file đang có trong bài nộp của lớp
create or replace function deck_file_can_read(p_key text) returns boolean
language plpgsql stable security definer set search_path = public, extensions, pg_temp as $$
declare parts text[] := string_to_array(p_key, '/');
begin
  if coalesce(array_length(parts, 1), 0) <> 4 or parts[1] <> 'tt' then return false; end if;
  return exists (
    select 1 from group_decks d
    where d.class_id::text = parts[2] and d.group_id::text = parts[3]
      and exists (select 1 from jsonb_array_elements(d.files) f where f->>'path' = p_key)
      and (owns_class(d.class_id)
        or exists (select 1 from enrollments e where e.class_id = d.class_id and e.student_id = my_student_id()))
  ) or deck_file_can_write(p_key);
end $$;
revoke execute on function deck_file_can_read(text) from public, anon;
grant execute on function deck_file_can_read(text) to authenticated;

-- 4. Bucket Supabase Storage (khi chưa có R2)
insert into storage.buckets (id, name, public, file_size_limit)
values ('presentations', 'presentations', false, 52428800)
on conflict (id) do nothing;
drop policy if exists presentations_files_insert on storage.objects;
create policy presentations_files_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'presentations' and deck_file_can_write(name));
drop policy if exists presentations_files_read on storage.objects;
create policy presentations_files_read on storage.objects for select to authenticated
  using (bucket_id = 'presentations' and deck_file_can_read(name));
drop policy if exists presentations_files_delete on storage.objects;
create policy presentations_files_delete on storage.objects for delete to authenticated
  using (bucket_id = 'presentations' and deck_file_can_write(name));

-- 5. Danh sách bài thuyết trình của lớp (giảng viên chủ lớp, sinh viên trong lớp): mọi nhóm TT, kể cả nhóm chưa nộp
create or replace function class_decks(p_class uuid)
returns table (group_id uuid, group_name text, topic text, present_session smallint, present_date date, due_at timestamptz,
               files jsonb, url text, first_at timestamptz, submitted_at timestamptz, submitted_by_name text,
               late boolean, mine boolean)
language sql stable security definer set search_path = public, extensions, pg_temp as $$
  with me as (
    select e.tt_group_id from enrollments e where e.class_id = p_class and e.student_id = my_student_id() limit 1
  ), ok as (
    select owns_class(p_class) or exists (select 1 from enrollments e where e.class_id = p_class and e.student_id = my_student_id()) v
  )
  select g.id, g.name, g.topic, g.present_session, s.date,
         case when s.date is not null then ((s.date - 3)::timestamp + time '23:59') at time zone 'Asia/Ho_Chi_Minh' end,
         coalesce(d.files, '[]'::jsonb), d.url, d.first_at, d.submitted_at, st.full_name,
         d.first_at is not null and s.date is not null and d.first_at > ((s.date - 3)::timestamp + time '23:59') at time zone 'Asia/Ho_Chi_Minh',
         g.id = (select tt_group_id from me)
  from class_groups g
  cross join ok
  left join sessions s on s.class_id = g.class_id and s.no = g.present_session
  left join group_decks d on d.group_id = g.id
  left join enrollments eb on eb.id = d.submitted_by
  left join students st on st.id = eb.student_id
  where ok.v and g.class_id = p_class and g.kind = 'TT'
  order by g.present_session nulls last, g.name
$$;
revoke execute on function class_decks(uuid) from public, anon;
grant execute on function class_decks(uuid) to authenticated;

-- 6. Nộp / sửa bài (file đã tải lên trước theo đường dẫn tt/<lớp>/<nhóm>/…). Không còn file và link → xoá bài nộp.
create or replace function save_group_deck(p_group uuid, p_files jsonb, p_url text)
returns void language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare
  v_class uuid; v_me uuid; f jsonb; n int := 0;
  v_url text := nullif(btrim(coalesce(p_url, '')), '');
  v_files jsonb := coalesce(p_files, '[]'::jsonb);
begin
  select class_id into v_class from class_groups where id = p_group and kind = 'TT';
  if v_class is null then raise exception 'Không tìm thấy nhóm thuyết trình'; end if;
  if not deck_can_write_group(p_group) then
    if exists (select 1 from enrollments e where e.class_id = v_class and e.student_id = my_student_id()) then
      if not coalesce((select (portal->>'open')::boolean from classes where id = v_class), false) then
        raise exception 'Cổng sinh viên của lớp đang đóng nên chưa nộp được';
      end if;
      raise exception 'Bạn chỉ nộp được bài của nhóm mình';
    end if;
    raise exception 'Không có quyền với nhóm này';
  end if;
  if jsonb_typeof(v_files) <> 'array' then raise exception 'Danh sách file không hợp lệ'; end if;
  if jsonb_array_length(v_files) > 5 then raise exception 'Tối đa 5 file'; end if;
  for f in select * from jsonb_array_elements(v_files) loop
    n := n + 1;
    if coalesce(f->>'path', '') not like 'tt/' || v_class || '/' || p_group || '/%' or not deck_file_can_write(f->>'path') then
      raise exception 'File thứ % không đúng chỗ của nhóm', n;
    end if;
    if coalesce(f->>'store', 'supabase') not in ('r2', 'supabase') then raise exception 'File thứ % không hợp lệ', n; end if;
  end loop;
  if v_url is not null and (v_url !~* '^https?://[^\s]+$' or char_length(v_url) > 1000) then
    raise exception 'Link phải bắt đầu bằng http:// hoặc https://';
  end if;
  if jsonb_array_length(v_files) = 0 and v_url is null then
    delete from group_decks where group_id = p_group;
    return;
  end if;
  select e.id into v_me from enrollments e where e.class_id = v_class and e.student_id = my_student_id() limit 1;
  insert into group_decks (class_id, group_id, files, url, submitted_by)
  values (v_class, p_group, v_files, v_url, v_me)
  on conflict (group_id) do update
    set files = excluded.files, url = excluded.url, submitted_at = now(), submitted_by = excluded.submitted_by;
end $$;
revoke execute on function save_group_deck(uuid, jsonb, text) from public, anon;
grant execute on function save_group_deck(uuid, jsonb, text) to authenticated;

-- 7. Cho phép Cloudflare R2 (thêm nhánh tt/… vào r2_check, phần còn lại giữ nguyên như 0045)
create or replace function r2_check(p_action text, p_key text, p_size bigint default null)
returns bigint
language plpgsql stable security definer set search_path = public, extensions, pg_temp as $$
declare
  parts text[] := string_to_array(p_key, '/');
  n int := coalesce(array_length(parts, 1), 0);
  a record;
  v_ext text;
  v_max bigint;
begin
  if p_action not in ('write', 'read', 'delete') then raise exception 'Thao tác không hợp lệ'; end if;
  if p_key is null or p_key !~ '^[A-Za-z0-9._/-]+$' or p_key ~ '(^|/)\.\.?(/|$)' or p_key like '%//%' then
    raise exception 'Đường dẫn file không hợp lệ';
  end if;

  if n = 4 and parts[1] = 'de' then
    -- ----- file đề / tài liệu của bài tập (0038): de/<class_id>/<assignment_id>/<ngẫu nhiên>_<tên file> -----
    if p_action = 'read' then
      if assignment_file_can_read(p_key) then return 0; end if;
    elsif p_action = 'delete' then
      if assignment_file_can_write(p_key) then return 0; end if;
    else
      if assignment_file_can_write(p_key) then
        if p_size is null or p_size <= 0 then raise exception 'File rỗng'; end if;
        if p_size > 52428800 then raise exception 'File vượt giới hạn 50 MB'; end if;
        return 52428800;
      end if;
    end if;
  elsif n = 4 and parts[1] = 'tt' then
    -- ----- bài thuyết trình nhóm (0056): tt/<class_id>/<group_id>/<ngẫu nhiên>_<tên file> -----
    if p_action = 'read' then
      if deck_file_can_read(p_key) then return 0; end if;
    elsif p_action = 'delete' then
      if deck_file_can_write(p_key) then return 0; end if;
    else
      if deck_file_can_write(p_key) then
        if p_size is null or p_size <= 0 then raise exception 'File rỗng'; end if;
        if p_size > 52428800 then raise exception 'File vượt giới hạn 50 MB'; end if;
        v_ext := lower(substring(parts[4] from '\.([A-Za-z0-9]+)$'));
        if v_ext is null or not v_ext = any (deck_exts()) then
          raise exception 'Bài thuyết trình chỉ nhận file %', array_to_string(deck_exts(), ', ');
        end if;
        return 52428800;
      end if;
    end if;
  elsif n = 4 then
    -- ----- bài nộp của sinh viên -----
    if p_action = 'read' then
      if owns_class(storage_class_of(p_key)) or storage_student_can_read(p_key) then return 0; end if;
    elsif p_action = 'delete' then
      if owns_class(storage_class_of(p_key)) then return 0; end if;
    else
      if storage_student_can_write(p_key) then
        select * into a from assignments where id::text = parts[3];
        v_max := least(a.max_file_mb, 50)::bigint * 1048576;
        if p_size is null or p_size <= 0 then raise exception 'File rỗng'; end if;
        if p_size > v_max then raise exception 'File vượt giới hạn % MB', least(a.max_file_mb, 50); end if;
        v_ext := lower(substring(parts[4] from '\.([A-Za-z0-9]+)$'));
        if coalesce(array_length(a.accept, 1), 0) > 0 and (v_ext is null or not v_ext = any (a.accept)) then
          raise exception 'Bài này chỉ nhận file %', array_to_string(a.accept, ', ');
        end if;
        return v_max;
      end if;
    end if;
  elsif n = 3 and parts[1] = 'hp' then
    -- ----- thư viện học phần (0045): hp/<course_id>/<ngẫu nhiên>_<tên file> -----
    if p_action = 'read' then
      if course_file_can_read(p_key) then return 0; end if;
    elsif p_action = 'delete' then
      if course_file_can_write(p_key) then return 0; end if;
    else
      if course_file_can_write(p_key) then
        if p_size is null or p_size <= 0 then raise exception 'File rỗng'; end if;
        if p_size > 104857600 then raise exception 'File vượt giới hạn 100 MB'; end if;
        return 104857600;
      end if;
    end if;
  elsif n = 3 and parts[1] = 'mc' then
    -- ----- minh chứng (0027) -----
    if p_action = 'read' then
      if evidence_can_read(p_key) then return 0; end if;
    elsif p_action = 'delete' then
      if evidence_can_write(p_key) then return 0; end if;
    else
      if evidence_can_write(p_key) then
        if p_size is null or p_size <= 0 then raise exception 'File rỗng'; end if;
        if p_size > 52428800 then raise exception 'File vượt giới hạn 50 MB'; end if;
        return 52428800;
      end if;
    end if;
  elsif n = 2 then
    -- ----- kho tài liệu / đính kèm của bộ môn -----
    if p_action = 'read' then
      if is_dept_member(storage_dept_of(p_key)) then return 0; end if;
    elsif p_action = 'delete' then
      if storage_dept_can_delete(p_key) then return 0; end if;
    else
      if is_dept_member(storage_dept_of(p_key)) then
        if p_size is null or p_size <= 0 then raise exception 'File rỗng'; end if;
        if p_size > 52428800 then raise exception 'File vượt giới hạn 50 MB'; end if;
        return 52428800;
      end if;
    end if;
  end if;
  raise exception 'Không có quyền với file này';
end $$;

revoke execute on function r2_check(text, text, bigint) from public, anon;
grant execute on function r2_check(text, text, bigint) to authenticated;

-- Phiên bản database
create or replace function app_schema_version() returns int
language sql stable set search_path = public, extensions, pg_temp as $$ select 56 $$;
revoke execute on function app_schema_version() from public, anon;
grant execute on function app_schema_version() to authenticated;

-- >>>>> 0057_bao_nghi_bang_tin.sql
-- 0057: Báo nghỉ tự đăng lên Bảng tin lớp (31/12/2026, thầy Kiên: "lúc nào báo nghỉ thì tự động gửi lên bảng tin cho các lớp nha").
--
-- Mỗi buổi báo nghỉ (session_moves.kind = 'nghi', mọi đường: tự nhập, AI, Thời khoá biểu) có đúng 1 tin trên bảng tin của lớp đó
-- (class_posts.move_id, duy nhất). Tin tự cập nhật khi xếp / đổi / bỏ lịch bù, tự gỡ khi huỷ báo nghỉ (xoá dòng session_moves).
-- Xưng hô theo giảng viên chủ lớp (user_prefs.layout.xungHo + tenGoi, Cài đặt → Xưng hô): "Thầy Kiên", "Cô Linh"; chưa chọn
-- thì "Giảng viên". KHÔNG ghi lý do nghỉ lên bảng tin (lý do có thể là việc riêng, chỉ giảng viên xem ở Lịch nghỉ / bù).
-- Đổi phòng / đổi giờ không đăng (thầy chỉ yêu cầu báo nghỉ). Các buổi nghỉ đã báo trước file này không đăng lại,
-- trừ khi sau này sửa (vd xếp lịch bù) thì mới có tin. Giảng viên vẫn sửa / ghim / xoá tin như tin thường.
-- Không đổi công thức điểm. app_schema_version() = 57. Chạy lại vẫn an toàn.

alter table class_posts add column if not exists move_id uuid references session_moves(id) on delete cascade;
create unique index if not exists class_posts_move_id_key on class_posts (move_id);

-- "Thứ Hai, 05/01/2027, 07:30–11:00 (tiết 1–4), phòng A.101"
create or replace function move_post_when(p_date date, p_start time, p_end time, p_pf smallint, p_pt smallint, p_room text) returns text
language sql immutable set search_path = public, extensions, pg_temp as $$
  select (array['Chủ nhật','Thứ Hai','Thứ Ba','Thứ Tư','Thứ Năm','Thứ Sáu','Thứ Bảy'])[extract(dow from p_date)::int + 1]
         || ', ' || to_char(p_date, 'DD/MM/YYYY')
         || case when p_start is not null then ', ' || to_char(p_start, 'HH24:MI') || coalesce('–' || to_char(p_end, 'HH24:MI'), '') else '' end
         || case when p_pf is not null then case when p_start is not null then ' (' else ', ' end
                 || 'tiết ' || p_pf || coalesce('–' || p_pt, '') || case when p_start is not null then ')' else '' end else '' end
         || coalesce(', phòng ' || nullif(btrim(p_room), ''), '')
$$;

-- Viết / sửa / gỡ tin của 1 dòng báo nghỉ.
create or replace function sync_move_post(p_move uuid) returns void
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare
  r record;
  v_who text;
  v_low text;
  v_body text;
begin
  select m.id, m.kind, m.class_id, m.orig_date, m.created_by,
         coalesce(m.orig_start_time, cs.start_time) o_st, coalesce(m.orig_end_time, cs.end_time) o_et,
         coalesce(m.orig_period_from, cs.period_from) o_pf, coalesce(m.orig_period_to, cs.period_to) o_pt, coalesce(m.orig_room, cs.room) o_room,
         s.no, s.date n_date, coalesce(s.start_time, cs.start_time) n_st, coalesce(s.end_time, cs.end_time) n_et,
         coalesce(s.period_from, cs.period_from) n_pf, coalesce(s.period_to, cs.period_to) n_pt, coalesce(s.room, cs.room) n_room,
         c.section_code, co.name course_name, se.teacher_id, up.layout
    into r
  from session_moves m join sessions s on s.id = m.session_id join classes c on c.id = m.class_id
  join semesters se on se.id = c.semester_id left join courses co on co.id = c.course_id
  left join class_schedules cs on cs.id = s.schedule_id
  left join user_prefs up on up.user_id = se.teacher_id
  where m.id = p_move;
  if not found or r.kind <> 'nghi' or r.orig_date is null then
    delete from class_posts where move_id = p_move;
    return;
  end if;

  v_who := case r.layout->>'xungHo' when 'thay' then 'Thầy' when 'co' then 'Cô' else null end;
  v_who := case when v_who is null then 'Giảng viên'
                else v_who || coalesce(' ' || nullif(btrim(r.layout->>'tenGoi'), ''), '') end;
  v_low := case when v_who = 'Giảng viên' then 'giảng viên' else lower(left(v_who, 1)) || substr(v_who, 2) end;

  v_body := '📢 Lớp ' || r.section_code || coalesce(' – ' || r.course_name, '') || E'\n'
         || v_who || ' báo nghỉ buổi ' || r.no || ': '
         || move_post_when(r.orig_date, r.o_st, r.o_et, r.o_pf, r.o_pt, r.o_room) || '.' || E'\n'
         || case when r.n_date is not null and r.n_date <> r.orig_date
                 then 'Lịch dạy bù: ' || move_post_when(r.n_date, r.n_st, r.n_et, r.n_pf, r.n_pt, r.n_room) || '.'
                 else 'Lịch dạy bù ' || v_low || ' sẽ báo sau.' end;

  if exists (select 1 from class_posts where move_id = p_move) then
    -- Nội dung đổi (vd vừa xếp lịch bù) thì đưa tin lên đầu bảng tin
    update class_posts set body = v_body, created_at = now() where move_id = p_move and body is distinct from v_body;
  else
    insert into class_posts (class_id, body, created_by, move_id) values (r.class_id, v_body, coalesce(r.created_by, r.teacher_id), p_move);
  end if;
end $$;
revoke execute on function sync_move_post(uuid) from public, anon, authenticated;

create or replace function session_moves_post() returns trigger
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
begin
  perform sync_move_post(new.id);
  return null;
end $$;
revoke execute on function session_moves_post() from public, anon, authenticated;
drop trigger if exists session_moves_post on session_moves;
create trigger session_moves_post after insert or update on session_moves for each row execute function session_moves_post();

-- Đổi ngày / giờ / phòng của buổi (xếp bù, bỏ lịch bù) → sửa tin của buổi đó.
create or replace function sessions_move_post() returns trigger
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare v_id uuid;
begin
  select id into v_id from session_moves where session_id = new.id and kind = 'nghi';
  if v_id is not null then perform sync_move_post(v_id); end if;
  return null;
end $$;
revoke execute on function sessions_move_post() from public, anon, authenticated;
drop trigger if exists sessions_move_post on sessions;
create trigger sessions_move_post after update of date, start_time, end_time, period_from, period_to, room on sessions
  for each row when (old.date is distinct from new.date or old.start_time is distinct from new.start_time
    or old.end_time is distinct from new.end_time or old.period_from is distinct from new.period_from
    or old.period_to is distinct from new.period_to or old.room is distinct from new.room)
  execute function sessions_move_post();

-- Phiên bản database
create or replace function app_schema_version() returns int
language sql stable set search_path = public, extensions, pg_temp as $$ select 57 $$;
revoke execute on function app_schema_version() from public, anon;
grant execute on function app_schema_version() to authenticated;

-- >>>>> 0058_zalo_bot.sql
-- 0058: Zalo Bot → Việc của tôi + tóm tắt 8 giờ sáng (29/12/2026, thầy Kiên: "check các deadline trong Zalo và cập nhật
-- vào sổ lớp để làm và quản lý").
--
-- Giảng viên chuyển tiếp (forward) / gửi ảnh chụp tin giao việc vào khung chat với Zalo Bot của bộ môn. Máy chủ
-- (POST /api/zalo/webhook) ghi tin vào mail_items (nguồn 'zalo') rồi dùng lại đúng luồng email (0019, 0020):
-- Gemini đọc → mail_store tạo việc + hạn chót trong Việc của tôi (hoặc để "chờ duyệt" nếu tắt "Tự tạo việc"),
-- chuông + Web Push; Gemini lỗi thì lịch 'so-lop-mail' tự đọc lại. Mỗi sáng 8:00 giờ VN lịch 'so-lop-zalo-digest'
-- gọi POST /api/zalo/digest: bot nhắn cho từng giảng viên đã liên kết danh sách việc quá hạn, hạn hôm nay, lịch
-- hôm nay, 7 ngày tới, việc bộ môn, tin chờ duyệt.
--
--   zalo_config   mã bí mật của webhook (sinh trong database, không ai đọc qua API trừ quản trị), tên bot, trạng thái.
--   zalo_links    1 giảng viên ↔ 1 tài khoản Zalo (from.id), liên kết bằng mã 6 số có hạn 15 phút (/lienket MÃ).
--
-- Không có khoá service_role: các hàm máy chủ gọi kiểm mã bí mật (zalo_config.secret hoặc push_config.secret).
-- Không có dữ liệu sinh viên. Chạy sau 0057 (cần 0019, 0020). app_schema_version() = 58. Chạy lại vẫn an toàn.

-- 1. Nguồn 'zalo' cho mail_items
do $$
declare c record;
begin
  for c in select conname from pg_constraint
           where conrelid = 'public.mail_items'::regclass and contype = 'c' and pg_get_constraintdef(oid) ilike '%source%'
  loop
    execute format('alter table mail_items drop constraint %I', c.conname);
  end loop;
end $$;
alter table mail_items add constraint mail_items_source_check check (source in ('gmail', 'outlook', 'manual', 'other', 'zalo'));

-- 2. Bảng
create table if not exists zalo_config (
  id boolean primary key default true check (id),
  secret text not null default encode(extensions.gen_random_bytes(32), 'hex'),
  bot_name text,
  webhook_url text,
  connected_at timestamptz,
  last_event_at timestamptz,
  events int not null default 0
);
alter table zalo_config enable row level security;          -- không có policy: không ai đọc qua API
revoke all on zalo_config from anon, authenticated;
insert into zalo_config (id) values (true) on conflict (id) do nothing;

create table if not exists zalo_links (
  user_id uuid primary key references profiles(id) on delete cascade,
  zalo_user_id text unique,
  chat_id text,
  display_name text,
  link_code text unique,
  code_expires_at timestamptz,
  linked_at timestamptz,
  digest boolean not null default true,
  last_digest_on date,
  last_message_at timestamptz,
  messages int not null default 0,
  created_at timestamptz not null default now()
);
alter table zalo_links enable row level security;
drop policy if exists zalo_links_own on zalo_links;
create policy zalo_links_own on zalo_links for select using (user_id = (select auth.uid()) and is_teacher());
revoke insert, update, delete on zalo_links from anon, authenticated;
grant select on zalo_links to authenticated;

create or replace function zalo_secret_ok(p_secret text) returns boolean
language sql stable security definer set search_path = public, extensions, pg_temp as $$
  select p_secret is not null and exists (select 1 from zalo_config where secret = p_secret)
$$;
revoke execute on function zalo_secret_ok(text) from public, anon, authenticated;

-- 3. Giảng viên: lấy mã liên kết / bỏ liên kết / bật-tắt tóm tắt sáng
create or replace function zalo_link_start() returns text
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare v text;
begin
  if not is_teacher() then raise exception 'Chỉ giảng viên dùng được'; end if;
  loop
    v := lpad(floor(random() * 1000000)::int::text, 6, '0');
    exit when not exists (select 1 from zalo_links where link_code = v);
  end loop;
  insert into zalo_links (user_id, link_code, code_expires_at) values (auth.uid(), v, now() + interval '15 minutes')
  on conflict (user_id) do update set link_code = excluded.link_code, code_expires_at = excluded.code_expires_at;
  return v;
end $$;

create or replace function zalo_unlink() returns void
language sql security definer set search_path = public, extensions, pg_temp as $$
  delete from zalo_links where user_id = auth.uid()
$$;

create or replace function zalo_set_digest(p_on boolean) returns void
language sql security definer set search_path = public, extensions, pg_temp as $$
  update zalo_links set digest = coalesce(p_on, true) where user_id = auth.uid()
$$;

-- Tên bot để giảng viên tìm trên Zalo (đã kết nối chưa)
create or replace function zalo_bot_info() returns table (bot_name text, connected boolean)
language sql stable security definer set search_path = public, extensions, pg_temp as $$
  select c.bot_name, c.connected_at is not null from zalo_config c where is_teacher()
$$;

-- 4. Máy chủ (webhook): kiểm mã bí mật
create or replace function zalo_hit(p_secret text) returns boolean
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
begin
  if not zalo_secret_ok(p_secret) then return false; end if;
  update zalo_config set last_event_at = now(), events = events + 1;
  return true;
end $$;

-- Liên kết bằng mã: trả họ tên giảng viên. Tài khoản Zalo đang liên kết với người khác thì chuyển sang người mới.
create or replace function zalo_link(p_secret text, p_code text, p_zalo_user text, p_chat text, p_name text)
returns text
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare v_user uuid; v_name text;
begin
  if not zalo_secret_ok(p_secret) then raise exception 'Sai mã'; end if;
  if nullif(trim(p_zalo_user), '') is null then raise exception 'Thiếu tài khoản Zalo'; end if;
  select l.user_id into v_user from zalo_links l join profiles p on p.id = l.user_id
  where l.link_code = trim(p_code) and l.code_expires_at > now() and p.role in ('admin', 'lecturer');
  if v_user is null then raise exception 'Mã liên kết không đúng hoặc đã hết hạn'; end if;
  update zalo_links set zalo_user_id = null, chat_id = null where zalo_user_id = p_zalo_user and user_id <> v_user;
  update zalo_links set zalo_user_id = left(p_zalo_user, 100), chat_id = left(coalesce(nullif(p_chat, ''), p_zalo_user), 100),
                        display_name = left(p_name, 200), linked_at = now(), link_code = null, code_expires_at = null
  where user_id = v_user;
  select coalesce(nullif(trim(full_name), ''), 'giảng viên') into v_name from profiles where id = v_user;
  return v_name;
end $$;

-- Nhận 1 tin từ Zalo: chưa liên kết → {linked: false}. Đã liên kết → ghi mail_items nguồn 'zalo' (trùng message_id thì bỏ),
-- bảo đảm có mail_inboxes (để mail_store / lịch đọc lại dùng chung luật "Tự tạo việc").
create or replace function zalo_ingest(p_secret text, p_zalo_user text, p_chat text, p_message_id text, p_text text,
                                       p_sender text default null, p_date timestamptz default null)
returns jsonb
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare v_link zalo_links; v_mail uuid; v_auto boolean; v_subject text;
begin
  if not zalo_secret_ok(p_secret) then raise exception 'Sai mã'; end if;
  select l.* into v_link from zalo_links l join profiles p on p.id = l.user_id
  where l.zalo_user_id = p_zalo_user and p.role in ('admin', 'lecturer');
  if v_link.user_id is null then return jsonb_build_object('linked', false); end if;
  if nullif(trim(p_message_id), '') is null then raise exception 'Thiếu mã tin nhắn'; end if;

  insert into mail_inboxes (user_id) values (v_link.user_id) on conflict (user_id) do nothing;
  select auto_create into v_auto from mail_inboxes where user_id = v_link.user_id;
  v_subject := left(coalesce(nullif(trim(split_part(coalesce(p_text, ''), E'\n', 1)), ''), 'Tin nhắn Zalo'), 120);

  insert into mail_items (user_id, message_id, source, sender, subject, received_at, body)
  values (v_link.user_id, left('zalo:' || p_message_id, 300), 'zalo', left(coalesce(nullif(trim(p_sender), ''), 'Zalo'), 300),
          'Zalo: ' || v_subject, coalesce(p_date, now()), left(coalesce(p_text, ''), 20000))
  on conflict (user_id, message_id) do nothing
  returning id into v_mail;

  update zalo_links set last_message_at = now(), messages = messages + 1,
                        chat_id = coalesce(nullif(left(p_chat, 100), ''), chat_id)
  where user_id = v_link.user_id;
  return jsonb_build_object('linked', true, 'mail_id', v_mail, 'duplicate', v_mail is null, 'auto', coalesce(v_auto, true));
end $$;

-- Lưu kết quả AI đọc tin Zalo: dùng mail_store bằng mã nhận email của chính chủ.
create or replace function zalo_store(p_secret text, p_mail uuid, p_summary text, p_items jsonb, p_error text default null)
returns int
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare v_token text;
begin
  if not zalo_secret_ok(p_secret) then raise exception 'Sai mã'; end if;
  select b.token into v_token from mail_items m join mail_inboxes b on b.user_id = m.user_id
  where m.id = p_mail and m.source = 'zalo';
  if v_token is null then raise exception 'Không tìm thấy tin'; end if;
  return mail_store(p_mail, p_summary, p_items, p_error, null, v_token);
end $$;

-- Bật / tắt tóm tắt sáng bằng lệnh trên Zalo (/tat, /bat)
create or replace function zalo_set_digest_by_zalo(p_secret text, p_zalo_user text, p_on boolean) returns boolean
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
begin
  if not zalo_secret_ok(p_secret) then raise exception 'Sai mã'; end if;
  update zalo_links set digest = coalesce(p_on, true) where zalo_user_id = p_zalo_user;
  return found;
end $$;

-- 5. Tóm tắt việc. p_zalo_user null (lịch 8:00, mã push_config hoặc zalo_config): mọi giảng viên bật tóm tắt, chưa
-- gửi hôm nay → đánh dấu đã gửi. p_zalo_user có (lệnh /viec): chỉ người đó, không đánh dấu.
create or replace function zalo_digest(p_secret text, p_zalo_user text default null)
returns table (chat_id text, full_name text, overdue jsonb, today jsonb, events jsonb, upcoming jsonb, dept jsonb, pending int)
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
#variable_conflict use_column
declare
  v_today date := (now() at time zone 'Asia/Ho_Chi_Minh')::date;
  v_start timestamptz := (v_today::timestamp at time zone 'Asia/Ho_Chi_Minh');
  v_end timestamptz := ((v_today + 1)::timestamp at time zone 'Asia/Ho_Chi_Minh');
  v_week timestamptz := ((v_today + 8)::timestamp at time zone 'Asia/Ho_Chi_Minh');
begin
  if not (zalo_secret_ok(p_secret) or (p_zalo_user is null and cron_secret_ok(p_secret))) then raise exception 'Sai mã'; end if;
  return query
  with who as (
    select l.user_id, l.chat_id, p.full_name from zalo_links l join profiles p on p.id = l.user_id
    where l.chat_id is not null and l.zalo_user_id is not null and p.role in ('admin', 'lecturer')
      and case when p_zalo_user is null then l.digest and (l.last_digest_on is null or l.last_digest_on < v_today)
               else l.zalo_user_id = p_zalo_user end
  ), mark as (
    update zalo_links l set last_digest_on = v_today from who
    where p_zalo_user is null and l.user_id = who.user_id
    returning l.user_id
  )
  select w.chat_id, w.full_name,
    coalesce((select jsonb_agg(jsonb_build_object('title', x.title, 'at', x.starts_at, 'priority', x.priority) order by x.starts_at)
              from (select * from my_items i where i.user_id = w.user_id and i.kind = 'task' and i.done_at is null
                    and i.starts_at < v_start and i.starts_at >= v_start - interval '60 days' order by i.starts_at limit 10) x), '[]'),
    coalesce((select jsonb_agg(jsonb_build_object('title', x.title, 'at', x.starts_at, 'priority', x.priority) order by x.starts_at)
              from (select * from my_items i where i.user_id = w.user_id and i.kind = 'task' and i.done_at is null
                    and i.starts_at >= v_start and i.starts_at < v_end order by i.starts_at limit 10) x), '[]'),
    coalesce((select jsonb_agg(jsonb_build_object('title', x.title, 'at', x.starts_at, 'all_day', x.all_day, 'location', x.location) order by x.starts_at)
              from (select * from my_items i where i.user_id = w.user_id and i.kind = 'event'
                    and i.starts_at >= v_start and i.starts_at < v_end order by i.starts_at limit 10) x), '[]'),
    coalesce((select jsonb_agg(jsonb_build_object('title', x.title, 'at', x.starts_at, 'priority', x.priority) order by x.starts_at)
              from (select * from my_items i where i.user_id = w.user_id and i.kind = 'task' and i.done_at is null
                    and i.starts_at >= v_end and i.starts_at < v_week order by i.starts_at limit 10) x), '[]'),
    coalesce((select jsonb_agg(jsonb_build_object('title', x.title, 'at', x.due_at, 'priority', x.priority) order by x.due_at)
              from (select t.* from dept_tasks t join dept_task_assignees a on a.task_id = t.id
                    where a.user_id = w.user_id and t.status <> 'done' and t.due_at is not null and t.due_at < v_week
                      and t.due_at >= v_start - interval '60 days' order by t.due_at limit 10) x), '[]'),
    (select count(*)::int from mail_items m where m.user_id = w.user_id and m.status = 'pending')
  from who w
  where p_zalo_user is not null or exists (select 1 from mark where mark.user_id = w.user_id);
end $$;

-- 6. Quản trị: xem mã bí mật (để máy chủ cài webhook), ghi nhận đã kết nối, số người đã liên kết
create or replace function zalo_admin_status()
returns table (secret text, bot_name text, webhook_url text, connected_at timestamptz, last_event_at timestamptz, events int, linked int)
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
begin
  if not is_admin() then raise exception 'Chỉ quản trị'; end if;
  return query select c.secret, c.bot_name, c.webhook_url, c.connected_at, c.last_event_at, c.events,
    (select count(*)::int from zalo_links where zalo_user_id is not null) from zalo_config c;
end $$;

create or replace function zalo_admin_connected(p_bot_name text, p_url text) returns void
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
begin
  if not is_admin() then raise exception 'Chỉ quản trị'; end if;
  update zalo_config set bot_name = left(p_bot_name, 200), webhook_url = left(p_url, 500), connected_at = now();
end $$;

-- Tạo mã bí mật mới (lộ mã): webhook cũ bị từ chối tới khi bấm "Kết nối" lại.
create or replace function zalo_admin_new_secret() returns void
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
begin
  if not is_admin() then raise exception 'Chỉ quản trị'; end if;
  update zalo_config set secret = encode(extensions.gen_random_bytes(32), 'hex'), connected_at = null;
end $$;

-- 7. mail_store như 0020, chỉ đổi chữ của chuông: tin nguồn 'zalo' ghi "Từ Zalo" / "Zalo cần duyệt"
create or replace function mail_store(p_mail uuid, p_summary text, p_items jsonb, p_error text default null,
                                      p_auto boolean default null, p_token text default null)
returns int
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare v_m mail_items; v_auto boolean; n int := 0; v_zalo boolean;
begin
  select * into v_m from mail_items where id = p_mail;
  if v_m.id is null then raise exception 'Không tìm thấy email'; end if;
  if not coalesce(v_m.user_id = auth.uid() and is_teacher(), false)
     and not exists (select 1 from mail_inboxes b where b.user_id = v_m.user_id and b.token = p_token) then
    raise exception 'Không có quyền';
  end if;
  v_zalo := v_m.source = 'zalo';
  if p_error is not null then
    update mail_items set status = 'error', error = left(p_error, 500), attempts = attempts + 1,
                          next_try_at = case when attempts + 1 >= 8 then null
                                             else now() + make_interval(mins => least(5 * (2 ^ attempts)::int, 360)) end
    where id = p_mail;
    return 0;
  end if;
  if jsonb_typeof(coalesce(p_items, '[]'::jsonb)) <> 'array' then raise exception 'Dữ liệu không hợp lệ'; end if;
  v_auto := coalesce(p_auto, (select b.auto_create from mail_inboxes b where b.user_id = v_m.user_id), true);

  if v_auto or jsonb_array_length(coalesce(p_items, '[]'::jsonb)) = 0 then
    insert into my_items (user_id, kind, title, notes, starts_at, ends_at, all_day, location, priority, source, mail_id)
    select v_m.user_id, i.kind, left(trim(i.title), 300), left(nullif(trim(i.notes), ''), 4000), i.starts_at,
           case when i.ends_at >= i.starts_at then i.ends_at end, coalesce(i.all_day, false),
           left(nullif(trim(i.location), ''), 300),
           case when i.priority in ('high', 'urgent') then i.priority else 'normal' end,
           case when i.source = 'ics' then 'ics' else 'mail' end, v_m.id
    from jsonb_to_recordset(coalesce(p_items, '[]'::jsonb)) as i(kind text, title text, notes text, starts_at timestamptz,
         ends_at timestamptz, all_day boolean, location text, priority text, source text)
    where i.kind in ('task', 'event') and length(trim(coalesce(i.title, ''))) > 0
      and (i.kind = 'task' or i.starts_at is not null)
    limit 20;
    get diagnostics n = row_count;
    update mail_items set status = 'done', summary = left(p_summary, 1000), suggestions = '[]', body = null,
                          error = null, created_count = n, next_try_at = null
    where id = p_mail;
    if n > 0 and v_m.user_id is distinct from auth.uid() then
      insert into notifications (user_id, kind, title, body, link, ref_id)
      values (v_m.user_id, 'task',
              left(case when v_zalo then 'Từ Zalo: ' || regexp_replace(coalesce(v_m.subject, ''), '^Zalo: ', '')
                        else 'Từ email: ' || coalesce(v_m.subject, '') end, 300),
              n || ' việc / lịch mới đã thêm vào Việc của tôi', '/viec', 'mail:' || v_m.id)
      on conflict (user_id, kind, ref_id) where ref_id is not null do nothing;
    end if;
  else
    update mail_items set status = 'pending', summary = left(p_summary, 1000), suggestions = p_items, body = null, error = null,
                          next_try_at = null
    where id = p_mail;
    insert into notifications (user_id, kind, title, body, link, ref_id)
    select v_m.user_id, 'task',
           left(case when v_zalo then 'Zalo cần duyệt: ' || regexp_replace(coalesce(v_m.subject, ''), '^Zalo: ', '')
                     else 'Email cần duyệt: ' || coalesce(v_m.subject, '') end, 300),
           jsonb_array_length(p_items) || ' việc / lịch AI đề xuất', '/viec', 'mail:' || v_m.id
    where v_m.user_id is distinct from auth.uid()
    on conflict (user_id, kind, ref_id) where ref_id is not null do nothing;
  end if;
  return n;
end $$;

revoke execute on function zalo_bot_info(), zalo_link_start(), zalo_unlink(), zalo_set_digest(boolean), zalo_hit(text),
  zalo_link(text, text, text, text, text), zalo_ingest(text, text, text, text, text, text, timestamptz),
  zalo_store(text, uuid, text, jsonb, text), zalo_set_digest_by_zalo(text, text, boolean), zalo_digest(text, text),
  zalo_admin_status(), zalo_admin_connected(text, text), zalo_admin_new_secret() from public, anon;
grant execute on function zalo_bot_info(), zalo_link_start(), zalo_unlink(), zalo_set_digest(boolean),
  zalo_admin_status(), zalo_admin_connected(text, text), zalo_admin_new_secret() to authenticated;
grant execute on function zalo_hit(text), zalo_link(text, text, text, text, text),
  zalo_ingest(text, text, text, text, text, text, timestamptz), zalo_store(text, uuid, text, jsonb, text),
  zalo_set_digest_by_zalo(text, text, boolean), zalo_digest(text, text) to anon, authenticated;

-- 8. Lịch 8:00 sáng giờ VN (01:00 UTC) mỗi ngày (cần pg_cron + pg_net như 0018; không có thì bỏ qua)
do $do$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron')
     and exists (select 1 from pg_available_extensions where name = 'pg_net') then
    begin
      create extension if not exists pg_cron;
      create extension if not exists pg_net;
      perform cron.unschedule(jobid) from cron.job where jobname = 'so-lop-zalo-digest';
      perform cron.schedule('so-lop-zalo-digest', '0 1 * * *', $job$
        select net.http_post(
          url := 'https://so-lop-two.vercel.app/api/zalo/digest',
          headers := jsonb_build_object('Content-Type', 'application/json',
                                        'x-push-secret', (select secret from public.push_config limit 1)),
          body := '{}'::jsonb,
          timeout_milliseconds := 120000)
      $job$);
    exception when others then
      raise notice 'Chưa bật được lịch tóm tắt Zalo (pg_cron / pg_net): %', sqlerrm;
    end;
  end if;
end $do$;

-- Phiên bản database
create or replace function app_schema_version() returns int
language sql stable set search_path = public, extensions, pg_temp as $$ select 58 $$;
revoke execute on function app_schema_version() from public, anon;
grant execute on function app_schema_version() to authenticated;
