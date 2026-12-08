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
