// Kiểm thử bấm thử (Playwright) cho đợt cải tiến 11/12/2026 — CHỈ chạy trên Supabase LOCAL, không bao giờ trên project thật.
// Cách chạy: xem e2e/README.md.  Tài khoản tạo ra là tài khoản giả @example.com trên database local.
const { chromium } = require("playwright");
const path = require("path");
const { createClient } = require(path.join(__dirname, "..", "node_modules", "@supabase/supabase-js"));

const APP = process.env.APP_URL || "http://127.0.0.1:3000";
const API = process.env.SUPABASE_URL || "http://127.0.0.1:54321";
const KEY = process.env.SUPABASE_KEY || "sb_publishable_ACJWlzQHlZjBrEguHvfOxg_3BJgxAaH";
const OUT = process.env.OUT_DIR || path.join(__dirname, "out");
if (!/127\.0\.0\.1|localhost/.test(API)) throw new Error("Chỉ chạy trên Supabase local.");

const ok = (c, m) => { if (!c) throw new Error("FAIL: " + m); console.log("✓", m); };
const iso = (d) => d.toISOString().slice(0, 10);

(async () => {
  require("fs").mkdirSync(OUT, { recursive: true });
  const T = createClient(API, KEY, { auth: { persistSession: false } });
  const email = "admin@example.com", password = "matkhau123";
  const su = await T.auth.signUp({ email, password, options: { data: { full_name: "GV Quản trị" } } });
  if (su.error) await T.auth.signInWithPassword({ email, password });
  const me = (await T.auth.getUser()).data.user.id;

  // Quy định chung cho mọi trường: tiểu luận 10 ngày làm việc
  await T.from("grade_rules").insert({ school: "", exam_form: "tieu_luan", days: 10, business_days: true, note: "e2e" });
  const { data: dept } = await T.rpc("create_department", { p_name: "Bộ môn E2E" });
  const deptId = dept ?? (await T.from("departments").select("id").limit(1).single()).data.id;
  const { data: cls } = await T.rpc("create_demo_class");
  const today = new Date();
  const exam = iso(new Date(today.getTime() + 2 * 86400e3));

  // Học kỳ bộ môn + 1 môn + 1 lớp giao cho mình, có ngày thi
  const { data: term } = await T.rpc("dept_create_term", { p_dept: deptId, p_name: "2026-2027 HK2", p_start: iso(today), p_end: null, p_copy_from: null, p_copy_plan: false });
  await T.from("dept_terms").update({ school: "Trường Đại học Văn Hiến" }).eq("id", term);
  const { data: off } = await T.from("dept_offerings").insert({ term_id: term, course_code: "MAR421", course_name: "Truyền thông marketing tích hợp" }).select("id").single();
  const { data: sec } = await T.from("dept_sections").insert({ offering_id: off.id, section_code: "MAR42110", lecturer_id: me, exam_date: exam, exam_form: "tieu_luan" }).select("id").single();
  await T.rpc("dept_sync_term_tasks", { p_term: term });
  const { data: task } = await T.from("dept_tasks").select("title, due_at").eq("section_id", sec.id).ilike("title", "Nộp điểm cuối kỳ%").single();
  ok(task?.due_at, `việc "Nộp điểm cuối kỳ" có hạn tự tính: ${task?.due_at}`);

  const b = await chromium.launch();
  const errors = [];
  const ctx = await b.newContext({ viewport: { width: 1360, height: 900 }, acceptDownloads: true });
  const p = await ctx.newPage();
  p.on("pageerror", (e) => errors.push(String(e)));
  await p.goto(APP);
  await p.getByLabel("Email").fill(email);
  await p.getByLabel("Mật khẩu").fill(password);
  await p.getByRole("button", { name: "Đăng nhập" }).click();
  await p.waitForTimeout(2000);

  // 4. Hôm nay
  ok(await p.getByRole("heading", { name: "Hôm nay" }).isVisible(), "Dashboard có ô Hôm nay");
  await p.screenshot({ path: path.join(OUT, "1-dashboard.png") });

  // 1. Thi & hạn nộp điểm ở Cài đặt lớp
  await p.goto(`${APP}/lop/${cls}?tab=cai-dat`);
  await p.waitForTimeout(1500);
  await p.getByLabel("Ngày thi").fill(exam);
  await p.getByLabel("Hình thức thi").selectOption("tieu_luan");
  await p.waitForTimeout(800);
  ok(await p.getByText("Hạn nộp điểm:").isVisible(), "Cài đặt lớp tự tính hạn nộp điểm");
  await p.locator("form", { has: p.getByLabel("Ngày thi") }).getByRole("button", { name: "Lưu" }).click();
  await p.waitForTimeout(1200);
  ok(await p.getByText(/Đã lưu\. Hạn nộp điểm hiện/).isVisible(), "Lưu ngày thi");
  const { data: dl } = await T.rpc("my_grade_deadlines", { p_from: iso(today), p_to: iso(new Date(today.getTime() + 60 * 86400e3)) });
  ok(dl.some((x) => x.class_id === cls), "my_grade_deadlines có lớp vừa nhập ngày thi");

  // 7. Xuất cả lớp (mở lớp là trang Hôm nay, Bảng điểm ở ?tab=diem)
  await p.goto(`${APP}/lop/${cls}?tab=diem`);
  await p.waitForTimeout(1500);
  const [down] = await Promise.all([p.waitForEvent("download"), p.getByRole("button", { name: "Xuất cả lớp" }).click()]);
  const file = path.join(OUT, down.suggestedFilename());
  await down.saveAs(file);
  const XLSX = require(path.join(__dirname, "..", "node_modules", "xlsx"));
  const sheets = XLSX.readFile(file).SheetNames;
  ok(sheets.join(",") === "Danh sách,Điểm danh,Bài nộp,Điểm,Nhóm,Đơn từ", `Excel cả lớp có 6 trang: ${sheets.join(", ")}`);

  // 1 + 6 + 9. Bộ môn: hạn nộp điểm theo lớp, nút tạo lớp, cảnh báo CTĐT
  await p.goto(`${APP}/bo-mon`);
  await p.waitForTimeout(1500);
  await p.getByRole("tab", { name: /Học kỳ/ }).first().click();
  await p.waitForTimeout(1200);
  ok(await p.getByText(/Hạn nộp điểm \d\d\/\d\d\/\d{4}/).first().isVisible(), "Phân công hiện hạn nộp điểm của lớp");
  await p.screenshot({ path: path.join(OUT, "2-phan-cong.png") });
  await p.getByRole("tab", { name: "Hạn nộp điểm" }).click();
  await p.waitForTimeout(800);
  ok(await p.getByRole("heading", { name: "Quy định hạn nộp điểm" }).isVisible(), "Tab Hạn nộp điểm có bảng quy định");
  await p.getByRole("tab", { name: "Phân công giảng dạy" }).click();
  await p.waitForTimeout(500);
  await p.getByRole("link", { name: "Tạo lớp này trong Sổ lớp của tôi" }).click();
  await p.waitForTimeout(2500);
  ok(await p.getByLabel("Mã lớp học phần").inputValue() === "MAR42110", "Tạo lớp mới đã điền sẵn từ phân công");
  await p.screenshot({ path: path.join(OUT, "3-tao-lop.png") });

  // 3. Lịch dạy bộ môn
  await p.goto(`${APP}/bo-mon`);
  await p.waitForTimeout(1500);
  await p.getByRole("tab", { name: /Lịch/ }).first().click();
  await p.waitForTimeout(1200);
  await p.getByLabel("Chia sẻ lịch dạy của tôi với bộ môn").check();
  await p.waitForTimeout(800);
  await p.getByLabel("Lịch dạy bộ môn").check();
  await p.waitForTimeout(1500);
  const { data: share } = await T.from("department_members").select("share_schedule").eq("user_id", me).single();
  ok(share.share_schedule === true, "Bật chia sẻ lịch dạy");
  await p.screenshot({ path: path.join(OUT, "4-lich-bo-mon.png") });

  // 10. Trang 404 tiếng Việt
  await p.goto(`${APP}/khong-co-trang-nay`);
  ok(await p.getByRole("heading", { name: "Không tìm thấy trang" }).isVisible(), "Trang 404 tiếng Việt");

  // 5. Điểm danh trên điện thoại
  const m = await b.newContext({ ...require("playwright").devices["iPhone 13"] });
  const mp = await m.newPage();
  mp.on("pageerror", (e) => errors.push(String(e)));
  await mp.goto(APP);
  await mp.getByLabel("Email").fill(email);
  await mp.getByLabel("Mật khẩu").fill(password);
  await mp.getByRole("button", { name: "Đăng nhập" }).click();
  await mp.waitForTimeout(2000);
  await mp.goto(`${APP}/lop/${cls}?tab=diem-danh`);
  await mp.waitForTimeout(2000);
  const card = mp.getByRole("list", { name: /Điểm danh buổi/ }).getByRole("button", { pressed: false }).first();
  await card.click();
  await mp.waitForTimeout(800);
  const { count: present } = await T.from("attendance").select("*", { count: "exact", head: true }).eq("source", "teacher").eq("present", true);
  ok(present >= 1, "Chạm 1 lần = có mặt trên điện thoại");
  ok(await mp.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), "Điểm danh trên điện thoại không tràn ngang");
  await mp.screenshot({ path: path.join(OUT, "5-diem-danh-dt.png") });

  ok(errors.length === 0, `không có lỗi JavaScript (${errors.join(" | ")})`);
  await b.close();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
