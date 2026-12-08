// Kiểm thử tích hợp Storage + nộp bài + đa giảng viên trên Supabase LOCAL (không chạy trên project thật).
// Cách chạy: cd <thư mục có supabase/config> && npx supabase start (migration 0001–0004), rồi
//   SB_URL=http://127.0.0.1:54321 SB_KEY=<publishable key local> node supabase/tests/storage.integration.mjs
// (chạy từ gốc repo, sau khi npm install trong web/). Nên chạy trên DB vừa reset để phần admin được thử.
import { createClient } from '../../web/node_modules/@supabase/supabase-js/dist/index.mjs';
const URL = process.env.SB_URL ?? 'http://127.0.0.1:54321', KEY = process.env.SB_KEY;
if (!KEY) throw new Error('Thiếu SB_KEY (publishable key của Supabase local)');
const mk = () => createClient(URL, KEY, { auth: { persistSession: false, autoRefreshToken: false } });
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) process.exitCode = 1; };
const sfx = Date.now();
async function signUp(email) { const c = mk(); const { error } = await c.auth.signUp({ email, password: 'matkhau123' }); if (error) throw error; return c; }

const A = await signUp(`admin${sfx}@example.com`);
const roleA = (await A.from('profiles').select('role').single()).data?.role;
if (roleA === 'student') { console.log('DB đã có admin từ lần chạy trước → chạy `npx supabase db reset` rồi thử lại.'); process.exit(1); }
ok(roleA === 'admin' || roleA === 'lecturer', 'người đăng ký → ' + roleA + ' (admin nếu là người đầu tiên của DB)');
const isAdmin = roleA === 'admin';

// Lớp, lịch học, bài tập
const { data: cls } = await A.rpc('create_demo_class');
const { data: c } = await A.from('classes').select('id, semester_id').eq('id', cls).single();
await A.from('classes').update({ start_date: '2027-02-22', end_date: '2027-06-30' }).eq('id', cls);
await A.from('class_schedules').insert([{ class_id: cls, weekday: 1, period_from: 1, period_to: 3, start_time: '07:00', end_time: '09:30', room: 'A.301' }, { class_id: cls, weekday: 4, start_time: '13:00', end_time: '15:30', room: 'B.205' }]);
const { data: nSess, error: eSch } = await A.rpc('apply_class_schedule', { p_class: cls });
ok(nSess === 15 && !eSch, 'apply_class_schedule xếp 15 buổi ' + (eSch?.message ?? ''));
const { data: s1 } = await A.from('sessions').select('no, date, room').eq('class_id', cls).order('no').limit(2);
ok(s1[0].date === '2027-02-22' && s1[0].room === 'A.301' && s1[1].date === '2027-02-25' && s1[1].room === 'B.205', 'buổi 1 T2 22/02 A.301, buổi 2 T5 25/02 B.205');

const due = new Date(Date.now() - 26 * 3600e3).toISOString(); // hạn đã qua 26 giờ → trễ 2 ngày
const { data: asg, error: eA } = await A.from('assignments').insert({ class_id: cls, no: 1, title: 'Bài 1', mode: 'file', due_at: due, published: true, late_penalty_per_day: 0.5, accept: ['pdf'] }).select('id').single();
ok(!eA, 'tạo bài tập ' + (eA?.message ?? ''));
const { data: form } = await A.from('assignments').insert({ class_id: cls, no: 2, title: 'Khảo sát', mode: 'form', is_graded: false, published: true, form_schema: [{ id: 'q1', type: 'text', label: 'Bạn thích gì?' }] }).select('id').single();
await A.from('students').update({ school_email: `sv${sfx}@st.example.com` }).eq('student_code', 'DEMO0001');

// Sinh viên
const S = await signUp(`sv${sfx}@st.example.com`);
const p = (await S.from('profiles').select('role, student_code').single()).data;
ok(p.role === 'student' && p.student_code === 'DEMO0001', 'SV tự gắn MSSV theo email trường: ' + JSON.stringify(p));
const base = `${c.semester_id}/${cls}/${asg.id}/`;
const file = new Blob(['%PDF-1.4 bai lam'], { type: 'application/pdf' });
const up = await S.storage.from('submissions').upload(base + 'DEMO0001_bai-lam.pdf', file, { upsert: true });
ok(!up.error, 'SV tải file của mình lên ' + (up.error?.message ?? ''));
const up2 = await S.storage.from('submissions').upload(base + 'DEMO0002_gia-mao.pdf', file);
ok(!!up2.error, 'SV KHÔNG tải được file mang MSSV người khác');
const up3 = await S.storage.from('submissions').upload(`${c.semester_id}/${cls}/${form.id}/DEMO0001_x.pdf`, file);
ok(!!up3.error, 'SV KHÔNG tải file vào bài dạng form');
const { data: sub, error: eS } = await S.rpc('submit_assignment', { p_assignment: asg.id, p_files: [{ path: base + 'DEMO0001_bai-lam.pdf', name: 'bai-lam.pdf', size: 16, type: 'application/pdf' }] });
ok(!eS && sub[0].timeliness === 'Nộp trễ', 'nộp bài → ' + (sub?.[0]?.timeliness ?? eS?.message));
const { error: eFake } = await S.rpc('submit_assignment', { p_assignment: asg.id, p_files: [{ path: base + 'DEMO0002_gia-mao.pdf', name: 'x', size: 1 }] });
ok(!!eFake, 'nộp bài với file người khác bị chặn');
const { data: fr, error: eF } = await S.rpc('submit_assignment', { p_assignment: form.id, p_answers: { q1: 'Marketing' } });
ok(!eF && fr[0].timeliness === 'Đúng hạn', 'gửi form → Đúng hạn');
const dl = await S.storage.from('submissions').download(base + 'DEMO0001_bai-lam.pdf');
ok(!dl.error, 'SV tải lại file của mình');
const subsS = (await S.from('v_submissions').select('enrollment_id')).data;
ok(subsS.length === 2, 'SV chỉ thấy 2 bài nộp của mình: ' + subsS.length);

// Giảng viên chấm, xem nhãn, tải file
await A.from('submissions').update({ score: 9 }).eq('assignment_id', asg.id);
const v = (await A.from('v_submissions').select('timeliness, days_late, score, final_score').eq('assignment_id', asg.id).single()).data;
ok(v.timeliness === 'Nộp trễ' && v.days_late === 2 && Number(v.final_score) === 8, 'GV thấy Nộp trễ 2 ngày, điểm 9 → 8 sau trừ trễ: ' + JSON.stringify(v));
const g = (await A.from('v_grades').select('bt').eq('class_id', cls).not('bt', 'is', null)).data;
ok(g.length === 1 && Number(g[0].bt) === 8, 'BT trong GK dùng điểm sau trừ trễ (8)');
const signed = await A.storage.from('submissions').createSignedUrl(base + 'DEMO0001_bai-lam.pdf', 60);
const body = signed.data ? await (await fetch(signed.data.signedUrl)).text() : '';
ok(body.includes('bai lam'), 'GV mở file qua link ký tạm thời');
const ag = (await A.rpc('lecturer_agenda', { p_from: '2027-02-22', p_to: '2027-02-28' })).data;
ok(ag?.filter((x) => x.kind === 'session').length === 2, 'lịch tuần 22–28/02: 2 ca dạy');

// Giảng viên khác (được mời) — không thấy gì của A
if (isAdmin) {
  const { error: eInv } = await A.rpc('admin_invite_lecturer', { p_email: `gv2${sfx}@example.com` });
  ok(!eInv, 'admin mời giảng viên');
  const B = await signUp(`gv2${sfx}@example.com`);
  ok((await B.from('profiles').select('role').single()).data.role === 'lecturer', 'người được mời → lecturer');
  ok((await B.from('classes').select('id').eq('id', cls)).data.length === 0, 'GV khác không thấy lớp của A');
  const dB = await B.storage.from('submissions').download(base + 'DEMO0001_bai-lam.pdf');
  ok(!!dB.error, 'GV khác không tải được file bài nộp của lớp A');
  const { error: eNotAdmin } = await B.rpc('admin_lecturers');
  ok(!!eNotAdmin, 'GV thường không gọi được hàm admin');
  const st = (await A.rpc('admin_lecturers')).data;
  ok(st.length >= 2 && st.some((r) => r.classes >= 1 && r.submissions >= 1), 'admin xem thống kê: ' + JSON.stringify(st.map((r) => [r.role, r.classes, r.students, r.submissions, r.storage_mb])));
} else console.log('SKIP phần admin (DB đã có admin từ lần thử trước)');
