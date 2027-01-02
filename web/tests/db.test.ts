// Kiểm thử migration 0001–0003 trên PGlite (Postgres chạy trong Node), giả lập
// môi trường Supabase: schema auth, auth.uid(), vai trò anon/authenticated, pgcrypto.
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { computeGrade } from "@/lib/grading/compute";
import { withDefaults } from "@/lib/grading/config";

const MIG = join(__dirname, "..", "..", "supabase", "migrations");
const sql = (f: string) => readFileSync(join(MIG, f), "utf8");

const T1 = "00000000-0000-0000-0000-000000000001";
const T2 = "00000000-0000-0000-0000-000000000002"; // giảng viên khác
const S1 = "00000000-0000-0000-0000-000000000003"; // sinh viên có trong lớp
const X = "00000000-0000-0000-0000-000000000004"; // người lạ

let db: PGlite;

async function as<T = Record<string, unknown>>(uid: string | null, q: string, params: unknown[] = []) {
  return db.transaction(async (tx) => {
    if (uid) {
      await tx.exec(`set local role authenticated; select set_config('request.jwt.claim.sub', '${uid}', true);`);
    } else {
      await tx.exec(`set local role anon; select set_config('request.jwt.claim.sub', '', true);`);
    }
    return (await tx.query<T>(q, params)).rows;
  });
}

async function signUp(id: string, email: string) {
  await db.query(`insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, '{}')`, [id, email]);
}

beforeAll(async () => {
  db = new PGlite({ extensions: { pgcrypto } });
  await db.exec(`
    create schema extensions;
    create extension pgcrypto schema extensions;
    create role anon nologin; create role authenticated nologin;
    create schema auth;
    create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb, instance_id uuid, aud text, role text,
      encrypted_password text, email_confirmed_at timestamptz, raw_app_meta_data jsonb, created_at timestamptz, updated_at timestamptz,
      confirmation_token text, recovery_token text, email_change_token_new text, email_change text);
    create table auth.identities (id uuid primary key, user_id uuid references auth.users on delete cascade, provider_id text, provider text,
      identity_data jsonb, created_at timestamptz, updated_at timestamptz, last_sign_in_at timestamptz);
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    grant usage on schema auth, public, extensions to anon, authenticated;
    grant execute on function auth.uid() to anon, authenticated;
    -- Như project Supabase mới: KHÔNG tự cấp quyền bảng cho anon/authenticated (0005 cấp rõ)
    -- Supabase Storage (rút gọn): đủ để migration tạo bucket + chính sách
    create schema storage;
    create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint);
    create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text, owner uuid);
    alter table storage.objects enable row level security;
    grant usage on schema storage to authenticated; grant select, insert, update, delete on storage.objects to authenticated;
    set search_path = public, extensions;
    alter database template1 set search_path = public, extensions;
  `);
  await db.exec(`alter role anon set search_path = public, extensions; alter role authenticated set search_path = public, extensions;`);
  for (const f of ["0001_schema.sql", "0002_rls.sql", "0003_functions.sql", "0004_multitenant_storage.sql", "0005_grants.sql", "0006_lock_lecturer.sql", "0007_hierarchy_groups.sql", "0008_student_portal.sql", "0009_student_login.sql", "0010_department.sql", "0011_calendar_notifications.sql", "0012_dept_terms.sql", "0013_r2_files.sql", "0014_calendar_export.sql", "0015_dept_roles_programs.sql", "0016_grade_due_shared_schedule.sql", "0017_ai_dau_ky.sql", "0018_hoan_thien.sql", "0019_lich_mail_tu_dong.sql", "0020_email_tu_doc_lai.sql", "0021_hoi_dap.sql", "0022_an_toan_hieu_nang.sql", "0023_viec_bao_cao.sql", "0024_rls_nhanh_hon.sql", "0025_danh_muc_menu.sql"]) await db.exec(sql(f));
  await signUp(T1, "gv1@example.com");
});

describe("tạo hồ sơ khi đăng ký", () => {
  it("người đầu tiên là admin, email được admin mời là lecturer, còn lại là student", async () => {
    await signUp(X, "nguoila@example.com");
    await as(T1, `select admin_invite_lecturer('GV2@example.com')`);
    await expect(as(X, `select admin_invite_lecturer('x@example.com')`)).rejects.toThrow(/quản trị/);
    expect(await as(T1, `select * from admin_pending_invites()`)).toHaveLength(1);
    await signUp(T2, "GV2@example.com");
    const r = await db.query<{ id: string; role: string }>(`select id, role from profiles order by id`);
    expect(r.rows).toEqual([
      { id: T1, role: "admin" },
      { id: T2, role: "lecturer" },
      { id: X, role: "student" },
    ]);
    expect(await as(T1, `select * from admin_pending_invites()`)).toHaveLength(0);
    await expect(as(T1, `select admin_set_role($1, 'student')`, [T1])).rejects.toThrow(/chính mình/);
  });
});

describe("công thức điểm (LEGACY_LOGIC §3.4) qua hàm của giảng viên", () => {
  let C = "";
  beforeAll(async () => {
    const sem = (await as<{ id: string }>(T1, `select ensure_semester('2026-2027 HK1') id`))[0].id;
    C = (await as<{ id: string }>(T1, `select create_class($1, 'MAR421', 'IMC', 'mar42109', 'Chiều T6', 'ĐH Văn Hiến', 15::smallint) id`, [sem]))[0].id;
    await as(T1, `select * from import_roster($1, '[{"mssv":"sv0000001 ","ho_ten":"SV A","email":"sva@st.example.com"},{"mssv":"SV0000002","ho_ten":"SV B"},{"mssv":"","ho_ten":"x"}]')`, [C]);
    await as(T1, `select set_session_dates($1, array(select date '2026-09-18' + (g-1)*7 from generate_series(1,15) g))`, [C]);
    await as(T1, `select set_group(e.id, 'TT', '3'), set_group(e.id, 'CK', 'Nhóm 3') from enrollments e where class_id = $1`, [C]);
    await as(T1, `update class_groups set score = case kind when 'TT' then 7.8 else 8.6 end where class_id = $1`, [C]);
    await as(T1, `update enrollments set bonus_kk = 0.3 where class_id = $1`, [C]);
    await as(T1, `insert into attendance (session_id, enrollment_id, present)
      select s.id, e.id, not (st.student_code = 'SV0000001' and s.no = 2)
      from sessions s join enrollments e on e.class_id = s.class_id join students st on st.id = e.student_id
      where s.class_id = $1 and s.no <= 11`, [C]);
    await as(T1, `insert into requests (class_id, enrollment_id, type, for_date, points)
      select $1, e.id, v.t::request_type, v.d, v.p from enrollments e join students st on st.id = e.student_id,
      (values ('leave', date '2026-09-25', null::numeric), ('bonus', date '2026-11-16', 4), ('bonus', date '2026-10-09', 2)) v(t, d, p)
      where st.student_code = 'SV0000001'`, [C]);
  });

  it("SV0000001: TX 8,0 · GK 8,2 · CK 8,6 · Cải thiện chuyên cần", async () => {
    const r = await as<Record<string, string>>(T1, `select st.student_code, g.sessions_held, g.tx, g.gk, g.ck, g.attendance_status
      from v_grades g join students st on st.id = g.student_id where g.class_id = $1 order by 1`, [C]);
    expect(r).toHaveLength(2);
    expect(r[0]).toMatchObject({ student_code: "SV0000001", sessions_held: 11, tx: "8.00", gk: "8.2", ck: "8.6", attendance_status: "Cải thiện chuyên cần" });
  });

  it("%CK 95% với nhóm 6,6 → 6,3; %CK trống với nhóm 5,6 → 5,6", async () => {
    await as(T1, `update class_groups set score = 6.6 where class_id = $1 and kind = 'CK'`, [C]);
    await as(T1, `update enrollments e set ck_pct = 95 from students st where st.id = e.student_id and st.student_code = 'SV0000001' and e.class_id = $1`, [C]);
    let r = await as<{ ck: string }>(T1, `select g.ck from v_grades g join students st on st.id = g.student_id where g.class_id = $1 and st.student_code = 'SV0000001'`, [C]);
    expect(r[0].ck).toBe("6.3");
    await as(T1, `update class_groups set score = 5.6 where class_id = $1 and kind = 'CK'`, [C]);
    r = await as<{ ck: string }>(T1, `select g.ck from v_grades g join students st on st.id = g.student_id where g.class_id = $1 and st.student_code = 'SV0000002'`, [C]);
    expect(r[0].ck).toBe("5.6");
  });

  it("đơn trùng bị chặn ở database", async () => {
    await expect(as(T1, `insert into requests (class_id, enrollment_id, type, for_date, points)
      select $1, e.id, 'bonus', date '2026-11-16', 4 from enrollments e join students st on st.id = e.student_id
      where st.student_code = 'SV0000001'`, [C])).rejects.toThrow(/requests_no_dup/);
  });

  it("clone_class chép cấu hình, tạo đủ buổi, không chép sinh viên", async () => {
    const sem = (await as<{ id: string }>(T1, `select ensure_semester('2026-2027 HK2') id`))[0].id;
    const id = (await as<{ id: string }>(T1, `select clone_class($1, $2, 'MAR42110', 'Thứ 7') id`, [C, sem]))[0].id;
    const r = await as<{ s: number; e: number }>(T1, `select (select count(*)::int from sessions where class_id = $1) s, (select count(*)::int from enrollments where class_id = $1) e`, [id]);
    expect(r[0]).toEqual({ s: 15, e: 0 });
  });

  it("giảng viên khác và khách không thấy, không sửa được lớp này", async () => {
    expect(await as(T2, `select * from classes where id = $1`, [C])).toHaveLength(0);
    expect(await as(T2, `select * from v_grades where class_id = $1`, [C])).toHaveLength(0);
    expect(await as(T2, `select * from students`)).toHaveLength(0);
    await expect(as(T2, `select * from import_roster($1, '[{"mssv":"Z1","ho_ten":"Z"}]')`, [C])).rejects.toThrow(/quyền/);
    await expect(as(T2, `select clone_class($1, (select id from semesters limit 1), 'HACK', null)`, [C])).rejects.toThrow();
    await expect(as(null, `select * from classes`)).rejects.toThrow(/permission/); // khách: không có quyền bảng
    await expect(as(null, `select * from v_grades`)).rejects.toThrow(/permission/);
    await expect(as(null, `select ensure_semester('x')`)).rejects.toThrow(/permission/);
  });

  it("sinh viên: tự nhận MSSV theo email, chỉ xem điểm khi lớp bật show_grades, gửi đơn chờ duyệt", async () => {
    await signUp(S1, "sva@st.example.com");
    const p = await db.query<{ role: string; student_code: string }>(`select role, student_code from profiles where id = $1`, [S1]);
    expect(p.rows[0]).toEqual({ role: "student", student_code: "SV0000001" });

    expect(await as(S1, `select * from v_grades`)).toHaveLength(0);
    await as(T1, `update classes set portal = portal || '{"show_grades":true}' where id = $1`, [C]);
    const g = await as<{ gk: string }>(S1, `select gk from v_grades`);
    expect(g).toHaveLength(1);
    expect(await as(S1, `select * from enrollments`)).toHaveLength(1);
    expect(await as(S1, `select * from students`)).toHaveLength(1);
    // sessions_held đếm trên cả lớp, không chỉ điểm danh của chính SV
    expect((await as<{ sessions_held: number }>(S1, `select sessions_held from v_grades`))[0].sessions_held).toBe(11);

    await as(S1, `insert into requests (class_id, enrollment_id, type, for_date, status)
      select class_id, id, 'late', date '2026-10-02', 'pending' from enrollments`);
    await expect(as(S1, `insert into requests (class_id, enrollment_id, type, for_date, status)
      select class_id, id, 'late', date '2026-10-09', 'approved' from enrollments`)).rejects.toThrow(/row-level security/);
    await expect(as(S1, `update enrollments set bonus_kk = 5`)).resolves.toBeDefined();
    const kk = await db.query<{ bonus_kk: string }>(`select bonus_kk from enrollments e join students st on st.id = e.student_id where st.student_code = 'SV0000001'`);
    expect(kk.rows[0].bonus_kk).toBe("0.30"); // SV không tự sửa được điểm
  });

  it("QR: mã đúng thì điểm danh được, mã sai bị từ chối, chưa bật QR bị chặn", async () => {
    const tok = (await as<{ slot: number; sig: string }>(T1, `select * from qr_token($1, 12)`, [C]))[0];
    expect(tok.sig).toHaveLength(16);
    await expect(as(S1, `select qr_checkin($1, 12, $2, $3)`, [C, tok.slot, tok.sig])).rejects.toThrow(/chưa bật/);
    await as(T1, `update classes set portal = portal || '{"qr":true}' where id = $1`, [C]);
    await expect(as(S1, `select qr_checkin($1, 12, $2, 'sai-ma-1234567890')`, [C, tok.slot])).rejects.toThrow(/hết hạn/);
    const n = await as<{ qr_checkin: number }>(S1, `select qr_checkin($1, 12, $2, $3)`, [C, tok.slot, tok.sig]);
    expect(n[0].qr_checkin).toBe(1);
    await expect(as(S1, `select qr_sig($1, 12, 1)`, [C])).rejects.toThrow(/permission/);
  });

  it("% đóng góp: avg không tính tự chấm, cảnh báo lệch, áp % cho bạn không bị cảnh báo", async () => {
    const g = (await as<{ id: string }>(T1, `select id from class_groups where class_id = $1 and kind = 'CK'`, [C]))[0].id;
    const es = await as<{ id: string; code: string }>(T1, `select e.id, st.student_code code from enrollments e join students st on st.id = e.student_id where e.class_id = $1 order by 2`, [C]);
    const [a, b] = es.map((e) => e.id);
    await as(T1, `update class_groups set leader_id = $2 where id = $1`, [g, a]);
    await as(T1, `insert into peer_reviews (group_id, reviewer_id, ratings) values ($1, $2, $4), ($1, $3, $5)`,
      [g, a, b, JSON.stringify({ [a]: 100, [b]: 70 }), JSON.stringify({ [a]: 90, [b]: 100 })]);
    const s = await as<{ enrollment_id: string; avg_pct: number; warn: boolean }>(T1, `select enrollment_id, avg_pct, warn from peer_summary($1) order by enrollment_id = $2 desc`, [g, a]);
    expect(s[0]).toMatchObject({ enrollment_id: a, avg_pct: 90, warn: false }); // tự chấm 100, bạn chấm 90 → lệch 10 ≤ 15
    expect(s[1]).toMatchObject({ enrollment_id: b, avg_pct: 70, warn: true }); // tự chấm 100 vs 70
    const n = await as<{ apply_peer_pct: number }>(T1, `select apply_peer_pct($1)`, [g]);
    expect(n[0].apply_peer_pct).toBe(1);
    const pct = await as<{ ck_pct: string }>(T1, `select ck_pct from enrollments where id = $1`, [a]);
    expect(pct[0].ck_pct).toBe("90.00");
  });
});

describe("lớp mẫu", () => {
  it("tạo 24 sinh viên giả, có điểm GK/CK; gọi lại không tạo trùng", async () => {
    const id = (await as<{ id: string }>(T1, `select create_demo_class() id`))[0].id;
    const again = (await as<{ id: string }>(T1, `select create_demo_class() id`))[0].id;
    expect(again).toBe(id);
    const r = await as<{ n: number; gk: number; ck: number }>(T1, `select count(*)::int n, count(gk)::int gk, count(ck)::int ck from v_grades where class_id = $1`, [id]);
    expect(r[0]).toEqual({ n: 24, gk: 24, ck: 24 });
    expect(await as(T2, `select create_demo_class()`)).toHaveLength(1); // GV khác có lớp mẫu riêng
    await expect(as(X, `select create_demo_class()`)).rejects.toThrow(/Chỉ giảng viên/);
  });

  it("compute.ts cho ra đúng TX/GK/CK/chuyên cần như v_grades với từng SV lớp mẫu", async () => {
    const id = (await as<{ id: string }>(T1, `select create_demo_class() id`))[0].id;
    // thêm vài biến thể để phủ nhiều nhánh công thức
    await as(T1, `update enrollments set minus_pts = 2, ck_pct = 80 where id in (select id from enrollments where class_id = $1 order by id limit 2)`, [id]);
    await as(T1, `update enrollments set tt_pct = 90, ck_group_id = null where id in (select id from enrollments where class_id = $1 order by id desc limit 2)`, [id]);
    const rows = await as<Record<string, string | number | null>>(T1, `
      select g.*, c.grading, c.session_total, e.minus_pts, e.bonus_kk, e.tt_pct, e.ck_pct,
             gt.score tt_score_group, gc.score ck_score_group
      from v_grades g join enrollments e on e.id = g.enrollment_id join classes c on c.id = g.class_id
      left join class_groups gt on gt.id = e.tt_group_id left join class_groups gc on gc.id = e.ck_group_id
      where g.class_id = $1`, [id]);
    expect(rows).toHaveLength(24);
    const num = (v: unknown) => (v == null ? null : Number(v));
    const distinctStatus = new Set<string>();
    for (const r of rows) {
      const out = computeGrade(withDefaults(r.grading as never), {
        sessionTotal: Number(r.session_total),
        heldMarked: Number(r.sessions_held),
        present: Number(r.present_n),
        late: Number(r.late_n),
        early: Number(r.early_n),
        leave: Number(r.absent_ok),
        bonusPts: Number(r.bonus_pts),
        minusPts: Number(r.minus_pts),
        bonusKk: Number(r.bonus_kk),
        bt: num(r.bt),
        ttGroupScore: num(r.tt_score_group),
        ttPct: num(r.tt_pct),
        ckGroupScore: num(r.ck_score_group),
        ckPct: num(r.ck_pct),
      });
      expect([out.tx, out.gk, out.ck, out.status]).toEqual([num(r.tx), num(r.gk), num(r.ck), r.attendance_status]);
      distinctStatus.add(String(r.attendance_status));
    }
    expect(distinctStatus.size).toBeGreaterThan(1);
  });
});

describe("0004: lịch học, bài tập trễ hạn, form, thống kê admin", () => {
  let C = "";
  beforeAll(async () => {
    C = (await as<{ id: string }>(T1, `select create_demo_class() id`))[0].id;
  });

  it("apply_class_schedule xếp ngày theo thứ + phòng; lecturer_agenda trả về ca dạy và hạn chót", async () => {
    await as(T1, `update classes set start_date = '2027-02-22', end_date = null where id = $1`, [C]);
    await as(T1, `insert into class_schedules (class_id, weekday, start_time, end_time, room) values ($1, 1, '07:00', '09:30', 'A.301'), ($1, 4, '13:00', '15:30', 'B.205')`, [C]);
    expect((await as<{ n: number }>(T1, `select apply_class_schedule($1) n`, [C]))[0].n).toBe(15);
    const s = await as<{ no: number; date: string; room: string }>(T1, `select no, to_char(date, 'YYYY-MM-DD') date, room from sessions where class_id = $1 and no in (1, 2, 15) order by no`, [C]);
    expect(s).toEqual([
      { no: 1, date: "2027-02-22", room: "A.301" },
      { no: 2, date: "2027-02-25", room: "B.205" },
      { no: 15, date: "2027-04-12", room: "A.301" },
    ]);
    await as(T1, `insert into assignments (class_id, no, title, due_at, published) values ($1, 9, 'Hạn thử', '2027-02-24 23:59+07', true)`, [C]);
    const ag = await as<{ kind: string }>(T1, `select kind from lecturer_agenda('2027-02-22', '2027-02-28')`);
    expect(ag.map((x) => x.kind).sort()).toEqual(["deadline", "session", "session"]);
    expect(await as(T2, `select * from lecturer_agenda('2027-02-22', '2027-02-28')`)).toHaveLength(0); // GV khác không thấy
  });

  it("điểm trễ hạn: trễ 26 giờ = 2 ngày × 0,5 → 9 thành 8; có trần trừ tối đa", async () => {
    const r = await db.query<{ a: string; b: string; c: string; d: number }>(`select
      effective_score(9, '2027-01-02 02:00+00', '2027-01-01 00:00+00', 0.5, null) a,
      effective_score(9, '2027-01-02 02:00+00', '2027-01-01 00:00+00', 0.5, 0.5) b,
      effective_score(9, '2026-12-31 00:00+00', '2027-01-01 00:00+00', 0.5, null) c,
      late_days('2027-01-01 00:01+00', '2027-01-01 00:00+00') d`);
    expect(r.rows[0]).toEqual({ a: "8.0", b: "8.5", c: "9.0", d: 1 });
  });

  it("SV gửi form; SV không thấy bài chưa công bố; bài offline không nộp được", async () => {
    const SV = "00000000-0000-0000-0000-000000000005";
    await as(T1, `update students set school_email = 'demo1@st.example.com' where student_code = 'DEMO0001'`);
    await signUp(SV, "demo1@st.example.com");
    const ids = await as<{ f: string; h: string; o: string }>(T1, `
      with f as (insert into assignments (class_id, no, title, mode, is_graded, published, form_schema)
                 values ($1, 10, 'Khảo sát', 'form', false, true, '[{"id":"q1","type":"text","label":"?"}]') returning id),
           h as (insert into assignments (class_id, no, title, published) values ($1, 11, 'Chưa công bố', false) returning id),
           o as (insert into assignments (class_id, no, title, mode, published) values ($1, 12, 'Thuyết trình', 'offline', true) returning id)
      select f.id f, h.id h, o.id o from f, h, o`, [C]);
    const { f, h, o } = ids[0];
    const seen = await as<{ id: string }>(SV, `select id from assignments`);
    expect(seen.map((x) => x.id)).not.toContain(h);
    const r = await as<{ timeliness: string }>(SV, `select * from submit_assignment($1, null, '{"q1":"Marketing"}')`, [f]);
    expect(r[0].timeliness).toBe("Đúng hạn");
    await expect(as(SV, `select * from submit_assignment($1, null, '{}')`, [h])).rejects.toThrow(/Không tìm thấy/);
    await expect(as(SV, `select * from submit_assignment($1, null, '{}')`, [o])).rejects.toThrow(/trực tuyến/);
    await expect(as(SV, `select * from submit_assignment($1, '[{"path":"x","size":1}]', null)`, [f])).rejects.toThrow(/câu trả lời/); // form cần câu trả lời
    const v = await as<{ n: number }>(SV, `select count(*)::int n from v_submissions`);
    expect(v[0].n).toBe(1);
  });

  it("admin_lecturers chỉ trả số đếm; GV thường không gọi được", async () => {
    const st = await as<{ role: string; classes: number }>(T1, `select role, classes from admin_lecturers() order by created_at`);
    expect(st.length).toBe(2);
    await expect(as(T2, `select * from admin_lecturers()`)).rejects.toThrow(/quản trị/);
  });
});

describe("0006: khoá giảng viên", () => {
  it("GV bị khoá không đọc được lớp cũ, vẫn hiện trong danh sách admin; mở khoá thì dùng lại được", async () => {
    const sem = (await as<{ id: string }>(T2, `select ensure_semester('GV2 HK1') id`))[0].id;
    await as(T2, `select create_class($1, 'X1', 'Học phần GV2', 'X101', null, null, 10::smallint)`, [sem]);
    const mine = (await as(T2, `select id from classes`)).length;
    expect(mine).toBeGreaterThan(0);
    await as(T1, `select admin_set_role($1, 'student')`, [T2]);
    expect(await as(T2, `select id from classes`)).toHaveLength(0);
    expect(await as(T2, `select id from semesters`)).toHaveLength(0);
    expect(await as(T2, `select * from lecturer_agenda('2020-01-01', '2030-01-01')`)).toHaveLength(0);
    await expect(as(T2, `select ensure_semester('GV2 HK2')`)).rejects.toThrow(/giảng viên/);
    const list = await as<{ user_id: string; role: string; classes: number }>(T1, `select user_id, role, classes from admin_lecturers()`);
    expect(list.find((x) => x.user_id === T2)).toMatchObject({ role: "student", classes: mine });
    expect(list.some((x) => x.user_id === X)).toBe(false); // SV thường không lẫn vào
    await as(T1, `select admin_set_role($1, 'lecturer')`, [T2]);
    expect(await as(T2, `select id from classes`)).toHaveLength(mine);
  });
});

describe("0007: trường học, chia nhóm tự động", () => {
  let C = "";
  beforeAll(async () => {
    const sem = (await as<{ id: string }>(T1, `select ensure_semester('2026-2027 HK2') id`))[0].id;
    C = (await as<{ id: string }>(T1, `select create_class($1, 'MKT101', 'Quản trị quan hệ khách hàng', 'DH24MK01', null, ' Trường Đại học Hùng Vương TP.HCM ', 15::smallint) id`, [sem]))[0].id;
    const rows = Array.from({ length: 10 }, (_, i) => ({ mssv: `NG${String(i + 1).padStart(4, "0")}`, ho_ten: `SV ${i + 1}` }));
    await as(T1, `select * from import_roster($1, $2)`, [C, JSON.stringify(rows)]);
  });

  it("tạo lớp có tên trường → tự có bản ghi schools; đổi tên trường cập nhật lớp; GV khác không thấy", async () => {
    const c = await as<{ school: string; name: string }>(T1, `select c.school, s.name from classes c join schools s on s.id = c.school_id where c.id = $1`, [C]);
    expect(c[0]).toEqual({ school: "Trường Đại học Hùng Vương TP.HCM", name: "Trường Đại học Hùng Vương TP.HCM" });
    await as(T1, `update schools set name = 'ĐH Hùng Vương TP.HCM' where name = 'Trường Đại học Hùng Vương TP.HCM'`);
    expect((await as<{ school: string }>(T1, `select school from classes where id = $1`, [C]))[0].school).toBe("ĐH Hùng Vương TP.HCM");
    expect(await as(T2, `select * from schools where name like '%Hùng Vương%'`)).toHaveLength(0);
    const other = (await as<{ id: string }>(T2, `select ensure_semester('GV2 HK9') id`))[0].id;
    const sid = (await as<{ id: string }>(T1, `select id from schools limit 1`))[0].id;
    await expect(as(T2, `insert into classes (semester_id, course_id, section_code, school_id)
      select $1, (select id from courses limit 1), 'X', $2`, [other, sid])).rejects.toThrow();
  });

  it("năm học → học kỳ: chuẩn hoá tên, học kỳ cũ được tách năm học, GV khác không thấy", async () => {
    const y = (await as<{ id: string }>(T1, `select ensure_academic_year(' 2027 - 2028 ') id`))[0].id;
    const t = (await as<{ id: string }>(T1, `select ensure_term($1, 'hk 1') id`, [y]))[0].id;
    expect((await as(T1, `select code, term from semesters where id = $1`, [t]))[0]).toEqual({ code: "2027-2028 HK1", term: "HK1" });
    expect((await as<{ id: string }>(T1, `select ensure_term($1, 'HK1') id`, [y]))[0].id).toBe(t); // không tạo trùng
    await expect(as(T1, `select ensure_academic_year('2027-2029')`)).rejects.toThrow(/dạng 2026-2027/);
    await expect(as(T2, `select ensure_term($1, 'HK2')`, [y])).rejects.toThrow(/năm học/);
    expect(await as(T2, `select * from academic_years where id = $1`, [y])).toHaveLength(0);
  });

  it("auto_group chia đều 10 SV vào 3 nhóm (4/3/3 liền khối theo MSSV), chỉ xếp bạn chưa có nhóm", async () => {
    expect((await as<{ n: number }>(T1, `select auto_group($1, 'CK', 3) n`, [C]))[0].n).toBe(10);
    const sizes = await as<{ name: string; n: number; first: string }>(T1, `select g.name, count(*)::int n, min(s.student_code) first
      from enrollments e join class_groups g on g.id = e.ck_group_id join students s on s.id = e.student_id
      where e.class_id = $1 group by g.name order by g.name`, [C]);
    expect(sizes).toEqual([
      { name: "Nhóm 1", n: 4, first: "NG0001" },
      { name: "Nhóm 2", n: 3, first: "NG0005" },
      { name: "Nhóm 3", n: 3, first: "NG0008" },
    ]);
    await as(T1, `update enrollments e set ck_group_id = null from students s where s.id = e.student_id and s.student_code in ('NG0001', 'NG0002')`);
    expect((await as<{ n: number }>(T1, `select auto_group($1, 'CK', 3, true, true) n`, [C]))[0].n).toBe(2);
    const after = await as<{ n: number }>(T1, `select count(*)::int n from enrollments e where e.class_id = $1 and ck_group_id is not null group by ck_group_id order by 1`, [C]);
    expect(after.map((x) => x.n)).toEqual([3, 3, 4]);
    await expect(as(T2, `select auto_group($1, 'TT', 2)`, [C])).rejects.toThrow(/quyền/);
    await expect(as(T1, `select auto_group($1, 'TT', 0)`, [C])).rejects.toThrow(/Số nhóm/);
  });
});

describe("0008: Cổng sinh viên, xác nhận điểm", () => {
  const S2 = "00000000-0000-0000-0000-000000000008";
  let C = "";
  beforeAll(async () => {
    const sem = (await as<{ id: string }>(T1, `select ensure_semester('2026-2027 HK3') id`))[0].id;
    C = (await as<{ id: string }>(T1, `select create_class($1, 'PRT101', 'Cổng thử', 'CONG01', null, null, 10::smallint) id`, [sem]))[0].id;
    // SV đăng ký TRƯỚC khi có tên trong danh sách
    await signUp(S2, "svmuon@st.example.com");
    await as(T1, `select * from import_roster($1, $2)`, [C, JSON.stringify([
      { mssv: "PT0001", ho_ten: "Bạn Muộn", email: "svmuon@st.example.com" },
      { mssv: "PT0002", ho_ten: "Bạn Cùng Nhóm" },
      { mssv: "PT0003", ho_ten: "Bạn Khác Nhóm" },
    ])]);
  });

  it("đăng ký trước, có tên sau: link_my_student gắn MSSV; my_classes trả lớp", async () => {
    expect(await as(S2, `select * from my_classes()`)).toHaveLength(0);
    expect((await as<{ c: string }>(S2, `select link_my_student() c`))[0].c).toBe("PT0001");
    const cls = await as<{ section_code: string; course_name: string }>(S2, `select section_code, course_name from my_classes()`);
    expect(cls).toEqual([{ section_code: "CONG01", course_name: "Cổng thử" }]);
    expect((await as<{ c: string | null }>(T1, `select link_my_student() c`))[0].c).toBeNull();
  });

  it("my_group_members chỉ trả nhóm của mình", async () => {
    await as(T1, `select set_group(e.id, 'CK', 'Nhóm 1') from enrollments e join students s on s.id = e.student_id
      where e.class_id = $1 and s.student_code in ('PT0001', 'PT0002')`, [C]);
    await as(T1, `select set_group(e.id, 'CK', 'Nhóm 2') from enrollments e join students s on s.id = e.student_id
      where e.class_id = $1 and s.student_code = 'PT0003'`, [C]);
    const m = await as<{ student_code: string; is_me: boolean }>(S2, `select student_code, is_me from my_group_members($1, 'CK')`, [C]);
    expect(m).toEqual([{ student_code: "PT0001", is_me: true }, { student_code: "PT0002", is_me: false }]);
    expect(await as(S2, `select * from my_group_members($1, 'TT')`, [C])).toHaveLength(0);
    expect(await as(X, `select * from my_group_members($1, 'CK')`, [C])).toHaveLength(0);
  });

  it("xác nhận / khiếu nại điểm theo cờ Cổng; GV trả lời qua bảng", async () => {
    await expect(as(S2, `select confirm_my_grades($1, 'confirmed')`, [C])).rejects.toThrow(/chưa mở/);
    await as(T1, `update classes set portal = portal || '{"confirm":true,"show_grades":true}' where id = $1`, [C]);
    await expect(as(S2, `select confirm_my_grades($1, 'disputed', '  ')`, [C])).rejects.toThrow(/lý do/);
    await expect(as(X, `select confirm_my_grades($1, 'confirmed')`, [C])).rejects.toThrow(/danh sách/);
    await as(S2, `select confirm_my_grades($1, 'disputed', 'Điểm CK chưa có')`, [C]);
    await as(S2, `select confirm_my_grades($1, 'confirmed')`, [C]);
    const r = await as<{ status: string; submit_count: number }>(S2, `select status, submit_count from grade_confirmations`);
    expect(r).toEqual([{ status: "confirmed", submit_count: 2 }]);
    await expect(as(S2, `update grade_confirmations set status = 'updated'`)).resolves.toEqual([]);
    const t = await as(T1, `update grade_confirmations g set teacher_reply = 'OK', status = 'updated', replied_at = now()
      from enrollments e where e.id = g.enrollment_id and e.class_id = $1 returning g.status`, [C]);
    expect(t).toHaveLength(1);
    expect(await as(T2, `select * from grade_confirmations g join enrollments e on e.id = g.enrollment_id where e.class_id = $1`, [C])).toHaveLength(0);
  });
});

describe("0009: sinh viên đăng nhập bằng MSSV, không email", () => {
  let C = "";
  beforeAll(async () => {
    const sem = (await as<{ id: string }>(T1, `select ensure_semester('2026-2027 HK4') id`))[0].id;
    C = (await as<{ id: string }>(T1, `select create_class($1, 'MS101', 'Đăng nhập MSSV', 'MSSV01', null, null, 10::smallint) id`, [sem]))[0].id;
    await as(T1, `select * from import_roster($1, $2)`, [C, JSON.stringify([{ mssv: "MS0001", ho_ten: "Nguyễn Thị  Ánh" }])]);
  });

  it("kích hoạt bằng MSSV + họ tên (không phân biệt hoa thường, khoảng trắng), không trùng", async () => {
    await expect(as(null, `select activate_student('MS0001', 'Nguyen Thi Anh', 'abcdef')`)).rejects.toThrow(/không khớp/);
    await expect(as(null, `select activate_student('MS0001', 'Nguyễn Thị Ánh', '123')`)).rejects.toThrow(/6 ký tự/);
    await expect(as(null, `select activate_student('XX9999', 'Ai', 'abcdef')`)).rejects.toThrow(/không khớp/);
    const r = await as<{ e: string }>(null, `select activate_student(' ms0001 ', ' NGUYỄN THỊ ÁNH ', 'abcdef') e`);
    expect(r[0].e).toBe("ms0001@sv.solop.invalid");
    const p = await db.query<{ role: string; student_code: string }>(`select p.role, p.student_code from profiles p join auth.users u on u.id = p.id where u.email = $1`, [r[0].e]);
    expect(p.rows).toEqual([{ role: "student", student_code: "MS0001" }]);
    const pw = await db.query<{ ok: boolean }>(`select encrypted_password = extensions.crypt('abcdef', encrypted_password) ok from auth.users where email = $1`, [r[0].e]);
    expect(pw.rows[0].ok).toBe(true);
    await expect(as(null, `select activate_student('MS0001', 'Nguyễn Thị Ánh', 'khac123')`)).rejects.toThrow(/đã kích hoạt/);
  });

  it("GV xem ai đã kích hoạt, đặt lại; GV khác / SV không làm được", async () => {
    const acc = await as<{ activated: boolean }>(T1, `select activated from class_portal_accounts($1)`, [C]);
    expect(acc).toEqual([{ activated: true }]);
    const e = (await as<{ id: string }>(T1, `select id from enrollments where class_id = $1`, [C]))[0].id;
    await expect(as(T2, `select reset_student_login($1)`, [e])).rejects.toThrow(/quyền/);
    await expect(as(null, `select class_portal_accounts($1)`, [C])).rejects.toThrow(/permission/);
    expect((await as<{ n: number }>(T1, `select reset_student_login($1) n`, [e]))[0].n).toBe(1);
    expect((await as<{ activated: boolean }>(T1, `select activated from class_portal_accounts($1)`, [C]))[0].activated).toBe(false);
    await as(null, `select activate_student('MS0001', 'Nguyễn Thị Ánh', 'moi1234')`);
  });
});

describe("0010: bộ môn — công việc, lịch, kho tài liệu", () => {
  const T3 = "00000000-0000-0000-0000-000000000031"; // giảng viên ngoài bộ môn
  let D = "";
  beforeAll(async () => {
    await as(T1, `select admin_invite_lecturer('gv3@example.com')`);
    await signUp(T3, "gv3@example.com");
  });

  it("chỉ admin tạo bộ môn; admin là thành viên (Giảng viên) nhưng vẫn quản lý; thêm thành viên là giảng viên", async () => {
    await expect(as(T2, `select create_department('BM X')`)).rejects.toThrow(/quản trị/);
    D = (await as<{ id: string }>(T1, `select create_department(' Bộ môn Marketing ', 'ĐH Văn Hiến') id`))[0].id;
    expect(await as(T1, `select name, my_role, members from my_departments()`)).toEqual([{ name: "Bộ môn Marketing", my_role: "member", members: 1 }]);
    expect(await as(T1, `select count(*)::int n from task_categories where department_id = $1`, [D])).toEqual([{ n: 5 }]);
    expect(await as(T2, `select * from my_departments()`)).toHaveLength(0);
    await expect(as(T2, `select * from dept_members($1)`, [D])).rejects.toThrow(/thành viên/);
    const cand = await as<{ user_id: string }>(T1, `select user_id from dept_candidates($1)`, [D]);
    expect(cand.map((c) => c.user_id).sort()).toEqual([T2, T3]);
    await expect(as(T1, `select dept_set_member($1, $2)`, [D, X])).rejects.toThrow(/giảng viên/);
    await as(T1, `select dept_set_member($1, $2, 'member', 'Thư ký')`, [D, T2]);
    await expect(as(T2, `select dept_set_member($1, $2)`, [D, T3])).rejects.toThrow(/trưởng bộ môn/);
    const m = await as<{ user_id: string; role: string; title: string }>(T2, `select user_id, role, title from dept_members($1)`, [D]);
    expect(m).toEqual([{ user_id: T1, role: "member", title: "Giảng viên" }, { user_id: T2, role: "member", title: "Thư ký" }]);
    await expect(as(T2, `update departments set name = 'Đổi' where id = $1 returning id`, [D])).resolves.toEqual([]);
    await expect(as(T2, `insert into department_members (department_id, user_id) values ($1, $2)`, [D, T3])).rejects.toThrow(/permission/);
  });

  it("công việc: thành viên tạo / giao / đổi trạng thái; người ngoài không thấy", async () => {
    const t = (await as<{ id: string }>(T2, `insert into dept_tasks (department_id, title, due_at, priority) values ($1, 'Soạn đề cương IMC', '2026-12-20 17:00+07', 'high') returning id`, [D]))[0].id;
    await as(T2, `insert into dept_task_assignees values ($1, $2), ($1, $3)`, [t, T1, T2]);
    await expect(as(T2, `insert into dept_task_assignees values ($1, $2)`, [t, T3])).rejects.toThrow(/row-level security/);
    await expect(as(T3, `insert into dept_tasks (department_id, title) values ($1, 'Lạ')`, [D])).rejects.toThrow(/row-level security/);
    expect(await as(T3, `select * from dept_tasks`)).toHaveLength(0);
    expect(await as(X, `select * from dept_tasks`)).toHaveLength(0);
    // danh mục mặc định; chỉ trưởng bộ môn sửa; danh mục bộ môn khác bị chặn
    const cats = await as<{ id: string; name: string }>(T2, `select id, name from task_categories where department_id = $1 order by sort_order`, [D]);
    expect(cats.map((c) => c.name)).toEqual(["Giảng dạy & Khảo thí", "Hành chính Bộ môn", "Nghiên cứu Khoa học", "Hướng dẫn Sinh viên", "Sự kiện & Đối ngoại"]);
    await expect(as(T2, `insert into task_categories (department_id, name) values ($1, 'Lạ')`, [D])).rejects.toThrow(/row-level security/);
    await as(T1, `insert into task_categories (department_id, name, color) values ($1, 'Tuyển sinh', 'rose')`, [D]);
    await as(T2, `update dept_tasks set category_id = $2 where id = $1`, [t, cats[0].id]);
    const D2 = (await as<{ id: string }>(T1, `select create_department('BM khác') id`))[0].id;
    const other = (await as<{ id: string }>(T1, `select id from task_categories where department_id = $1 limit 1`, [D2]))[0].id;
    await expect(as(T2, `update dept_tasks set category_id = $2 where id = $1`, [t, other])).rejects.toThrow(/Danh mục/);
    // hạn chót lên Thời khoá biểu của người phụ trách
    expect(await as(T2, `select title from my_task_deadlines('2026-12-01', '2026-12-31')`)).toEqual([{ title: "Soạn đề cương IMC" }]);
    expect(await as(T3, `select * from my_task_deadlines('2026-12-01', '2026-12-31')`)).toHaveLength(0);
    const r = await as<{ status: string; done: boolean }>(T1, `update dept_tasks set status = 'done' where id = $1 returning status, completed_at is not null done`, [t]);
    expect(r).toEqual([{ status: "done", done: true }]);
    const back = await as<{ done: boolean }>(T1, `update dept_tasks set status = 'doing', department_id = gen_random_uuid() where id = $1 returning completed_at is not null done, department_id = '${D}' same`, [t]);
    expect(back).toEqual([{ done: false, same: true }]);
    await as(T1, `insert into dept_task_comments (task_id, body) values ($1, 'Em gửi bản nháp nhé')`, [t]);
    expect(await as(T2, `select body from dept_task_comments where task_id = $1`, [t])).toHaveLength(1);
    // T1 là trưởng bộ môn: xoá được việc của T2; xoá thành viên thì gỡ khỏi người phụ trách
    await as(T1, `select dept_set_member($1, $2)`, [D, T3]);
    await as(T3, `insert into dept_task_assignees values ($1, $2)`, [t, T3]);
    await as(T1, `select dept_remove_member($1, $2)`, [D, T3]);
    expect(await as(T1, `select user_id from dept_task_assignees where task_id = $1 order by 1`, [t])).toEqual([{ user_id: T1 }, { user_id: T2 }]);
    expect(await as(T3, `select * from dept_tasks`)).toHaveLength(0);
    const t2 = (await as<{ id: string }>(T1, `insert into dept_tasks (department_id, title) values ($1, 'Việc của trưởng BM') returning id`, [D]))[0].id;
    expect(await as(T2, `delete from dept_tasks where id = $1 returning id`, [t2])).toHaveLength(0);
    expect(await as(T1, `delete from dept_tasks where id = $1 returning id`, [t2])).toHaveLength(1);
  });

  it("lịch làm việc: chỉ người tạo hoặc trưởng bộ môn sửa / xoá", async () => {
    const e = (await as<{ id: string }>(T1, `insert into dept_events (department_id, title, starts_at, ends_at, location)
      values ($1, 'Họp bộ môn', '2026-12-15 08:00+07', '2026-12-15 10:00+07', 'P.301') returning id`, [D]))[0].id;
    await expect(as(T1, `insert into dept_events (department_id, title, starts_at, ends_at) values ($1, 'Sai', '2026-12-15 10:00+07', '2026-12-15 08:00+07')`, [D])).rejects.toThrow(/check/);
    expect(await as(T2, `select title from dept_events`)).toEqual([{ title: "Họp bộ môn" }]);
    expect(await as(T2, `update dept_events set title = 'Đổi' where id = $1 returning id`, [e])).toHaveLength(0);
    expect(await as(T3, `select * from dept_events`)).toHaveLength(0);
    const own = (await as<{ id: string }>(T2, `insert into dept_events (department_id, title, starts_at, kind) values ($1, 'Hạn nộp đề thi', '2026-12-18', 'deadline') returning id`, [D]))[0].id;
    expect(await as(T1, `delete from dept_events where id = $1 returning id`, [own])).toHaveLength(1);
  });

  it("kho tài liệu: link + file trong Storage của đúng bộ môn; thư mục còn tài liệu không xoá được", async () => {
    const f = (await as<{ id: string }>(T2, `insert into dept_folders (department_id, name) values ($1, 'Đề cương') returning id`, [D]))[0].id;
    await as(T2, `insert into dept_documents (department_id, folder_id, kind, title, url) values ($1, $2, 'link', 'Đề cương IMC (Drive)', 'https://drive.google.com/x')`, [D, f]);
    await expect(as(T2, `insert into dept_documents (department_id, kind, title, url) values ($1, 'link', 'Sai', 'javascript:alert(1)')`, [D])).rejects.toThrow(/check/);
    const path = `${D}/abc_de-cuong.pdf`;
    await expect(as(T2, `insert into dept_documents (department_id, kind, title, storage_path) values ($1, 'file', 'Sai', 'khac/x.pdf')`, [D])).rejects.toThrow(/bộ môn/);
    await as(T2, `insert into dept_documents (department_id, kind, title, storage_path, size_bytes) values ($1, 'file', 'Đề cương PDF', $2, 3145728)`, [D, path]);
    await as(T2, `insert into storage.objects (bucket_id, name) values ('department', $1)`, [path]);
    await expect(as(T3, `insert into storage.objects (bucket_id, name) values ('department', $1)`, [`${D}/la.pdf`])).rejects.toThrow(/row-level security/);
    expect(await as(T3, `select * from storage.objects where bucket_id = 'department'`)).toHaveLength(0);
    expect(await as(T1, `select name from storage.objects where bucket_id = 'department'`)).toHaveLength(1);
    expect(await as(T3, `select * from dept_documents`)).toHaveLength(0);
    await expect(as(T2, `delete from dept_folders where id = $1`, [f])).rejects.toThrow(/foreign key/);
    expect((await as<{ files: number; storage_mb: string }>(T1, `select files, storage_mb from admin_department_storage() where name = 'Bộ môn Marketing'`))[0]).toEqual({ files: 1, storage_mb: "3.0" });
    // đính kèm công việc
    const task = (await as<{ id: string }>(T2, `select id from dept_tasks limit 1`))[0].id;
    await as(T2, `insert into dept_documents (department_id, task_id, kind, title, url) values ($1, $2, 'link', 'Mẫu đề thi', 'https://x.example/de')`, [D, task]);
    expect(await as(T1, `select title from dept_documents where task_id = $1`, [task])).toEqual([{ title: "Mẫu đề thi" }]);
    await expect(as(T2, `select * from admin_department_storage()`)).rejects.toThrow(/quản trị/);
    // T3 (ngoài bộ môn) không xoá được; T2 người tải lên xoá được
    expect(await as(T3, `delete from storage.objects where name = $1 returning id`, [path])).toHaveLength(0);
    expect(await as(T2, `delete from storage.objects where name = $1 returning id`, [path])).toHaveLength(1);
  });

  it("giảng viên bị khoá mất quyền đọc bộ môn", async () => {
    await as(T1, `select admin_set_role($1, 'student')`, [T2]);
    expect(await as(T2, `select * from dept_tasks`)).toHaveLength(0);
    expect(await as(T2, `select * from my_departments()`)).toHaveLength(0);
    await as(T1, `select admin_set_role($1, 'lecturer')`, [T2]);
    expect(await as(T2, `select * from dept_events`)).toHaveLength(1);
  });
});

describe("0011: lịch Outlook (.ics) + thông báo", () => {
  const T4 = "00000000-0000-0000-0000-000000000041";
  let D = "";
  let F = "";
  beforeAll(async () => {
    await as(T1, `select admin_invite_lecturer('gv4@example.com')`);
    await signUp(T4, "gv4@example.com");
    D = (await as<{ id: string }>(T1, `select create_department('BM Thông báo') id`))[0].id;
    await as(T1, `select dept_set_member($1, $2)`, [D, T4]);
  });

  it("lịch .ics: chỉ chủ sở hữu thấy / đồng bộ; giới hạn 5 lịch", async () => {
    await expect(as(T4, `insert into calendar_feeds (url) values ('http://x.example/a.ics')`)).rejects.toThrow(/check/);
    await expect(as(X, `insert into calendar_feeds (url) values ('https://x.example/a.ics')`)).rejects.toThrow(/row-level security/);
    F = (await as<{ id: string }>(T4, `insert into calendar_feeds (name, url) values ('Outlook trường', 'webcal://outlook.office365.com/owa/calendar/abc/calendar.ics') returning id`))[0].id;
    const at = Date.now();
    const allDay = (d: number) => new Date(Math.floor(at / 86400e3) * 86400e3 + d * 86400e3 + 17 * 3600e3).toISOString();
    const ev = JSON.stringify([
      { uid: "a", title: "Họp khoa", starts_at: new Date(at + 3 * 3600e3).toISOString(), ends_at: new Date(at + 4 * 3600e3).toISOString(), location: "P.201" },
      { uid: "a", title: "Họp khoa (trùng)", starts_at: new Date(at + 3 * 3600e3).toISOString() },
      // Sự kiện cả ngày cách hôm nay 10 ngày (ngày cố định 24/12/2026 lọt vào "24 giờ tới" của bài nhắc việc khi chạy đúng ngày đó)
      { uid: "b", title: "", starts_at: allDay(10), ends_at: allDay(11), all_day: true },
    ]);
    await expect(as(T1, `select sync_calendar_feed($1, $2::jsonb)`, [F, ev])).rejects.toThrow(/Không tìm thấy/);
    expect(await as(T4, `select sync_calendar_feed($1, $2::jsonb) n`, [F, ev])).toEqual([{ n: 2 }]);
    expect(await as(T4, `select title, all_day from calendar_events order by starts_at`)).toEqual([
      { title: "Họp khoa", all_day: false }, { title: "(Không tiêu đề)", all_day: true },
    ]);
    expect(await as(T1, `select * from calendar_events`)).toHaveLength(0);
    expect(await as(T1, `select * from calendar_feeds`)).toHaveLength(0);
    await expect(as(T4, `insert into calendar_events (feed_id, user_id, uid, title, starts_at, ends_at) values ($1, $2, 'x', 'x', now(), now())`, [F, T4])).rejects.toThrow(/permission/);
    await as(T4, `select sync_calendar_feed($1, '[]', 'Link không mở được')`, [F]);
    expect(await as(T4, `select event_count, last_error from calendar_feeds`)).toEqual([{ event_count: 2, last_error: "Link không mở được" }]);
    for (let i = 0; i < 9; i++) await as(T4, `insert into calendar_feeds (url) values ($1)`, [`https://x.example/${i}.ics`]);
    await expect(as(T4, `insert into calendar_feeds (url) values ('https://x.example/9.ics')`)).rejects.toThrow(/Tối đa 10/);
    await as(T4, `delete from calendar_feeds where id <> $1`, [F]);
  });

  it("thông báo: giao việc, bình luận, chờ duyệt, lịch họp; không tự báo cho chính mình", async () => {
    const t = (await as<{ id: string }>(T1, `insert into dept_tasks (department_id, title, due_at) values ($1, 'Chấm thi', now() + interval '5 hours') returning id`, [D]))[0].id;
    await as(T1, `insert into dept_task_assignees values ($1, $2), ($1, $3)`, [t, T1, T4]);
    await as(T4, `insert into dept_task_comments (task_id, body) values ($1, 'Em nhận')`, [t]);
    await as(T4, `update dept_tasks set status = 'review' where id = $1`, [t]);
    await as(T4, `insert into dept_events (department_id, title, starts_at, participants) values ($1, 'Họp riêng', now() + interval '2 hours', array[$2]::uuid[])`, [D, T4]);
    const n4 = await as<{ kind: string; title: string; link: string }>(T4, `select kind, title, link from notifications order by created_at, title`);
    expect(n4).toEqual([{ kind: "task", title: "Được giao việc: Chấm thi", link: `/bo-mon?task=${t}` }]);
    const n1 = await as<{ title: string }>(T1, `select title from notifications where title ~ 'Chấm thi|Họp riêng' order by title`);
    expect(n1.map((x) => x.title)).toEqual(["Chờ duyệt: Chấm thi", "Đồng nghiệp bình luận: Chấm thi"]); // họp riêng của T4: T1 không được mời
    expect(await as(T1, `select * from notifications where user_id <> $1`, [T1])).toHaveLength(0);
    await expect(as(T1, `insert into notifications (user_id, kind, title) values ($1, 'task', 'Giả')`, [T4])).rejects.toThrow(/permission/);
    await expect(as(T1, `select notify_user($1, 'task', 'x', null, null, null)`, [T4])).rejects.toThrow(/permission/);
  });

  it("nhắc trong 24 giờ tới: hạn việc, họp, Outlook, buổi dạy; không nhắc trùng", async () => {
    const C = (await as<{ id: string }>(T4, `select create_demo_class() id`))[0].id;
    await db.query(`insert into class_schedules (id, class_id, weekday, start_time, room)
      values ('00000000-0000-0000-0000-0000000000c1', $1, 1, ((now() + interval '3 hours') at time zone 'Asia/Ho_Chi_Minh')::time, 'B.105')`, [C]);
    await db.query(`update sessions set date = ((now() + interval '3 hours') at time zone 'Asia/Ho_Chi_Minh')::date,
      schedule_id = '00000000-0000-0000-0000-0000000000c1' where class_id = $1 and no = 1`, [C]);
    const unread = (await as<{ n: number }>(T4, `select refresh_my_reminders() n`))[0].n;
    const kinds = await as<{ kind: string }>(T4, `select kind from notifications where read_at is null order by kind`);
    expect(kinds.map((k) => k.kind)).toEqual(["event", "outlook", "task", "task_due", "teaching"]);
    expect(unread).toBe(5);
    expect((await as<{ n: number }>(T4, `select refresh_my_reminders() n`))[0].n).toBe(5);
    await as(T4, `update notifications set read_at = now()`);
    expect((await as<{ n: number }>(T4, `select refresh_my_reminders() n`))[0].n).toBe(0);
    await expect(as(T4, `update notifications set title = 'x'`)).rejects.toThrow(/permission/);
    expect((await as<{ n: number }>(X, `select refresh_my_reminders() n`))[0].n).toBe(0);
  });
});

describe("0012: phân công giảng dạy + tiến độ học kỳ", () => {
  const H = "00000000-0000-0000-0000-000000000051"; // phó trưởng bộ môn
  const L = "00000000-0000-0000-0000-000000000052"; // giảng viên
  const O = "00000000-0000-0000-0000-000000000053"; // giảng viên ngoài bộ môn
  let D = "";
  let TERM = "";
  beforeAll(async () => {
    for (const [id, e] of [[H, "pho@example.com"], [L, "gvl@example.com"], [O, "ngoai@example.com"]]) {
      await as(T1, `select admin_invite_lecturer($1)`, [e]);
      await signUp(id, e);
    }
    D = (await as<{ id: string }>(T1, `select create_department('BM Marketing HK') id`))[0].id;
    await as(T1, `select dept_set_member($1, $2, 'head', 'Phó trưởng bộ môn')`, [D, H]);
    await as(T1, `select dept_set_member($1, $2)`, [D, L]);
  });

  it("chỉ trưởng / phó bộ môn tạo học kỳ; có 6 đầu việc mặc định", async () => {
    await expect(as(L, `select dept_create_term($1, '2026-2027 HK2')`, [D])).rejects.toThrow(/trưởng/);
    TERM = (await as<{ id: string }>(H, `select dept_create_term($1, '2026-2027 HK2', '2027-01-05', '2027-05-30') id`, [D]))[0].id;
    const ms = await as<{ title: string; scope: string; checklist: string[] }>(L, `select title, scope, checklist from dept_milestones where term_id = $1 order by sort_order`, [TERM]);
    expect(ms.map((m) => `${m.scope}:${m.title}`)).toEqual([
      "term:Phân lớp", "term:Phân công giảng viên", "section:Nộp điểm giữa kỳ", "course:Nộp đề thi", "section:Chấm bài thi", "section:Nộp điểm cuối kỳ",
    ]);
    expect(ms[3].checklist).toEqual(["Đề thi", "Đáp án", "Biên bản", "Phiếu thẩm định"]);
    expect(await as(O, `select * from dept_terms`)).toHaveLength(0);
  });

  it("phân công: 1 môn nhiều lớp / nhiều GV; GV phải là thành viên; thành viên chỉ xem", async () => {
    const imc = (await as<{ id: string }>(H, `insert into dept_offerings (term_id, department_id, course_code, course_name, credits) values ($1, gen_random_uuid(), ' mar421 ', 'Truyền thông marketing tích hợp', 3) returning id`, [TERM]))[0].id;
    const crm = (await as<{ id: string }>(H, `insert into dept_offerings (term_id, department_id, course_name, coordinator_id) values ($1, $2, 'Quản trị quan hệ khách hàng', $3) returning id`, [TERM, D, T1]))[0].id;
    expect(await as(H, `select course_code, department_id = $2 ok from dept_offerings where id = $1`, [imc, D])).toEqual([{ course_code: "MAR421", ok: true }]);
    await as(H, `insert into dept_sections (offering_id, department_id, section_code, lecturer_id, students) values ($1, $4, 'MAR42106', $2, 120), ($1, $4, 'MAR42107', $3, 110), ($1, $4, 'MAR42108', null, 90)`, [imc, T1, L, D]);
    await as(H, `insert into dept_sections (offering_id, department_id, section_code, lecturer_id) values ($1, $3, 'DH24MK01', $2), ($1, $3, 'DH24MK02', $2)`, [crm, L, D]);
    await as(H, `update dept_sections set lecturer_name = 'ThS. Thỉnh giảng' where section_code = 'MAR42108'`);
    await expect(as(H, `insert into dept_sections (offering_id, department_id, section_code, lecturer_id) values ($1, $3, 'X', $2)`, [imc, O, D])).rejects.toThrow(/thành viên/);
    await expect(as(L, `insert into dept_sections (offering_id, department_id, section_code) values ($1, $2, 'Y')`, [imc, D])).rejects.toThrow(/row-level security/);
    expect(await as(L, `select section_code from dept_sections order by 1`)).toHaveLength(5);
    expect(await as(O, `select * from dept_sections`)).toHaveLength(0);
  });

  it("sinh công việc từ đầu việc × phân công: đúng người, chạy lại không trùng, đổi GV thì đổi người phụ trách", async () => {
    await as(H, `update dept_milestones set due_at = '2027-03-15 17:00+07' where term_id = $1 and title = 'Nộp đề thi'`, [TERM]);
    await expect(as(L, `select * from dept_sync_term_tasks($1)`, [TERM])).rejects.toThrow(/trưởng/);
    expect(await as(H, `select * from dept_sync_term_tasks($1)`, [TERM])).toEqual([{ created: 2 + 3 * 5 + 2, updated: 0 }]);
    expect(await as(H, `select * from dept_sync_term_tasks($1)`, [TERM])).toEqual([{ created: 0, updated: 0 }]);
    const mine = await as<{ title: string }>(L, `select t.title from dept_tasks t join dept_task_assignees a on a.task_id = t.id and a.user_id = $1 where t.term_id = $2 order by t.title`, [L, TERM]);
    expect(mine.map((x) => x.title)).toEqual([
      "Chấm bài thi · DH24MK01 (Quản trị quan hệ khách hàng)", "Chấm bài thi · DH24MK02 (Quản trị quan hệ khách hàng)", "Chấm bài thi · MAR42107 (Truyền thông marketing tích hợp)",
      "Nộp điểm cuối kỳ · DH24MK01 (Quản trị quan hệ khách hàng)", "Nộp điểm cuối kỳ · DH24MK02 (Quản trị quan hệ khách hàng)", "Nộp điểm cuối kỳ · MAR42107 (Truyền thông marketing tích hợp)",
      "Nộp điểm giữa kỳ · DH24MK01 (Quản trị quan hệ khách hàng)", "Nộp điểm giữa kỳ · DH24MK02 (Quản trị quan hệ khách hàng)", "Nộp điểm giữa kỳ · MAR42107 (Truyền thông marketing tích hợp)",
      "Nộp đề thi · MAR421 Truyền thông marketing tích hợp",
    ]);
    const de = await as<{ checklist: { text: string }[]; due: string }>(T1, `select checklist, to_char(due_at at time zone 'Asia/Ho_Chi_Minh', 'DD/MM HH24:MI') due from dept_tasks where title = 'Nộp đề thi · Quản trị quan hệ khách hàng'`);
    expect(de[0].checklist.map((c) => c.text)).toEqual(["Đề thi", "Đáp án", "Biên bản", "Phiếu thẩm định"]);
    expect(de[0].due).toBe("15/03 17:00");
    // Phân lớp giao cho trưởng/phó bộ môn
    expect(await as(L, `select a.user_id from dept_tasks t join dept_task_assignees a on a.task_id = t.id where t.title = 'Phân lớp · 2026-2027 HK2' order by 1`)).toEqual([{ user_id: H }]); // admin chỉ là thành viên
    // GV tick hoàn thành; đổi GV lớp MAR42107 sang T1
    await as(L, `update dept_tasks set status = 'done' where title like 'Nộp điểm giữa kỳ · MAR42107%'`);
    await as(H, `update dept_sections set lecturer_id = $1 where section_code = 'MAR42107'`, [T1]);
    await as(H, `select * from dept_sync_term_tasks($1)`, [TERM]);
    const who = await as<{ title: string; users: string[] }>(H, `select split_part(t.title, ' · ', 1) title, array_agg(a.user_id order by a.user_id) users from dept_tasks t join dept_task_assignees a on a.task_id = t.id join dept_sections s on s.id = t.section_id where s.section_code = 'MAR42107' group by 1 order by 1`);
    expect(who).toEqual([
      { title: "Chấm bài thi", users: [T1] }, { title: "Nộp điểm cuối kỳ", users: [T1] }, { title: "Nộp điểm giữa kỳ", users: [L] }, // việc đã xong giữ người cũ
    ]);
    // không sửa được liên kết kế hoạch; xoá lớp thì xoá việc của lớp
    await as(L, `update dept_tasks set section_id = null where title like 'Chấm bài thi · DH24MK01%'`);
    expect(await as(L, `select count(*)::int n from dept_tasks where section_id is not null and title like 'Chấm bài thi · DH24MK01%'`)).toEqual([{ n: 1 }]);
    await as(H, `delete from dept_sections where section_code = 'DH24MK02'`);
    expect(await as(H, `select count(*)::int n from dept_tasks where title like '%DH24MK02%'`)).toEqual([{ n: 0 }]);
  });

  it("học kỳ mới chép đầu việc + phân công từ học kỳ cũ; chỉ 1 học kỳ hiện tại", async () => {
    const t2 = (await as<{ id: string }>(H, `select dept_create_term($1, '2027-2028 HK1', null, null, $2, true) id`, [D, TERM]))[0].id;
    expect(await as(L, `select name from dept_terms where is_current`)).toEqual([{ name: "2027-2028 HK1" }]);
    expect(await as(L, `select count(*)::int n from dept_milestones where term_id = $1`, [t2])).toEqual([{ n: 6 }]);
    expect(await as(L, `select count(*)::int n from dept_sections s join dept_offerings o on o.id = s.offering_id where o.term_id = $1`, [t2])).toEqual([{ n: 4 }]);
    expect(await as(L, `select count(*)::int n from dept_tasks where term_id = $1`, [t2])).toEqual([{ n: 0 }]);
  });
});

describe("0013: kiểm quyền file trên Cloudflare R2 (r2_check)", () => {
  const T6 = "00000000-0000-0000-0000-000000000061";
  const SV6 = "00000000-0000-0000-0000-000000000062";
  const M6 = "00000000-0000-0000-0000-000000000063"; // thành viên bộ môn
  let C = "";
  let A = "";
  let SEM = "";
  let D = "";
  beforeAll(async () => {
    await as(T1, `select admin_invite_lecturer('gv6@example.com')`);
    await signUp(T6, "gv6@example.com");
    await as(T1, `select admin_invite_lecturer('gv6m@example.com')`);
    await signUp(M6, "gv6m@example.com");
    C = (await as<{ id: string }>(T6, `select create_demo_class() id`))[0].id;
    SEM = (await as<{ s: string }>(T6, `select semester_id s from classes where id = $1`, [C]))[0].s;
    await as(T6, `update students set school_email = 'r2sv@st.example.com' where student_code = 'DEMO0003'`);
    await signUp(SV6, "r2sv@st.example.com");
    A = (await as<{ id: string }>(T6, `insert into assignments (class_id, no, title, mode, accept, max_file_mb, published) values ($1, 20, 'Tiểu luận', 'file', '{pdf,docx,zip}', 20, true) returning id`, [C]))[0].id;
    D = (await as<{ id: string }>(T1, `select create_department('BM R2') id`))[0].id;
    await as(T1, `select dept_set_member($1, $2)`, [D, M6]);
  });

  it("bài nộp: SV chỉ ghi file mang MSSV của mình, đúng đuôi, không vượt dung lượng; GV lớp đọc / xoá", async () => {
    const key = `${SEM}/${C}/${A}/DEMO0003_Tieu_luan.pdf`;
    expect(await as(SV6, `select r2_check('write', $1, 5000000) n`, [key])).toEqual([{ n: 20971520 }]);
    await expect(as(SV6, `select r2_check('write', $1, 30000000)`, [key])).rejects.toThrow(/20 MB/);
    await expect(as(SV6, `select r2_check('write', $1, 100)`, [`${SEM}/${C}/${A}/DEMO0003_virus.exe`])).rejects.toThrow(/chỉ nhận/);
    await expect(as(SV6, `select r2_check('write', $1, 100)`, [`${SEM}/${C}/${A}/DEMO0004_bai.pdf`])).rejects.toThrow(/Không có quyền/);
    await expect(as(SV6, `select r2_check('write', $1, 100)`, [`${SEM}/${C}/${A}/../DEMO0003_x.pdf`])).rejects.toThrow(/không hợp lệ/);
    await expect(as(SV6, `select r2_check('delete', $1)`, [key])).rejects.toThrow(/Không có quyền/);
    expect(await as(SV6, `select r2_check('read', $1) n`, [key])).toEqual([{ n: 0 }]);
    expect(await as(T6, `select r2_check('read', $1) n`, [key])).toEqual([{ n: 0 }]);
    expect(await as(T6, `select r2_check('delete', $1) n`, [key])).toEqual([{ n: 0 }]);
    await expect(as(T2, `select r2_check('read', $1)`, [key])).rejects.toThrow(/Không có quyền/); // GV khác
    await expect(as(null, `select r2_check('read', $1)`, [key])).rejects.toThrow(/permission denied/);
    // nộp xong (ghi "store":"r2") vẫn đọc được qua storage_student_can_read
    const r = await as<{ timeliness: string }>(SV6, `select * from submit_assignment($1, $2::jsonb, null)`, [A, JSON.stringify([{ path: key, name: "Tiểu luận.pdf", size: 5000000, store: "r2" }])]);
    expect(r[0].timeliness).toBe("Đúng hạn");
    // hết hạn và không cho nộp trễ → khoá ghi
    await as(T6, `update assignments set due_at = now() - interval '1 hour', allow_late = false where id = $1`, [A]);
    await expect(as(SV6, `select r2_check('write', $1, 100)`, [key])).rejects.toThrow(/Không có quyền/);
    expect(await as(SV6, `select r2_check('read', $1) n`, [key])).toEqual([{ n: 0 }]);
  });

  it("tài liệu bộ môn: chỉ thành viên ghi / đọc, tối đa 50 MB; xoá theo người tải lên / trưởng bộ môn", async () => {
    const key = `${D}/abc123_bien_ban.pdf`;
    expect(await as(M6, `select r2_check('write', $1, 1000) n`, [key])).toEqual([{ n: 52428800 }]);
    await expect(as(M6, `select r2_check('write', $1, 60000000)`, [key])).rejects.toThrow(/50 MB/);
    await expect(as(T6, `select r2_check('write', $1, 1000)`, [key])).rejects.toThrow(/Không có quyền/);
    await expect(as(SV6, `select r2_check('read', $1)`, [key])).rejects.toThrow(/Không có quyền/);
    await as(T1, `insert into dept_documents (department_id, kind, title, storage_path, storage, size_bytes) values ($1, 'file', 'Biên bản', $2, 'r2', 1000)`, [D, key]);
    await expect(as(M6, `select r2_check('delete', $1)`, [key])).rejects.toThrow(/Không có quyền/); // file của trưởng BM
    expect(await as(T1, `select r2_check('delete', $1) n`, [key])).toEqual([{ n: 0 }]);
    expect(await as(M6, `select r2_check('read', $1) n`, [key])).toEqual([{ n: 0 }]);
    await expect(as(M6, `select r2_check('rename', $1)`, [key])).rejects.toThrow(/không hợp lệ/);
  });
});

describe("0014: xuất lịch .ics", () => {
  const T7 = "00000000-0000-0000-0000-000000000071";
  let TOKEN = "";
  let C = "";
  beforeAll(async () => {
    await as(T1, `select admin_invite_lecturer('gv7@example.com')`);
    await signUp(T7, "gv7@example.com");
    C = (await as<{ id: string }>(T7, `select create_demo_class() id`))[0].id;
    const today = new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10);
    await as(T7, `update classes set start_date = $2::date - 3, end_date = null where id = $1`, [C, today]);
    await as(T7, `insert into class_schedules (class_id, weekday, start_time, end_time, room, period_from, period_to) values ($1, 1, '07:00', '09:30', 'A.301', 1, 3)`, [C]);
    await as(T7, `select apply_class_schedule($1)`, [C]);
    await as(T7, `insert into assignments (class_id, no, title, due_at, published) values ($1, 30, 'Tiểu luận', now() + interval '3 days', true)`, [C]);
  });

  it("chỉ GV tạo link; token 64 ký tự; tạo lại thì link cũ hết hiệu lực; tắt được", async () => {
    await expect(as(null, `select calendar_export_enable()`)).rejects.toThrow(/permission denied/);
    TOKEN = (await as<{ t: string }>(T7, `select calendar_export_enable() t`))[0].t;
    expect(TOKEN).toMatch(/^[0-9a-f]{64}$/);
    expect(await as(T7, `select token from calendar_exports`)).toEqual([{ token: TOKEN }]);
    expect(await as(T2, `select * from calendar_exports`)).toHaveLength(0); // GV khác không thấy token
    const items = await as<{ kind: string; title: string; location: string | null; all_day: boolean }>(null, `select * from calendar_export_items($1)`, [TOKEN]);
    expect(items.filter((i) => i.kind === "session").length).toBeGreaterThan(5);
    const s = items.find((i) => i.kind === "session")!;
    expect(s.title).toMatch(/^Dạy DEMO01 · .*\(buổi \d+\)$/);
    expect(s.location).toBe("A.301");
    expect(s.all_day).toBe(false);
    expect(items.some((i) => i.kind === "deadline" && i.title === "Hạn nộp: Tiểu luận · DEMO01")).toBe(true);
    expect(JSON.stringify(items)).not.toMatch(/DEMO000\d/); // không có MSSV sinh viên
    expect(await as(null, `select * from calendar_export_items($1)`, ["0".repeat(64)])).toHaveLength(0);
    expect(await as(null, `select * from calendar_export_items('khong-hop-le')`)).toHaveLength(0);
    const again = (await as<{ t: string }>(T7, `select calendar_export_enable() t`))[0].t;
    expect(again).not.toBe(TOKEN);
    expect(await as(null, `select * from calendar_export_items($1)`, [TOKEN])).toHaveLength(0);
    expect((await as(null, `select * from calendar_export_items($1)`, [again])).length).toBeGreaterThan(0);
    // GV bị khoá → rỗng
    await as(T1, `select admin_set_role($1, 'student')`, [T7]);
    expect(await as(null, `select * from calendar_export_items($1)`, [again])).toHaveLength(0);
    await as(T1, `select admin_set_role($1, 'lecturer')`, [T7]);
    await as(T7, `select calendar_export_disable()`);
    expect(await as(null, `select * from calendar_export_items($1)`, [again])).toHaveLength(0);
  });
});

describe("0015: vai trò bộ môn linh hoạt, mời trước, chương trình đào tạo", () => {
  const H8 = "00000000-0000-0000-0000-000000000081"; // phó trưởng bộ môn, mời trước khi đăng ký
  const M8 = "00000000-0000-0000-0000-000000000082"; // thành viên
  const O8 = "00000000-0000-0000-0000-000000000083"; // giảng viên ngoài bộ môn
  let D = "";
  let P = "";
  beforeAll(async () => {
    D = (await as<{ id: string }>(T1, `select create_department('BM CTĐT') id`))[0].id;
    await as(T1, `select admin_invite_lecturer('gv82@example.com')`);
    await signUp(M8, "gv82@example.com");
    await as(T1, `select admin_invite_lecturer('gv83@example.com')`);
    await signUp(O8, "gv83@example.com");
  });

  it("admin chỉ là thành viên nhưng vẫn quản lý; mời trước → đăng ký xong tự vào bộ môn đúng vai trò", async () => {
    expect(await as(T1, `select role, title from dept_members($1)`, [D])).toEqual([{ role: "member", title: "Giảng viên" }]);
    expect(await as(T1, `select dept_invite_member($1, 'gv82@example.com') r`, [D])).toEqual([{ r: "added" }]);
    await expect(as(T1, `select dept_invite_member($1, 'la@example.com', 'head')`, [D])).rejects.toThrow(/chưa được mời/);
    await expect(as(M8, `select dept_invite_member($1, 'x@example.com')`, [D])).rejects.toThrow(/trưởng bộ môn/);
    await as(T1, `select admin_invite_lecturer('pho81@example.com')`);
    expect(await as(T1, `select dept_invite_member($1, ' Pho81@example.com ', 'head', 'Phó trưởng bộ môn') r`, [D])).toEqual([{ r: "pending" }]);
    expect(await as(T1, `select email, role from dept_member_invites where department_id = $1`, [D])).toEqual([{ email: "pho81@example.com", role: "head" }]);
    expect(await as(M8, `select * from dept_member_invites`)).toHaveLength(0);
    await signUp(H8, "pho81@example.com");
    const m = await as<{ user_id: string; role: string; title: string }>(M8, `select user_id, role, title from dept_members($1) order by role`, [D]);
    expect(m.find((x) => x.user_id === H8)).toEqual({ user_id: H8, role: "head", title: "Phó trưởng bộ môn" });
    expect(await as(T1, `select * from dept_member_invites where department_id = $1`, [D])).toHaveLength(0);
    // bộ môn không cần trưởng: phó gỡ vai trò của mình được, admin vẫn quản lý
    await as(H8, `select dept_set_member($1, $2, 'member', 'Giảng viên')`, [D, H8]);
    await as(T1, `select dept_set_member($1, $2, 'head', 'Phó trưởng bộ môn')`, [D, H8]);
    // admin là thành viên vẫn xoá được việc của người khác
    const t = (await as<{ id: string }>(M8, `insert into dept_tasks (department_id, title) values ($1, 'Việc của M8') returning id`, [D]))[0].id;
    expect(await as(T1, `delete from dept_tasks where id = $1 returning id`, [t])).toHaveLength(1);
  });

  it("CTĐT: người quản lý tạo + nhập môn từ Excel; thành viên đọc; người ngoài không thấy", async () => {
    await expect(as(M8, `insert into programs (department_id, name) values ($1, 'X') returning id`, [D])).rejects.toThrow(/row-level security/);
    P = (await as<{ id: string }>(H8, `insert into programs (department_id, code, name, cohort) values ($1, '7340115', 'Marketing', 'K2025') returning id`, [D]))[0].id;
    const rows = [
      { course_code: "mar 421", course_name: "Truyền thông marketing tích hợp", credits: 3, semester_no: 5, kind: "required", theory_hours: 30, practice_hours: 30 },
      { course_code: "MAR101", course_name: "Marketing căn bản", credits: "3", semester_no: "2" },
      { course_code: "", course_name: "Giáo dục thể chất", credits: 1 },
      { course_code: "X", course_name: "" },
    ];
    expect(await as(H8, `select import_program_courses($1, $2::jsonb) n`, [P, JSON.stringify(rows)])).toEqual([{ n: 3 }]);
    await expect(as(M8, `select import_program_courses($1, '[]'::jsonb)`, [P])).rejects.toThrow(/quản lý/);
    // nhập lại: trùng mã → cập nhật, không nhân đôi
    expect(await as(T1, `select import_program_courses($1, $2::jsonb) n`, [P, JSON.stringify([{ course_code: "MAR421", course_name: "IMC", credits: 3 }])])).toEqual([{ n: 1 }]);
    const list = await as<{ course_code: string | null; course_name: string; credits: number; department_id: string }>(M8, `select course_code, course_name, credits, department_id from program_courses where program_id = $1 order by sort_order`, [P]);
    expect(list.map((c) => [c.course_code, c.course_name, Number(c.credits)])).toEqual([["MAR421", "IMC", 3], ["MAR101", "Marketing căn bản", 3], [null, "Giáo dục thể chất", 1]]);
    expect(list.every((c) => c.department_id === D)).toBe(true);
    expect(await as(M8, `select course_code from my_program_courses() where program_id = $1 and course_code is not null order by 1`, [P])).toEqual([{ course_code: "MAR101" }, { course_code: "MAR421" }]);
    expect(await as(O8, `select * from programs`)).toHaveLength(0);
    expect(await as(O8, `select * from my_program_courses()`)).toHaveLength(0);
    // không lách department_id sang bộ môn khác
    const fake = (await as<{ d: string }>(H8, `insert into program_courses (program_id, department_id, course_name) values ($1, gen_random_uuid(), 'Lách') returning department_id d`, [P]))[0].d;
    expect(fake).toBe(D);
    expect(await as(H8, `select import_program_courses($1, '[{"course_name":"Mới"}]'::jsonb, true) n`, [P])).toEqual([{ n: 1 }]);
    expect(await as(M8, `select course_name from program_courses where program_id = $1`, [P])).toEqual([{ course_name: "Mới" }]);
  });
});

describe("0016: hạn nộp điểm, lịch dạy chung bộ môn, Hôm nay", () => {
  const A9 = "00000000-0000-0000-0000-000000000091"; // GV dạy, thành viên bộ môn
  const B9 = "00000000-0000-0000-0000-000000000092"; // GV ngoài bộ môn
  let C = "";
  let D = "";
  const today = () => new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10);
  beforeAll(async () => {
    for (const [id, e] of [[A9, "gv91@example.com"], [B9, "gv92@example.com"]]) {
      await as(T1, `select admin_invite_lecturer($1)`, [e]);
      await signUp(id, e);
    }
    C = (await as<{ id: string }>(A9, `select create_demo_class() id`))[0].id;
    D = (await as<{ id: string }>(T1, `select create_department('BM Hạn điểm') id`))[0].id;
    await as(T1, `select dept_set_member($1, $2)`, [D, A9]);
  });

  it("quy định hạn nộp điểm: ngày làm việc, quy định riêng trường ưu tiên hơn quy định chung", async () => {
    expect(await as(A9, `select add_business_days('2026-12-11', 10)::text d`)).toEqual([{ d: "2026-12-25" }]);
    await expect(as(A9, `insert into grade_rules (school, exam_form, days) values ('X', 'tap_trung', 5)`)).rejects.toThrow(/row-level security/);
    await as(T1, `insert into grade_rules (school, exam_form, days) values ('', 'tap_trung', 15), ('Trường mẫu', 'tieu_luan', 10), ('Trường mẫu', 'van_dap', 0)`);
    await as(T1, `insert into grade_rules (school, exam_form, days, business_days) values ('', 'tieu_luan', 30, false)`);
    expect(await as(A9, `select grade_due_date('Trường mẫu', 'tieu_luan', '2026-12-11')::text d`)).toEqual([{ d: "2026-12-25" }]);
    expect(await as(A9, `select grade_due_date('Trường khác', 'tieu_luan', '2026-12-11')::text d`)).toEqual([{ d: "2027-01-10" }]);
    expect(await as(A9, `select grade_due_date('Trường mẫu', 'van_dap', '2026-12-11')::text d`)).toEqual([{ d: "2026-12-11" }]);
    expect(await as(A9, `select grade_due_date('Trường mẫu', 'thuc_hanh', '2026-12-11')::text d`)).toEqual([{ d: null }]);
    await expect(as(A9, `select class_grade_due($1)`, [C])).rejects.toThrow(/permission denied/);
  });

  it("lớp của GV: hạn hiện ở lịch, ghi tay được, có nhắc, có trong link lịch xuất; GV khác không thấy", async () => {
    await as(A9, `update classes set exam_date = '2026-12-11', exam_form = 'tieu_luan' where id = $1`, [C]);
    expect(await as(A9, `select section_code, due_date::text, overridden from my_grade_deadlines('2026-12-01', '2027-01-31')`)).toEqual([{ section_code: "DEMO01", due_date: "2026-12-25", overridden: false }]);
    expect(await as(B9, `select * from my_grade_deadlines('2026-12-01', '2027-01-31')`)).toHaveLength(0);
    const t = today();
    await as(A9, `update classes set grade_due_override = $2::date + 1 where id = $1`, [C, t]);
    expect(await as(A9, `select refresh_grade_reminders() n`)).toEqual([{ n: 1 }]);
    expect(await as(A9, `select refresh_grade_reminders() n`)).toEqual([{ n: 0 }]);
    expect(await as(A9, `select title from notifications where ref_id like 'gdue:%'`)).toEqual([{ title: "Sắp đến hạn nộp điểm: DEMO01" }]);
    const token = (await as<{ t: string }>(A9, `select calendar_export_enable() t`))[0].t;
    const items = await as<{ title: string; on_date: string; all_day: boolean }>(null, `select title, on_date::text, all_day from calendar_export_grade_items($1)`, [token]);
    expect(items).toHaveLength(1);
    expect(items[0].title).toMatch(/^Hạn nộp điểm: DEMO01/);
    expect(items[0].all_day).toBe(true);
    expect(await as(null, `select * from calendar_export_grade_items($1)`, ["0".repeat(64)])).toHaveLength(0);
  });

  it("phân công bộ môn: việc Nộp điểm cuối kỳ lấy hạn theo ngày thi; đổi ngày thi thì đổi hạn", async () => {
    const term = (await as<{ id: string }>(T1, `select dept_create_term($1, '2026-2027 HK1') id`, [D]))[0].id;
    await as(T1, `update dept_terms set school = 'Trường mẫu' where id = $1`, [term]);
    const off = (await as<{ id: string }>(T1, `insert into dept_offerings (term_id, department_id, course_name) values ($1, $2, 'Marketing căn bản') returning id`, [term, D]))[0].id;
    const sec = (await as<{ id: string }>(T1, `insert into dept_sections (offering_id, department_id, section_code, lecturer_id, exam_date, exam_form) values ($1, $2, 'MK01', $3, '2026-12-11', 'tieu_luan') returning id`, [off, D, A9]))[0].id;
    await as(T1, `select * from dept_sync_term_tasks($1)`, [term]);
    const due = () => as<{ d: string }>(A9, `select to_char(due_at at time zone 'Asia/Ho_Chi_Minh', 'YYYY-MM-DD HH24:MI') d from dept_tasks where section_id = $1 and title like 'Nộp điểm cuối kỳ%'`, [sec]);
    expect(await due()).toEqual([{ d: "2026-12-25 17:00" }]);
    await as(T1, `update dept_sections set exam_date = '2026-12-18' where id = $1`, [sec]);
    expect(await due()).toEqual([{ d: "2027-01-01 17:00" }]);
    await as(T1, `update grade_rules set days = 5 where school = 'Trường mẫu' and exam_form = 'tieu_luan'`);
    expect(await due()).toEqual([{ d: "2026-12-25 17:00" }]);
    // lớp tạo từ phân công không hiện trùng hạn nộp điểm
    await as(A9, `update classes set dept_section_id = $2, grade_due_override = null, exam_date = '2026-12-18' where id = $1`, [C, sec]);
    expect(await as(A9, `select * from my_grade_deadlines('2026-12-01', '2027-01-31')`)).toHaveLength(0);
  });

  it("lịch dạy chung: chỉ người bật chia sẻ, chỉ thành viên xem, không có dữ liệu SV", async () => {
    await as(A9, `insert into class_schedules (class_id, weekday, start_time, end_time, room) values ($1, 1, '07:00', '09:30', 'B.201')`, [C]);
    await as(A9, `update classes set start_date = '2026-11-30' where id = $1`, [C]);
    await as(A9, `select apply_class_schedule($1)`, [C]);
    const q = `select section_code, room from dept_teaching_schedule($1, '2026-11-30', '2026-12-31')`;
    expect(await as(T1, q, [D])).toHaveLength(0);
    await as(A9, `select dept_set_share_schedule($1, true)`, [D]);
    const rows = await as<{ section_code: string; room: string }>(T1, q, [D]);
    expect(rows.length).toBeGreaterThan(0);
    expect(rows[0]).toEqual({ section_code: "DEMO01", room: "B.201" });
    await expect(as(B9, q, [D])).rejects.toThrow(/thành viên/);
    await expect(as(B9, `select dept_set_share_schedule($1, true)`, [D])).rejects.toThrow(/thành viên/);
    await expect(as(T1, `select * from dept_teaching_schedule($1, '2026-01-01', '2026-12-31')`, [D])).rejects.toThrow(/quá dài/);
    expect(await as(T1, `select share_schedule from dept_members($1) where user_id = $2`, [D, A9])).toEqual([{ share_schedule: true }]);
  });

  it("Hôm nay: buổi chưa điểm danh, bài chưa chấm; chỉ lớp của mình", async () => {
    const t = today();
    await as(A9, `update sessions set date = $2::date - 2, counted = true where class_id = $1 and no = 15`, [C, t]);
    await as(A9, `delete from attendance where session_id in (select id from sessions where class_id = $1 and no = 15)`, [C]);
    const rows = await as<{ kind: string; section_code: string; n: number }>(A9, `select kind, section_code, n from my_today()`);
    expect(rows.find((r) => r.kind === "unmarked")).toMatchObject({ section_code: "DEMO01" });
    expect(await as(B9, `select * from my_today()`)).toHaveLength(0);
  });

  it("buổi dạy bù có giờ riêng: lịch dạy + link lịch xuất dùng giờ riêng; đổi ngày theo lịch cố định thì bỏ giờ riêng", async () => {
    await as(A9, `update sessions set date = '2027-01-09', start_time = '18:00', end_time = '20:30', room = 'P.501', note = 'Dạy bù' where class_id = $1 and no = 14`, [C]);
    expect(await as(A9, `select start_time::text, end_time::text, room from lecturer_agenda('2027-01-09', '2027-01-09') where kind = 'session'`))
      .toEqual([{ start_time: "18:00:00", end_time: "20:30:00", room: "P.501" }]);
    const token = (await as<{ t: string }>(A9, `select calendar_export_enable() t`))[0].t;
    const ev = await as<{ starts_at: Date; all_day: boolean }>(null, `select starts_at, all_day from calendar_export_items($1) where on_date = '2027-01-09'`, [token]);
    expect(ev[0].all_day).toBe(false);
    expect(new Date(ev[0].starts_at).toISOString()).toBe("2027-01-09T11:00:00.000Z");
    await as(A9, `update sessions set date = '2027-01-16' where class_id = $1 and no = 14`, [C]);
    expect(await as(A9, `select start_time, note from sessions where class_id = $1 and no = 14`, [C])).toEqual([{ start_time: null, note: null }]);
  });

  it("chạy lại file 0016 lần nữa vẫn được (thầy có thể đã chạy bản trước)", async () => {
    await db.exec(sql("0016_grade_due_shared_schedule.sql"));
    expect(await as(A9, `select count(*)::int n from grade_rules`)).toEqual([{ n: 4 }]);
  });
});

describe("0017: nhập phân công từ file, nội dung buổi học", () => {
  const A7 = "00000000-0000-0000-0000-0000000000b1"; // GV trong bộ môn
  const B7 = "00000000-0000-0000-0000-0000000000b2"; // GV ngoài bộ môn
  let D = "";
  let term = "";
  beforeAll(async () => {
    for (const [id, e] of [[A7, "gvb1@example.com"], [B7, "gvb2@example.com"]]) {
      await as(T1, `select admin_invite_lecturer($1)`, [e]);
      await signUp(id, e);
    }
    D = (await as<{ id: string }>(T1, `select create_department('BM Nhập phân công') id`))[0].id;
    await as(T1, `select dept_set_member($1, $2)`, [D, A7]);
    term = (await as<{ id: string }>(T1, `select dept_create_term($1, '2026-2027 HK2') id`, [D]))[0].id;
  });

  it("nhập hàng loạt: tạo môn + lớp + lịch; nhập lại thì cập nhật, không trùng; GV ngoài bộ môn chỉ ghi tên", async () => {
    await as(T1, `insert into dept_offerings (term_id, department_id, course_name) values ($1, $2, 'Marketing căn bản')`, [term, D]);
    const rows = [
      { course_code: "mar 101", course_name: "Marketing căn bản", credits: 3, section_code: "mk01 ", lecturer_id: A7, students: 60,
        schedule: [{ weekday: 1, period_from: 1, period_to: 4, room: "P.301" }, { weekday: 9 }], start_date: "2027-02-15", exam_form: "tieu_luan" },
      { course_code: "MAR101", course_name: "Marketing căn bản", section_code: "MK02", lecturer_id: B7, lecturer_name: "ThS. Khách mời" },
      { course_code: "MAR202", course_name: "Hành vi người tiêu dùng", section_code: "HV01", lecturer_name: "Cô Lan", schedule: "sai" },
      { course_name: "", section_code: "X" },
    ];
    expect(await as(T1, `select dept_import_sections($1, $2::jsonb) n`, [term, JSON.stringify(rows)])).toEqual([{ n: 3 }]);
    expect(await as(T1, `select course_code, course_name, credits::text from dept_offerings where term_id = $1 order by course_code`, [term]))
      .toEqual([{ course_code: "MAR101", course_name: "Marketing căn bản", credits: "3.0" }, { course_code: "MAR202", course_name: "Hành vi người tiêu dùng", credits: null }]);
    const secs = await as<Record<string, unknown>>(T1, `select section_code, lecturer_id, lecturer_name, students, schedule, start_date::text, exam_form
      from dept_sections s join dept_offerings o on o.id = s.offering_id where o.term_id = $1 order by section_code`, [term]);
    expect(secs).toEqual([
      { section_code: "HV01", lecturer_id: null, lecturer_name: "Cô Lan", students: null, schedule: null, start_date: null, exam_form: null },
      { section_code: "MK01", lecturer_id: A7, lecturer_name: null, students: 60,
        schedule: [{ weekday: 1, period_from: 1, period_to: 4, start_time: null, end_time: null, room: "P.301" }], start_date: "2027-02-15", exam_form: "tieu_luan" },
      { section_code: "MK02", lecturer_id: null, lecturer_name: "ThS. Khách mời", students: null, schedule: null, start_date: null, exam_form: null },
    ]);
    // nhập lại: cập nhật sĩ số, giữ GV, không thêm dòng
    await as(T1, `select dept_import_sections($1, $2::jsonb)`, [term, JSON.stringify([{ course_code: "MAR101", course_name: "Marketing căn bản", section_code: "MK01", students: 65 }])]);
    expect(await as(T1, `select count(*)::int n from dept_sections s join dept_offerings o on o.id = s.offering_id where o.term_id = $1`, [term])).toEqual([{ n: 3 }]);
    expect(await as(A7, `select students, lecturer_id from dept_sections where section_code = 'MK01'`)).toEqual([{ students: 65, lecturer_id: A7 }]);
    // GV thường không nhập được
    await expect(as(A7, `select dept_import_sections($1, '[]'::jsonb)`, [term])).rejects.toThrow(/trưởng \/ phó bộ môn/);
    await expect(as(B7, `select dept_import_sections($1, '[]'::jsonb)`, [term])).rejects.toThrow(/trưởng \/ phó bộ môn/);
  });

  it("nội dung buổi học: chủ lớp ghi được, GV khác không", async () => {
    const C = (await as<{ id: string }>(A7, `select create_demo_class() id`))[0].id;
    await as(A7, `update sessions set topic = 'Tổng quan marketing' where class_id = $1 and no = 1`, [C]);
    expect(await as(A7, `select topic from sessions where class_id = $1 and no = 1`, [C])).toEqual([{ topic: "Tổng quan marketing" }]);
    await as(B7, `update sessions set topic = 'x' where class_id = $1`, [C]);
    expect(await as(A7, `select count(*)::int n from sessions where class_id = $1 and topic = 'x'`, [C])).toEqual([{ n: 0 }]);
  });

  it("chạy lại file 0017 vẫn được", async () => {
    await db.exec(sql("0017_ai_dau_ky.sql"));
    expect(await as(T1, `select count(*)::int n from dept_offerings where term_id = $1`, [term])).toEqual([{ n: 2 }]);
  });
});

describe("0018: bảng tin lớp, kết thúc học kỳ, nhắc việc khi tắt app", () => {
  const A8 = "00000000-0000-0000-0000-0000000000c1"; // GV trong bộ môn
  let D = "";
  let term = "";
  let C = "";
  beforeAll(async () => {
    await as(T1, `select admin_invite_lecturer('gvc1@example.com')`);
    await signUp(A8, "gvc1@example.com");
    D = (await as<{ id: string }>(T1, `select create_department('BM Kết thúc') id`))[0].id;
    await as(T1, `select dept_set_member($1, $2)`, [D, A8]);
    term = (await as<{ id: string }>(T1, `select dept_create_term($1, '2026-2027 HK2') id`, [D]))[0].id;
    await as(T1, `select dept_import_sections($1, $2::jsonb)`, [term, JSON.stringify([{ course_code: "MAR555", course_name: "Môn kết thúc", section_code: "KT01", lecturer_id: A8 }])]);
    await as(T1, `select * from dept_sync_term_tasks($1)`, [term]);
    C = (await as<{ id: string }>(A8, `select create_demo_class() id`))[0].id;
    await as(A8, `update classes set dept_section_id = (select id from dept_sections where section_code = 'KT01') where id = $1`, [C]);
  });

  it("bảng tin: GV chủ lớp đăng / ghim; sinh viên của lớp đọc được; người khác không", async () => {
    const L = (await as<{ id: string }>(T1, `select id from classes where section_code = 'MAR42109'`))[0].id;
    await as(T1, `insert into class_posts (class_id, body, pinned) values ($1, 'Tuần sau nghỉ, học bù T7', true)`, [L]);
    expect(await as(S1, `select body, pinned from class_posts`)).toEqual([{ body: "Tuần sau nghỉ, học bù T7", pinned: true }]);
    expect(await as(T2, `select * from class_posts`)).toHaveLength(0);
    await expect(as(T2, `insert into class_posts (class_id, body) values ($1, 'x')`, [L])).rejects.toThrow(/row-level security/);
    await expect(as(S1, `insert into class_posts (class_id, body) values ($1, 'x')`, [L])).rejects.toThrow(/row-level security/);
    await expect(as(T1, `insert into class_posts (class_id, body) values ($1, '  ')`, [L])).rejects.toThrow(/check/);
    expect(await as(T1, `select created_by from class_posts`)).toEqual([{ created_by: T1 }]);
  });

  it("kết thúc học kỳ: đánh dấu bước, tự tick việc bộ môn mình phụ trách; bỏ đánh dấu thì mở lại", async () => {
    const st = async (p: string) => (await as<{ status: string }>(A8, `select status from dept_tasks where term_id = $1 and title like $2`, [term, p]))[0].status;
    const r = await as<{ v: Record<string, string> }>(A8, `select class_closeout_mark($1, 'gk', true) v`, [C]);
    expect(Object.keys(r[0].v)).toEqual(["gk"]);
    expect(await st("Nộp điểm giữa kỳ%")).toBe("done");
    await as(A8, `select class_closeout_mark($1, 'de_thi', true)`, [C]);
    expect(await st("Nộp đề thi%")).toBe("done");
    await as(A8, `select class_closeout_mark($1, 'he_thong', true)`, [C]);
    await as(A8, `select class_closeout_mark($1, 'gk', false)`, [C]);
    expect(await st("Nộp điểm giữa kỳ%")).toBe("todo");
    expect(Object.keys((await as<{ closeout: object }>(A8, `select closeout from classes where id = $1`, [C]))[0].closeout).sort()).toEqual(["de_thi", "he_thong"]);
    await expect(as(T2, `select class_closeout_mark($1, 'gk', true)`, [C])).rejects.toThrow(/quyền/);
    await expect(as(A8, `select class_closeout_mark($1, 'xyz', true)`, [C])).rejects.toThrow(/Bước/);
  });

  it("nhắc việc khi tắt app: đăng ký thiết bị, push_run cần đúng mã, không gửi lại, bỏ thiết bị hỏng", async () => {
    await as(A8, `select push_subscribe('https://push.example.com/a', 'p256', 'au', 'iPhone')`);
    await expect(as(S1, `select push_subscribe('https://push.example.com/s', 'p', 'a')`)).rejects.toThrow(/giảng viên/);
    expect(await as(A8, `select endpoint from push_subscriptions`)).toEqual([{ endpoint: "https://push.example.com/a" }]);
    expect(await as(T2, `select * from push_subscriptions`)).toHaveLength(0);
    await expect(as(null, `select * from push_config`)).rejects.toThrow(/permission/);
    await expect(as(A8, `select * from push_config`)).rejects.toThrow(/permission/);
    await db.query(`insert into notifications (user_id, kind, title, body, link) values ($1, 'task', 'Việc mới', 'BM', '/bo-mon')`, [A8]);
    await db.query(`insert into notifications (user_id, kind, title) values ($1, 'task', 'Người không có thiết bị')`, [T2]);
    await expect(as(null, `select * from push_run('sai')`)).rejects.toThrow(/Sai mã/);
    const secret = (await db.query<{ secret: string }>(`select secret from push_config`)).rows[0].secret;
    expect(secret).toMatch(/^[0-9a-f]{64}$/);
    const rows = await as<{ title: string; endpoint: string }>(null, `select title, endpoint from push_run($1)`, [secret]);
    expect(rows.map((x) => x.title)).toContain("Việc mới");
    expect(rows.every((x) => x.endpoint === "https://push.example.com/a")).toBe(true);
    expect(await as(null, `select * from push_run($1)`, [secret])).toHaveLength(0);
    expect(await as(null, `select push_drop($1, array['https://push.example.com/a']) n`, [secret])).toEqual([{ n: 1 }]);
    const s = await as<{ devices: number; last_sent: number }>(T1, `select devices, last_sent from admin_push_status()`);
    expect(s[0].devices).toBe(0);
    await expect(as(A8, `select * from admin_push_status()`)).rejects.toThrow(/quản trị/);
  });

  it("chạy lại file 0018 vẫn được, giữ mã bí mật", async () => {
    const before = (await db.query<{ secret: string }>(`select secret from push_config`)).rows[0].secret;
    await db.exec(sql("0018_hoan_thien.sql"));
    expect((await db.query<{ secret: string }>(`select secret from push_config`)).rows[0].secret).toBe(before);
  });
});

describe("0019: lịch đồng bộ nền, việc của tôi, email thành việc", () => {
  const A9 = "00000000-0000-0000-0000-0000000000d1"; // GV
  let secret = "";
  beforeAll(async () => {
    await as(T1, `select admin_invite_lecturer('gvd1@example.com')`);
    await signUp(A9, "gvd1@example.com");
    secret = (await db.query<{ secret: string }>(`select secret from push_config`)).rows[0].secret;
    await db.exec(sql("0019_lich_mail_tu_dong.sql")); // kiểm thử 0018 vừa chạy lại file 0018 (push_run bản cũ): chạy lại 0019 như thứ tự thật
  });

  it("lịch ngoài: cron lấy lịch cũ bằng mã, lưu thay chủ lịch; sai mã bị chặn; tối đa 10 lịch", async () => {
    const f = (await as<{ id: string }>(A9, `insert into calendar_feeds (name, url) values ('Outlook trường', 'https://outlook.example.com/a.ics') returning id`))[0].id;
    await expect(as(null, `select * from cal_cron_feeds('sai')`)).rejects.toThrow(/Sai mã/);
    const due = await as<{ id: string; url: string }>(null, `select * from cal_cron_feeds($1)`, [secret]);
    expect(due.map((x) => x.id)).toContain(f);
    const ev = [{ uid: "u1", title: "Họp khoa", starts_at: "2026-12-20T02:00:00Z", ends_at: "2026-12-20T03:00:00Z" }];
    expect(await as(null, `select cal_cron_store($1, $2, $3::jsonb) n`, [secret, f, JSON.stringify(ev)])).toEqual([{ n: 1 }]);
    expect(await as(A9, `select title from calendar_events`)).toEqual([{ title: "Họp khoa" }]);
    expect(await as(T2, `select * from calendar_events where feed_id = $1`, [f])).toHaveLength(0);
    expect((await as<{ id: string }>(null, `select * from cal_cron_feeds($1)`, [secret])).map((x) => x.id)).not.toContain(f);
    await expect(as(null, `select cal_cron_store('sai', $1, '[]'::jsonb)`, [f])).rejects.toThrow(/Sai mã/);
    // auth.uid() trả về như cũ sau khi lưu thay
    expect(await as(null, `select cal_cron_store($1, $2, '[]'::jsonb) n, auth.uid() u`, [secret, f])).toEqual([{ n: 0, u: null }]);
    for (let i = 2; i <= 10; i++) await as(A9, `insert into calendar_feeds (name, url) values ('L', $1)`, [`https://x.example.com/${i}.ics`]);
    await expect(as(A9, `insert into calendar_feeds (name, url) values ('L', 'https://x.example.com/11.ics')`)).rejects.toThrow(/Tối đa 10/);
  });

  it("việc của tôi: chỉ chủ thấy; sự kiện phải có giờ bắt đầu; nhắc 24 giờ tới", async () => {
    await as(A9, `insert into my_items (kind, title, starts_at) values ('task', 'Nộp minh chứng', now() + interval '3 hours'), ('task', 'Việc chưa có hạn', null)`);
    await expect(as(A9, `insert into my_items (kind, title) values ('event', 'Sự kiện thiếu giờ')`)).rejects.toThrow(/check/);
    expect(await as(T2, `select * from my_items`)).toHaveLength(0);
    await expect(as(S1, `insert into my_items (kind, title) values ('task', 'x')`)).rejects.toThrow(/row-level security/);
    expect(await as(A9, `select refresh_item_reminders() n`)).toEqual([{ n: 1 }]);
    expect(await as(A9, `select refresh_item_reminders() n`)).toEqual([{ n: 0 }]);
    expect((await as<{ title: string }>(A9, `select title from notifications where kind = 'task_due'`)).map((x) => x.title)).toContain("Hạn việc: Nộp minh chứng");
  });

  it("email: nhận bằng mã, chống trùng, tự tạo việc + báo chuông; tắt tự tạo thì chờ duyệt", async () => {
    await expect(as(S1, `select mail_inbox_enable()`)).rejects.toThrow(/giảng viên/);
    const tok = (await as<{ t: string }>(A9, `select mail_inbox_enable() t`))[0].t;
    expect(tok).toMatch(/^[0-9a-f]{64}$/);
    expect(await as(T2, `select * from mail_inboxes`)).toHaveLength(0);
    await expect(as(A9, `update mail_inboxes set token = 'x'`)).rejects.toThrow(/permission/);
    const msgs = [{ id: "m1", from: "Phòng Đào tạo <pdt@vhu.edu.vn>", subject: "Nộp đề thi", date: "2026-12-14T01:00:00Z", text: "Hạn 20/12" }];
    await expect(as(null, `select * from mail_ingest('sai', $1::jsonb)`, [JSON.stringify(msgs)])).rejects.toThrow(/Sai mã/);
    const got = await as<{ mail_id: string; message_id: string; auto_create: boolean }>(null, `select * from mail_ingest($1, $2::jsonb)`, [tok, JSON.stringify(msgs)]);
    expect(got).toHaveLength(1);
    expect(got[0].auto_create).toBe(true);
    expect(await as(null, `select * from mail_ingest($1, $2::jsonb)`, [tok, JSON.stringify(msgs)])).toHaveLength(0);
    const items = [{ kind: "task", title: "Nộp đề thi cuối kỳ", starts_at: "2026-12-20T10:00:00Z", priority: "high" }, { kind: "event", title: "Sự kiện thiếu giờ" }];
    await expect(as(null, `select mail_store($1, 'x', '[]'::jsonb, null, null, 'sai')`, [got[0].mail_id])).rejects.toThrow(/quyền/);
    await expect(as(T2, `select mail_store($1, 'x', '[]'::jsonb)`, [got[0].mail_id])).rejects.toThrow(/quyền/);
    expect(await as(null, `select mail_store($1, 'PĐT yêu cầu nộp đề', $2::jsonb, null, null, $3) n`, [got[0].mail_id, JSON.stringify(items), tok])).toEqual([{ n: 1 }]);
    const m = await as<{ status: string; body: string | null; created_count: number }>(A9, `select status, body, created_count from mail_items`);
    expect(m).toEqual([{ status: "done", body: null, created_count: 1 }]);
    expect(await as(A9, `select title, priority, source from my_items where mail_id is not null`)).toEqual([{ title: "Nộp đề thi cuối kỳ", priority: "high", source: "mail" }]);
    expect((await as<{ title: string }>(A9, `select title from notifications where ref_id like 'mail:%'`))[0].title).toBe("Từ email: Nộp đề thi");

    await as(A9, `select mail_inbox_set_auto(false)`);
    const g2 = await as<{ mail_id: string }>(null, `select * from mail_ingest($1, $2::jsonb, 'outlook')`, [tok, JSON.stringify([{ id: "m2", subject: "Họp", text: "..." }])]);
    await as(null, `select mail_store($1, 'Mời họp', $2::jsonb, null, null, $3)`, [g2[0].mail_id, JSON.stringify([{ kind: "event", title: "Họp khoa", starts_at: "2026-12-21T02:00:00Z" }]), tok]);
    const p = await as<{ status: string; suggestions: unknown[]; source: string }>(A9, `select status, suggestions, source from mail_items where id = $1`, [g2[0].mail_id]);
    expect(p[0].status).toBe("pending");
    expect(p[0].source).toBe("outlook");
    expect(p[0].suggestions).toHaveLength(1);
    // duyệt trong app (phiên của chủ email): tạo luôn
    expect(await as(A9, `select mail_store($1, 'Mời họp', suggestions, null, true) n from mail_items where id = $1`, [g2[0].mail_id])).toEqual([{ n: 1 }]);
    // AI lỗi: giữ nội dung để đọc lại
    const g3 = await as<{ mail_id: string }>(null, `select * from mail_ingest($1, $2::jsonb)`, [tok, JSON.stringify([{ id: "m3", subject: "Lỗi", text: "nội dung" }])]);
    await as(null, `select mail_store($1, null, null, 'AI hết lượt', null, $2)`, [g3[0].mail_id, tok]);
    expect(await as(A9, `select status, body from mail_items where id = $1`, [g3[0].mail_id])).toEqual([{ status: "error", body: "nội dung" }]);
    // tạo mã mới → mã cũ hết hiệu lực
    await as(A9, `select mail_inbox_enable()`);
    await expect(as(null, `select * from mail_ingest($1, '[]'::jsonb)`, [tok])).rejects.toThrow(/Sai mã/);
  });

  it("push_run tạo cả nhắc Việc của tôi; chạy lại file 0019 vẫn được", async () => {
    await as(A9, `select push_subscribe('https://push.example.com/d', 'p', 'a')`);
    await as(A9, `insert into my_items (kind, title, starts_at, location) values ('event', 'Hội thảo khoa', now() + interval '5 hours', 'Hội trường A')`);
    const rows = await as<{ title: string }>(null, `select title from push_run($1)`, [secret]);
    expect(rows.map((x) => x.title)).toContain("Sắp tới: Hội thảo khoa");
    await db.exec(sql("0019_lich_mail_tu_dong.sql"));
    expect(await as(A9, `select count(*)::int n from my_items`)).toEqual([{ n: 5 }]);
  });
});

describe("0020: email tự đọc lại khi Gemini lỗi", () => {
  const A9 = "00000000-0000-0000-0000-0000000000d1"; // GV ở phần 0019
  let secret = "";
  let tok = "";
  beforeAll(async () => {
    secret = (await db.query<{ secret: string }>(`select secret from push_config`)).rows[0].secret;
    await db.exec(sql("0020_email_tu_doc_lai.sql")); // phần 0019 vừa chạy lại file 0019 (mail_store bản cũ)
    tok = (await as<{ t: string }>(A9, `select mail_inbox_enable() t`))[0].t;
    await as(A9, `select mail_inbox_set_auto(true)`); // phần 0019 tắt tự tạo
  });

  it("cron lấy email lỗi / chờ đọc bằng mã, giữ chỗ, lỗi thì giãn cách, đọc được thì xong", async () => {
    const g = await as<{ mail_id: string }>(null, `select * from mail_ingest($1, $2::jsonb)`, [tok, JSON.stringify([{ id: "r1", subject: "Nộp minh chứng", text: "Hạn 22/12" }])]);
    const id = g[0].mail_id;
    await expect(as(null, `select * from mail_cron_pending('sai')`)).rejects.toThrow(/Sai mã/);
    await expect(as(null, `select mail_cron_store('sai', $1, 'x', '[]'::jsonb)`, [id])).rejects.toThrow(/Sai mã/);
    const due = await as<{ id: string; body: string; subject: string }>(null, `select * from mail_cron_pending($1)`, [secret]);
    expect(due.find((x) => x.id === id)).toMatchObject({ subject: "Nộp minh chứng", body: "Hạn 22/12" });
    // đang giữ chỗ: lần chạy sau không lấy trùng
    expect((await as<{ id: string }>(null, `select * from mail_cron_pending($1)`, [secret])).map((x) => x.id)).not.toContain(id);
    // Gemini quá tải → lỗi lần 1, hẹn đọc lại sau ~5 phút
    expect(await as(null, `select mail_cron_store($1, $2, null, null, 'Gemini đang quá tải') n`, [secret, id])).toEqual([{ n: 0 }]);
    const e = await as<{ status: string; attempts: number; mins: number }>(A9,
      `select status, attempts, round(extract(epoch from next_try_at - now()) / 60)::int mins from mail_items where id = $1`, [id]);
    expect(e).toEqual([{ status: "error", attempts: 1, mins: 5 }]);
    // lỗi lần 2 → 10 phút
    await as(null, `select mail_cron_store($1, $2, null, null, 'x')`, [secret, id]);
    expect(await as(A9, `select round(extract(epoch from next_try_at - now()) / 60)::int mins from mail_items where id = $1`, [id])).toEqual([{ mins: 10 }]);
    // tới giờ → lấy lại; đọc được → tạo việc, xoá nội dung, hết hẹn
    await db.query(`update mail_items set next_try_at = now() - interval '1 minute' where id = $1`, [id]);
    expect((await as<{ id: string }>(null, `select * from mail_cron_pending($1)`, [secret])).map((x) => x.id)).toContain(id);
    const items = [{ kind: "task", title: "Nộp minh chứng", starts_at: "2026-12-22T10:00:00Z" }];
    expect(await as(null, `select mail_cron_store($1, $2, 'Nộp minh chứng', $3::jsonb) n`, [secret, id, JSON.stringify(items)])).toEqual([{ n: 1 }]);
    expect(await as(A9, `select status, body, next_try_at, created_count from mail_items where id = $1`, [id]))
      .toEqual([{ status: "done", body: null, next_try_at: null, created_count: 1 }]);
    expect(await as(null, `select auth.uid() u`)).toEqual([{ u: null }]);
  });

  it("thôi tự đọc sau 8 lần lỗi hoặc email quá 7 ngày; hộp thư tắt thì bỏ qua", async () => {
    const g = await as<{ mail_id: string; message_id: string }>(null, `select * from mail_ingest($1, $2::jsonb)`,
      [tok, JSON.stringify([{ id: "r2", subject: "A", text: "a" }, { id: "r3", subject: "B", text: "b" }])]);
    const [a, b] = ["r2", "r3"].map((m) => g.find((x) => x.message_id === m)!.mail_id);
    await db.query(`update mail_items set status = 'error', attempts = 7 where id = $1`, [a]);
    await as(null, `select mail_cron_store($1, $2, null, null, 'x')`, [secret, a]);
    expect(await as(A9, `select attempts, next_try_at from mail_items where id = $1`, [a])).toEqual([{ attempts: 8, next_try_at: null }]);
    await db.query(`update mail_items set created_at = now() - interval '8 days' where id = $1`, [b]);
    const due = (await as<{ id: string }>(null, `select * from mail_cron_pending($1)`, [secret])).map((x) => x.id);
    expect(due).not.toContain(a);
    expect(due).not.toContain(b);
    // bấm "Đọc lại" trong app vẫn được (phiên của chủ email)
    expect(await as(A9, `select mail_store($1, 'A', '[]'::jsonb) n`, [a])).toEqual([{ n: 0 }]);
    await db.query(`delete from mail_inboxes where user_id = $1`, [A9]);
    expect(await as(null, `select mail_cron_store($1, $2, 'B', '[]'::jsonb) n`, [secret, b])).toEqual([{ n: 0 }]);
  });

  it("chạy lại file 0020 vẫn được", async () => {
    await db.exec(sql("0020_email_tu_doc_lai.sql"));
    expect(await as(A9, `select count(*)::int n from mail_items where attempts = 8`)).toEqual([{ n: 1 }]);
  });
});

describe("0021: hỏi đáp tự động cho sinh viên cố vấn", () => {
  const Q2 = "00000000-0000-0000-0000-0000000000e2"; // giảng viên trong bộ môn
  const Q3 = "00000000-0000-0000-0000-0000000000e3"; // giảng viên ngoài bộ môn
  let D = "";
  let C = "";
  let code = "";
  let F = "";
  beforeAll(async () => {
    await as(T1, `select admin_invite_lecturer('q2@example.com'), admin_invite_lecturer('q3@example.com')`);
    await signUp(Q2, "q2@example.com");
    await signUp(Q3, "q3@example.com");
    D = (await as<{ id: string }>(T1, `select create_department('BM Hỏi đáp') id`))[0].id;
    await as(T1, `select dept_set_member($1, $2)`, [D, Q2]);
    C = (await as<{ id: string }>(T1, `select qa_create_channel('Cố vấn K25', $1, 'Hỏi về học vụ') id`, [D]))[0].id;
    code = (await as<{ code: string }>(T1, `select code from qa_channels where id = $1`, [C]))[0].code;
    F = (await as<{ id: string }>(T1, `insert into qa_faqs (channel_id, question, answer, topic)
      values ($1, 'Bao nhiêu tín chỉ thì tốt nghiệp?', '122 tín chỉ', 'Tốt nghiệp') returning id`, [C]))[0].id;
  });

  it("chỉ giảng viên của trang (chủ trang, thành viên bộ môn) thấy trang; sinh viên chỉ thấy câu hỏi thường gặp đã đăng", async () => {
    expect(code).toMatch(/^[0-9a-f]{10}$/);
    expect(await as(Q2, `select name, can_manage, pending from qa_my_channels()`)).toEqual([{ name: "Cố vấn K25", can_manage: false, pending: 0 }]);
    expect(await as(Q3, `select * from qa_my_channels()`)).toHaveLength(0);
    expect(await as(Q3, `select * from qa_faqs`)).toHaveLength(0);
    await expect(as(Q3, `insert into qa_faqs (channel_id, question, answer) values ($1, 'abc?', 'x')`, [C])).rejects.toThrow(/row-level security/);
    await expect(as(Q3, `select * from qa_list($1)`, [C])).rejects.toThrow(/không phải giảng viên/);
    await expect(as(Q2, `select qa_update_channel($1, 'x', null, true, true, $2)`, [C, D])).rejects.toThrow(/trưởng bộ môn/);
    await as(T1, `insert into qa_faqs (channel_id, question, answer, published) values ($1, 'Nháp?', 'chưa đăng', false)`, [C]);
    const pub = await as<{ p: { faqs: { question: string }[] } }>(null, `select qa_channel_public($1) p`, [code]);
    expect(pub[0].p.faqs.map((f) => f.question)).toEqual(["Bao nhiêu tín chỉ thì tốt nghiệp?"]);
    expect(await as(null, `select qa_channel_public('khongco') p`)).toEqual([{ p: null }]);
    await expect(as(null, `select * from qa_questions`)).rejects.toThrow(/permission denied/);
    await expect(as(null, `select * from qa_list($1)`, [C])).rejects.toThrow(/permission denied/);
  });

  it("AI trả lời được → tự động; không trả lời được → hàng chờ + báo chuông giảng viên của trang", async () => {
    const a = (await as<{ id: string; token: string; status: string }>(null, `select * from qa_ask($1, 'Em cần bao nhiêu tín chỉ để tốt nghiệp ạ?', 'Lớp 25MAR1')`, [code]))[0];
    expect(a.status).toBe("ai_wait");
    const kb = await as<{ kb: { faqs: { id: string }[]; sources: unknown[] } }>(null, `select qa_kb($1) kb`, [a.token]);
    expect(kb[0].kb.faqs.map((f) => f.id)).toEqual([F]);
    expect(await as(null, `select qa_store_ai($1, true, 'Bạn cần 122 tín chỉ.', array[$2]::uuid[]) s`, [a.token, F])).toEqual([{ s: "auto" }]);
    expect(await as(null, `select qa_store_ai($1, false) s`, [a.token])).toEqual([{ s: "auto" }]); // lưu 1 lần
    expect(await as(null, `select qa_kb($1) kb`, [a.token])).toEqual([{ kb: null }]);
    expect(await as(T1, `select hits from qa_faqs where id = $1`, [F])).toEqual([{ hits: 1 }]);
    expect(await as(null, `select status, ai_answer from qa_tickets(array[$1])`, [a.token])).toEqual([{ status: "auto", ai_answer: "Bạn cần 122 tín chỉ." }]);

    const b = (await as<{ id: string; token: string }>(null, `select * from qa_ask($1, 'Điểm giữa kỳ của em bị sai, thầy xem giúp', null)`, [code]))[0];
    expect(await as(null, `select qa_store_ai($1, false, null, '{}', 'hỏi điểm cá nhân') s`, [b.token])).toEqual([{ s: "pending" }]);
    const n = await db.query<{ user_id: string; body: string }>(`select user_id, body from notifications where kind = 'qa' order by user_id`);
    expect(n.rows).toEqual([
      { user_id: T1, body: "Cố vấn K25 · AI: hỏi điểm cá nhân" },
      { user_id: Q2, body: "Cố vấn K25 · AI: hỏi điểm cá nhân" },
    ]);
    expect(await as(Q2, `select question, status from qa_list($1, 'pending')`, [C])).toEqual([{ question: "Điểm giữa kỳ của em bị sai, thầy xem giúp", status: "pending" }]);

    // Q2 nhận trả lời (giữ chỗ 30 phút) → giảng viên khác không nhận trùng
    await as(Q2, `select qa_claim($1)`, [b.id]);
    await expect(as(T1, `select qa_claim($1)`, [b.id])).rejects.toThrow(/đang trả lời/);
    const faq = await as<{ f: string }>(Q2, `select qa_answer($1, 'Bạn gửi đơn phúc khảo ở phòng đào tạo.', true, 'Điểm bị sai thì làm sao?', 'Điểm') f`, [b.id]);
    expect(faq[0].f).toBeTruthy();
    expect(await as(T1, `select question, source, published from qa_faqs where id = $1`, [faq[0].f]))
      .toEqual([{ question: "Điểm bị sai thì làm sao?", source: "answer", published: true }]);
    expect((await db.query(`select 1 from notifications where kind = 'qa' and read_at is null`)).rows).toHaveLength(0);
    expect(await as(null, `select status, answer from qa_tickets(array[$1])`, [b.token]))
      .toEqual([{ status: "answered", answer: "Bạn gửi đơn phúc khảo ở phòng đào tạo." }]);

    // "Chưa rõ" → quay lại hàng chờ, báo lại; "Đã rõ" → đóng
    expect(await as(null, `select qa_feedback($1, false, 'Phòng đào tạo ở đâu ạ?') s`, [b.token])).toEqual([{ s: "pending" }]);
    expect(await as(null, `select qa_feedback($1, true) s`, [a.token])).toEqual([{ s: "closed" }]);
    const q = await as<{ question: string; followups: number }>(Q2, `select question, followups from qa_list($1, 'pending')`, [C]);
    expect(q).toEqual([{ question: "Điểm giữa kỳ của em bị sai, thầy xem giúp\n\nHỏi thêm: Phòng đào tạo ở đâu ạ?", followups: 1 }]);
    expect((await db.query(`select 1 from notifications where kind = 'qa' and read_at is null`)).rows).toHaveLength(2);
  });

  it("tắt chuông, tắt AI, câu kẹt quá 3 phút chuyển hàng chờ, đổi link, sai mã", async () => {
    await as(Q2, `select qa_set_notify($1, false)`, [C]);
    expect(await as(Q2, `select notify from qa_my_channels()`)).toEqual([{ notify: false }]);
    await as(T1, `select qa_update_channel($1, 'Cố vấn K25', null, true, false, $2)`, [C, D]);
    const c = (await as<{ id: string; status: string }>(null, `select * from qa_ask($1, 'Không có AI thì sao ạ?')`, [code]))[0];
    expect(c.status).toBe("pending");
    expect((await db.query(`select user_id from notifications where kind = 'qa' and ref_id like 'qa:' || $1 || '%'`, [c.id])).rows)
      .toEqual([{ user_id: T1 }]);

    await as(T1, `select qa_update_channel($1, 'Cố vấn K25', null, true, true, $2)`, [C, D]);
    const d = (await as<{ id: string; token: string }>(null, `select * from qa_ask($1, 'Câu hỏi bị kẹt nè')`, [code]))[0];
    await db.query(`update qa_questions set created_at = now() - interval '4 minutes' where id = $1`, [d.id]);
    expect(await as(null, `select status from qa_tickets(array[$1])`, [d.token])).toEqual([{ status: "pending" }]);

    await expect(as(null, `select * from qa_ask($1, 'abc')`, [code])).rejects.toThrow(/quá ngắn/);
    const neo = (await as<{ c: string }>(T1, `select qa_regen_code($1) c`, [C]))[0].c;
    expect(neo).not.toBe(code);
    await expect(as(null, `select * from qa_ask($1, 'Link cũ còn hỏi được không?')`, [code])).rejects.toThrow(/Không tìm thấy/);
    expect(await as(null, `select status from qa_tickets(array[$1])`, [d.token])).toEqual([{ status: "pending" }]); // mã câu hỏi vẫn xem được
    await expect(as(Q3, `select qa_regen_code($1)`, [C])).rejects.toThrow(/trưởng bộ môn/);
  });

  it("chạy lại file 0021 vẫn được", async () => {
    await db.exec(sql("0021_hoi_dap.sql"));
    expect(await as(T1, `select count(*)::int n from qa_faqs where channel_id = $1`, [C])).toEqual([{ n: 3 }]);
  });
});

describe("0022: dọn cảnh báo an toàn / hiệu năng", () => {
  const T5 = "00000000-0000-0000-0000-000000002201";
  // Kiểm thử phần trước chạy lại vài file cũ (create or replace xoá search_path): chạy lại 0022 như thứ tự thật.
  beforeAll(async () => {
    await db.exec(sql("0022_an_toan_hieu_nang.sql"));
  });
  it("mọi hàm của app đều cố định search_path", async () => {
    const left = await db.query<{ f: string }>(`select p.oid::regprocedure::text f from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and p.prokind in ('f', 'p')
        and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')
        and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) c where c like 'search_path=%')`);
    expect(left.rows).toEqual([]);
  });

  it("khoá ngoại nào cũng có chỉ mục", async () => {
    const r = await db.query<{ c: string }>(`select c.conname c from pg_constraint c
      where c.contype = 'f' and c.connamespace = 'public'::regnamespace
        and not exists (select 1 from pg_index i where i.indrelid = c.conrelid and (i.indkey::int2[])[0:array_length(c.conkey, 1) - 1] @> c.conkey)`);
    expect(r.rows).toEqual([]);
  });

  it("không tạo chỉ mục trùng (hai chỉ mục cùng bảng, cùng cột)", async () => {
    const r = await db.query<{ t: string }>(`select indrelid::regclass::text t from pg_index i join pg_class c on c.oid = i.indrelid
      where c.relnamespace = 'public'::regnamespace group by indrelid, indkey::text, indexprs::text, indpred::text having count(*) > 1`);
    expect(r.rows).toEqual([]);
  });

  it("trigger thông báo vẫn chạy dù không ai gọi thẳng được; phiên bản database = 22", async () => {
    await as(T1, `select admin_invite_lecturer('gv5@example.com')`);
    await signUp(T5, "gv5@example.com");
    const D = (await as<{ id: string }>(T1, `select create_department('BM 0022') id`))[0].id;
    await as(T1, `select dept_set_member($1, $2)`, [D, T5]);
    const t = (await as<{ id: string }>(T1, `insert into dept_tasks (department_id, title) values ($1, 'Rà 0022') returning id`, [D]))[0].id;
    await as(T1, `insert into dept_task_assignees values ($1, $2)`, [t, T5]);
    expect(await as(T5, `select title from notifications where title ~ 'Rà 0022'`)).toEqual([{ title: "Được giao việc: Rà 0022" }]);
    await expect(as(null, `select notify_task_assigned()`)).rejects.toThrow(/permission/);
    await expect(as(T1, `select notify_task_assigned()`)).rejects.toThrow(/permission/);
    expect(await as(T1, `select app_schema_version() v`)).toEqual([{ v: 22 }]);
    await expect(as(null, `select app_schema_version()`)).rejects.toThrow(/permission/);
  });

  it("chạy lại file 0022 vẫn được, và chạy được trên database chưa có 0021", async () => {
    await db.exec(sql("0022_an_toan_hieu_nang.sql"));
    expect(sql("0022_an_toan_hieu_nang.sql")).not.toMatch(/qa_/);
  });
});

describe("0023: việc kiểu Notion + báo cáo tháng", () => {
  const G1 = "00000000-0000-0000-0000-000000002301"; // GV làm báo cáo
  const G2 = "00000000-0000-0000-0000-000000002302"; // GV khác cùng bộ môn
  let D = "";
  // Phần trước chạy lại file cũ (0019 tạo lại bảng / hàm): chạy lại 0023 như thứ tự thật.
  beforeAll(async () => {
    await db.exec(sql("0023_viec_bao_cao.sql"));
    await as(T1, `select admin_invite_lecturer('gv2301@example.com'), admin_invite_lecturer('gv2302@example.com')`);
    await signUp(G1, "gv2301@example.com");
    await signUp(G2, "gv2302@example.com");
    D = (await as<{ id: string }>(T1, `select create_department('BM 0023') id`))[0].id;
    await as(T1, `select dept_set_member($1, $2), dept_set_member($1, $3)`, [D, G1, G2]);
  });

  it("loại việc riêng: chỉ người tạo thấy, không gắn được loại của người khác", async () => {
    const ty = (await as<{ id: string }>(G1, `insert into my_item_types (name, in_report) values ('Học cá nhân', true) returning id`))[0].id;
    expect(await as(G2, `select * from my_item_types`)).toHaveLength(0);
    await expect(as(G2, `insert into my_items (kind, title, type_id) values ('task', 'x', $1)`, [ty])).rejects.toThrow(/Loại việc/);
    await expect(as(S1, `insert into my_item_types (name) values ('x')`)).rejects.toThrow(/row-level security/);
    const it = (await as<{ status: string }>(G1, `insert into my_items (kind, title, type_id) values ('task', 'Đọc tài liệu NCS', $1) returning status`, [ty]))[0];
    expect(it.status).toBe("todo");
  });

  it("trạng thái và done_at luôn khớp, kể cả khi app cũ chỉ đổi done_at", async () => {
    const id = (await as<{ id: string }>(G1, `insert into my_items (kind, title) values ('task', 'Viết đề cương') returning id`))[0].id;
    expect(await as(G1, `update my_items set status = 'doing' where id = $1 returning status, done_at`, [id])).toEqual([{ status: "doing", done_at: null }]);
    const r = await as<{ status: string; done_at: string | null }>(G1, `update my_items set done_at = now() where id = $1 returning status, done_at`, [id]);
    expect(r[0].status).toBe("done");
    expect(await as(G1, `update my_items set done_at = null where id = $1 returning status`, [id])).toEqual([{ status: "todo" }]);
    const d = await as<{ done_at: string | null }>(G1, `update my_items set status = 'done' where id = $1 returning done_at`, [id]);
    expect(d[0].done_at).not.toBeNull();
    await expect(as(G1, `update my_items set status = 'xong' where id = $1`, [id])).rejects.toThrow(/check/);
  });

  it("việc bộ môn: chỉ người phụ trách tự tick vào báo cáo của mình", async () => {
    const t = (await as<{ id: string }>(G1, `insert into dept_tasks (department_id, title) values ($1, 'Rà đề cương học phần') returning id`, [D]))[0].id;
    await as(G1, `insert into dept_task_assignees (task_id, user_id) values ($1, $2), ($1, $3)`, [t, G1, G2]);
    await as(G1, `select dept_task_set_report($1, true)`, [t]);
    await expect(as(T2, `select dept_task_set_report($1, true)`, [t])).rejects.toThrow(/người phụ trách/);
    await expect(as(null, `select dept_task_set_report($1, true)`, [t])).rejects.toThrow(/permission/);
    // sửa thẳng bảng không được (không có chính sách update)
    await as(G2, `update dept_task_assignees set in_report = true where task_id = $1`, [t]);
    expect(await as(G1, `select user_id, in_report from dept_task_assignees where task_id = $1 order by user_id`, [t]))
      .toEqual([{ user_id: G1, in_report: true }, { user_id: G2, in_report: false }]);
  });

  it("báo cáo tháng: buổi đã dạy (bỏ buổi nghỉ, buổi chưa tới) + chỉ việc đã tick", async () => {
    const sem = (await as<{ id: string }>(G1, `select ensure_semester('2026-2027 HK1') id`))[0].id;
    const C = (await as<{ id: string }>(G1, `select create_class($1, 'MKT201', 'Marketing dịch vụ', 'BC2301', null, 'ĐH Hùng Vương', 15::smallint) id`, [sem]))[0].id;
    await as(G1, `update sessions set date = current_date - 3, topic = 'Chương 1' where class_id = $1 and no = 1`, [C]);
    await as(G1, `update sessions set date = current_date - 2, note = 'Nghỉ (chưa có lịch bù)' where class_id = $1 and no = 2`, [C]);
    await as(G1, `update sessions set date = current_date + 2 where class_id = $1 and no = 3`, [C]);
    await as(G1, `insert into my_items (kind, title, in_report, status) values ('task', 'Báo cáo hội thảo', true, 'done'), ('task', 'Việc không tick', false, 'done'),
      ('task', 'Đang viết bài báo', true, 'doing')`);
    const from = "2026-01-01";
    const to = "2099-12-31";
    await expect(as(G1, `select my_report($1, $2)`, [from, to])).rejects.toThrow(/tối đa 3 tháng/);
    const r = (await as<{ r: { sessions: { topic: string | null }[]; dept_tasks: { title: string }[]; items: { title: string }[] } }>(G1,
      `select my_report(current_date - 30, current_date + 30) r`))[0].r;
    expect(r.sessions.map((s) => s.topic)).toEqual(["Chương 1"]);
    expect(r.dept_tasks.map((t) => t.title)).toEqual(["Rà đề cương học phần"]);
    expect(r.items.map((i) => i.title).sort()).toEqual(["Báo cáo hội thảo", "Đang viết bài báo"]);
    // người khác không thấy gì của G1; sinh viên / khách không gọi được
    const other = (await as<{ r: { sessions: unknown[]; dept_tasks: unknown[]; items: unknown[] } }>(G2, `select my_report(current_date - 30, current_date) r`))[0].r;
    expect(other).toEqual({ sessions: [], dept_tasks: [], items: [] });
    await expect(as(S1, `select my_report(current_date - 30, current_date)`)).rejects.toThrow(/giảng viên/);
    await expect(as(null, `select my_report(current_date - 30, current_date)`)).rejects.toThrow(/permission/);
  });

  it("phiên bản database = 23; chạy lại file vẫn được", async () => {
    await db.exec(sql("0023_viec_bao_cao.sql"));
    expect(await as(G1, `select app_schema_version() v`)).toEqual([{ v: 23 }]);
  });
});

describe("0024: RLS nhanh hơn", () => {
  const bare = `select tablename, policyname from pg_policies where schemaname = 'public'
    and (coalesce(qual, '') || ' ' || coalesce(with_check, '')) ~ '(?<![Ss][Ee][Ll][Ee][Cc][Tt] )\\m(auth\\.uid|is_teacher|is_admin|my_student_id|can_edit_grade_rules)\\(\\)'`;
  it("không còn auth.uid() / is_teacher() … chưa bọc (select …) trong chính sách RLS", async () => {
    await db.exec(sql("0024_rls_nhanh_hon.sql")); // các phần trước chạy lại file cũ, tạo lại vài chính sách
    expect((await db.query(bare)).rows).toEqual([]);
    const n = await db.query<{ n: number }>(`select count(*)::int n from pg_policies where schemaname = 'public' and (coalesce(qual, '') || coalesce(with_check, '')) like '%SELECT auth.uid()%'`);
    expect(n.rows[0].n).toBeGreaterThan(20);
  });

  it("phiên bản database = 24; chạy lại file vẫn được, không đổi gì thêm", async () => {
    const before = (await db.query(`select policyname, qual, with_check from pg_policies where schemaname = 'public' order by 1`)).rows;
    await db.exec(sql("0024_rls_nhanh_hon.sql"));
    expect((await db.query(`select policyname, qual, with_check from pg_policies where schemaname = 'public' order by 1`)).rows).toEqual(before);
    expect(await as(T1, `select app_schema_version() v`)).toEqual([{ v: 24 }]);
  });
});

describe("0025: danh mục việc có mục con, menu riêng", () => {
  const G1 = "00000000-0000-0000-0000-000000002501";
  const G2 = "00000000-0000-0000-0000-000000002502";
  beforeAll(async () => {
    await db.exec(sql("0025_danh_muc_menu.sql")); // phần 0023 phía trên chạy lại file cũ, tạo lại my_report
    await as(T1, `select admin_invite_lecturer('gv2501@example.com'), admin_invite_lecturer('gv2502@example.com')`);
    await signUp(G1, "gv2501@example.com");
    await signUp(G2, "gv2502@example.com");
  });
  const add = async (uid: string, name: string, parent: string | null = null) =>
    (await as<{ id: string }>(uid, `insert into my_item_types (name, parent_id) values ($1, $2) returning id`, [name, parent]))[0].id;

  it("mục con: 2 cấp, chỉ dưới danh mục của chính mình, tên trùng được ở danh mục khác", async () => {
    const nc = await add(G1, "Nghiên cứu");
    const gd = await add(G1, "  Giảng dạy  ");
    expect(await as(G1, `select name from my_item_types where id = $1`, [gd])).toEqual([{ name: "Giảng dạy" }]);
    const bb = await add(G1, "Bài báo", nc);
    await add(G1, "Khác", nc);
    await add(G1, "Khác", gd); // khác danh mục cha: được
    await expect(add(G1, "Khác", nc)).rejects.toThrow(/duplicate|unique/);
    await expect(add(G1, "Nghiên cứu")).rejects.toThrow(/duplicate|unique/);
    await expect(add(G1, "Cấp 3", bb)).rejects.toThrow(/danh mục chính/);
    await expect(as(G1, `update my_item_types set parent_id = $2 where id = $1`, [nc, gd])).rejects.toThrow(/đang có mục con/);
    await expect(as(G1, `update my_item_types set parent_id = id where id = $1`, [gd])).rejects.toThrow(/chính nó/);
    // không đặt được dưới danh mục của người khác
    await expect(add(G2, "Lén", nc)).rejects.toThrow(/danh mục chính/);
    expect(await as(G2, `select * from my_item_types`)).toHaveLength(0);
  });

  it("đổi thứ tự một lần; người khác gọi không đổi được của mình", async () => {
    const ids = (await as<{ id: string }>(G1, `select id from my_item_types where parent_id is null order by name`)).map((r) => r.id);
    await as(G1, `select my_item_types_reorder($1::uuid[])`, [[...ids].reverse()]);
    expect((await as<{ id: string }>(G1, `select id from my_item_types where parent_id is null order by sort_order`)).map((r) => r.id)).toEqual([...ids].reverse());
    await as(G2, `select my_item_types_reorder($1::uuid[])`, [ids]);
    expect((await as<{ id: string }>(G1, `select id from my_item_types where parent_id is null order by sort_order`)).map((r) => r.id)).toEqual([...ids].reverse());
    await expect(as(null, `select my_item_types_reorder($1::uuid[])`, [ids])).rejects.toThrow(/permission/);
  });

  it("báo cáo ghi “Danh mục › Mục con”; xoá danh mục thì xoá mục con, việc vẫn giữ", async () => {
    const nc = (await as<{ id: string }>(G1, `select id from my_item_types where name = 'Nghiên cứu'`))[0].id;
    const bb = (await as<{ id: string }>(G1, `select id from my_item_types where name = 'Bài báo'`))[0].id;
    const item = (await as<{ id: string }>(G1, `insert into my_items (kind, title, type_id, in_report, status) values ('task', 'Viết bài hội thảo', $1, true, 'doing') returning id`, [bb]))[0].id;
    const r = (await as<{ r: { items: { title: string; type: string }[] } }>(G1, `select my_report((now() at time zone 'Asia/Ho_Chi_Minh')::date - 10, (now() at time zone 'Asia/Ho_Chi_Minh')::date + 1) r`))[0].r;
    expect(r.items).toEqual([expect.objectContaining({ title: "Viết bài hội thảo", type: "Nghiên cứu › Bài báo" })]);
    await as(G1, `delete from my_item_types where id = $1`, [nc]);
    expect(await as(G1, `select count(*)::int n from my_item_types where parent_id = $1 or id = $2`, [nc, bb])).toEqual([{ n: 0 }]);
    expect(await as(G1, `select title, type_id from my_items where id = $1`, [item])).toEqual([{ title: "Viết bài hội thảo", type_id: null }]);
  });

  it("menu riêng: mỗi người chỉ thấy / sửa tuỳ chọn của mình", async () => {
    await as(G1, `insert into user_prefs (nav) values ('{"order":["/viec","/"],"hidden":["/hoi-dap"]}')`);
    await as(G2, `insert into user_prefs (nav) values ('{}')`);
    expect(await as(G1, `select nav from user_prefs`)).toEqual([{ nav: { order: ["/viec", "/"], hidden: ["/hoi-dap"] } }]);
    await as(G2, `update user_prefs set nav = '{"hidden":["/"]}' where user_id = $1`, [G1]);
    expect(await as(G1, `select nav->'hidden' h from user_prefs`)).toEqual([{ h: ["/hoi-dap"] }]);
    await expect(as(G2, `insert into user_prefs (user_id, nav) values ($1, '{}')`, [G1])).rejects.toThrow(/row-level security|duplicate/);
    await expect(as(G1, `update user_prefs set nav = '[]'`)).rejects.toThrow(/check/);
    await expect(as(null, `select * from user_prefs`)).rejects.toThrow(/permission/);
  });

  it("phiên bản database = 25; chạy lại file vẫn được; chính sách mới đã bọc (select auth.uid())", async () => {
    await db.exec(sql("0025_danh_muc_menu.sql"));
    expect(await as(G1, `select app_schema_version() v`)).toEqual([{ v: 25 }]);
    expect(await as(G1, `select count(*)::int n from my_item_types`)).toEqual([{ n: 2 }]);
    const p = await db.query<{ q: string }>(`select qual q from pg_policies where tablename = 'user_prefs'`);
    expect(p.rows[0].q).toMatch(/SELECT auth\.uid\(\)/);
  });
});

describe("0026: đầu mục nhiều cấp (việc, nhóm việc bộ môn, mục riêng trong lớp)", () => {
  const H1 = "00000000-0000-0000-0000-000000002601";
  const H2 = "00000000-0000-0000-0000-000000002602";
  beforeAll(async () => {
    await db.exec(sql("0026_dau_muc_nhieu_cap.sql"));
    await as(T1, `select admin_invite_lecturer('gv2601@example.com'), admin_invite_lecturer('gv2602@example.com')`);
    await signUp(H1, "gv2601@example.com");
    await signUp(H2, "gv2602@example.com");
  });
  const add = async (uid: string, name: string, parent: string | null = null) =>
    (await as<{ id: string }>(uid, `insert into my_item_types (name, parent_id) values ($1, $2) returning id`, [name, parent]))[0].id;

  it("việc: tối đa 5 cấp, chuyển cả nhánh được, không tạo vòng lặp, không lấy mục của người khác", async () => {
    const a = await add(H1, "Nghiên cứu");
    const b = await add(H1, "Bài báo", a);
    const c = await add(H1, "Hội thảo", b);
    const d = await add(H1, "Trong nước", c);
    const e = await add(H1, "  2027  ", d);
    expect(await as(H1, `select name from my_item_types where id = $1`, [e])).toEqual([{ name: "2027" }]);
    await expect(add(H1, "Cấp 6", e)).rejects.toThrow(/Tối đa 5 cấp/);
    // chuyển cả nhánh Bài báo (4 cấp) sang danh mục khác ở gốc: được (1 + 4 = 5)
    const g = await add(H1, "Giảng dạy");
    await as(H1, `update my_item_types set parent_id = $2 where id = $1`, [b, g]);
    // nhưng đặt dưới một mục cấp 2 thì quá 5 cấp
    const g2 = await add(H1, "Soạn bài", g);
    await expect(as(H1, `update my_item_types set parent_id = $2 where id = $1`, [b, g2])).rejects.toThrow(/Tối đa 5 cấp/);
    // vòng lặp
    await expect(as(H1, `update my_item_types set parent_id = $2 where id = $1`, [b, d])).rejects.toThrow(/bên trong mục con/);
    await expect(as(H1, `update my_item_types set parent_id = id where id = $1`, [a])).rejects.toThrow(/chính nó/);
    // của người khác
    await expect(add(H2, "Lén", a)).rejects.toThrow(/cùng chỗ/);
    // ẩn
    await as(H1, `update my_item_types set hidden = true where id = $1`, [a]);
    expect(await as(H1, `select hidden from my_item_types where id = $1`, [a])).toEqual([{ hidden: true }]);
  });

  it("báo cáo ghi tên đầy đủ theo cây", async () => {
    const c = (await as<{ id: string }>(H1, `select id from my_item_types where name = 'Hội thảo'`))[0].id;
    await as(H1, `insert into my_items (kind, title, type_id, in_report, status) values ('task', 'Bài hội thảo ĐHV', $1, true, 'doing')`, [c]);
    const r = (await as<{ r: { items: { title: string; type: string }[] } }>(H1, `select my_report((now() at time zone 'Asia/Ho_Chi_Minh')::date - 10, (now() at time zone 'Asia/Ho_Chi_Minh')::date + 1) r`))[0].r;
    expect(r.items).toEqual([expect.objectContaining({ title: "Bài hội thảo ĐHV", type: "Giảng dạy › Bài báo › Hội thảo" })]);
  });

  it("nhóm việc bộ môn: mục con, ẩn, đổi thứ tự; chỉ người quản lý bộ môn sửa", async () => {
    const D = (await as<{ id: string }>(T1, `select create_department('BM Đầu mục') id`))[0].id;
    await as(T1, `select dept_set_member($1, $2, 'head')`, [D, H1]);
    const root = (await as<{ id: string }>(H1, `insert into task_categories (department_id, name) values ($1, 'Kiểm định') returning id`, [D]))[0].id;
    const kid = (await as<{ id: string }>(H1, `insert into task_categories (department_id, name, parent_id) values ($1, 'Học liệu', $2) returning id`, [D, root]))[0].id;
    await as(H1, `insert into task_categories (department_id, name, parent_id) values ($1, 'Khác', $2)`, [D, root]);
    await as(H1, `insert into task_categories (department_id, name) values ($1, 'Khác')`, [D]); // khác mục cha: được
    const other = (await as<{ id: string }>(T1, `select create_department('BM Khác 26') id`))[0].id;
    await expect(as(T1, `insert into task_categories (department_id, name, parent_id) values ($1, 'Lén', $2)`, [other, root])).rejects.toThrow(/cùng chỗ|row-level/);
    await as(H1, `update task_categories set hidden = true where id = $1`, [kid]);
    const roots = (await as<{ id: string }>(H1, `select id from task_categories where department_id = $1 and parent_id is null order by sort_order, name`, [D])).map((r) => r.id);
    await as(H1, `select task_categories_reorder($1::uuid[])`, [[...roots].reverse()]);
    expect((await as<{ id: string }>(H1, `select id from task_categories where department_id = $1 and parent_id is null order by sort_order`, [D])).map((r) => r.id)).toEqual([...roots].reverse());
    await as(H2, `update task_categories set name = 'Đổi lén' where id = $1`, [root]);
    expect(await as(H1, `select name from task_categories where id = $1`, [root])).toEqual([{ name: "Kiểm định" }]);
  });

  it("mục riêng trong lớp: chỉ giảng viên của lớp thấy / sửa, cây nhiều cấp", async () => {
    const sem = (await as<{ id: string }>(H1, `select ensure_semester('2026-2027 HK2') id`))[0].id;
    const C = (await as<{ id: string }>(H1, `select create_class($1, 'MKT326', 'Marketing số', 'MS2601', null, 'ĐH Hùng Vương', 15::smallint) id`, [sem]))[0].id;
    const s1 = (await as<{ id: string }>(H1, `insert into class_sections (class_id, name, body) values ($1, 'Kế hoạch', 'Tuần 1: giới thiệu') returning id`, [C]))[0].id;
    const s2 = (await as<{ id: string }>(H1, `insert into class_sections (class_id, name, parent_id) values ($1, 'Đề tài nhóm', $2) returning id`, [C, s1]))[0].id;
    expect(await as(H2, `select * from class_sections`)).toHaveLength(0);
    await expect(as(H2, `insert into class_sections (class_id, name) values ($1, 'Lén')`, [C])).rejects.toThrow(/row-level/);
    const sem2 = (await as<{ id: string }>(H1, `select ensure_semester('2026-2027 HK3') id`))[0].id;
    const C2 = (await as<{ id: string }>(H1, `select create_class($1, 'MKT327', 'Khác', 'MS2602', null, null, 10::smallint) id`, [sem2]))[0].id;
    await expect(as(H1, `insert into class_sections (class_id, name, parent_id) values ($1, 'Sai lớp', $2)`, [C2, s1])).rejects.toThrow(/cùng chỗ/);
    await as(H1, `select class_sections_reorder($1::uuid[])`, [[s2]]);
    await as(H1, `delete from class_sections where id = $1`, [s1]);
    expect(await as(H1, `select count(*)::int n from class_sections`)).toEqual([{ n: 0 }]);
    await expect(as(null, `select * from class_sections`)).rejects.toThrow(/permission/);
  });

  it("bố cục riêng; phiên bản database = 26; chạy lại file vẫn được", async () => {
    await as(H1, `insert into user_prefs (layout) values ('{"classTabs":{"order":["buoi","diem"],"hidden":["don"],"labels":{"diem":"Điểm"}}}')`);
    await expect(as(H1, `update user_prefs set layout = '[]'`)).rejects.toThrow(/check/);
    await db.exec(sql("0026_dau_muc_nhieu_cap.sql"));
    expect(await as(H1, `select app_schema_version() v`)).toEqual([{ v: 26 }]);
    expect(await as(H1, `select layout->'classTabs'->'hidden' h from user_prefs`)).toEqual([{ h: ["don"] }]);
  });
});

describe("0027: kho minh chứng gắn với công việc", () => {
  const O = "00000000-0000-0000-0000-000000002701"; // giảng viên tải minh chứng (thành viên bộ môn)
  const HD = "00000000-0000-0000-0000-000000002702"; // phó bộ môn (role head)
  const M2 = "00000000-0000-0000-0000-000000002703"; // thành viên khác
  const OUT = "00000000-0000-0000-0000-000000002704"; // giảng viên ngoài bộ môn
  let D = "";
  let TASK = "";
  let ITEM = "";
  const key = (uid: string, name: string) => `mc/${uid}/ab12cd34_${name}`;
  const addFile = (uid: string, name: string, extra: Record<string, string | null> = {}) =>
    as<{ id: string }>(uid, `insert into evidence (kind, title, storage, storage_path, size_bytes, mime, category, item_id, task_id)
      values ('file', $1, 'r2', $2, 1000, 'image/jpeg', 'anh', $3, $4) returning id`, [name, key(uid, name), extra.item ?? null, extra.task ?? null]);

  beforeAll(async () => {
    await db.exec(sql("0027_kho_minh_chung.sql"));
    for (const [id, mail] of [[O, "gv2701@example.com"], [HD, "gv2702@example.com"], [M2, "gv2703@example.com"], [OUT, "gv2704@example.com"]]) {
      await as(T1, `select admin_invite_lecturer($1)`, [mail]);
      await signUp(id, mail);
    }
    D = (await as<{ id: string }>(T1, `select create_department('BM Minh chứng') id`))[0].id;
    await as(T1, `select dept_set_member($1, $2)`, [D, O]);
    await as(T1, `select dept_set_member($1, $2, 'head')`, [D, HD]);
    await as(T1, `select dept_set_member($1, $2)`, [D, M2]);
    TASK = (await as<{ id: string }>(HD, `insert into dept_tasks (department_id, title) values ($1, 'Hội thảo khoa 2026') returning id`, [D]))[0].id;
    ITEM = (await as<{ id: string }>(O, `insert into my_items (kind, title) values ('task', 'Viết bài kỷ yếu') returning id`))[0].id;
  });

  it("minh chứng của việc riêng: chỉ người tải lên thấy, kể cả phó bộ môn cũng không thấy", async () => {
    const e = (await addFile(O, "bia_ky_yeu.jpg", { item: ITEM }))[0].id;
    expect(await as(O, `select title, item_id from evidence where id = $1`, [e])).toEqual([{ title: "bia_ky_yeu.jpg", item_id: ITEM }]);
    for (const u of [HD, M2, OUT, T1]) expect(await as(u, `select id from evidence where id = $1`, [e])).toEqual([]);
    await expect(as(null, `select * from evidence`)).rejects.toThrow(/permission/);
    // không gắn được vào việc của người khác, không mạo danh người khác, đường dẫn file phải mang id của mình
    await expect(addFile(M2, "lén.jpg", { item: ITEM })).rejects.toThrow(/row-level/);
    await expect(as(M2, `insert into evidence (owner_id, kind, title, url) values ($1, 'link', 'x', 'https://a.vn')`, [O])).rejects.toThrow(/row-level/);
    await expect(as(M2, `insert into evidence (kind, title, storage, storage_path) values ('file', 'x', 'r2', $1)`, [key(O, "x.pdf")])).rejects.toThrow(/check/);
    await expect(as(O, `insert into evidence (kind, title, url) values ('link', 'x', 'javascript:alert(1)')`)).rejects.toThrow(/check/);
  });

  it("minh chứng của công việc bộ môn: người tải lên + trưởng / phó bộ môn xem; thành viên khác không thấy; người ngoài không gắn được", async () => {
    const e = (await addFile(O, "anh_hoi_thao.jpg", { task: TASK }))[0].id;
    expect(await as(HD, `select title from evidence where id = $1`, [e])).toEqual([{ title: "anh_hoi_thao.jpg" }]);
    expect(await as(T1, `select title from evidence where id = $1`, [e])).toHaveLength(1); // quản trị
    expect(await as(M2, `select id from evidence where id = $1`, [e])).toEqual([]);
    expect(await as(OUT, `select id from evidence where id = $1`, [e])).toEqual([]);
    await expect(addFile(OUT, "lén.jpg", { task: TASK })).rejects.toThrow(/row-level/);
    await expect(as(O, `insert into evidence (kind, title, url, item_id, task_id) values ('link', 'x', 'https://a.vn', $1, $2)`, [ITEM, TASK])).rejects.toThrow(/check/);
    // phó bộ môn chỉ xem: không sửa, không xoá
    expect(await as(HD, `update evidence set title = 'đổi' where id = $1 returning id`, [e])).toEqual([]);
    expect(await as(HD, `delete from evidence where id = $1 returning id`, [e])).toEqual([]);
    // người tải lên sửa mô tả được, không đổi được người tải lên / đường dẫn file
    await as(O, `update evidence set title = 'Ảnh hội thảo khoa', category = 'anh', happened_on = '2026-12-10', note = 'Phiên 2' where id = $1`, [e]);
    await expect(as(O, `update evidence set owner_id = $2 where id = $1`, [e, M2])).rejects.toThrow(/permission/);
    await expect(as(O, `update evidence set storage_path = 'mc/x/y.pdf' where id = $1`, [e])).rejects.toThrow(/permission/);
    expect(await as(HD, `select title, happened_on::text d from evidence where id = $1`, [e])).toEqual([{ title: "Ảnh hội thảo khoa", d: "2026-12-10" }]);
  });

  it("xoá việc không xoá minh chứng: minh chứng còn trong kho của người tải lên", async () => {
    const t2 = (await as<{ id: string }>(HD, `insert into dept_tasks (department_id, title) values ($1, 'Coi thi') returning id`, [D]))[0].id;
    const i2 = (await as<{ id: string }>(O, `insert into my_items (kind, title) values ('task', 'Đi doanh nghiệp') returning id`))[0].id;
    const a = (await addFile(O, "quyet_dinh_coi_thi.pdf", { task: t2 }))[0].id;
    const b = (await addFile(O, "anh_doanh_nghiep.jpg", { item: i2 }))[0].id;
    await as(HD, `delete from dept_tasks where id = $1`, [t2]);
    await as(O, `delete from my_items where id = $1`, [i2]);
    expect(await as(O, `select item_id, task_id from evidence where id in ($1, $2)`, [a, b])).toEqual([{ item_id: null, task_id: null }, { item_id: null, task_id: null }]);
    expect(await as(HD, `select id from evidence where id = $1`, [a])).toEqual([]); // không còn gắn việc bộ môn
    await as(O, `delete from evidence where id = $1`, [b]);
  });

  it("file trên R2: chỉ người tải lên ghi / xoá; trưởng bộ môn đọc được file của công việc bộ môn", async () => {
    const own = key(O, "anh_hoi_thao.jpg");
    expect(await as(O, `select r2_check('write', $1, 5000000) n`, [key(O, "moi.jpg")])).toEqual([{ n: 52428800 }]);
    await expect(as(O, `select r2_check('write', $1, 60000000)`, [key(O, "to.mp4")])).rejects.toThrow(/50 MB/);
    await expect(as(M2, `select r2_check('write', $1, 100)`, [key(O, "gia.jpg")])).rejects.toThrow(/Không có quyền/);
    await expect(as(O, `select r2_check('write', $1, 100)`, [`mc/${O}/../x.jpg`])).rejects.toThrow(/không hợp lệ/);
    await expect(as(O, `select r2_check('write', $1, 100)`, ["mc/khong-phai-id/x.jpg"])).rejects.toThrow(/Không có quyền/);
    expect(await as(O, `select r2_check('read', $1) n`, [own])).toEqual([{ n: 0 }]);
    expect(await as(HD, `select r2_check('read', $1) n`, [own])).toEqual([{ n: 0 }]);
    await expect(as(M2, `select r2_check('read', $1)`, [own])).rejects.toThrow(/Không có quyền/);
    await expect(as(HD, `select r2_check('read', $1)`, [key(O, "bia_ky_yeu.jpg")])).rejects.toThrow(/Không có quyền/); // việc riêng
    await expect(as(HD, `select r2_check('delete', $1)`, [own])).rejects.toThrow(/Không có quyền/);
    expect(await as(O, `select r2_check('delete', $1) n`, [own])).toEqual([{ n: 0 }]);
    await expect(as(null, `select r2_check('read', $1)`, [own])).rejects.toThrow(/permission/);
  });

  it("file trên Supabase Storage (khi chưa có R2): cùng luật", async () => {
    await as(O, `insert into storage.objects (bucket_id, name) values ('evidence', $1)`, [key(O, "scan.pdf")]);
    await expect(as(M2, `insert into storage.objects (bucket_id, name) values ('evidence', $1)`, [key(O, "gia.pdf")])).rejects.toThrow(/row-level/);
    expect(await as(O, `select name from storage.objects where bucket_id = 'evidence'`)).toHaveLength(1);
    expect(await as(M2, `select name from storage.objects where bucket_id = 'evidence'`)).toEqual([]);
  });

  it("luật cũ của r2_check vẫn giữ (tài liệu bộ môn)", async () => {
    expect(await as(M2, `select r2_check('write', $1, 100) n`, [`${D}/abc_bien_ban.pdf`])).toEqual([{ n: 52428800 }]);
    await expect(as(OUT, `select r2_check('read', $1)`, [`${D}/abc_bien_ban.pdf`])).rejects.toThrow(/Không có quyền/);
  });

  it("hàm mới cố định search_path, khoá ngoại có chỉ mục; phiên bản database = 27; chạy lại file vẫn được", async () => {
    const left = await db.query<{ f: string }>(`select p.oid::regprocedure::text f from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and p.proname in ('evidence_visible', 'storage_evidence_owner', 'evidence_can_read', 'evidence_can_write', 'r2_check')
        and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) c where c like 'search_path=%')`);
    expect(left.rows).toEqual([]);
    const fk = await db.query<{ c: string }>(`select c.conname c from pg_constraint c
      where c.contype = 'f' and c.conrelid = 'public.evidence'::regclass
        and not exists (select 1 from pg_index i where i.indrelid = c.conrelid and (i.indkey::int2[])[0:array_length(c.conkey, 1) - 1] @> c.conkey)`);
    expect(fk.rows).toEqual([]);
    await db.exec(sql("0027_kho_minh_chung.sql"));
    expect(await as(O, `select app_schema_version() v`)).toEqual([{ v: 27 }]);
    expect(await as(O, `select count(*)::int n from evidence`)).toEqual([{ n: 3 }]);
  });
});

describe("0028: gắn thẻ người cùng làm vào minh chứng và xác nhận", () => {
  const U = "00000000-0000-0000-0000-000000002801"; // người tải lên
  const A = "00000000-0000-0000-0000-000000002802"; // đồng nghiệp cùng bộ môn
  const B = "00000000-0000-0000-0000-000000002803"; // đồng nghiệp cùng bộ môn
  const H = "00000000-0000-0000-0000-000000002804"; // trưởng bộ môn
  const X = "00000000-0000-0000-0000-000000002805"; // giảng viên bộ môn khác
  let D = "";
  let EV = "";
  const path = (name: string) => `mc/${U}/cd34ef56_${name}`;

  beforeAll(async () => {
    await db.exec(sql("0028_gan_the_minh_chung.sql"));
    for (const [id, mail] of [[U, "gv2801@example.com"], [A, "gv2802@example.com"], [B, "gv2803@example.com"], [H, "gv2804@example.com"], [X, "gv2805@example.com"]]) {
      await as(T1, `select admin_invite_lecturer($1)`, [mail]);
      await signUp(id, mail);
    }
    D = (await as<{ id: string }>(T1, `select create_department('BM Gắn thẻ') id`))[0].id;
    for (const m of [U, A, B]) await as(T1, `select dept_set_member($1, $2)`, [D, m]);
    await as(T1, `select dept_set_member($1, $2, 'head')`, [D, H]);
    EV = (await as<{ id: string }>(U, `insert into evidence (kind, title, storage, storage_path, size_bytes, category)
      values ('file', 'Kỷ yếu hội thảo 2026', 'r2', $1, 1000, 'xuat_ban') returning id`, [path("ky_yeu.pdf")]))[0].id;
  });

  it("chỉ người tải lên gắn thẻ; chỉ gắn được người cùng bộ môn hoặc người ngoài ghi tên", async () => {
    await as(U, `insert into evidence_tags (evidence_id, user_id, role, share, status) values ($1, $2, 'dong_tac_gia', 30, 'xac_nhan')`, [EV, A]);
    expect(await as(U, `select status, role, share::int s from evidence_tags where user_id = $1`, [A])).toEqual([{ status: "cho", role: "dong_tac_gia", s: 30 }]);
    await as(U, `insert into evidence_tags (evidence_id, name, role) values ($1, 'Nguyễn Văn Sinh Viên', 'thanh_vien')`, [EV]);
    await expect(as(U, `insert into evidence_tags (evidence_id, user_id) values ($1, $2)`, [EV, X])).rejects.toThrow(/row-level/);
    await expect(as(U, `insert into evidence_tags (evidence_id, user_id) values ($1, $2)`, [EV, U])).rejects.toThrow(/row-level/);
    await expect(as(B, `insert into evidence_tags (evidence_id, user_id) values ($1, $2)`, [EV, B])).rejects.toThrow(/row-level/);
    await expect(as(U, `insert into evidence_tags (evidence_id, user_id) values ($1, $2)`, [EV, A])).rejects.toThrow(/duplicate|unique/);
    await expect(as(U, `insert into evidence_tags (evidence_id, user_id, name) values ($1, $2, 'x')`, [EV, B])).rejects.toThrow(/check/);
  });

  it("người được gắn thẻ: chưa xác nhận thì chỉ thấy tóm tắt, chưa đọc được minh chứng và file; có thông báo trong app", async () => {
    expect(await as(A, `select id from evidence where id = $1`, [EV])).toEqual([]);
    await expect(as(A, `select r2_check('read', $1)`, [path("ky_yeu.pdf")])).rejects.toThrow(/Không có quyền/);
    expect(await as(A, `select title, role, owner_name from my_pending_evidence()`)).toEqual([{ title: "Kỷ yếu hội thảo 2026", role: "dong_tac_gia", owner_name: "gv2801@example.com" }]);
    expect(await as(B, `select * from my_pending_evidence()`)).toEqual([]);
    const n = await as<{ kind: string; title: string; link: string }>(A, `select kind, title, link from notifications where kind = 'evidence'`);
    expect(n).toEqual([{ kind: "evidence", title: "Được gắn thẻ minh chứng: Kỷ yếu hội thảo 2026", link: "/viec/minh-chung" }]);
    expect(await as(B, `select id from notifications where kind = 'evidence'`)).toEqual([]);
  });

  it("xác nhận: minh chứng và file vào kho của người được gắn thẻ, chỉ xem; người tải lên được báo", async () => {
    // người tải lên không xác nhận hộ
    await expect(as(U, `update evidence_tags set status = 'xac_nhan' where user_id = $1`, [A])).rejects.toThrow(/Chỉ người được gắn thẻ/);
    await as(A, `update evidence_tags set status = 'xac_nhan', role = 'tac_gia_chinh' where user_id = $1 and evidence_id = $2`, [A, EV]);
    expect(await as(A, `select title from evidence where id = $1`, [EV])).toEqual([{ title: "Kỷ yếu hội thảo 2026" }]);
    expect(await as(A, `select r2_check('read', $1) n`, [path("ky_yeu.pdf")])).toEqual([{ n: 0 }]);
    await expect(as(A, `select r2_check('delete', $1)`, [path("ky_yeu.pdf")])).rejects.toThrow(/Không có quyền/);
    expect(await as(A, `update evidence set title = 'đổi' where id = $1 returning id`, [EV])).toEqual([]);
    expect(await as(A, `delete from evidence where id = $1 returning id`, [EV])).toEqual([]);
    expect(await as(A, `select * from my_pending_evidence()`)).toEqual([]);
    // danh sách người cùng làm
    const names = await as<{ name: string; status: string | null }>(A, `select name, status from evidence_tag_names($1)`, [EV]);
    expect(names.map((r) => r.name).sort()).toEqual(["Nguyễn Văn Sinh Viên", "gv2802@example.com"]);
    expect(await as(B, `select * from evidence_tag_names($1)`, [EV])).toEqual([]);
    // người được gắn thẻ không xoá thẻ, không gắn thêm người
    expect(await as(A, `delete from evidence_tags where evidence_id = $1 returning id`, [EV])).toEqual([]);
    await expect(as(A, `insert into evidence_tags (evidence_id, user_id) values ($1, $2)`, [EV, B])).rejects.toThrow(/row-level/);
    expect(await as(U, `select title from notifications where kind = 'evidence'`)).toEqual([{ title: "Đã xác nhận: Kỷ yếu hội thảo 2026" }]);
    // B, trưởng bộ môn (minh chứng riêng, không gắn việc bộ môn) vẫn không thấy
    for (const u of [B, H, X]) expect(await as(u, `select id from evidence where id = $1`, [EV])).toEqual([]);
  });

  it("không phải tôi: mất quyền xem, người tải lên được báo; người tải lên ghi vai trò của mình", async () => {
    await as(U, `insert into evidence_tags (evidence_id, user_id) values ($1, $2)`, [EV, B]);
    await as(B, `update evidence_tags set status = 'tu_choi' where user_id = $1`, [B]);
    expect(await as(B, `select id from evidence where id = $1`, [EV])).toEqual([]);
    expect(await as<{ title: string }>(U, `select title from notifications where kind = 'evidence' order by created_at`)).toContainEqual({ title: "Không phải tôi: Kỷ yếu hội thảo 2026" });
    await as(U, `update evidence set owner_role = 'chu_tri', owner_share = 70 where id = $1`, [EV]);
    await expect(as(U, `update evidence set owner_role = 'vua' where id = $1`, [EV])).rejects.toThrow(/check/);
    expect(await as(U, `select user_id from my_colleagues() order by user_id`)).toEqual([{ user_id: T1 }, { user_id: A }, { user_id: B }, { user_id: H }]); // T1 tạo bộ môn nên là thành viên
    expect(await as(X, `select * from my_colleagues()`)).toEqual([]);
    // xoá minh chứng thì xoá thẻ
    const e2 = (await as<{ id: string }>(U, `insert into evidence (kind, title, url) values ('link', 'Bài báo', 'https://a.vn') returning id`))[0].id;
    await as(U, `insert into evidence_tags (evidence_id, user_id) values ($1, $2)`, [e2, A]);
    await as(U, `delete from evidence where id = $1`, [e2]);
    expect(await as(A, `select title from my_pending_evidence()`)).toEqual([]);
  });

  it("thông báo cũ vẫn ghi được; hàm mới cố định search_path; khoá ngoại có chỉ mục; phiên bản 28; chạy lại vẫn được", async () => {
    await db.query(`insert into notifications (user_id, kind, title) values ($1, 'qa', 'x')`, [U]);
    const left = await db.query<{ f: string }>(`select p.oid::regprocedure::text f from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and p.proname in ('shares_dept_with', 'evidence_is_mine', 'evidence_tagged_me', 'evidence_can_see', 'evidence_can_read',
        'evidence_tags_guard', 'evidence_tags_notify', 'my_colleagues', 'my_pending_evidence', 'evidence_tag_names')
        and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) c where c like 'search_path=%')`);
    expect(left.rows).toEqual([]);
    const fk = await db.query<{ c: string }>(`select c.conname c from pg_constraint c
      where c.contype = 'f' and c.conrelid = 'public.evidence_tags'::regclass
        and not exists (select 1 from pg_index i where i.indrelid = c.conrelid and (i.indkey::int2[])[0:array_length(c.conkey, 1) - 1] @> c.conkey)`);
    expect(fk.rows).toEqual([]);
    await db.exec(sql("0028_gan_the_minh_chung.sql"));
    expect(await as(U, `select app_schema_version() v`)).toEqual([{ v: 28 }]);
    expect(await as(U, `select count(*)::int n from evidence_tags`)).toEqual([{ n: 3 }]);
  });
});

describe("0029: đợt kê khai và tính giờ", () => {
  const P = "00000000-0000-0000-0000-000000002901"; // giảng viên
  const Q = "00000000-0000-0000-0000-000000002902"; // giảng viên khác
  let K = "";

  beforeAll(async () => {
    await db.exec(sql("0029_dot_ke_khai.sql"));
    for (const [id, mail] of [[P, "gv2901@example.com"], [Q, "gv2902@example.com"]]) {
      await as(T1, `select admin_invite_lecturer($1)`, [mail]);
      await signUp(id, mail);
    }
    K = (await as<{ id: string }>(P, `insert into declarations (title, from_date, to_date) values ('Năm 2026', '2026-01-01', '2026-12-31') returning id`))[0].id;
  });

  it("chủ đợt thêm dòng các phần; người khác không thấy, không ghi được vào đợt của người khác", async () => {
    await as(P, `insert into declaration_lines (declaration_id, section, content, hours) values ($1, 'giang_day', 'HK II 2025-2026', 324)`, [K]);
    await as(P, `insert into declaration_lines (declaration_id, section, code, content, unit, quantity, rate, hours) values ($1, 'huong_dan', '1.3a', 'Hướng dẫn BCTT', 'Khóa luận', 9, 3.125, 28.125)`, [K]);
    await as(P, `insert into declaration_lines (declaration_id, section, code, content, unit, quantity, rate, hours) values ($1, 'hanh_chinh', '3', 'Dự giờ', 'Buổi', 3, 4, 12)`, [K]);
    expect(await as(P, `select section, hours::float h from declaration_lines order by section`)).toEqual([
      { section: "giang_day", h: 324 }, { section: "hanh_chinh", h: 12 }, { section: "huong_dan", h: 28.125 }]);
    expect(await as(Q, `select id from declarations`)).toEqual([]);
    expect(await as(Q, `select id from declaration_lines`)).toEqual([]);
    await expect(as(Q, `insert into declaration_lines (declaration_id, section, content) values ($1, 'nckh', 'x')`, [K])).rejects.toThrow(/row-level/);
    await expect(as(P, `insert into declaration_lines (declaration_id, section, content) values ($1, 'khac', 'x')`, [K])).rejects.toThrow(/check/);
    await expect(as(P, `insert into declaration_lines (declaration_id, section, content, hours) values ($1, 'nckh', 'x', -1)`, [K])).rejects.toThrow(/check/);
    await expect(as(P, `insert into declarations (title, from_date, to_date) values ('Sai', '2026-12-31', '2026-01-01')`)).rejects.toThrow(/check/);
    await expect(as(null, `select id from declarations`)).rejects.toThrow();
  });

  it("không đổi được chủ; sửa dòng thì đợt cập nhật thời điểm; xoá đợt xoá dòng; phiên bản 29; chạy lại vẫn được", async () => {
    const before = (await as<{ t: string }>(P, `select updated_at::text t from declarations where id = $1`, [K]))[0].t;
    await new Promise((r) => setTimeout(r, 5));
    await as(P, `update declaration_lines set hours = 330 where section = 'giang_day'`);
    const after = (await as<{ t: string }>(P, `select updated_at::text t from declarations where id = $1`, [K]))[0].t;
    expect(after > before).toBe(true);
    await expect(as(P, `update declarations set owner_id = $1 where id = $2`, [Q, K])).rejects.toThrow(/row-level|Không đổi được/);
    const fk = await db.query<{ c: string }>(`select c.conname c from pg_constraint c
      where c.contype = 'f' and c.conrelid in ('public.declarations'::regclass, 'public.declaration_lines'::regclass)
        and not exists (select 1 from pg_index i where i.indrelid = c.conrelid and (i.indkey::int2[])[0:array_length(c.conkey, 1) - 1] @> c.conkey)`);
    expect(fk.rows).toEqual([]);
    await db.exec(sql("0029_dot_ke_khai.sql"));
    expect(await as(P, `select app_schema_version() v`)).toEqual([{ v: 29 }]);
    expect(await as(P, `select count(*)::int n from declaration_lines`)).toEqual([{ n: 3 }]);
    await as(P, `delete from declarations where id = $1`, [K]);
    expect(await as(P, `select count(*)::int n from declaration_lines`)).toEqual([{ n: 0 }]);
  });
});

describe("0030: tổng hợp minh chứng và kê khai cho trưởng bộ môn", () => {
  const H = "00000000-0000-0000-0000-000000003001"; // trưởng bộ môn
  const M = "00000000-0000-0000-0000-000000003002"; // thành viên
  const O = "00000000-0000-0000-0000-000000003003"; // giảng viên ngoài bộ môn
  let D = "";

  beforeAll(async () => {
    await db.exec(sql("0030_tong_hop_bo_mon.sql"));
    for (const [id, mail] of [[H, "gv3001@example.com"], [M, "gv3002@example.com"], [O, "gv3003@example.com"]]) {
      await as(T1, `select admin_invite_lecturer($1)`, [mail]);
      await signUp(id, mail);
    }
    D = (await as<{ id: string }>(T1, `select create_department('BM Tổng hợp') id`))[0].id;
    await as(T1, `select dept_set_member($1, $2, 'head')`, [D, H]);
    await as(T1, `select dept_set_member($1, $2)`, [D, M]);
    await as(M, `insert into evidence (kind, title, url, category, happened_on) values ('link', 'Kỷ yếu', 'https://a.vn', 'xuat_ban', '2026-05-01'), ('link', 'Cũ', 'https://b.vn', 'khac', '2025-05-01')`);
    const e = (await as<{ id: string }>(M, `select id from evidence where title = 'Kỷ yếu'`))[0].id;
    await as(M, `insert into evidence_tags (evidence_id, user_id, role) values ($1, $2, 'dong_tac_gia')`, [e, H]);
    const k = (await as<{ id: string }>(M, `insert into declarations (title, from_date, to_date) values ('Năm 2026', '2026-01-01', '2026-12-31') returning id`))[0].id;
    await as(M, `insert into declaration_lines (declaration_id, section, content, hours) values ($1, 'giang_day', 'Giảng', 300), ($1, 'nckh', 'Bài', 150)`, [k]);
    await as(M, `insert into declaration_lines (declaration_id, section, content, quantity, rate, hours) values ($1, 'hanh_chinh', 'Dự giờ', 3, 4, 0)`, [k]);
  });

  it("trưởng bộ môn thấy số liệu từng người trong kỳ; thành viên và người ngoài không gọi được", async () => {
    const rows = await as<Record<string, unknown>>(H, `select user_id, evidence_count, by_category, tags_confirmed, tags_pending, declaration_title,
      h_giang_day::float g, h_nckh::float n, h_hanh_chinh::float hc, h_tong::float t from dept_evidence_summary($1, '2026-01-01', '2026-12-31')`, [D]);
    const m = rows.find((r) => r.user_id === M)!;
    expect(m).toMatchObject({ evidence_count: 1, by_category: { xuat_ban: 1 }, declaration_title: "Năm 2026", g: 300, n: 150, hc: 12, t: 354 });
    expect(rows.find((r) => r.user_id === H)).toMatchObject({ evidence_count: 0, tags_pending: 1, tags_confirmed: 0, declaration_title: null, t: 0 });
    expect(rows.some((r) => r.user_id === O)).toBe(false);
    await expect(as(M, `select * from dept_evidence_summary($1, '2026-01-01', '2026-12-31')`, [D])).rejects.toThrow(/trưởng bộ môn/);
    await expect(as(O, `select * from dept_evidence_summary($1, '2026-01-01', '2026-12-31')`, [D])).rejects.toThrow(/trưởng bộ môn/);
    await expect(as(H, `select * from dept_evidence_summary($1, '2026-12-31', '2026-01-01')`, [D])).rejects.toThrow(/Khoảng ngày/);
    await expect(as(null, `select * from dept_evidence_summary($1, '2026-01-01', '2026-12-31')`, [D])).rejects.toThrow();
  });

  it("phiên bản 30; chạy lại vẫn được", async () => {
    await db.exec(sql("0030_tong_hop_bo_mon.sql"));
    expect(await as(H, `select app_schema_version() v`)).toEqual([{ v: 30 }]);
  });
});

describe("0031: lịch xuất có Việc của tôi, ngày thi, hạn nộp điểm", () => {
  const T7 = "00000000-0000-0000-0000-000000000071";
  beforeAll(async () => {
    await db.exec(sql("0031_lich_xuat_them.sql"));
  });

  it("xuất thêm 3 loại, không kèm ghi chú việc", async () => {
    const today = new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10);
    const C = (await as<{ id: string }>(T7, `select id from classes where section_code = 'DEMO01' limit 1`))[0].id;
    await as(T7, `update classes set exam_date = $2::date + 10, grade_due_override = $2::date + 20 where id = $1`, [C, today]);
    await as(T7, `insert into my_items (kind, title, notes, starts_at) values ('task', 'Nộp BM01', 'ghi chú riêng', now() + interval '2 days'), ('task', 'Việc chưa có hạn', null, null)`);
    const token = (await as<{ t: string }>(T7, `select calendar_export_enable() t`))[0].t;
    const items = await as<{ uid: string; kind: string; title: string; all_day: boolean; description: string | null }>(null, `select * from calendar_export_items($1)`, [token]);
    expect(items.some((i) => i.kind === "event" && i.all_day && i.title.startsWith("Thi DEMO01 · "))).toBe(true);
    expect(items.some((i) => i.kind === "deadline" && i.all_day && i.title.startsWith("Hạn nộp điểm: DEMO01 · "))).toBe(true);
    const mine = items.filter((i) => i.uid.startsWith("item-"));
    expect(mine.map((i) => i.title)).toEqual(["Việc: Nộp BM01"]);
    expect(JSON.stringify(items)).not.toContain("ghi chú riêng");
    await as(T7, `select calendar_export_disable()`);
  });

  it("phiên bản 31; chạy lại vẫn được", async () => {
    await db.exec(sql("0031_lich_xuat_them.sql"));
    expect(await as(T7, `select app_schema_version() v`)).toEqual([{ v: 31 }]);
  });
});

describe("0032: lịch xuất không lặp hạn nộp điểm", () => {
  const T7 = "00000000-0000-0000-0000-000000000071";
  beforeAll(async () => {
    await db.exec(sql("0032_lich_bo_trung.sql"));
  });
  it("hạn nộp điểm chỉ còn từ calendar_export_grade_items; việc và ngày thi vẫn có", async () => {
    const token = (await as<{ t: string }>(T7, `select calendar_export_enable() t`))[0].t;
    const items = await as<{ uid: string; title: string }>(null, `select * from calendar_export_items($1)`, [token]);
    expect(items.some((i) => i.uid.startsWith("gradedue-"))).toBe(false);
    expect(items.some((i) => i.uid.startsWith("exam-"))).toBe(true);
    expect(items.some((i) => i.uid.startsWith("item-"))).toBe(true);
    const grades = await as<{ title: string }>(null, `select * from calendar_export_grade_items($1)`, [token]);
    expect(grades.filter((g) => g.title.startsWith("Hạn nộp điểm: DEMO01"))).toHaveLength(1);
    await as(T7, `select calendar_export_disable()`);
  });
  it("phiên bản 32; chạy lại vẫn được", async () => {
    await db.exec(sql("0032_lich_bo_trung.sql"));
    expect(await as(T7, `select app_schema_version() v`)).toEqual([{ v: 32 }]);
  });
});

describe("0033: nhắc việc chỉ đánh dấu đã đẩy sau khi gửi được", () => {
  const T7 = "00000000-0000-0000-0000-000000000071";
  let secret = "";
  beforeAll(async () => {
    await db.exec(sql("0033_nhac_viec_gui_lai.sql"));
    await db.query(`update push_config set secret = repeat('a', 64)`);
    secret = "a".repeat(64);
    await db.query(`insert into push_subscriptions (endpoint, user_id, p256dh, auth) values ('https://fcm.googleapis.com/x', $1, 'k', 'a') on conflict do nothing`, [T7]);
    await db.query(`insert into notifications (id, user_id, kind, title) values ('00000000-0000-0000-0000-0000000033aa', $1, 'task', 'Nhắc thử')`, [T7]);
  });
  it("push_run trả nhắc nhưng chưa đánh dấu; push_mark_sent đánh dấu, lần sau không trả lại", async () => {
    const id = "00000000-0000-0000-0000-0000000033aa";
    const first = await as<{ notification_id: string }>(null, `select * from push_run($1)`, [secret]);
    expect(first.some((r) => r.notification_id === id)).toBe(true);
    const again = await as<{ notification_id: string }>(null, `select * from push_run($1)`, [secret]);
    expect(again.some((r) => r.notification_id === id)).toBe(true);
    expect(await as(null, `select push_mark_sent($1, array[$2]::uuid[]) n`, [secret, id])).toEqual([{ n: 1 }]);
    const after = await as<{ notification_id: string }>(null, `select * from push_run($1)`, [secret]);
    expect(after.some((r) => r.notification_id === id)).toBe(false);
  });
  it("sai mã thì từ chối; phiên bản 33", async () => {
    await expect(as(null, `select push_mark_sent($1, '{}')`, ["b".repeat(64)])).rejects.toThrow(/Sai mã/);
    expect(await as(T7, `select app_schema_version() v`)).toEqual([{ v: 33 }]);
  });
});

describe("0034: widget màn hình chính", () => {
  const T7 = "00000000-0000-0000-0000-000000000071";
  beforeAll(async () => {
    await db.exec(sql("0034_widget.sql"));
  });
  it("chỉ giảng viên tạo được khoá; khoá sai trả null", async () => {
    await expect(as(null, `select widget_key_enable()`)).rejects.toThrow(/permission denied/);
    expect(await as(null, `select widget_feed($1) f`, ["0".repeat(64)])).toEqual([{ f: null }]);
    expect(await as(null, `select widget_feed('abc') f`)).toEqual([{ f: null }]);
  });
  it("trả lịch 8 ngày, việc mở, hạn chót; không có ghi chú, không có sinh viên", async () => {
    const C = (await as<{ id: string }>(T7, `select id from classes where section_code = 'DEMO01' limit 1`))[0].id;
    await as(T7, `update sessions set date = (now() at time zone 'Asia/Ho_Chi_Minh')::date + 1 where class_id = $1 and no = 1`, [C]);
    await as(T7, `insert into my_items (kind, title, notes, starts_at) values ('task', 'Việc widget quá hạn', 'ghi chú bí mật', now() - interval '2 days'), ('task', 'Việc widget chưa hạn', null, null), ('event', 'Họp riêng widget', 'ghi chú bí mật', now() + interval '1 day')`);
    const token = (await as<{ t: string }>(T7, `select widget_key_enable() t`))[0].t;
    const [{ f }] = await as<{ f: { agenda: { kind: string; title: string; code: string | null }[]; tasks: { kind: string; title: string; overdue: boolean }[]; counts: { open: number; overdue: number } } }>(null, `select widget_feed($1) f`, [token]);
    expect(f.agenda.some((a) => a.kind === "teach" && a.code === "DEMO01")).toBe(true);
    expect(f.agenda.some((a) => a.kind === "event" && a.title === "Họp riêng widget")).toBe(true);
    expect(f.tasks.find((t) => t.title === "Việc widget quá hạn")?.overdue).toBe(true);
    expect(f.tasks.find((t) => t.title === "Việc widget chưa hạn")?.overdue).toBe(false);
    expect(f.counts.open).toBeGreaterThanOrEqual(2);
    expect(f.counts.overdue).toBeGreaterThanOrEqual(1);
    const text = JSON.stringify(f);
    expect(text).not.toContain("ghi chú bí mật");
    const students = await as<{ full_name: string }>(T7, `select s.full_name from students s join enrollments e on e.student_id = s.id where e.class_id = $1 limit 3`, [C]);
    for (const s of students) expect(text).not.toContain(s.full_name);
    expect((await as<{ token: string }>(T7, `select token from widget_keys`)).map((r) => r.token)).toEqual([token]);
  });
  it("lịch Outlook trùng giờ buổi dạy chỉ hiện buổi dạy", async () => {
    const token = (await as<{ t: string }>(T7, `select widget_key_enable() t`))[0].t;
    type Feed = { agenda: { kind: string; title: string; start: string | null }[] };
    const before = (await as<{ f: Feed }>(null, `select widget_feed($1) f`, [token]))[0].f;
    const teach = before.agenda.find((a) => a.kind === "teach" && a.start);
    expect(teach).toBeTruthy();
    const F = (await as<{ id: string }>(T7, `insert into calendar_feeds (name, url) values ('Outlook widget', 'https://x.example/w.ics') returning id`))[0].id;
    await db.query(
      `insert into calendar_events (feed_id, user_id, uid, title, starts_at, ends_at) values
         ($1, $2, 'trung@lich', 'Buổi dạy chép sang Outlook', $3::timestamptz, $3::timestamptz + interval '2 hours'),
         ($1, $2, 'khac@lich', 'Họp khoa widget', $3::timestamptz + interval '3 hours', $3::timestamptz + interval '4 hours')`,
      [F, T7, teach!.start],
    );
    const after = (await as<{ f: Feed }>(null, `select widget_feed($1) f`, [token]))[0].f;
    expect(after.agenda.some((a) => a.title === "Buổi dạy chép sang Outlook")).toBe(false);
    expect(after.agenda.some((a) => a.kind === "cal" && a.title === "Họp khoa widget")).toBe(true);
  });
  it("tạo khoá mới thì khoá cũ hết hiệu lực; tắt thì trả null; phiên bản 34", async () => {
    const t1 = (await as<{ t: string }>(T7, `select widget_key_enable() t`))[0].t;
    const t2 = (await as<{ t: string }>(T7, `select widget_key_enable() t`))[0].t;
    expect(t1).not.toBe(t2);
    expect(await as(null, `select widget_feed($1) is null n`, [t1])).toEqual([{ n: true }]);
    expect(await as(null, `select widget_feed($1) is null n`, [t2])).toEqual([{ n: false }]);
    await as(T7, `select widget_key_disable()`);
    expect(await as(null, `select widget_feed($1) is null n`, [t2])).toEqual([{ n: true }]);
    await db.exec(sql("0034_widget.sql"));
    expect(await as(T7, `select app_schema_version() v`)).toEqual([{ v: 34 }]);
  });
});

describe("0035: sổ theo dõi tuỳ chỉnh + chuyển lớp", () => {
  const A = "00000000-0000-0000-0000-000000000351"; // giảng viên chuyển lớp
  const B = "00000000-0000-0000-0000-000000000352"; // giảng viên nhận, cùng bộ môn
  const O = "00000000-0000-0000-0000-000000000353"; // giảng viên ngoài bộ môn
  let C = "";
  let S1 = "";
  let E1 = "";
  const CFG = { cols: [
    { id: "dd1", label: "Điểm danh 1", kind: "state", options: [{ v: "cm", label: "Có mặt", color: "emerald" }, { v: "kp", label: "Nghỉ không phép", color: "rose" }] },
    { id: "hd1", label: "Hoạt động 1", kind: "level", options: [{ v: "m1", label: "Xanh lá", color: "emerald" }] },
    { id: "gc", label: "Ghi chú", kind: "note" },
  ] };
  beforeAll(async () => {
    await db.exec(sql("0035_so_theo_doi_chuyen_lop.sql"));
    for (const [id, mail] of [[A, "gv351@example.com"], [B, "gv352@example.com"], [O, "gv353@example.com"]]) {
      await as(T1, `select admin_invite_lecturer($1)`, [mail]);
      await signUp(id, mail);
    }
    const D = (await db.query<{ id: string }>(`insert into departments (name) values ('BM chuyển lớp') returning id`)).rows[0].id;
    await db.query(`insert into department_members (department_id, user_id) values ($1, $2), ($1, $3)`, [D, A, B]);
    C = (await as<{ id: string }>(A, `select create_demo_class() id`))[0].id;
    S1 = (await as<{ id: string }>(A, `select id from sessions where class_id = $1 and no = 1`, [C]))[0].id;
    E1 = (await as<{ id: string }>(A, `select id from enrollments where class_id = $1 limit 1`, [C]))[0].id;
  });
  it("lưu cấu hình hợp lệ, chặn cấu hình sai hình dạng", async () => {
    await as(A, `update classes set tracker = $2 where id = $1`, [C, JSON.stringify(CFG)]);
    await expect(as(A, `update classes set tracker = '{"cols":[{"id":"X!","label":"a","kind":"note"}]}' where id = $1`, [C])).rejects.toThrow(/tracker/);
    await expect(as(A, `update classes set tracker = '{"cols":[{"id":"a","label":"a","kind":"state","options":[]}]}' where id = $1`, [C])).rejects.toThrow(/tracker/);
    await expect(as(A, `update classes set tracker = '{"cols":[{"id":"a","label":"a","kind":"khac"}]}' where id = $1`, [C])).rejects.toThrow(/tracker/);
  });
  it("chỉ chủ lớp ghi / đọc ô; không đụng bảng điểm danh", async () => {
    const att = await as(A, `select count(*)::int n from attendance where session_id = $1`, [S1]);
    await as(A, `insert into tracker_marks (session_id, enrollment_id, col, value) values ($1, $2, 'dd1', 'kp'), ($1, $2, 'gc', 'Đi trễ 10 phút')`, [S1, E1]);
    expect(await as(A, `select count(*)::int n from tracker_marks where session_id = $1`, [S1])).toEqual([{ n: 2 }]);
    expect(await as(B, `select count(*)::int n from tracker_marks where session_id = $1`, [S1])).toEqual([{ n: 0 }]);
    await expect(as(B, `insert into tracker_marks (session_id, enrollment_id, col, value) values ($1, $2, 'dd2', 'cm')`, [S1, E1])).rejects.toThrow(/row-level security/);
    expect(await as(A, `select count(*)::int n from attendance where session_id = $1`, [S1])).toEqual(att);
  });
  it("chỉ chuyển cho giảng viên cùng bộ môn", async () => {
    expect((await as<{ user_id: string }>(A, `select user_id from class_transfer_targets()`)).map((r) => r.user_id)).toEqual([B]);
    await expect(as(A, `select transfer_class($1, $2)`, [C, O])).rejects.toThrow(/cùng bộ môn/);
    await expect(as(B, `select transfer_class($1, $2)`, [C, B])).rejects.toThrow(/quyền/);
    await expect(as(O, `select transfer_class($1, $2)`, [C, A])).rejects.toThrow(/quyền/);
    await expect(as(null, `select transfer_class($1, $2)`, [C, B])).rejects.toThrow(/permission denied/);
  });
  it("chuyển hẳn: người nhận có đủ dữ liệu + chuông, người chuyển mất quyền", async () => {
    const before = await as<{ n: number }>(A, `select count(*)::int n from enrollments where class_id = $1`, [C]);
    const oldSem = (await as<{ code: string }>(A, `select s.code from classes c join semesters s on s.id = c.semester_id where c.id = $1`, [C]))[0].code;
    await as(A, `select transfer_class($1, $2)`, [C, B]);
    expect(await as(A, `select count(*)::int n from classes where id = $1`, [C])).toEqual([{ n: 0 }]);
    expect(await as(A, `select count(*)::int n from tracker_marks where session_id = $1`, [S1])).toEqual([{ n: 0 }]);
    expect(await as(B, `select count(*)::int n from enrollments where class_id = $1`, [C])).toEqual(before);
    expect(await as(B, `select value from tracker_marks where session_id = $1 and col = 'gc'`, [S1])).toEqual([{ value: "Đi trễ 10 phút" }]);
    const [row] = await as<{ code: string; teacher_id: string; course_teacher: string; tracker: unknown }>(B,
      `select s.code, s.teacher_id, co.teacher_id course_teacher, c.tracker from classes c join semesters s on s.id = c.semester_id join courses co on co.id = c.course_id where c.id = $1`, [C]);
    expect(row).toMatchObject({ code: oldSem, teacher_id: B, course_teacher: B });
    expect(row.tracker).toEqual(CFG);
    expect(await as(B, `select kind, link from notifications where kind = 'class'`)).toEqual([{ kind: "class", link: `/lop/${C}` }]);
  });
  it("phiên bản 35; chạy lại vẫn được", async () => {
    await db.exec(sql("0035_so_theo_doi_chuyen_lop.sql"));
    expect(await as(B, `select app_schema_version() v`)).toEqual([{ v: 35 }]);
  });
});

describe("0036: tạo sẵn tài khoản Cổng sinh viên cho cả lớp", () => {
  let C = "";
  beforeAll(async () => {
    await db.exec(sql("0036_tao_san_tai_khoan_sv.sql"));
    const sem = (await as<{ id: string }>(T1, `select ensure_semester('2026-2027 HK36') id`))[0].id;
    C = (await as<{ id: string }>(T1, `select create_class($1, 'TS360', 'Tạo sẵn tài khoản', 'TS3601', null, null, 5::smallint) id`, [sem]))[0].id;
    await as(T1, `select * from import_roster($1, $2)`, [C, JSON.stringify([
      { mssv: "TS36001", ho_ten: "Trần Văn Một" },
      { mssv: "TS36002", ho_ten: "Lê Thị Hai" },
    ])]);
    await as(null, `select activate_student('TS36002', 'Lê Thị Hai', 'riengtoi1')`); // đã tự kích hoạt
  });

  it("chỉ chủ lớp tạo được; người ngoài và khách bị chặn", async () => {
    await expect(as(T2, `select create_class_portal_accounts($1)`, [C])).rejects.toThrow(/quyền/);
    await expect(as(null, `select create_class_portal_accounts($1)`, [C])).rejects.toThrow(/permission/);
  });

  it("tạo cho bạn chưa có, mật khẩu = MSSV; bạn đã kích hoạt giữ mật khẩu cũ; chạy lại không tạo trùng", async () => {
    expect((await as<{ n: number }>(T1, `select create_class_portal_accounts($1) n`, [C]))[0].n).toBe(1);
    const pw = await db.query<{ email: string; mssv: boolean; cu: boolean }>(
      `select email, encrypted_password = extensions.crypt(upper(split_part(email, '@', 1)), encrypted_password) mssv,
              encrypted_password = extensions.crypt('riengtoi1', encrypted_password) cu
       from auth.users where email in ('ts36001@sv.solop.invalid', 'ts36002@sv.solop.invalid') order by email`);
    expect(pw.rows).toEqual([
      { email: "ts36001@sv.solop.invalid", mssv: true, cu: false },
      { email: "ts36002@sv.solop.invalid", mssv: false, cu: true },
    ]);
    const p = await db.query<{ role: string; student_code: string }>(`select p.role, p.student_code from profiles p join auth.users u on u.id = p.id where u.email = 'ts36001@sv.solop.invalid'`);
    expect(p.rows).toEqual([{ role: "student", student_code: "TS36001" }]);
    expect((await as<{ activated: boolean }>(T1, `select activated from class_portal_accounts($1)`, [C])).every((r) => r.activated)).toBe(true);
    expect((await as<{ n: number }>(T1, `select create_class_portal_accounts($1) n`, [C]))[0].n).toBe(0);
    await expect(as(null, `select activate_student('TS36001', 'Trần Văn Một', 'abcdef')`)).rejects.toThrow(/đã kích hoạt/);
    expect((await as<{ v: number }>(T1, `select app_schema_version() v`))[0].v).toBe(36);
  });
});

describe("0037: dạy thay", () => {
  const A = "00000000-0000-0000-0000-000000000371"; // chủ lớp
  const B = "00000000-0000-0000-0000-000000000372"; // dạy thay, cùng bộ môn
  const O = "00000000-0000-0000-0000-000000000373"; // ngoài bộ môn
  const B2 = "00000000-0000-0000-0000-000000000374"; // người thứ hai cùng bộ môn
  let C = "";
  let S1 = "";
  let S2 = "";
  let S3 = "";
  let E1 = "";
  beforeAll(async () => {
    await db.exec(sql("0035_so_theo_doi_chuyen_lop.sql")); // class_transfer_targets (chạy lại an toàn)
    await db.exec(sql("0037_day_thay.sql"));
    for (const [id, mail] of [[A, "gv371@example.com"], [B, "gv372@example.com"], [O, "gv373@example.com"], [B2, "gv374@example.com"]]) {
      await as(T1, `select admin_invite_lecturer($1)`, [mail]);
      await signUp(id, mail);
    }
    const D = (await db.query<{ id: string }>(`insert into departments (name) values ('BM dạy thay') returning id`)).rows[0].id;
    await db.query(`insert into department_members (department_id, user_id) values ($1, $2), ($1, $3), ($1, $4)`, [D, A, B, B2]);
    await db.query(`update profiles set full_name = 'Thầy A' where id = $1`, [A]);
    C = (await as<{ id: string }>(A, `select create_demo_class() id`))[0].id;
    const ss = await as<{ id: string; no: number }>(A, `select id, no from sessions where class_id = $1 and no <= 3 order by no`, [C]);
    [S1, S2, S3] = ss.map((s) => s.id);
    await as(A, `update sessions set date = '2027-01-05' where id = $1`, [S1]);
    await as(A, `update sessions set date = '2027-01-12' where id = $1`, [S2]);
    E1 = (await as<{ id: string }>(A, `select id from enrollments where class_id = $1 order by id limit 1`, [C]))[0].id;
  });

  it("chỉ chủ lớp nhờ, chỉ nhờ người cùng bộ môn", async () => {
    await expect(as(A, `select session_substitute_set($1::uuid[], $2)`, [[S1], O])).rejects.toThrow(/cùng bộ môn/);
    await expect(as(A, `select session_substitute_set($1::uuid[], $2)`, [[S1], A])).rejects.toThrow(/Chọn giảng viên/);
    await expect(as(B, `select session_substitute_set($1::uuid[], $2)`, [[S1], B2])).rejects.toThrow(/quyền/);
    await expect(as(null, `select session_substitute_set($1::uuid[], $2)`, [[S1], B])).rejects.toThrow(/permission denied/);
    expect(await as(A, `select session_substitute_set($1::uuid[], $2, 'Dạy chương 1') n`, [[S1, S2], B])).toEqual([{ n: 2 }]);
    const [n] = await as<{ title: string; link: string }>(B, `select title, link from notifications where kind = 'class'`);
    expect(n).toMatchObject({ title: "Nhờ dạy thay 2 buổi", link: "/day-thay" });
  });

  it("cả hai bên thấy buổi dạy thay; người khác không thấy", async () => {
    const out = await as<{ role: string; session_no: number; other_id: string; total: number }>(A, `select role, session_no, other_id, total from my_substitutions('2027-01-01', '2027-01-31')`);
    expect(out.map((r) => [r.role, r.session_no, r.other_id])).toEqual([["out", 1, B], ["out", 2, B]]);
    const inn = await as<{ role: string; other_name: string; note: string; total: number }>(B, `select role, other_name, note, total from my_substitutions(null, null)`);
    expect(inn).toHaveLength(2);
    expect(inn[0]).toMatchObject({ role: "in", other_name: "Thầy A", note: "Dạy chương 1" });
    expect(inn[0].total).toBeGreaterThan(0);
    expect(await as(B2, `select * from my_substitutions(null, null)`)).toHaveLength(0);
    expect(await as(B2, `select * from session_substitutes`)).toHaveLength(0);
    // người dạy thay không đọc thẳng được bảng của lớp
    expect(await as(B, `select * from enrollments where class_id = $1`, [C])).toHaveLength(0);
    expect(await as(B, `select * from attendance where session_id = $1`, [S1])).toHaveLength(0);
  });

  it("người dạy thay xem danh sách và điểm danh đúng buổi được nhờ", async () => {
    const roster = await as<{ enrollment_id: string; present: boolean | null }>(B, `select * from sub_session_roster($1)`, [S1]);
    expect(roster.length).toBeGreaterThan(0);
    await expect(as(B, `select * from sub_session_roster($1)`, [S3])).rejects.toThrow(/quyền/);
    await expect(as(B2, `select * from sub_session_roster($1)`, [S1])).rejects.toThrow(/quyền/);
    expect(await as(B, `select sub_mark_attendance($1, $2) n`, [S1, JSON.stringify([{ e: E1, p: false }])])).toEqual([{ n: 1 }]);
    expect(await as(A, `select present, source from attendance where session_id = $1 and enrollment_id = $2`, [S1, E1])).toEqual([{ present: false, source: "teacher" }]);
    await as(B, `select sub_mark_attendance($1, $2)`, [S1, JSON.stringify([{ e: E1, p: null }])]);
    expect(await as(A, `select * from attendance where session_id = $1 and enrollment_id = $2`, [S1, E1])).toHaveLength(0);
    await expect(as(B, `select sub_mark_attendance($1, $2)`, [S3, JSON.stringify([{ e: E1, p: true }])])).rejects.toThrow(/quyền/);
    const other = (await as<{ id: string }>(T1, `select id from enrollments where class_id <> $1 limit 1`, [C]))[0]?.id;
    if (other) await expect(as(B, `select sub_mark_attendance($1, $2)`, [S1, JSON.stringify([{ e: other, p: true }])])).rejects.toThrow(/không thuộc lớp/);
    await as(B, `select sub_set_session_topic($1, 'Giới thiệu môn')`, [S1]);
    expect(await as(A, `select topic from sessions where id = $1`, [S1])).toEqual([{ topic: "Giới thiệu môn" }]);
  });

  it("đổi người: người cũ nhận chuông huỷ; người dạy thay từ chối thì chủ lớp nhận chuông", async () => {
    await as(A, `select session_substitute_set($1::uuid[], $2)`, [[S2], B2]);
    expect(await as<{ title: string }>(B, `select title from notifications where title like 'Huỷ dạy thay%'`)).toHaveLength(1);
    expect(await as(B, `select session_no from my_substitutions(null, null)`)).toEqual([{ session_no: 1 }]);
    await expect(as(B2, `select session_substitute_clear($1::uuid[])`, [[S1]])).rejects.toThrow(/quyền/);
    expect(await as(B, `select session_substitute_clear($1::uuid[]) n`, [[S1]])).toEqual([{ n: 1 }]);
    expect(await as<{ link: string }>(A, `select link from notifications where title like 'Không nhận dạy thay%'`)).toEqual([{ link: `/lop/${C}?tab=buoi` }]);
    expect(await as(A, `select session_substitute_clear($1::uuid[]) n`, [[S2]])).toEqual([{ n: 1 }]);
    expect(await as(A, `select * from my_substitutions(null, null)`)).toHaveLength(0);
  });

  it("phiên bản 37; chạy lại vẫn được", async () => {
    await db.exec(sql("0037_day_thay.sql"));
    expect(await as(A, `select app_schema_version() v`)).toEqual([{ v: 37 }]);
  });
});

describe("0039: sinh viên tự chọn nhóm", () => {
  let C = "";
  let G1 = "";
  let G2 = "";
  const eid = async (mssv: string) =>
    (await as<{ id: string }>(T1, `select e.id from enrollments e join students s on s.id = e.student_id where e.class_id = $1 and s.student_code = $2`, [C, mssv]))[0].id;
  beforeAll(async () => {
    await db.exec(sql("0039_tu_chon_nhom.sql"));
    const sem = (await as<{ id: string }>(T1, `select ensure_semester('2026-2027 HK39') id`))[0].id;
    C = (await as<{ id: string }>(T1, `select create_class($1, 'TC390', 'Tự chọn nhóm', 'TC3901', null, null, 5::smallint) id`, [sem]))[0].id;
    await as(T1, `select * from import_roster($1, $2)`, [C, JSON.stringify([
      { mssv: "TC39001", ho_ten: "Trần Nhóm Trưởng" },
      { mssv: "TC39002", ho_ten: "Lê Thành Viên" },
      { mssv: "TC39003", ho_ten: "Phạm Bạn Ba" },
    ])]);
    for (const [m, name] of [["TC39001", "Trần Nhóm Trưởng"], ["TC39002", "Lê Thành Viên"], ["TC39003", "Phạm Bạn Ba"]]) {
      await as(null, `select activate_student($1, $2, 'matkhau1')`, [m, name]);
    }
    await as(T1, `insert into class_groups (class_id, kind, name, topic) values ($1, 'TT', 'Nhóm 1', 'Vinamilk'), ($1, 'TT', 'Nhóm 2', null), ($1, 'TT', 'Đề tài 3', 'Chưa có nhóm')`, [C]);
    [G1, G2] = (await as<{ id: string }>(T1, `select id from class_groups where class_id = $1 and name in ('Nhóm 1', 'Nhóm 2') order by name`, [C])).map((r) => r.id);
  });

  // tài khoản sinh viên do activate_student tạo: lấy id thật theo MSSV
  const uid = async (mssv: string) =>
    (await db.query<{ id: string }>(`select id from profiles where student_code = $1`, [mssv])).rows[0].id;

  it("chỉ chủ lớp chọn nhóm trưởng; nhóm trưởng vào luôn nhóm", async () => {
    const e1 = await eid("TC39001");
    await expect(as(T2, `select set_group_leader($1, $2)`, [G1, e1])).rejects.toThrow(/quyền/);
    await expect(as(await uid("TC39001"), `select set_group_leader($1, $2)`, [G1, e1])).rejects.toThrow(/quyền/);
    await as(T1, `select set_group_leader($1, $2)`, [G1, e1]);
    expect(await as(T1, `select tt_group_id from enrollments where id = $1`, [e1])).toEqual([{ tt_group_id: G1 }]);
    // đổi sang làm nhóm trưởng nhóm 2: thôi ở nhóm 1
    await as(T1, `select set_group_leader($1, $2)`, [G2, e1]);
    expect(await as(T1, `select name, leader_id from class_groups where id in ($1, $2) order by name`, [G1, G2])).toEqual([
      { name: "Nhóm 1", leader_id: null }, { name: "Nhóm 2", leader_id: e1 },
    ]);
    await as(T1, `select set_group_leader($1, $2)`, [G1, e1]);
  });

  it("chưa mở thì không thấy, không chọn được", async () => {
    const s2 = await uid("TC39002");
    await as(T1, `update classes set portal = portal || '{"open":true}' where id = $1`, [C]);
    expect(await as(s2, `select * from group_pick_board($1)`, [C])).toHaveLength(0);
    await expect(as(s2, `select pick_my_group($1, $2)`, [C, G1])).rejects.toThrow(/chưa mở/);
  });

  it("mở chọn: thấy nhóm \"Nhóm N\" kèm nhóm trưởng, đề tài; vào nhóm, đủ chỗ thì bị chặn", async () => {
    const [s1, s2, s3] = [await uid("TC39001"), await uid("TC39002"), await uid("TC39003")];
    await as(T1, `update classes set portal = portal || '{"self_register":true,"pick_kind":"TT","pick_max":2}' where id = $1`, [C]);
    const b = await as<{ name: string; no: number; topic: string | null; members: number; leader_name: string | null; is_mine: boolean }>(s2,
      `select name, no, topic, members, leader_name, is_mine from group_pick_board($1)`, [C]);
    expect(b).toEqual([
      { name: "Nhóm 1", no: 1, topic: "Vinamilk", members: 1, leader_name: "Trần Nhóm Trưởng", is_mine: false },
      { name: "Nhóm 2", no: 2, topic: null, members: 0, leader_name: null, is_mine: false },
    ]);
    expect(await as(X, `select * from group_pick_board($1)`, [C])).toHaveLength(0);
    await expect(as(X, `select pick_my_group($1, $2)`, [C, G1])).rejects.toThrow(/danh sách/);
    expect(await as(s2, `select pick_my_group($1, $2) n`, [C, G1])).toEqual([{ n: 2 }]);
    await expect(as(s3, `select pick_my_group($1, $2)`, [C, G1])).rejects.toThrow(/đủ 2 bạn/);
    expect(await as(s3, `select pick_my_group($1, $2) n`, [C, G2])).toEqual([{ n: 1 }]);
    // nhóm trưởng không tự rời / đổi
    await expect(as(s1, `select pick_my_group($1, $2)`, [C, G2])).rejects.toThrow(/nhóm trưởng Nhóm 1/);
    await expect(as(s1, `select pick_my_group($1, null)`, [C])).rejects.toThrow(/nhóm trưởng/);
    // nhóm không phải "Nhóm N" hoặc của lớp khác thì không vào được
    const d3 = (await as<{ id: string }>(T1, `select id from class_groups where class_id = $1 and name = 'Đề tài 3'`, [C]))[0].id;
    await expect(as(s3, `select pick_my_group($1, $2)`, [C, d3])).rejects.toThrow(/không còn/);
    // rời nhóm
    expect(await as(s3, `select pick_my_group($1, null) n`, [C])).toEqual([{ n: 0 }]);
    expect(await as(T1, `select tt_group_id from enrollments where id = $1`, [await eid("TC39003")])).toEqual([{ tt_group_id: null }]);
  });

  it("xếp luôn nhóm cuối kỳ cùng tên khi bật pick_both", async () => {
    const s3 = await uid("TC39003");
    await as(T1, `update classes set portal = portal || '{"pick_both":true,"pick_max":5}' where id = $1`, [C]);
    await as(s3, `select pick_my_group($1, $2)`, [C, G2]);
    const r = await as<{ tt: string; ck: string }>(T1, `select gt.name tt, gc.name ck from enrollments e
      join class_groups gt on gt.id = e.tt_group_id join class_groups gc on gc.id = e.ck_group_id where e.id = $1`, [await eid("TC39003")]);
    expect(r).toEqual([{ tt: "Nhóm 2", ck: "Nhóm 2" }]);
    await as(s3, `select pick_my_group($1, null)`, [C]);
    expect(await as(T1, `select tt_group_id, ck_group_id from enrollments where id = $1`, [await eid("TC39003")])).toEqual([{ tt_group_id: null, ck_group_id: null }]);
  });

  it("khoá chọn nhóm hoặc mở đánh giá % thì không tự đổi nữa", async () => {
    const s3 = await uid("TC39003");
    await as(T1, `update classes set portal = portal || '{"peer_tt":true}' where id = $1`, [C]);
    await expect(as(s3, `select pick_my_group($1, $2)`, [C, G2])).rejects.toThrow(/đánh giá % đóng góp/);
    await as(T1, `update classes set portal = portal || '{"peer_tt":false,"self_register":false}' where id = $1`, [C]);
    await expect(as(s3, `select pick_my_group($1, $2)`, [C, G2])).rejects.toThrow(/khoá/);
    expect(await as(s3, `select * from group_pick_board($1)`, [C])).toHaveLength(0);
  });

  it("phiên bản 39; chạy lại vẫn được", async () => {
    await db.exec(sql("0039_tu_chon_nhom.sql"));
    expect(await as(T1, `select app_schema_version() v`)).toEqual([{ v: 39 }]);
  });
});

describe("0040: thông báo cho sinh viên", () => {
  let C = "";
  const uid = async (mssv: string) =>
    (await db.query<{ id: string }>(`select id from profiles where student_code = $1`, [mssv])).rows[0].id;
  const notes = (u: string) => as<{ kind: string; title: string; body: string; link: string }>(u,
    `select kind, title, body, link from notifications where kind in ('post', 'assignment', 'due') order by created_at, title`);
  beforeAll(async () => {
    await db.exec(sql("0040_thong_bao_sinh_vien.sql"));
    const sem = (await as<{ id: string }>(T1, `select ensure_semester('2026-2027 HK40') id`))[0].id;
    C = (await as<{ id: string }>(T1, `select create_class($1, 'TB400', 'Thông báo thử', 'TB4001', null, null, 5::smallint) id`, [sem]))[0].id;
    await as(T1, `select * from import_roster($1, $2)`, [C, JSON.stringify([
      { mssv: "TB40001", ho_ten: "Ngô Có Tài Khoản" },
      { mssv: "TB40002", ho_ten: "Đỗ Đã Nộp" },
      { mssv: "TB40003", ho_ten: "Vũ Chưa Kích Hoạt" },
    ])]);
    for (const [m, name] of [["TB40001", "Ngô Có Tài Khoản"], ["TB40002", "Đỗ Đã Nộp"]]) {
      await as(null, `select activate_student($1, $2, 'matkhau1')`, [m, name]);
    }
  });

  it("lớp chưa mở Cổng thì không gửi; mở rồi thì tin mới đến bạn có tài khoản", async () => {
    const s1 = await uid("TB40001");
    await as(T1, `insert into class_posts (class_id, body) values ($1, 'Chưa mở cổng')`, [C]);
    expect(await notes(s1)).toHaveLength(0);
    await as(T1, `update classes set portal = portal || '{"open":true}' where id = $1`, [C]);
    await as(T1, `insert into class_posts (class_id, body) values ($1, 'Tuần sau   học bù
      thứ Bảy')`, [C]);
    expect(await notes(s1)).toEqual([
      { kind: "post", title: "Thông báo mới · Thông báo thử", body: "Tuần sau học bù thứ Bảy", link: `/sv?lop=${C}&muc=tin` },
    ]);
    expect(await notes(T1)).toHaveLength(0);
    expect(await notes(T2)).toHaveLength(0);
  });

  it("bài tập: báo khi công bố (một lần), nhắc hạn 24 giờ cho bạn chưa nộp", async () => {
    const [s1, s2] = [await uid("TB40001"), await uid("TB40002")];
    const a = (await as<{ id: string }>(T1, `insert into assignments (class_id, no, title, due_at, published)
      values ($1, 1, 'Bài 1', now() + interval '3 days', false) returning id`, [C]))[0].id;
    expect((await notes(s1)).filter((n) => n.kind === "assignment")).toHaveLength(0);
    await as(T1, `update assignments set published = true where id = $1`, [a]);
    await as(T1, `update assignments set published = false where id = $1`, [a]);
    await as(T1, `update assignments set published = true where id = $1`, [a]);
    const got = (await notes(s1)).filter((n) => n.kind === "assignment");
    expect(got).toHaveLength(1);
    expect(got[0].title).toBe("Bài tập mới: Bài 1");
    expect(got[0].link).toBe(`/sv?lop=${C}&muc=bt`);

    // còn 3 ngày: chưa nhắc; dời hạn còn 5 giờ: bạn chưa nộp được nhắc, bạn đã nộp thì không
    const secret = (await db.query<{ secret: string }>(`select secret from push_config`)).rows[0].secret;
    await as(null, `select * from push_run($1)`, [secret]);
    expect((await notes(s1)).filter((n) => n.kind === "due")).toHaveLength(0);
    await as(T1, `update assignments set due_at = now() + interval '5 hours' where id = $1`, [a]);
    const e2 = (await as<{ id: string }>(T1, `select e.id from enrollments e join students s on s.id = e.student_id where e.class_id = $1 and s.student_code = 'TB40002'`, [C]))[0].id;
    await as(T1, `insert into submissions (assignment_id, enrollment_id, submitted) values ($1, $2, true)`, [a, e2]);
    // vừa nhận "bài tập mới" trong 12 giờ: không nhắc thêm
    await as(null, `select * from push_run($1)`, [secret]);
    expect((await notes(s1)).filter((n) => n.kind === "due")).toHaveLength(0);
    await db.query(`update notifications set created_at = now() - interval '13 hours' where kind = 'assignment'`);
    expect(await as(s1, `select refresh_my_student_reminders() n`)).toEqual([{ n: 1 }]);
    expect(await as(s1, `select refresh_my_student_reminders() n`)).toEqual([{ n: 0 }]);
    const due = (await notes(s1)).filter((n) => n.kind === "due");
    expect(due).toHaveLength(1);
    expect(due[0].title).toBe("Sắp hết hạn: Bài 1");
    expect(due[0].body).toMatch(/Thông báo thử · hạn \d\d:\d\d \d\d\/\d\d · bạn chưa nộp/);
    await as(null, `select * from push_run($1)`, [secret]);
    expect((await notes(s2)).filter((n) => n.kind === "due")).toHaveLength(0);
    // giảng viên gọi hàm của sinh viên: không có gì
    expect(await as(T1, `select refresh_my_student_reminders() n`)).toEqual([{ n: 0 }]);
    await expect(as(s1, `select sv_refresh_due(null)`)).rejects.toThrow(/permission/);
  });

  it("sinh viên bật nhận khi tắt app; push_run trả thông báo của sinh viên tới đúng máy", async () => {
    const s1 = await uid("TB40001");
    await as(s1, `select push_subscribe('https://push.example.com/sv1', 'p', 'a', 'Android')`);
    expect(await as(s1, `select endpoint from push_subscriptions`)).toEqual([{ endpoint: "https://push.example.com/sv1" }]);
    await expect(as(X, `select push_subscribe('https://push.example.com/x', 'p', 'a')`)).rejects.toThrow(/chưa bật được/);
    await as(T1, `insert into class_posts (class_id, body) values ($1, 'Có bài mới')`, [C]);
    const secret = (await db.query<{ secret: string }>(`select secret from push_config`)).rows[0].secret;
    const rows = await as<{ title: string; endpoint: string; body: string }>(null, `select title, endpoint, body from push_run($1)`, [secret]);
    expect(rows.filter((r) => r.endpoint === "https://push.example.com/sv1").map((r) => r.body)).toContain("Có bài mới");
    // tối đa 5 thiết bị / sinh viên
    for (let i = 2; i <= 7; i++) await as(s1, `select push_subscribe($1, 'p', 'a')`, [`https://push.example.com/sv${i}`]);
    expect(await as(s1, `select endpoint from push_subscriptions`)).toHaveLength(5);
    await as(s1, `select push_unsubscribe('https://push.example.com/sv7')`);
    expect(await as(s1, `select endpoint from push_subscriptions`)).toHaveLength(4);
  });

  it("phiên bản 40; chạy lại vẫn được", async () => {
    await db.exec(sql("0040_thong_bao_sinh_vien.sql"));
    expect(await as(T1, `select app_schema_version() v`)).toEqual([{ v: 40 }]);
  });
});

describe("0041: sinh viên học ghép", () => {
  let HOME = "";
  let HOST = "";
  let OTHER = "";
  const eid = async (cls: string, mssv: string) =>
    (await as<{ id: string }>(T1, `select e.id from enrollments e join students s on s.id = e.student_id where e.class_id = $1 and s.student_code = $2`, [cls, mssv]))[0]?.id;
  const grade = async (cls: string, mssv: string) =>
    (await as<Record<string, unknown>>(T1, `select g.present_n, g.sessions_held, g.absent_n, g.tx, g.gk, g.ck, g.attendance_status
      from v_grades g join students s on s.id = g.student_id where g.class_id = $1 and s.student_code = $2`, [cls, mssv]))[0];
  beforeAll(async () => {
    await db.exec(sql("0041_hoc_ghep.sql"));
    const sem = (await as<{ id: string }>(T1, `select ensure_semester('2026-2027 HK41') id`))[0].id;
    HOME = (await as<{ id: string }>(T1, `select create_class($1, 'HG410', 'AI và ứng dụng', 'HG41_GV1', null, null, 4::smallint) id`, [sem]))[0].id;
    HOST = (await as<{ id: string }>(T1, `select create_class($1, 'HG410', 'AI và ứng dụng', 'HG41_NT1', null, null, 4::smallint) id`, [sem]))[0].id;
    OTHER = (await as<{ id: string }>(T1, `select create_class($1, 'HG410', 'AI và ứng dụng', 'HG41_X', null, null, 4::smallint) id`, [sem]))[0].id;
    await as(T1, `select * from import_roster($1, $2)`, [HOME, JSON.stringify([{ mssv: "HG41001", ho_ten: "Bạn Học Ghép" }, { mssv: "HG41002", ho_ten: "Bạn Ở Nhà" }])]);
    await as(T1, `select * from import_roster($1, $2)`, [HOST, JSON.stringify([{ mssv: "HG41003", ho_ten: "Bạn Lớp Kia" }])]);
    await as(T1, `select * from import_roster($1, $2)`, [OTHER, JSON.stringify([{ mssv: "HG41001", ho_ten: "Bạn Học Ghép" }])]);
    // lớp gốc: 3 buổi đã học, bạn học ghép vắng cả 3 (không có mặt ở đây)
    await as(T1, `insert into attendance (session_id, enrollment_id, present)
      select s.id, e.id, st.student_code <> 'HG41001' from sessions s join enrollments e on e.class_id = s.class_id
      join students st on st.id = e.student_id where s.class_id = $1 and s.no <= 3`, [HOME]);
  });

  it("chưa ghép: lớp gốc tính vắng hết, báo rớt môn", async () => {
    expect(await grade(HOME, "HG41001")).toMatchObject({ present_n: 0, absent_n: 3, attendance_status: "Rớt môn" });
  });

  it("chỉ chủ hai lớp ghi nhận được; bạn chưa có ở lớp kia thì tự thêm vào", async () => {
    const e = await eid(HOME, "HG41001");
    await expect(as(T2, `select set_hoc_ghep($1, $2)`, [e, HOST])).rejects.toThrow(/quyền/);
    await expect(as(T1, `select set_hoc_ghep($1, $2)`, [e, HOME])).rejects.toThrow(/khác lớp gốc/);
    const h = (await as<{ h: string }>(T1, `select set_hoc_ghep($1, $2) h`, [e, HOST]))[0].h;
    expect(h).toBe(await eid(HOST, "HG41001"));
    expect(await as(T1, `select note from enrollments where id = $1`, [h])).toEqual([{ note: "Học ghép từ lớp HG41_GV1" }]);
    // điểm danh ở lớp học ghép: có mặt 2 / 2 buổi
    await as(T1, `insert into attendance (session_id, enrollment_id, present)
      select s.id, e.id, true from sessions s join enrollments e on e.class_id = s.class_id where s.class_id = $1 and s.no <= 2`, [HOST]);
  });

  it("lớp gốc lấy đúng số liệu của lớp học ghép; bạn khác không đổi", async () => {
    const host = await grade(HOST, "HG41001");
    expect(host).toMatchObject({ present_n: 2, sessions_held: 2, absent_n: 0, attendance_status: "Đạt chuyên cần" });
    expect(await grade(HOME, "HG41001")).toEqual(host);
    expect(await grade(HOME, "HG41002")).toMatchObject({ present_n: 3, absent_n: 0, attendance_status: "Đạt chuyên cần" });
  });

  it("hoc_ghep_list cho cả hai lớp, giảng viên khác không thấy", async () => {
    expect(await as(T1, `select role, other_section_code from hoc_ghep_list($1)`, [HOME])).toEqual([{ role: "home", other_section_code: "HG41_NT1" }]);
    expect(await as(T1, `select role, other_section_code from hoc_ghep_list($1)`, [HOST])).toEqual([{ role: "host", other_section_code: "HG41_GV1" }]);
    expect(await as(T2, `select * from hoc_ghep_list($1)`, [HOME])).toHaveLength(0);
  });

  it("chặn ghép nối tiếp, khác sinh viên", async () => {
    const hostE = await eid(HOST, "HG41001");
    await expect(as(T1, `select set_hoc_ghep($1, $2)`, [hostE, OTHER])).rejects.toThrow(/nối tiếp/);
    const otherE = await eid(OTHER, "HG41001");
    await expect(as(T1, `update enrollments set host_enrollment_id = $2 where id = $1`, [otherE, await eid(HOME, "HG41001")])).rejects.toThrow(/nối tiếp/);
    await expect(as(T1, `update enrollments set host_enrollment_id = $2 where id = $1`, [await eid(HOME, "HG41002"), hostE])).rejects.toThrow(/cùng sinh viên/);
  });

  it("bỏ học ghép thì lớp gốc tính như cũ; xoá ghi danh lớp kia cũng tự bỏ", async () => {
    const e = await eid(HOME, "HG41001");
    expect(await as(T1, `select set_hoc_ghep($1, null) h`, [e])).toEqual([{ h: null }]);
    expect(await grade(HOME, "HG41001")).toMatchObject({ absent_n: 3, attendance_status: "Rớt môn" });
    await as(T1, `select set_hoc_ghep($1, $2)`, [e, HOST]);
    await as(T1, `delete from enrollments where id = $1`, [await eid(HOST, "HG41001")]);
    expect(await as(T1, `select host_enrollment_id from enrollments where id = $1`, [e])).toEqual([{ host_enrollment_id: null }]);
  });

  it("phiên bản 41; chạy lại vẫn được", async () => {
    await db.exec(sql("0041_hoc_ghep.sql"));
    expect(await as(T1, `select app_schema_version() v`)).toEqual([{ v: 41 }]);
  });
});

describe("0042: nhóm sinh viên tự ghi tên đề tài", () => {
  let C = "";
  let G1 = "";
  let G2 = "";
  const uid = async (mssv: string) => (await db.query<{ id: string }>(`select id from profiles where student_code = $1`, [mssv])).rows[0].id;
  beforeAll(async () => {
    await db.exec(sql("0042_sv_ghi_de_tai.sql"));
    const sem = (await as<{ id: string }>(T1, `select ensure_semester('2026-2027 HK42') id`))[0].id;
    C = (await as<{ id: string }>(T1, `select create_class($1, 'DT420', 'Ghi đề tài', 'DT4201', null, null, 5::smallint) id`, [sem]))[0].id;
    await as(T1, `select * from import_roster($1, $2)`, [C, JSON.stringify([{ mssv: "DT42001", ho_ten: "Võ Ghi Đề" }, { mssv: "DT42002", ho_ten: "Đỗ Chưa Nhóm" }])]);
    for (const [m, name] of [["DT42001", "Võ Ghi Đề"], ["DT42002", "Đỗ Chưa Nhóm"]]) await as(null, `select activate_student($1, $2, 'matkhau1')`, [m, name]);
    await as(T1, `insert into class_groups (class_id, kind, name, topic) values ($1, 'TT', 'Nhóm 1', null), ($1, 'TT', 'Nhóm 2', 'Đề của thầy')`, [C]);
    [G1, G2] = (await as<{ id: string }>(T1, `select id from class_groups where class_id = $1 order by name`, [C])).map((r) => r.id);
    await as(T1, `update enrollments e set tt_group_id = $2 from students s where s.id = e.student_id and e.class_id = $1 and s.student_code = 'DT42001'`, [C, G1]);
  });

  it("cổng chưa mở / đã khoá / chưa có nhóm thì không ghi được", async () => {
    const s1 = await uid("DT42001");
    const s2 = await uid("DT42002");
    await expect(as(s1, `select set_my_group_topic($1, 'TT', 'Highlands')`, [C])).rejects.toThrow(/chưa mở/);
    await as(T1, `update classes set portal = portal || '{"open":true,"topic_lock":true}' where id = $1`, [C]);
    await expect(as(s1, `select set_my_group_topic($1, 'TT', 'Highlands')`, [C])).rejects.toThrow(/khoá/);
    await as(T1, `update classes set portal = portal || '{"topic_lock":false}' where id = $1`, [C]);
    await expect(as(s2, `select set_my_group_topic($1, 'TT', 'Highlands')`, [C])).rejects.toThrow(/chưa có nhóm/);
    await expect(as(T2, `select set_my_group_topic($1, 'TT', 'x')`, [C])).rejects.toThrow(/danh sách/);
  });

  it("ghi, sửa, xoá tên đề tài của nhóm mình; không ghi đè đề tài của giảng viên", async () => {
    const s1 = await uid("DT42001");
    expect(await as(s1, `select set_my_group_topic($1, 'TT', '  Highlands Coffee  ') t`, [C])).toEqual([{ t: "Highlands Coffee" }]);
    expect(await as(T1, `select topic, detail->>'topic_by' by from class_groups where id = $1`, [G1])).toEqual([{ topic: "Highlands Coffee", by: "sv" }]);
    expect(await as(s1, `select set_my_group_topic($1, 'TT', 'Phúc Long') t`, [C])).toEqual([{ t: "Phúc Long" }]);
    expect(await as(s1, `select set_my_group_topic($1, 'TT', '') t`, [C])).toEqual([{ t: null }]);
    expect(await as(T1, `select topic, detail ? 'topic_by' has from class_groups where id = $1`, [G1])).toEqual([{ topic: null, has: false }]);
    // giảng viên đặt đề tài → sinh viên không ghi đè
    await as(T1, `update class_groups set topic = 'Đề thầy giao' where id = $1`, [G1]);
    await expect(as(s1, `select set_my_group_topic($1, 'TT', 'Khác')`, [C])).rejects.toThrow(/giảng viên giao/);
    await expect(as(s1, `select set_my_group_topic($1, 'TT', $2)`, [C, "x".repeat(201)])).rejects.toThrow(/200/);
    expect(await as(T1, `select topic from class_groups where id = $1`, [G2])).toEqual([{ topic: "Đề của thầy" }]);
  });
});

describe("0043: lịch nghỉ / bù", () => {
  let C = "";
  let S1 = "";
  let S2 = "";
  beforeAll(async () => {
    await db.exec(sql("0043_lich_nghi_bu.sql"));
    C = (await as<{ id: string }>(T1, `select create_demo_class() id`))[0].id;
    const ss = await as<{ id: string }>(T1, `select id from sessions where class_id = $1 and no <= 2 order by no`, [C]);
    [S1, S2] = ss.map((s) => s.id);
    await as(T1, `update sessions set date = '2027-01-05', room = 'P.502' where id = $1`, [S1]);
    await as(T1, `update sessions set date = '2027-01-12', room = 'P.502' where id = $1`, [S2]);
    await as(T1, `update sessions set date = null, note = 'Nghỉ 12/01, chưa có lịch bù' where id = $1`, [S2]); // như bản cũ của "Báo nghỉ / bù (AI)"
    await db.exec(sql("0043_lich_nghi_bu.sql")); // chạy lại: ghi lại buổi đã báo nghỉ trước đó, không trùng
  });

  it("ghi lại buổi đã báo nghỉ trước khi có bảng", async () => {
    const r = await as<Record<string, unknown>>(T1, `select session_no, kind, orig_date::text, new_date, orig_room from my_session_moves(null, null) where class_id = $1`, [C]);
    expect(r).toEqual([{ session_no: 2, kind: "nghi", orig_date: "2027-01-12", new_date: null, orig_room: "P.502" }]);
  });

  it("báo nghỉ, xếp bù, bỏ bù, huỷ: buổi về đúng như cũ", async () => {
    const id = (await as<{ id: string }>(T1, `select session_move_apply($1, 'nghi', '{"date":null,"note":"Nghỉ 05/01, chưa có lịch bù"}', 'Đi công tác', 'ai') id`, [S1]))[0].id;
    expect(await as(T1, `select date, note from sessions where id = $1`, [S1])).toEqual([{ date: null, note: "Nghỉ 05/01, chưa có lịch bù" }]);
    // xếp bù khác giờ, khác phòng: đổi ngày trước nên trigger không xoá giờ mới
    await as(T1, `select session_move_apply($1, 'nghi', '{"date":"2027-01-09","start_time":"13:00","end_time":"16:00","room":"P.301","note":"Dạy bù cho buổi nghỉ 05/01"}')`, [S1]);
    expect(await as(T1, `select date::text, start_time::text, end_time::text, room, note from sessions where id = $1`, [S1]))
      .toEqual([{ date: "2027-01-09", start_time: "13:00:00", end_time: "16:00:00", room: "P.301", note: "Dạy bù cho buổi nghỉ 05/01" }]);
    const m = await as<Record<string, unknown>>(T1, `select orig_date::text, new_date::text, reason, source, new_room from my_session_moves('2027-01-01', '2027-01-31') where id = $1`, [id]);
    expect(m).toEqual([{ orig_date: "2027-01-05", new_date: "2027-01-09", reason: "Đi công tác", source: "tay", new_room: "P.301" }]);
    expect(await as(T1, `select lecturer_agenda('2027-01-05', '2027-01-05') x`)).toHaveLength(0);
    expect(await as(T1, `select session_no from lecturer_agenda('2027-01-09', '2027-01-09')`)).toEqual([{ session_no: 1 }]);
    // huỷ báo nghỉ: buổi về ngày, phòng, giờ gốc
    await as(T1, `select session_move_undo($1)`, [id]);
    expect(await as(T1, `select date::text, start_time, room, note from sessions where id = $1`, [S1]))
      .toEqual([{ date: "2027-01-05", start_time: null, room: "P.502", note: null }]);
    expect(await as(T1, `select count(*)::int n from session_moves where session_id = $1`, [S1])).toEqual([{ n: 0 }]);
  });

  it("đổi phòng rồi nghỉ: giữ trạng thái gốc lần đầu; chặn người khác, trường lạ", async () => {
    await as(T1, `select session_move_apply($1, 'doi_phong', '{"room":"P.999"}')`, [S1]);
    await as(T1, `select session_move_apply($1, 'nghi', '{"date":null}')`, [S1]);
    expect(await as(T1, `select kind, orig_room from session_moves where session_id = $1`, [S1])).toEqual([{ kind: "nghi", orig_room: "P.502" }]);
    await expect(as(T2, `select session_move_apply($1, 'nghi', '{"date":null}')`, [S1])).rejects.toThrow(/quyền/);
    await expect(as(T1, `select session_move_apply($1, 'doi_phong', '{"counted":false}')`, [S1])).rejects.toThrow(/Không sửa được/);
    await expect(as(T1, `select session_move_apply($1, 'doi_gio', '{"date":null}')`, [S1])).rejects.toThrow(/buổi nghỉ/);
    expect(await as(T2, `select * from session_moves`)).toHaveLength(0);
    expect(await as(T2, `select * from my_session_moves(null, null)`)).toHaveLength(0);
    await expect(as(null, `select * from my_session_moves(null, null)`)).rejects.toThrow(/permission denied/);
    const id = (await as<{ id: string }>(T1, `select id from session_moves where session_id = $1`, [S1]))[0].id;
    await expect(as(T2, `select session_move_undo($1)`, [id])).rejects.toThrow(/Không tìm thấy|quyền/);
    await as(T1, `select session_move_undo($1)`, [id]);
    expect(await as(T1, `select date::text, room from sessions where id = $1`, [S1])).toEqual([{ date: "2027-01-05", room: "P.502" }]);
  });
});

describe("0044: nộp bổ sung", () => {
  let C = "";
  let SEM = "";
  beforeAll(async () => {
    await db.exec(sql("0044_nop_bo_sung.sql"));
    SEM = (await as<{ id: string }>(T1, `select ensure_semester('2026-2027 HK44') id`))[0].id;
    C = (await as<{ id: string }>(T1, `select create_class($1, 'BS440', 'Nộp bổ sung', 'BS4401', null, null, 5::smallint) id`, [SEM]))[0].id;
    await as(T1, `select * from import_roster($1, $2)`, [C, JSON.stringify([{ mssv: "BS44001", ho_ten: "Lê Nộp Bổ" }, { mssv: "BS44002", ho_ten: "Trần Cùng Nhóm" }])]);
    for (const [m, name] of [["BS44001", "Lê Nộp Bổ"], ["BS44002", "Trần Cùng Nhóm"]]) await as(null, `select activate_student($1, $2, 'matkhau1')`, [m, name]);
  });

  it("0044 nộp bổ sung: giữ file cũ, thêm file mới cho cả nhóm, không đổi giờ nộp; kiểm đường dẫn, trùng, khoá hạn", async () => {
    const SV = (await db.query<{ id: string }>(`select id from profiles where student_code = 'BS44001'`)).rows[0].id;
    const G = (await as<{ id: string }>(T1, `insert into class_groups (class_id, kind, name) values ($1, 'TT', 'Nhóm BS') returning id`, [C]))[0].id;
    await as(T1, `update enrollments e set tt_group_id = $2 from students st where st.id = e.student_id and e.class_id = $1`, [C, G]);
    const A = (await as<{ id: string }>(T1, `insert into assignments (class_id, no, title, kind, mode, max_files, published, due_at) values ($1, 13, 'Website nhóm', 'group_mid', 'file', 2, true, now() + interval '1 day') returning id`, [C]))[0].id;
    const p = (name: string) => `${SEM}/${C}/${A}/BS44001_${name}`;
    await expect(as(SV, `select * from append_submission($1, $2::jsonb)`, [A, JSON.stringify([{ path: p("a.pdf"), name: "a.pdf", size: 10 }])])).rejects.toThrow(/chưa nộp/);
    await as(SV, `select * from submit_assignment($1, $2::jsonb, null)`, [A, JSON.stringify([{ path: p("a.pdf"), name: "a.pdf", size: 10 }])]);
    const before = await as<{ t: string }>(T1, `select submitted_at::text t from submissions where assignment_id = $1 limit 1`, [A]);
    const r = await as<{ files_total: number }>(SV, `select * from append_submission($1, $2::jsonb)`, [A, JSON.stringify([{ path: p("bsx1_b.pdf"), name: "b.pdf", size: 10 }])]);
    expect(r[0].files_total).toBe(2);
    const rows = await as<{ code: string; n: number; t: string; c: number; added: string | null }>(T1, `
      select st.student_code code, jsonb_array_length(s.files) n, s.submitted_at::text t, s.submit_count c, s.files->1->>'added_at' added
      from submissions s join enrollments e on e.id = s.enrollment_id join students st on st.id = e.student_id
      where s.assignment_id = $1 order by 1`, [A]);
    expect(rows.map((x) => [x.code, x.n, x.c])).toEqual([["BS44001", 2, 1], ["BS44002", 2, 1]]); // cả nhóm, không tăng số lần nộp
    expect(rows.every((x) => x.t === before[0].t && x.added)).toBe(true); // giờ nộp giữ nguyên, file mới có added_at
    await expect(as(SV, `select * from append_submission($1, $2::jsonb)`, [A, JSON.stringify([{ path: p("bsx1_b.pdf"), name: "b.pdf", size: 10 }])])).rejects.toThrow(/đã có/);
    await expect(as(SV, `select * from append_submission($1, $2::jsonb)`, [A, JSON.stringify([{ path: `${SEM}/${C}/${A}/BS44002_c.pdf`, name: "c.pdf", size: 10 }])])).rejects.toThrow(/không hợp lệ/);
    await expect(as(SV, `select * from append_submission($1, $2::jsonb)`, [A, JSON.stringify(["x", "y", "z"].map((n) => ({ path: p(n + ".pdf"), name: n, size: 1 })))])).rejects.toThrow(/tối đa 2/);
    await as(T1, `update assignments set due_at = now() - interval '1 hour', allow_late = false where id = $1`, [A]);
    await expect(as(SV, `select * from append_submission($1, $2::jsonb)`, [A, JSON.stringify([{ path: p("d.pdf"), name: "d.pdf", size: 10 }])])).rejects.toThrow(/quá hạn/);
    // nộp lại (thay bài) vẫn xoá danh sách cũ như trước
    await as(T1, `update assignments set allow_late = true where id = $1`, [A]);
    await as(SV, `select * from submit_assignment($1, $2::jsonb, null)`, [A, JSON.stringify([{ path: p("e.pdf"), name: "e.pdf", size: 10 }])]);
    expect((await as<{ n: number }>(T1, `select jsonb_array_length(files) n from submissions where assignment_id = $1 limit 1`, [A]))[0].n).toBe(1);
  });

});

describe("0045: thư viện học phần", () => {
  let SEM = "";
  let C1 = "";
  let C2 = "";
  let CO = "";
  let SLIDE = "";
  let BT = "";
  let HIDDEN = "";
  const key = (name: string) => `hp/${CO}/abc123_${name}`;
  beforeAll(async () => {
    await db.exec(sql("0038_dinh_kem_bai_tap.sql"));
    await db.exec(sql("0045_thu_vien_hoc_phan.sql"));
    await db.exec(sql("0045_thu_vien_hoc_phan.sql")); // chạy lại vẫn an toàn
    SEM = (await as<{ id: string }>(T1, `select ensure_semester('2026-2027 HK45') id`))[0].id;
    C1 = (await as<{ id: string }>(T1, `select create_class($1, 'TV450', 'Thư viện học phần', 'TV4501', null, null, 5::smallint) id`, [SEM]))[0].id;
    C2 = (await as<{ id: string }>(T1, `select create_class($1, 'TV450', 'Thư viện học phần', 'TV4502', null, null, 5::smallint) id`, [SEM]))[0].id;
    CO = (await as<{ id: string }>(T1, `select course_id id from classes where id = $1`, [C1]))[0].id;
    await as(T1, `select * from import_roster($1, $2)`, [C1, JSON.stringify([{ mssv: "TV45001", ho_ten: "Lê Học Liệu" }])]);
    await as(null, `select activate_student('TV45001', 'Lê Học Liệu', 'matkhau1')`);
    const f = (n: string) => JSON.stringify([{ path: key(n), name: n, size: 10, store: "r2" }]);
    SLIDE = (await as<{ id: string }>(T1, `insert into course_materials (course_id, kind, session_no, title, files) values ($1, 'slide', 1, 'Buổi 01', $2::jsonb) returning id`, [CO, f("b1.pptx")]))[0].id;
    HIDDEN = (await as<{ id: string }>(T1, `insert into course_materials (course_id, kind, session_no, title, files, visible) values ($1, 'slide', 2, 'Buổi 02', $2::jsonb, false) returning id`, [CO, f("b2.pptx")]))[0].id;
    BT = (await as<{ id: string }>(T1, `insert into course_materials (course_id, kind, session_no, title, description, files, template) values ($1, 'bai_tap', 1, 'Bài về nhà buổi 1', 'Vẽ sơ đồ kênh', $2::jsonb, '{"kind":"group_mid","is_graded":true}') returning id`, [CO, f("de.docx")]))[0].id;
  });
  const sv = async () => (await db.query<{ id: string }>(`select id from profiles where student_code = 'TV45001'`)).rows[0].id;

  it("lớp mới cùng mã môn dùng chung thư viện; chỉ giảng viên chủ môn đọc / ghi", async () => {
    expect(await as(T1, `select course_id = $2 same from classes where id = $1`, [C2, CO])).toEqual([{ same: true }]);
    expect(await as(T1, `select count(*)::int n from course_materials where course_id = $1`, [CO])).toEqual([{ n: 3 }]);
    expect(await as(T2, `select * from course_materials`)).toHaveLength(0);
    expect(await as(await sv(), `select * from course_materials`)).toHaveLength(0);
    await expect(as(T2, `insert into course_materials (course_id, title) values ($1, 'x')`, [CO])).rejects.toThrow(/row-level security/);
    await expect(as(T1, `update course_materials set course_id = gen_random_uuid() where id = $1`, [SLIDE])).rejects.toThrow();
  });

  it("Cổng sinh viên: chỉ slide đang hiện, không thấy bài mẫu; quyền file", async () => {
    const s = await sv();
    expect((await as<{ title: string }>(s, `select title from my_course_materials($1)`, [C1])).map((r) => r.title)).toEqual(["Buổi 01"]);
    expect(await as(s, `select * from my_course_materials($1)`, [C2])).toHaveLength(0); // không học lớp 2
    expect(await as(T2, `select * from my_course_materials($1)`, [C1])).toHaveLength(0);
    expect(await as(s, `select r2_check('read', $1) n`, [key("b1.pptx")])).toEqual([{ n: 0 }]);
    await expect(as(s, `select r2_check('read', $1)`, [key("b2.pptx")])).rejects.toThrow(/quyền/); // slide đang ẩn
    await expect(as(s, `select r2_check('read', $1)`, [key("de.docx")])).rejects.toThrow(/quyền/); // bài mẫu chưa giao
    await expect(as(s, `select r2_check('write', $1, 10)`, [key("x.pptx")])).rejects.toThrow(/quyền/);
    await expect(as(T2, `select r2_check('read', $1)`, [key("b1.pptx")])).rejects.toThrow(/quyền/);
    expect(await as(T1, `select r2_check('write', $1, 90000000) n`, [key("to.pptx")])).toEqual([{ n: 104857600 }]);
    await expect(as(T1, `select r2_check('write', $1, 200000000)`, [key("qua.pptx")])).rejects.toThrow(/100 MB/);
    expect(await as(s, `select course_file_can_read($1) ok`, [key("b1.pptx")])).toEqual([{ ok: true }]);
  });

  it("giao bài mẫu cho lớp: bài ở cuối danh sách, dùng chung file thư viện, sinh viên mở được khi công bố; không giao trùng", async () => {
    await as(T1, `insert into assignments (class_id, no, title) values ($1, 1, 'Bài có sẵn')`, [C1]);
    const due = "2027-01-08T00:30:00Z";
    const id = (await as<{ id: string }>(T1, `select course_material_assign($1, $2, $3, false) id`, [BT, C1, due]))[0].id;
    expect(await as(T1, `select no, title, kind::text, mode, is_graded, published, due_at = $2::timestamptz due_ok, material_id = $3 mat, jsonb_array_length(attachments) n from assignments where id = $1`, [id, due, BT]))
      .toEqual([{ no: 2, title: "Bài về nhà buổi 1", kind: "group_mid", mode: "file", is_graded: true, published: false, due_ok: true, mat: true, n: 1 }]);
    const s = await sv();
    await expect(as(s, `select r2_check('read', $1)`, [key("de.docx")])).rejects.toThrow(/quyền/); // chưa công bố
    await as(T1, `update assignments set published = true where id = $1`, [id]);
    expect(await as(s, `select r2_check('read', $1) n`, [key("de.docx")])).toEqual([{ n: 0 }]);
    await expect(as(T1, `select course_material_assign($1, $2)`, [BT, C1])).rejects.toThrow(/đã có/);
    await expect(as(T1, `select course_material_assign($1, $2)`, [SLIDE, C2])).rejects.toThrow(/bài tập mẫu/);
    await expect(as(T2, `select course_material_assign($1, $2)`, [BT, C2])).rejects.toThrow(/quyền/);
    // lớp khác môn
    const CX = (await as<{ id: string }>(T1, `select create_class($1, 'TV451', 'Môn khác', 'TV4511', null, null, 5::smallint) id`, [SEM]))[0].id;
    await expect(as(T1, `select course_material_assign($1, $2)`, [BT, CX])).rejects.toThrow(/không thuộc môn/);
    // xoá bài mẫu: bài của lớp vẫn còn
    await as(T1, `delete from course_materials where id = $1`, [BT]);
    expect(await as(T1, `select material_id from assignments where id = $1`, [id])).toEqual([{ material_id: null }]);
    expect(await as(T1, `select app_schema_version() v`)).toEqual([{ v: 45 }]);
    void HIDDEN;
  });
});

describe("0046: thư mục môn, lớp tích chọn thư mục", () => {
  let C1 = "";
  let F = "";
  let BT = "";
  const key = (name: string) => `hp/${F}/xyz789_${name}`;
  const sv = async () => (await db.query<{ id: string }>(`select id from profiles where student_code = 'TV45001'`)).rows[0].id;
  beforeAll(async () => {
    await db.exec(sql("0046_thu_muc_mon.sql"));
    await db.exec(sql("0046_thu_muc_mon.sql")); // chạy lại vẫn an toàn, không tạo thêm thư mục
    C1 = (await as<{ id: string }>(T1, `select k.id from classes k where k.section_code = 'TV4501'`))[0].id;
  });

  it("học liệu theo môn (0045) chuyển sang thư mục mới cùng mã môn; không gắn vào lớp nào", async () => {
    const f = await as<{ id: string; code: string; name: string; session_count: number; n: number }>(T1,
      `select f.id, f.code, f.name, f.session_count, (select count(*)::int from course_materials m where m.folder_id = f.id) n from library_folders f where f.code = 'TV450'`);
    expect(f).toHaveLength(1);
    expect(f[0]).toMatchObject({ name: "Thư viện học phần", session_count: 5, n: 2 });
    F = f[0].id;
    expect(await as(T1, `select count(*)::int n from classes where library_id is not null`)).toEqual([{ n: 0 }]);
    expect(await as(T2, `select * from library_folders`)).toHaveLength(0);
    expect(await as(await sv(), `select * from my_course_materials($1)`, [C1])).toHaveLength(0); // lớp chưa chọn thư mục
  });

  it("lớp tích chọn thư mục: sinh viên lớp đó thấy slide; giao bài mẫu chỉ khi đã chọn", async () => {
    await as(T1, `insert into course_materials (folder_id, kind, session_no, title, files) values ($1, 'slide', 3, 'Buổi 03', $2::jsonb)`,
      [F, JSON.stringify([{ path: key("b3.pptx"), name: "b3.pptx", size: 10, store: "r2" }])]);
    BT = (await as<{ id: string }>(T1, `insert into course_materials (folder_id, kind, session_no, title, files, template) values ($1, 'bai_tap', 3, 'Bài buổi 3', $2::jsonb, '{"due_session":4}') returning id`,
      [F, JSON.stringify([{ path: key("de3.docx"), name: "de3.docx", size: 10, store: "r2" }])]))[0].id;
    const s = await sv();
    await expect(as(s, `select r2_check('read', $1)`, [key("b3.pptx")])).rejects.toThrow(/quyền/);
    await expect(as(T1, `select course_material_assign($1, $2)`, [BT, C1])).rejects.toThrow(/chưa chọn/);
    await as(T1, `update classes set library_id = $2 where id = $1`, [C1, F]);
    expect((await as<{ title: string }>(s, `select title from my_course_materials($1)`, [C1])).map((r) => r.title)).toEqual(["Buổi 01", "Buổi 03"]);
    expect(await as(s, `select r2_check('read', $1) n`, [key("b3.pptx")])).toEqual([{ n: 0 }]);
    await expect(as(s, `select r2_check('read', $1)`, [key("de3.docx")])).rejects.toThrow(/quyền/);
    const id = (await as<{ id: string }>(T1, `select course_material_assign($1, $2, null, true) id`, [BT, C1]))[0].id;
    expect(await as(s, `select r2_check('read', $1) n`, [key("de3.docx")])).toEqual([{ n: 0 }]);
    expect(await as(T1, `select material_id = $2 ok from assignments where id = $1`, [id, BT])).toEqual([{ ok: true }]);
    expect(await as(T1, `select r2_check('write', $1, 10) n`, [key("moi.pdf")])).toEqual([{ n: 104857600 }]);
    await expect(as(T2, `select r2_check('write', $1, 10)`, [key("moi.pdf")])).rejects.toThrow(/quyền/);
  });

  it("chỉ chọn được thư mục của chính mình; bỏ chọn thì sinh viên hết thấy", async () => {
    const sem = (await as<{ id: string }>(T2, `select ensure_semester('2026-2027 HK46') id`))[0].id;
    const C9 = (await as<{ id: string }>(T2, `select create_class($1, 'TV460', 'Lớp người khác', 'TV4601', null, null, 5::smallint) id`, [sem]))[0].id;
    await expect(as(T2, `update classes set library_id = $2 where id = $1`, [C9, F])).rejects.toThrow(/chính giảng viên/);
    await expect(as(T2, `insert into course_materials (folder_id, title) values ($1, 'x')`, [F])).rejects.toThrow(/row-level security/);
    await as(T1, `update classes set library_id = null where id = $1`, [C1]);
    expect(await as(await sv(), `select * from my_course_materials($1)`, [C1])).toHaveLength(0);
    // xoá thư mục: học liệu xoá theo, bài đã giao của lớp vẫn còn
    await as(T1, `delete from library_folders where id = $1`, [F]);
    expect(await as(T1, `select count(*)::int n from assignments where class_id = $1 and title = 'Bài buổi 3'`, [C1])).toEqual([{ n: 1 }]);
    expect(await as(T1, `select app_schema_version() v`)).toEqual([{ v: 46 }]);
  });
});

describe("0047: chấm theo rubric", () => {
  let C = "";
  let A = "";
  beforeAll(async () => {
    await db.exec(sql("0047_rubric.sql"));
    const SEM = (await as<{ id: string }>(T1, `select ensure_semester('2026-2027 HK47') id`))[0].id;
    C = (await as<{ id: string }>(T1, `select create_class($1, 'RB470', 'Chấm rubric', 'RB4701', null, null, 5::smallint) id`, [SEM]))[0].id;
    await as(T1, `select * from import_roster($1, $2)`, [C, JSON.stringify([{ mssv: "RB47001", ho_ten: "Phạm Rubric" }])]);
    await as(null, `select activate_student($1, $2, 'matkhau1')`, ["RB47001", "Phạm Rubric"]);
    A = (await as<{ id: string }>(T1, `insert into assignments (class_id, no, title, mode, published) values ($1, 1, 'Tiểu luận', 'file', true) returning id`, [C]))[0].id;
  });

  it("lưu rubric hợp lệ, chặn rubric rỗng; điểm tiêu chí theo quyền submissions; phiên bản 47", async () => {
    const rubric = { criteria: [{ id: "c1", name: "Nội dung", max: 6 }, { id: "c2", name: "Hình thức", max: 4 }], levels: [{ label: "Tốt", pct: 100 }], show: true };
    await as(T1, `update assignments set rubric = $2::jsonb where id = $1`, [A, JSON.stringify(rubric)]);
    await expect(as(T1, `update assignments set rubric = '{"criteria": []}'::jsonb where id = $1`, [A])).rejects.toThrow(/assignments_rubric_valid/);
    await expect(as(T1, `update assignments set rubric = '[1]'::jsonb where id = $1`, [A])).rejects.toThrow(/assignments_rubric_valid/);
    const E = (await as<{ id: string }>(T1, `select e.id from enrollments e where e.class_id = $1`, [C]))[0].id;
    await as(T1, `insert into submissions (assignment_id, enrollment_id, score, rubric_marks) values ($1, $2, 8.5, '{"c1": 5, "c2": 3.5}')`, [A, E]);
    await expect(as(T1, `update submissions set rubric_marks = '[1]'::jsonb where assignment_id = $1`, [A])).rejects.toThrow(/submissions_rubric_marks_valid/);
    const SV = (await db.query<{ id: string }>(`select id from profiles where student_code = 'RB47001'`)).rows[0].id;
    expect(await as(SV, `select rubric_marks->>'c1' c1 from submissions where assignment_id = $1`, [A])).toEqual([{ c1: "5" }]);
    expect(await as(SV, `select rubric->'criteria'->0->>'name' n from assignments where id = $1`, [A])).toEqual([{ n: "Nội dung" }]);
    await expect(as(SV, `update submissions set rubric_marks = '{"c1": 6}' where assignment_id = $1 returning 1`, [A])).resolves.toHaveLength(0);
    expect(await as(T2, `select * from submissions where assignment_id = $1`, [A])).toHaveLength(0);
    expect(await as(T1, `select score from v_submissions where assignment_id = $1`, [A])).toEqual([{ score: "8.50" }]);
    expect(await as(T1, `select app_schema_version() v`)).toEqual([{ v: 47 }]);
  });
});

describe("0048: việc lặp lại", () => {
  beforeAll(async () => {
    await db.exec(sql("0048_viec_lap_lai.sql"));
  });

  it("tick xong việc lặp → tự tạo kỳ sau, không trùng khi tick lại, dừng sau ngày kết thúc", async () => {
    const due = "2026-12-28T08:00:00+07:00"; // thứ Hai
    const id = (await as<{ id: string }>(T1, `insert into my_items (kind, title, starts_at, priority, notes, repeat) values ('task', 'Họp giao ban', $1, 'high', 'ghi chú', '{"freq":"week","every":1}') returning id`, [due]))[0].id;
    await expect(as(T1, `update my_items set repeat = '{"freq":"year"}' where id = $1`, [id])).rejects.toThrow(/my_items_repeat_valid/);
    // tick trước hạn: kỳ sau = +1 tuần
    await as(T1, `update my_items set status = 'done', done_at = '2026-12-27T10:00:00+07:00' where id = $1`, [id]);
    const next = await as<{ t: string; p: string; n: string; r: { freq: string } }>(T1,
      `select to_char(starts_at at time zone 'Asia/Ho_Chi_Minh', 'YYYY-MM-DD HH24:MI') t, priority p, notes n, repeat r from my_items where title = 'Họp giao ban' and done_at is null`);
    expect(next).toEqual([{ t: "2027-01-04 08:00", p: "high", n: "ghi chú", r: { freq: "week", every: 1 } }]);
    // bỏ tick rồi tick lại: không tạo thêm
    await as(T1, `update my_items set status = 'todo' where id = $1`, [id]);
    await as(T1, `update my_items set status = 'done' where id = $1`, [id]);
    expect(await as(T1, `select count(*)::int n from my_items where title = 'Họp giao ban'`)).toEqual([{ n: 2 }]);
    // ngày làm việc: thứ Sáu → thứ Hai; tick trễ nhiều ngày → nhảy tới sau lúc tick
    expect(await as(T1, `select to_char(my_items_next_due('2026-12-25T09:00:00+07:00', '{"freq":"weekday"}', '2026-12-25T09:00:00+07:00') at time zone 'Asia/Ho_Chi_Minh', 'YYYY-MM-DD HH24:MI') t`)).toEqual([{ t: "2026-12-28 09:00" }]);
    expect(await as(T1, `select to_char(my_items_next_due('2026-12-01T09:00:00+07:00', '{"freq":"day","every":2}', '2026-12-10T12:00:00+07:00') at time zone 'Asia/Ho_Chi_Minh', 'YYYY-MM-DD') t`)).toEqual([{ t: "2026-12-11" }]);
    expect(await as(T1, `select to_char(my_items_next_due('2026-01-31T09:00:00+07:00', '{"freq":"month"}', '2026-01-31T09:00:00+07:00') at time zone 'Asia/Ho_Chi_Minh', 'YYYY-MM-DD') t`)).toEqual([{ t: "2026-02-28" }]);
    // hết hạn lặp: không tạo
    const id2 = (await as<{ id: string }>(T1, `insert into my_items (kind, title, starts_at, repeat) values ('task', 'Nộp báo cáo', '2026-12-25T17:00:00+07:00', '{"freq":"month","until":"2027-01-10"}') returning id`))[0].id;
    await as(T1, `update my_items set status = 'done', done_at = '2026-12-25T16:00:00+07:00' where id = $1`, [id2]);
    expect(await as(T1, `select count(*)::int n from my_items where title = 'Nộp báo cáo'`)).toEqual([{ n: 1 }]);
    // không lặp → không tạo; giảng viên khác không thấy
    expect(await as(T2, `select * from my_items where title = 'Họp giao ban'`)).toHaveLength(0);
    expect(await as(T1, `select app_schema_version() v`)).toEqual([{ v: 48 }]);
  });
});

describe("0049: chỉ tiêu danh mục việc", () => {
  beforeAll(async () => {
    await db.exec(sql("0049_chi_tieu.sql"));
  });

  it("đặt chỉ tiêu + hạn cho danh mục của mình, chặn số sai, người khác không thấy", async () => {
    const id = (await as<{ id: string }>(T1, `insert into my_item_types (name, color, target, target_due) values ('Hội thảo NCS', 'violet', 8, '2028-06-30') returning id`))[0].id;
    expect(await as(T1, `select target, target_due::text d from my_item_types where id = $1`, [id])).toEqual([{ target: 8, d: "2028-06-30" }]);
    await expect(as(T1, `update my_item_types set target = 0 where id = $1`, [id])).rejects.toThrow(/my_item_types_target_valid/);
    await as(T1, `insert into my_items (kind, title, starts_at, type_id, status) values ('task', 'Hội thảo UFM', now(), $1, 'done')`, [id]);
    expect(await as(T1, `select count(*)::int n from my_items where type_id = $1 and done_at is not null`, [id])).toEqual([{ n: 1 }]);
    expect(await as(T2, `select * from my_item_types where id = $1`, [id])).toHaveLength(0);
    expect(await as(T1, `select app_schema_version() v`)).toEqual([{ v: 49 }]);
  });
});

describe("0050: hoạt động chấm mức tham gia", () => {
  let C = "";
  let A = "";
  beforeAll(async () => {
    await db.exec(sql("0050_muc_tham_gia.sql"));
    const SEM = (await as<{ id: string }>(T1, `select ensure_semester('2026-2027 HK50') id`))[0].id;
    C = (await as<{ id: string }>(T1, `select create_class($1, 'MT500', 'Mức tham gia', 'MT5001', null, null, 5::smallint) id`, [SEM]))[0].id;
    await as(T1, `select * from import_roster($1, $2)`, [C, JSON.stringify([{ mssv: "MT50001", ho_ten: "Lê Tham Gia" }])]);
    await as(null, `select activate_student($1, $2, 'matkhau1')`, ["MT50001", "Lê Tham Gia"]);
    A = (await as<{ id: string }>(T1, `insert into assignments (class_id, no, title, description, mode, is_graded, participation, published)
      values ($1, 1, 'Hoạt động 1 – Brainstorm', 'Chia nhóm thảo luận', 'offline', false, true, true) returning id`, [C]))[0].id;
  });

  it("giảng viên chấm mức 1..3, chặn mức sai; sinh viên chỉ đọc mức của mình; không vào điểm; phiên bản 50", async () => {
    const E = (await as<{ id: string }>(T1, `select e.id from enrollments e where e.class_id = $1`, [C]))[0].id;
    await as(T1, `insert into submissions (assignment_id, enrollment_id, level) values ($1, $2, 2)
      on conflict (assignment_id, enrollment_id) do update set level = excluded.level`, [A, E]);
    await as(T1, `insert into submissions (assignment_id, enrollment_id, level) values ($1, $2, 3)
      on conflict (assignment_id, enrollment_id) do update set level = excluded.level`, [A, E]);
    await expect(as(T1, `update submissions set level = 4 where assignment_id = $1`, [A])).rejects.toThrow(/submissions_level_valid/);
    expect(await as(T1, `select level, submitted, score from submissions where assignment_id = $1`, [A])).toEqual([{ level: 3, submitted: false, score: null }]);
    const SV = (await db.query<{ id: string }>(`select id from profiles where student_code = 'MT50001'`)).rows[0].id;
    expect(await as(SV, `select level from submissions where assignment_id = $1`, [A])).toEqual([{ level: 3 }]);
    expect(await as(SV, `select participation from assignments where id = $1`, [A])).toEqual([{ participation: true }]);
    await expect(as(SV, `update submissions set level = 1 where assignment_id = $1 returning 1`, [A])).resolves.toHaveLength(0);
    expect(await as(T2, `select * from submissions where assignment_id = $1`, [A])).toHaveLength(0);
    // bài không tính điểm: BT của bạn này vẫn trống
    expect(await as(T1, `select bt from v_grades where enrollment_id = $1`, [E])).toEqual([{ bt: null }]);
    expect(await as(T1, `select app_schema_version() v`)).toEqual([{ v: 50 }]);
  });
});

describe("0051: tối đa mỗi nhóm tự khớp sĩ số", () => {
  let C = "";
  const G: string[] = [];
  const uid = async (mssv: string) => (await db.query<{ id: string }>(`select id from profiles where student_code = $1`, [mssv])).rows[0].id;
  // 7 bạn chia 3 nhóm → 1 nhóm 3 bạn, 2 nhóm 2 bạn
  const roster = Array.from({ length: 7 }, (_, i) => ({ mssv: `FT5100${i + 1}`, ho_ten: `Bạn Số ${i + 1}` }));
  beforeAll(async () => {
    await db.exec(sql("0051_nhom_tu_khop_si_so.sql"));
    const sem = (await as<{ id: string }>(T1, `select ensure_semester('2026-2027 HK51') id`))[0].id;
    C = (await as<{ id: string }>(T1, `select create_class($1, 'FT510', 'Tự khớp nhóm', 'FT5101', null, null, 5::smallint) id`, [sem]))[0].id;
    await as(T1, `select * from import_roster($1, $2)`, [C, JSON.stringify(roster)]);
    for (const r of roster) await as(null, `select activate_student($1, $2, 'matkhau1')`, [r.mssv, r.ho_ten]);
    await as(T1, `insert into class_groups (class_id, kind, name) values ($1, 'TT', 'Nhóm 1'), ($1, 'TT', 'Nhóm 2'), ($1, 'TT', 'Nhóm 3')`, [C]);
    G.push(...(await as<{ id: string }>(T1, `select id from class_groups where class_id = $1 order by name`, [C])).map((r) => r.id));
    await as(T1, `update classes set portal = portal || '{"open":true,"self_register":true,"pick_kind":"TT","pick_fit":true,"pick_max":3}' where id = $1`, [C]);
  });

  it("đủ suất nhóm lớn thì nhóm khác dừng ở số nhỏ; sinh viên xem được cách chia; phiên bản 51", async () => {
    const pick = async (i: number, g: number) => as(await uid(roster[i].mssv), `select pick_my_group($1, $2) n`, [C, G[g]]);
    expect(await as(await uid(roster[0].mssv), `select * from group_pick_fit($1)`, [C])).toEqual([{ n: 7, k: 3, big: 3, small: 2, n_big: 1 }]);
    expect(await as(T2, `select * from group_pick_fit($1)`, [C])).toHaveLength(0);
    await pick(0, 0); await pick(1, 0); await pick(2, 0); // Nhóm 1 lên 3 bạn (dùng suất nhóm lớn duy nhất)
    await expect(pick(3, 0)).rejects.toThrow(/đủ 3 bạn/);
    await pick(3, 1); await pick(4, 1);
    await expect(pick(5, 1)).rejects.toThrow(/đủ 2 bạn \(lớp 7 bạn chia 3 nhóm\)/);
    await pick(5, 2); await pick(6, 2);
    expect(await as(T1, `select count(*)::int n from enrollments where class_id = $1 and tt_group_id is not null`, [C])).toEqual([{ n: 7 }]);
    // tắt tự khớp: về pick_max chung như cũ
    await as(T1, `update classes set portal = portal || '{"pick_fit":false}' where id = $1`, [C]);
    await as(await uid(roster[6].mssv), `select pick_my_group($1, $2)`, [C, G[1]]);
    expect(await as(T1, `select app_schema_version() v`)).toEqual([{ v: 51 }]);
  });
});

describe("0053: sinh viên không xem học liệu môn", () => {
  let C = "";
  let F = "";
  let SV = "";
  const key = (name: string) => `hp/${F}/k52abc_${name}`;
  beforeAll(async () => {
    const sem = (await as<{ id: string }>(T1, `select ensure_semester('2026-2027 HK52') id`))[0].id;
    C = (await as<{ id: string }>(T1, `select create_class($1, 'HL520', 'Học liệu khoá', 'HL5201', null, null, 5::smallint) id`, [sem]))[0].id;
    await as(T1, `select * from import_roster($1, $2)`, [C, JSON.stringify([{ mssv: "HL52001", ho_ten: "Ngô Học Liệu" }])]);
    await as(null, `select activate_student($1, $2, 'matkhau1')`, ["HL52001", "Ngô Học Liệu"]);
    SV = (await db.query<{ id: string }>(`select id from profiles where student_code = 'HL52001'`)).rows[0].id;
    F = (await as<{ id: string }>(T1, `insert into library_folders (code, name, session_count) values ('HL520', 'Thư mục 52', 5) returning id`))[0].id;
    await as(T1, `update classes set library_id = $2 where id = $1`, [C, F]);
    await as(T1, `insert into course_materials (folder_id, kind, session_no, title, files) values ($1, 'slide', 1, 'Slide buổi 1', $2::jsonb)`,
      [F, JSON.stringify([{ path: key("b1.pptx"), name: "b1.pptx", size: 10, store: "r2" }])]);
    await as(T1, `insert into assignments (class_id, no, title, published, attachments) values ($1, 1, 'Bài 1', true, $2::jsonb)`,
      [C, JSON.stringify([{ path: key("de1.docx"), name: "de1.docx", size: 10, store: "r2" }])]);
  });

  it("trước 0053 sinh viên thấy slide; sau 0053 chỉ còn đọc file đề của bài đã công bố; giảng viên vẫn thấy; phiên bản 53", async () => {
    expect(await as(SV, `select title from my_course_materials($1)`, [C])).toEqual([{ title: "Slide buổi 1" }]);
    await db.exec(sql("0053_sv_khong_xem_hoc_lieu.sql"));
    await db.exec(sql("0053_sv_khong_xem_hoc_lieu.sql")); // chạy lại vẫn an toàn
    expect(await as(SV, `select * from my_course_materials($1)`, [C])).toHaveLength(0);
    await expect(as(SV, `select r2_check('read', $1)`, [key("b1.pptx")])).rejects.toThrow(/quyền/);
    expect(await as(SV, `select r2_check('read', $1) n`, [key("de1.docx")])).toEqual([{ n: 0 }]);
    expect(await as(T1, `select title from my_course_materials($1)`, [C])).toEqual([{ title: "Slide buổi 1" }]);
    expect(await as(T1, `select r2_check('read', $1) n`, [key("b1.pptx")])).toEqual([{ n: 0 }]);
    expect(await as(T1, `select app_schema_version() v`)).toEqual([{ v: 53 }]);
  });
});

describe("0054: các nhóm nhận xét và chấm điểm nhóm thuyết trình", () => {
  let C = "";
  const G: string[] = [];
  const uid = async (mssv: string) => (await db.query<{ id: string }>(`select id from profiles where student_code = $1`, [mssv])).rows[0].id;
  const roster = Array.from({ length: 4 }, (_, i) => ({ mssv: `CC5400${i + 1}`, ho_ten: `Bạn Chấm ${i + 1}` }));
  beforeAll(async () => {
    await db.exec(sql("0054_nhom_cham_cheo.sql"));
    await db.exec(sql("0054_nhom_cham_cheo.sql")); // chạy lại vẫn an toàn
    const sem = (await as<{ id: string }>(T1, `select ensure_semester('2026-2027 HK54') id`))[0].id;
    C = (await as<{ id: string }>(T1, `select create_class($1, 'CC540', 'Chấm chéo', 'CC5401', null, null, 5::smallint) id`, [sem]))[0].id;
    await as(T1, `select * from import_roster($1, $2)`, [C, JSON.stringify(roster)]);
    for (const r of roster) await as(null, `select activate_student($1, $2, 'matkhau1')`, [r.mssv, r.ho_ten]);
    await as(T1, `insert into class_groups (class_id, kind, name, topic) values ($1, 'TT', 'Nhóm 1', 'Vinamilk'), ($1, 'TT', 'Nhóm 2', 'Biti''s'), ($1, 'TT', 'Nhóm 3', null)`, [C]);
    G.push(...(await as<{ id: string }>(T1, `select id from class_groups where class_id = $1 order by name`, [C])).map((r) => r.id));
    // bạn 1 → Nhóm 1, bạn 2, 3 → Nhóm 2, bạn 4 chưa có nhóm
    await as(T1, `update enrollments e set tt_group_id = case s.student_code when 'CC54001' then $2::uuid when 'CC54004' then null else $3::uuid end
      from students s where s.id = e.student_id and e.class_id = $1`, [C, G[0], G[1]]);
    await as(T1, `update classes set portal = portal || '{"open":true}' where id = $1`, [C]);
  });

  it("chưa mở thì không thấy, không gửi được", async () => {
    const s2 = await uid("CC54002");
    expect(await as(s2, `select * from group_review_state($1)`, [C])).toHaveLength(0);
    await expect(as(s2, `select submit_group_review($1, 8, 'Tốt')`, [C])).rejects.toThrow(/chưa mở/);
  });

  it("mở cho Nhóm 1: nhóm khác chấm lẻ 0,1, gửi lại thì ghi đè; nhóm đang thuyết trình, bạn chưa có nhóm, người lạ bị chặn", async () => {
    await as(T1, `update classes set portal = portal || jsonb_build_object('review_group', $2::text) where id = $1`, [C, G[0]]);
    const [s1, s2, s3, s4] = [await uid("CC54001"), await uid("CC54002"), await uid("CC54003"), await uid("CC54004")];
    expect(await as(s2, `select target_name, target_topic, my_group_name, score from group_review_state($1)`, [C]))
      .toEqual([{ target_name: "Nhóm 1", target_topic: "Vinamilk", my_group_name: "Nhóm 2", score: null }]);
    await expect(as(s2, `select submit_group_review($1, 7.55, 'Tốt')`, [C])).rejects.toThrow(/lẻ tới 0,1/);
    await expect(as(s2, `select submit_group_review($1, 10.5, 'Tốt')`, [C])).rejects.toThrow(/0 đến 10/);
    await expect(as(s2, `select submit_group_review($1, 8, '   ')`, [C])).rejects.toThrow(/nhận xét/);
    await as(s2, `select submit_group_review($1, 7.5, ' Slide rõ, thiếu số liệu ')`, [C]);
    // bạn cùng nhóm thấy nhận xét nhóm mình đã gửi, sửa lại thì ghi đè (vẫn 1 dòng của Nhóm 2)
    expect(await as(s3, `select score, comment, by_me from group_review_state($1)`, [C]))
      .toEqual([{ score: "7.5", comment: "Slide rõ, thiếu số liệu", by_me: false }]);
    await as(s3, `select submit_group_review($1, 8.2, 'Trình bày tự tin')`, [C]);
    expect(await as(T1, `select reviewer_id, score, comment from group_reviews where target_id = $1`, [G[0]]))
      .toEqual([{ reviewer_id: G[1], score: "8.2", comment: "Trình bày tự tin" }]);
    await expect(as(s1, `select submit_group_review($1, 10, 'Nhóm mình hay')`, [C])).rejects.toThrow(/không tự chấm/);
    await expect(as(s4, `select submit_group_review($1, 9, 'Hay')`, [C])).rejects.toThrow(/chưa có nhóm/);
    await expect(as(X, `select submit_group_review($1, 9, 'Hay')`, [C])).rejects.toThrow(/danh sách/);
    // sinh viên không đọc bảng trực tiếp; giảng viên khác không thấy
    expect(await as(s2, `select * from group_reviews`)).toHaveLength(0);
    expect(await as(T2, `select * from group_reviews where class_id = $1`, [C])).toHaveLength(0);
  });

  it("đóng chấm (bỏ review_group) hoặc đóng Cổng thì không gửi được nữa; giảng viên xoá được; phiên bản 54", async () => {
    const s2 = await uid("CC54002");
    await as(T1, `update classes set portal = portal - 'review_group' where id = $1`, [C]);
    await expect(as(s2, `select submit_group_review($1, 9, 'Sửa')`, [C])).rejects.toThrow(/đã đóng/);
    // nhóm của lớp khác / nhóm CK không mở được
    await as(T1, `update classes set portal = portal || '{"review_group":"00000000-0000-0000-0000-0000000000aa"}' where id = $1`, [C]);
    expect(await as(s2, `select * from group_review_state($1)`, [C])).toHaveLength(0);
    await as(T1, `delete from group_reviews where class_id = $1`, [C]);
    expect(await as(T1, `select count(*)::int n from group_reviews where class_id = $1`, [C])).toEqual([{ n: 0 }]);
    expect((await as<{ v: number }>(T1, `select app_schema_version() v`))[0].v).toBeGreaterThanOrEqual(54);
  });
});

describe("0055: tương tác trực tiếp kiểu Mentimeter", () => {
  let D = "";
  let CODE = "";
  const S: Record<string, string> = {};
  type V = { status: string; points: number; rank: number | null; slide: Record<string, unknown> | null; me: Record<string, unknown> | null };
  const join = async (name: string, token: string | null = null) =>
    (await as<{ j: { token: string; name: string } }>(null, `select live_join($1, $2, $3) j`, [CODE, name, token]))[0].j;
  const view = async (t: string) => (await as<{ v: V }>(null, `select live_view($1, $2) v`, [CODE, t]))[0].v;
  const ans = (t: string, slide: string, v: string[]) => as(null, `select live_answer($1, $2, $3, $4)`, [CODE, t, slide, v]);
  const go = (slide: string, extra = "") => as(T1, `update live_decks set status = 'live', current_slide = $2${extra} where id = $1`, [D, slide]);
  const tk: Record<string, string> = {};
  beforeAll(async () => {
    await db.exec(sql("0055_tuong_tac.sql"));
    await db.exec(sql("0055_tuong_tac.sql")); // chạy lại vẫn an toàn
    D = (await as<{ id: string }>(T1, `insert into live_decks (title, code) values ('Buổi 5 IMC', '') returning id`))[0].id;
    CODE = (await as<{ code: string }>(T1, `select code from live_decks where id = $1`, [D]))[0].code;
    const add = async (k: string, kind: string, opts: unknown[] = [], correct: unknown[] = [], limit = 20) =>
      (S[k] = (await as<{ id: string }>(T1, `insert into live_slides (deck_id, position, kind, prompt, options, correct, time_limit)
        values ($1, $2, $3, $4, $5, $6, $7) returning id`, [D, Object.keys(S).length, kind, `Câu ${k}`, JSON.stringify(opts), JSON.stringify(correct), limit]))[0].id);
    await add("poll", "poll", [{ id: "a", label: "TikTok" }, { id: "b", label: "Facebook" }]);
    await add("cloud", "cloud");
    await add("quiz", "quiz", [{ id: "a", label: "4P" }, { id: "b", label: "7P" }], ["b"], 10);
    await add("qa", "qa");
  });

  it("mã 6 số; câu sai bị chặn; giảng viên khác / người ngoài không thấy phiên", async () => {
    expect(CODE).toMatch(/^[0-9]{6}$/);
    await expect(as(T1, `insert into live_slides (deck_id, kind, prompt, options) values ($1, 'poll', 'x', '[{"id":"a","label":"A"}]')`, [D])).rejects.toThrow(/2–8 lựa chọn/);
    await expect(as(T1, `insert into live_slides (deck_id, kind, prompt, options, correct) values ($1, 'quiz', 'x', '[{"id":"a","label":"A"},{"id":"b","label":"B"}]', '["z"]')`, [D])).rejects.toThrow(/đáp án đúng/);
    expect(await as(T2, `select * from live_decks where id = $1`, [D])).toHaveLength(0);
    await expect(as(T2, `insert into live_slides (deck_id, kind, prompt) values ($1, 'cloud', 'x')`, [D])).rejects.toThrow();
    await expect(as(null, `select * from live_decks`)).rejects.toThrow();
    await expect(as(null, `select live_join('999999', 'An')`)).rejects.toThrow(/Không có phiên/);
  });

  it("vào phiên bằng tên; tên trùng bị chặn; vào lại bằng mã riêng giữ người cũ", async () => {
    tk.an = (await join("  An  ")).token;
    tk.binh = (await join("Bình")).token;
    await expect(join("an")).rejects.toThrow(/đã có bạn dùng/);
    expect(await join("Tên khác", tk.an)).toMatchObject({ token: tk.an, name: "An" });
    expect((await view(tk.an)).slide).toBeNull(); // chưa bắt đầu
    await expect(ans(tk.an, S.poll, ["a"])).rejects.toThrow(/chưa bắt đầu/);
    await expect(as(null, `select live_view($1, 'sai')`, [CODE])).rejects.toThrow(/vào lại/);
  });

  it("bình chọn + đám mây từ: chỉ câu đang chiếu, 1 lần; khoá thì không nhận; kết quả đếm đúng", async () => {
    await go(S.poll);
    const v = await view(tk.an);
    expect(v.slide).toMatchObject({ kind: "poll", pos: 1, total: 4, results: {} });
    await ans(tk.an, S.poll, ["a"]);
    await expect(ans(tk.an, S.poll, ["b"])).rejects.toThrow(/rồi/);
    await expect(ans(tk.binh, S.poll, ["a", "b"])).rejects.toThrow(/chỉ chọn 1/);
    await expect(ans(tk.binh, S.poll, ["z"])).rejects.toThrow(/không có/);
    await expect(ans(tk.binh, S.cloud, ["x"])).rejects.toThrow(/đã qua/);
    await ans(tk.binh, S.poll, ["a"]);
    expect((await view(tk.binh)).slide).toMatchObject({ results: { a: 2 } });
    expect((await view(tk.binh)).me).toMatchObject({ value: ["a"] });
    await go(S.cloud, ", accepting = false");
    await expect(ans(tk.an, S.cloud, ["Sáng tạo"])).rejects.toThrow(/khoá/);
    await as(T1, `update live_decks set accepting = true where id = $1`, [D]);
    await expect(ans(tk.an, S.cloud, ["a", "b", "c", "d"])).rejects.toThrow(/3 từ/);
    await ans(tk.an, S.cloud, [" Sáng  tạo ", "sáng tạo", "Gen Z"]);
    expect(await as(T1, `select value from live_answers where slide_id = $1`, [S.cloud])).toEqual([{ value: ["Gen Z", "Sáng tạo"] }]);
  });

  it("câu đố: chưa hiện đáp án khi còn giờ; đúng được 500–1000 điểm; hết giờ không nhận; xếp hạng", async () => {
    await go(S.quiz);
    await ans(tk.an, S.quiz, ["b"]);
    await ans(tk.binh, S.quiz, ["a"]);
    let v = await view(tk.an);
    expect(v.slide).toMatchObject({ results: null, reveal: null });
    expect(v.me).toMatchObject({ correct: null });
    const pts = await as<{ correct: boolean; points: number }>(T1, `select correct, points from live_answers where slide_id = $1 order by points desc`, [S.quiz]);
    expect(pts[0].correct).toBe(true);
    expect(pts[0].points).toBeGreaterThanOrEqual(500);
    expect(pts[0].points).toBeLessThanOrEqual(1000);
    expect(pts[1]).toEqual({ correct: false, points: 0 });
    // khoá trả lời = hiện đáp án cho sinh viên
    await as(T1, `update live_decks set accepting = false where id = $1`, [D]);
    v = await view(tk.an);
    expect(v.slide).toMatchObject({ reveal: ["b"], results: { a: 1, b: 1 } });
    expect(v.me).toMatchObject({ correct: true });
    expect(v.rank).toBe(1);
    expect((await view(tk.binh)).rank).toBe(2);
    // hết giờ
    await as(T1, `update live_decks set accepting = true where id = $1`, [D]);
    await db.query(`update live_slides set opened_at = now() - interval '30 seconds' where id = $1`, [S.quiz]);
    const c = (await join("Châu")).token;
    await expect(ans(c, S.quiz, ["b"])).rejects.toThrow(/Hết giờ/);
    // làm lại câu: xoá trả lời, tính giờ lại
    await as(T1, `select live_reset_slide($1)`, [S.quiz]);
    await ans(c, S.quiz, ["b"]);
    expect(await as(T1, `select count(*)::int n from live_answers where slide_id = $1`, [S.quiz])).toEqual([{ n: 1 }]);
    await expect(as(T2, `select live_reset_slide($1)`, [S.quiz])).rejects.toThrow(/quyền/);
  });

  it("hỏi đáp: gửi tối đa 3 câu, thích câu của bạn (bấm lại = bỏ), không thích câu mình; ẩn thì sinh viên không thấy", async () => {
    await go(S.qa);
    await as(null, `select live_ask($1, $2, $3, 'Khi nào thi?')`, [CODE, tk.an, S.qa]);
    for (const q of ["1", "2"]) await as(null, `select live_ask($1, $2, $3, $4)`, [CODE, tk.an, S.qa, q]);
    await expect(as(null, `select live_ask($1, $2, $3, 'nữa')`, [CODE, tk.an, S.qa])).rejects.toThrow(/tối đa 3/);
    const q = (await as<{ id: string }>(T1, `select id from live_questions where body = 'Khi nào thi?'`))[0].id;
    await as(null, `select live_vote($1, $2, $3)`, [CODE, tk.binh, q]);
    await expect(as(null, `select live_vote($1, $2, $3)`, [CODE, tk.an, q])).rejects.toThrow(/của bạn/);
    const qs = (await view(tk.binh)).slide?.questions as { body: string; votes: number; voted: boolean }[];
    expect(qs[0]).toMatchObject({ body: "Khi nào thi?", votes: 1, voted: true });
    await as(null, `select live_vote($1, $2, $3)`, [CODE, tk.binh, q]);
    expect(await as(T1, `select votes from live_questions where id = $1`, [q])).toEqual([{ votes: 0 }]);
    await as(T1, `update live_questions set hidden = true where id = $1`, [q]);
    const after = (await view(tk.binh)).slide?.questions as { body: string }[];
    expect(after.map((x) => x.body)).not.toContain("Khi nào thi?");
    await expect(as(T1, `update live_questions set body = 'sửa' where id = $1`, [q])).rejects.toThrow();
  });

  it("kết thúc: không vào mới được, xem lại điểm; xoá phiên xoá hết; phiên bản 55", async () => {
    await expect(as(T1, `select token from live_players`)).rejects.toThrow(); // giảng viên không đọc mã riêng của sinh viên
    expect(await as(T1, `select name from live_players where deck_id = $1 order by name`, [D])).toHaveLength(3);
    await as(T1, `update live_decks set status = 'ended' where id = $1`, [D]);
    await expect(join("Dũng")).rejects.toThrow(/kết thúc/);
    const v = await view(tk.an);
    expect(v).toMatchObject({ status: "ended", slide: null });
    expect(await as(T1, `select ended_at is not null e, nonce > 0 n from live_decks where id = $1`, [D])).toEqual([{ e: true, n: true }]);
    await as(T1, `delete from live_decks where id = $1`, [D]);
    expect(await db.query(`select count(*)::int n from live_answers`)).toMatchObject({ rows: [{ n: 0 }] });
    expect(await as(T1, `select app_schema_version() v`)).toEqual([{ v: 55 }]);
  });
});

describe("0056: nộp bài thuyết trình nhóm, cả lớp xem, hạn 3 ngày trước buổi", () => {
  let C = "";
  const G: string[] = [];
  const uid = async (mssv: string) => (await db.query<{ id: string }>(`select id from profiles where student_code = $1`, [mssv])).rows[0].id;
  const roster = Array.from({ length: 3 }, (_, i) => ({ mssv: `NB5500${i + 1}`, ho_ten: `Bạn Nộp ${i + 1}` }));
  const key = (g: string, f: string) => `tt/${C}/${g}/ab12_${f}`;
  beforeAll(async () => {
    await db.exec(sql("0056_nop_bai_thuyet_trinh.sql"));
    await db.exec(sql("0056_nop_bai_thuyet_trinh.sql")); // chạy lại vẫn an toàn
    const sem = (await as<{ id: string }>(T1, `select ensure_semester('2026-2027 HK55') id`))[0].id;
    C = (await as<{ id: string }>(T1, `select create_class($1, 'NB550', 'Nộp bài TT', 'NB5501', null, null, 5::smallint) id`, [sem]))[0].id;
    await as(T1, `select * from import_roster($1, $2)`, [C, JSON.stringify(roster)]);
    for (const r of roster) await as(null, `select activate_student($1, $2, 'matkhau1')`, [r.mssv, r.ho_ten]);
    await as(T1, `update sessions set date = case no when 2 then current_date + 10 else null end where class_id = $1`, [C]);
    await as(T1, `insert into class_groups (class_id, kind, name, topic, present_session) values ($1, 'TT', 'Nhóm 1', 'Vinamilk', 2), ($1, 'TT', 'Nhóm 2', 'Biti''s', 3)`, [C]);
    G.push(...(await as<{ id: string }>(T1, `select id from class_groups where class_id = $1 order by name`, [C])).map((r) => r.id));
    // bạn 1 → Nhóm 1, bạn 2 → Nhóm 2, bạn 3 chưa có nhóm
    await as(T1, `update enrollments e set tt_group_id = case s.student_code when 'NB55001' then $2::uuid when 'NB55002' then $3::uuid else null end
      from students s where s.id = e.student_id and e.class_id = $1`, [C, G[0], G[1]]);
  });

  it("hạn = 23:59 giờ VN của ngày thuyết trình − 3 ngày; chưa có ngày thì chưa có hạn", async () => {
    const rows = await as<{ group_name: string; due: string | null }>(T1,
      `select group_name, to_char(due_at at time zone 'Asia/Ho_Chi_Minh', 'YYYY-MM-DD HH24:MI') due from class_decks($1)`, [C]);
    const want = (await db.query<{ d: string }>(`select to_char(current_date + 7, 'YYYY-MM-DD') || ' 23:59' d`)).rows[0].d;
    expect(rows).toEqual([{ group_name: "Nhóm 1", due: want }, { group_name: "Nhóm 2", due: null }]);
  });

  it("Cổng đóng thì sinh viên chưa nộp được; mở rồi chỉ nộp cho nhóm mình, đúng đuôi file", async () => {
    const [s1, s2, s3] = [await uid("NB55001"), await uid("NB55002"), await uid("NB55003")];
    const f1 = JSON.stringify([{ path: key(G[0], "slide.pptx"), name: "slide.pptx", size: 10, store: "r2" }]);
    await expect(as(s1, `select save_group_deck($1, $2, null)`, [G[0], f1])).rejects.toThrow(/đang đóng/);
    await as(T1, `update classes set portal = portal || '{"open":true}' where id = $1`, [C]);
    expect(await as(s1, `select r2_check('write', $1, 1000) n`, [key(G[0], "slide.pptx")])).toEqual([{ n: 52428800 }]);
    await expect(as(s1, `select r2_check('write', $1, 1000)`, [key(G[0], "virus.exe")])).rejects.toThrow(/chỉ nhận file/);
    await expect(as(s2, `select r2_check('write', $1, 1000)`, [key(G[0], "slide.pptx")])).rejects.toThrow(/Không có quyền/);
    await expect(as(s2, `select save_group_deck($1, $2, null)`, [G[0], f1])).rejects.toThrow(/nhóm mình/);
    await expect(as(s3, `select save_group_deck($1, $2, null)`, [G[0], f1])).rejects.toThrow(/nhóm mình/);
    await expect(as(s2, `select save_group_deck($1, $2, null)`, [G[1], f1])).rejects.toThrow(/không đúng chỗ/);
    await expect(as(s2, `select save_group_deck($1, '[]', 'javascript:alert(1)')`, [G[1]])).rejects.toThrow(/http/);
    await as(s1, `select save_group_deck($1, $2, null)`, [G[0], f1]);
    await as(s2, `select save_group_deck($1, '[]', 'https://www.canva.com/design/abc/view')`, [G[1]]);
  });

  it("cả lớp thấy bài của mọi nhóm và mở được file; người lạ, giảng viên khác không thấy", async () => {
    const [s2, s3] = [await uid("NB55002"), await uid("NB55003")];
    const rows = await as<{ group_name: string; url: string | null; n: number; mine: boolean; late: boolean; by: string }>(s2,
      `select group_name, url, jsonb_array_length(files) n, mine, late, submitted_by_name by from class_decks($1)`, [C]);
    expect(rows).toEqual([
      { group_name: "Nhóm 1", url: null, n: 1, mine: false, late: false, by: "Bạn Nộp 1" },
      { group_name: "Nhóm 2", url: "https://www.canva.com/design/abc/view", n: 0, mine: true, late: false, by: "Bạn Nộp 2" },
    ]);
    expect(await as(s3, `select r2_check('read', $1) n`, [key(G[0], "slide.pptx")])).toEqual([{ n: 0 }]);
    await expect(as(s3, `select r2_check('read', $1)`, [key(G[0], "khac.pptx")])).rejects.toThrow(/Không có quyền/);
    await expect(as(X, `select r2_check('read', $1)`, [key(G[0], "slide.pptx")])).rejects.toThrow(/Không có quyền/);
    expect(await as(X, `select * from class_decks($1)`, [C])).toHaveLength(0);
    expect(await as(T2, `select * from class_decks($1)`, [C])).toHaveLength(0);
    expect(await as(s2, `select * from group_decks`)).toHaveLength(0);
  });

  it("nộp lần đầu sau hạn thì ghi Nộp trễ; sửa sau không đổi lần đầu; bỏ hết file và link thì xoá bài; phiên bản 56", async () => {
    const s1 = await uid("NB55001");
    await db.query(`update group_decks set first_at = deck_due_at(group_id) + interval '1 minute' where group_id = $1`, [G[0]]);
    expect(await as(T1, `select late from class_decks($1) where group_id = $2`, [C, G[0]])).toEqual([{ late: true }]);
    await db.query(`update group_decks set first_at = deck_due_at(group_id) - interval '1 minute' where group_id = $1`, [G[0]]);
    const f2 = JSON.stringify([{ path: key(G[0], "slide.pdf"), name: "slide.pdf", size: 9, store: "supabase" }]);
    await as(s1, `select save_group_deck($1, $2, null)`, [G[0], f2]);
    expect(await as(T1, `select late, files->0->>'name' f from class_decks($1) where group_id = $2`, [C, G[0]])).toEqual([{ late: false, f: "slide.pdf" }]);
    await as(T1, `select save_group_deck($1, '[]', '')`, [G[0]]);
    expect(await as(T1, `select count(*)::int n from group_decks where group_id = $1`, [G[0]])).toEqual([{ n: 0 }]);
    expect(await as(T1, `select app_schema_version() v`)).toEqual([{ v: 56 }]);
  });
});

describe("0057: báo nghỉ tự đăng lên bảng tin lớp", () => {
  let C = "";
  let S = "";
  beforeAll(async () => {
    await db.exec(sql("0057_bao_nghi_bang_tin.sql"));
    await db.exec(sql("0057_bao_nghi_bang_tin.sql")); // chạy lại vẫn an toàn
    C = (await as<{ id: string }>(T1, `select create_demo_class() id`))[0].id;
    S = (await as<{ id: string }>(T1, `select id from sessions where class_id = $1 and no = 1`, [C]))[0].id;
    await as(T1, `update sessions set date = '2027-01-05', room = 'P.502' where id = $1`, [S]);
    await as(T1, `insert into user_prefs (user_id, layout) values ($1, '{"xungHo":"co","tenGoi":"Linh"}')
      on conflict (user_id) do update set layout = user_prefs.layout || excluded.layout`, [T1]);
  });
  const posts = () => as<{ body: string; move_id: string | null }>(T1, `select body, move_id from class_posts where class_id = $1`, [C]);

  it("báo nghỉ → 1 tin, xếp bù → sửa tin đó, huỷ → gỡ tin; không ghi lý do", async () => {
    const id = (await as<{ id: string }>(T1, `select session_move_apply($1, 'nghi', '{"date":null}', 'Việc riêng') id`, [S]))[0].id;
    let p = await posts();
    expect(p).toHaveLength(1);
    expect(p[0].move_id).toBe(id);
    expect(p[0].body).toContain("Cô Linh báo nghỉ buổi 1: Thứ Ba, 05/01/2027");
    expect(p[0].body).toContain("phòng P.502");
    expect(p[0].body).toContain("Lịch dạy bù cô Linh sẽ báo sau.");
    expect(p[0].body).not.toContain("Việc riêng");
    await as(T1, `select session_move_apply($1, 'nghi', '{"date":"2027-01-09","start_time":"13:00","end_time":"16:00","room":"P.301"}')`, [S]);
    p = await posts();
    expect(p).toHaveLength(1);
    expect(p[0].body).toContain("Lịch dạy bù: Thứ Bảy, 09/01/2027, 13:00–16:00");
    expect(p[0].body).toContain("phòng P.301");
    await as(T1, `select session_move_undo($1)`, [id]);
    expect(await posts()).toHaveLength(0);
  });

  it("chưa chọn xưng hô thì ghi Giảng viên; đổi phòng không đăng", async () => {
    await as(T1, `update user_prefs set layout = layout - 'xungHo' - 'tenGoi' where user_id = $1`, [T1]);
    await as(T1, `select session_move_apply($1, 'doi_phong', '{"room":"P.999"}')`, [S]);
    expect(await posts()).toHaveLength(0);
    await as(T1, `select session_move_apply($1, 'nghi', '{"date":null}')`, [S]);
    const p = await posts();
    expect(p).toHaveLength(1);
    expect(p[0].body).toContain("Giảng viên báo nghỉ buổi 1");
    expect(await as(T2, `select * from class_posts where class_id = $1`, [C])).toHaveLength(0);
    expect(await as(T1, `select app_schema_version() v`)).toEqual([{ v: 57 }]);
  });
});
