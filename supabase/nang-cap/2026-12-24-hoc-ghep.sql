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
