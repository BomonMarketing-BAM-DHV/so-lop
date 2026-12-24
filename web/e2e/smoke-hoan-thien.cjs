// Bấm thử đợt "hoàn thiện 2" (rà soát 11/12/2026). CHỈ chạy trên Supabase LOCAL, sau smoke-ai-dau-ky.cjs
// (cần admin@example.com "GV Quản trị", bộ môn E2E có học kỳ + việc đã chia, Gemini GIẢ e2e/gemini-mock.cjs).
// Kiểm: iPhone (tab cuộn, thông tin lớp gọn, Cài đặt gập), Bảng tin → Cổng SV, Lịch học SV, Tiến trình (đầu kỳ / kết thúc),
// Tiến trình học kỳ, Lên lớp hôm nay, nhập danh sách bằng AI, tiến độ theo giảng viên, Quản trị → nhắc việc, /api/push/run.
const { chromium, devices } = require("playwright");
const path = require("path");
const { execSync } = require("child_process");
const { createClient } = require(path.join(__dirname, "..", "node_modules", "@supabase/supabase-js"));
const APP = process.env.APP_URL || "http://127.0.0.1:3000";
const API = process.env.SUPABASE_URL || "http://127.0.0.1:54321";
const KEY = process.env.SUPABASE_KEY || "sb_publishable_ACJWlzQHlZjBrEguHvfOxg_3BJgxAaH";
const OUT = process.env.OUT_DIR || path.join(__dirname, "out");
const DB = process.env.DB_CONTAINER || "supabase_db_sbl";
if (!/127\.0\.0\.1|localhost/.test(API)) throw new Error("Chỉ chạy trên Supabase local.");
const ok = (c, m) => { if (!c) throw new Error("FAIL: " + m); console.log("✓", m); };
const psql = (q) => execSync(`docker exec ${DB} psql -U postgres -tAc ${JSON.stringify(q)}`).toString().trim();
const todayVN = () => new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10);

async function login(p, email) {
  await p.goto(APP);
  await p.getByLabel("Email").fill(email);
  await p.getByLabel("Mật khẩu").fill("matkhau123");
  await p.getByRole("button", { name: "Đăng nhập" }).click();
  await p.waitForTimeout(2000);
}

(async () => {
  const T = createClient(API, KEY, { auth: { persistSession: false } });
  await T.auth.signInWithPassword({ email: "admin@example.com", password: "matkhau123" });
  const cls = (await T.rpc("create_demo_class")).data;
  await T.from("classes").update({ portal: { open: true, show_grades: true } }).eq("id", cls);
  await T.from("sessions").update({ date: todayVN(), topic: "Chương 3: Hành vi khách hàng", note: "Dạy bù cho 12/12" }).eq("class_id", cls).eq("no", 3);
  const stu = (await T.from("enrollments").select("students(student_code, full_name)").eq("class_id", cls).limit(1)).data[0].students;

  const b = await chromium.launch();
  const errors = [];
  const watch = (pg) => pg.on("pageerror", (e) => errors.push(String(e)));

  // ===== iPhone: giảng viên =====
  const mctx = await b.newContext({ ...devices["iPhone 13"] });
  const m = await mctx.newPage();
  watch(m);
  await login(m, "admin@example.com");
  await m.goto(`${APP}/lop/${cls}`);
  await m.waitForTimeout(2000);
  ok(await m.getByRole("button", { name: /Chi tiết/ }).isVisible(), "iPhone: thông tin lớp gọn, có nút Chi tiết");
  ok(await m.getByRole("navigation", { name: "Các mục của lớp" }).getByRole("button", { name: "Lớp", exact: true }).isVisible(), "iPhone: 5 nhóm việc của lớp nằm gọn 1 hàng");
  ok(await m.getByRole("heading", { name: /Thuyết trình buổi|Thuyết trình/ }).first().isVisible(), "iPhone: mở lớp là trang Hôm nay");
  const ov = await m.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  ok(ov <= 1, `iPhone: không tràn ngang (${ov}px)`);
  await m.screenshot({ path: path.join(OUT, "20-ip-lop.png") });
  await m.getByRole("navigation", { name: "Các mục của lớp" }).getByRole("button", { name: "Lớp", exact: true }).click();
  await m.getByRole("button", { name: "Cài đặt", exact: true }).click();
  await m.waitForTimeout(800);
  ok(await m.locator("summary", { hasText: "Cấu hình điểm" }).isVisible() && !(await m.getByLabel("TX gốc").isVisible()), "Cài đặt lớp: Cấu hình điểm gập sẵn");
  await m.locator("summary", { hasText: "Cấu hình điểm" }).click();
  ok(await m.getByLabel("TX gốc").isVisible(), "bấm tiêu đề thì mở Cấu hình điểm");
  await m.screenshot({ path: path.join(OUT, "21-ip-cai-dat.png"), fullPage: true });

  // Lên lớp hôm nay
  await m.goto(`${APP}/len-lop`);
  await m.waitForTimeout(2500);
  ok(await m.getByText(/Buổi 3/).first().isVisible(), "Lên lớp hôm nay: hiện buổi 3 của lớp mẫu");
  ok(await m.getByText("Dạy bù cho 12/12").isVisible(), "Lên lớp hôm nay: hiện ghi chú buổi");
  const before = Number((await m.getByText(/Còn \d+ bạn chưa gọi/).textContent()).match(/Còn (\d+)/)[1]);
  await m.getByRole("button", { name: "Gọi tên", exact: true }).click();
  const after = Number((await m.getByText(/Còn \d+ bạn chưa gọi/).textContent()).match(/Còn (\d+)/)[1]);
  ok(before > 0 && after === before - 1 && await m.locator("div.font-mono", { hasText: /^DEMO\d+$/ }).first().isVisible(), `gọi tên ngẫu nhiên: hiện 1 bạn, không gọi trùng (${before} → ${after})`);
  await m.getByRole("button", { name: "Chiếu QR điểm danh" }).click();
  await m.waitForTimeout(800);
  ok(await m.getByRole("dialog").isVisible(), "mở QR điểm danh từ Lên lớp hôm nay");
  await m.screenshot({ path: path.join(OUT, "22-ip-len-lop.png") });
  await m.keyboard.press("Escape");

  // ===== Máy tính: giảng viên =====
  const ctx = await b.newContext({ viewport: { width: 1360, height: 900 } });
  await ctx.grantPermissions(["clipboard-read", "clipboard-write"], { origin: APP });
  const p = await ctx.newPage();
  watch(p);
  await login(p, "admin@example.com");

  // Bảng tin
  await p.goto(`${APP}/lop/${cls}?tab=bang-tin`);
  await p.waitForTimeout(1500);
  await p.getByLabel("Nội dung tin").fill("Tuần sau lớp học bù T7, phòng A.203.");
  await p.getByLabel("Ghim lên đầu").check();
  await p.getByRole("button", { name: "Đăng lên Cổng sinh viên" }).click();
  await p.waitForTimeout(1200);
  ok(await p.getByText("Tuần sau lớp học bù T7, phòng A.203.").isVisible(), "Bảng tin: đăng + ghim tin");
  // AI soạn thông báo → Đăng lên Bảng tin
  await p.getByRole("button", { name: "Soạn thông báo (AI)" }).click();
  await p.getByLabel("Nội dung cho AI đọc").fill("dời buổi 15 sang thứ 6");
  await p.getByRole("button", { name: "Viết thông báo" }).click();
  await p.getByRole("button", { name: "Đăng lên Bảng tin" }).click();
  await p.getByRole("button", { name: "Đã đăng" }).waitFor({ timeout: 5000 });
  await p.getByRole("button", { name: "Đóng", exact: true }).last().click();
  await p.waitForTimeout(800);
  ok((await T.from("class_posts").select("id").eq("class_id", cls)).data.length === 2, "thông báo AI soạn đăng được lên Bảng tin");

  // Tiến trình
  await p.goto(`${APP}/lop/${cls}?tab=tien-trinh`);
  await p.waitForTimeout(1800);
  ok(await p.getByRole("heading", { name: /Bắt đầu học kỳ/ }).isVisible() && await p.getByRole("heading", { name: /Kết thúc học kỳ/ }).isVisible(), "tab Tiến trình có 2 phần");
  ok(await p.getByText("1 tin trên bảng tin").isVisible() || await p.getByText("2 tin trên bảng tin").isVisible(), "đầu kỳ: tự nhận đã có thông báo");
  await p.getByLabel("Nộp bảng điểm giữa kỳ + sổ lên lớp").check();
  await p.waitForTimeout(1000);
  const co = (await T.from("classes").select("closeout").eq("id", cls).single()).data.closeout;
  ok(!!co.gk, "kết thúc học kỳ: đánh dấu bước 1 lưu vào database");
  await p.screenshot({ path: path.join(OUT, "23-tien-trinh.png"), fullPage: true });

  // Tiến trình học kỳ (Trung tâm lớp học)
  await p.goto(APP);
  await p.waitForTimeout(1500);
  const sem = (await T.from("classes").select("semester_id").eq("id", cls).single()).data.semester_id;
  await p.evaluate((s) => localStorage.setItem("solop.semester", s), sem);
  await p.reload();
  await p.waitForTimeout(1500);
  await p.getByRole("button", { name: "Tiến trình học kỳ" }).click();
  await p.waitForTimeout(1200);
  ok(await p.getByRole("dialog").getByRole("link", { name: /DEMO01/ }).first().isVisible(), "Tiến trình học kỳ: bảng các lớp");
  await p.screenshot({ path: path.join(OUT, "24-tien-trinh-hoc-ky.png") });
  await p.keyboard.press("Escape");

  // Nhập danh sách bằng AI
  await p.goto(`${APP}/lop/${cls}?tab=sv`);
  await p.waitForTimeout(1500);
  await p.getByRole("tab", { name: /Ảnh chụp \/ PDF \(AI\)/ }).click();
  ok(await p.getByText(/được gửi lên Gemini/).isVisible(), "nhập danh sách AI: ghi rõ gửi lên Gemini");
  await p.getByLabel("Nội dung cho AI đọc").fill("STT MSSV Họ tên\n1 E2E0001 Nguyễn Văn Thử\n2 E2E0002 Trần Thị Mẫu");
  await p.getByRole("button", { name: "Đọc danh sách" }).click();
  await p.getByRole("button", { name: "Nhập 2 sinh viên" }).waitFor({ timeout: 5000 });
  ok(await p.getByRole("cell", { name: "Trần Thị Mẫu" }).isVisible(), "xem trước: chuẩn hoá khoảng trắng họ tên");
  await p.getByRole("button", { name: "Nhập 2 sinh viên" }).click();
  await p.waitForTimeout(1500);
  const n = (await T.from("enrollments").select("id", { count: "exact", head: true }).eq("class_id", cls)).count;
  ok(n === 26, `nhập danh sách AI: lớp có ${n} sinh viên`);

  // Bộ môn: tiến độ theo giảng viên
  await p.goto(`${APP}/bo-mon`);
  await p.waitForTimeout(1500);
  await p.getByRole("tab", { name: /Học kỳ/ }).first().click();
  await p.waitForTimeout(800);
  await p.getByRole("tab", { name: "Tiến độ công việc" }).click();
  await p.waitForTimeout(1000);
  ok(await p.getByRole("heading", { name: "Tiến độ theo giảng viên" }).isVisible(), "Bộ môn: bảng tiến độ theo giảng viên");
  await p.screenshot({ path: path.join(OUT, "25-tien-do-gv.png"), fullPage: true });

  // Quản trị: nhắc việc khi tắt app
  await p.goto(`${APP}/admin`);
  await p.waitForTimeout(1500);
  ok(await p.getByText("Supabase: lịch 10 phút đang chạy").isVisible(), "Quản trị: thấy lịch pg_cron đã bật");
  await p.getByRole("button", { name: "Tạo khoá" }).click();
  ok(await p.getByText("VAPID_PRIVATE_KEY").first().isVisible(), "Quản trị: tạo khoá VAPID ngay trên trình duyệt");
  await p.screenshot({ path: path.join(OUT, "26-admin-push.png"), fullPage: true });

  // ===== Sinh viên (iPhone): Bảng tin + Lịch học =====
  const A = createClient(API, KEY, { auth: { persistSession: false } });
  await A.rpc("activate_student", { p_mssv: stu.student_code, p_name: stu.full_name, p_password: "matkhau123" });
  const sctx = await b.newContext({ ...devices["iPhone 13"] });
  const s = await sctx.newPage();
  watch(s);
  await s.goto(`${APP}/sv`);
  await s.waitForTimeout(1200);
  await s.getByLabel("MSSV").fill(stu.student_code);
  await s.getByLabel("Mật khẩu").fill("matkhau123");
  await s.getByRole("button", { name: "Đăng nhập" }).click();
  await s.waitForTimeout(2500);
  // nhiều lớp mẫu cùng MSSV: chọn lớp vừa tạo nếu có thanh chọn lớp
  await s.evaluate((c) => localStorage.setItem("solop.sv.class", c), cls);
  await s.reload();
  await s.waitForTimeout(2500);
  ok(await s.getByText("Tuần sau lớp học bù T7, phòng A.203.").isVisible(), "Cổng SV: thấy tin trên Bảng tin");
  await s.screenshot({ path: path.join(OUT, "27-sv-bang-tin.png") });
  await s.getByRole("button", { name: "Lịch học" }).click();
  await s.waitForTimeout(1200);
  ok(await s.getByText("Chương 3: Hành vi khách hàng").isVisible() && await s.getByText("Dạy bù cho 12/12").isVisible(), "Cổng SV: Lịch học có nội dung buổi + ghi chú bù");
  await s.screenshot({ path: path.join(OUT, "28-sv-lich-hoc.png"), fullPage: true });

  // ===== /api/push/run: đúng mã thì chạy (chưa có VAPID → bỏ qua, không đánh dấu đã gửi) =====
  const secret = psql("select secret from push_config");
  const r1 = await (await fetch(`${APP}/api/push/run`, { method: "POST", headers: { "x-push-secret": secret } })).json();
  ok(r1.skipped || typeof r1.sent === "number", `push/run với mã đúng: ${JSON.stringify(r1)}`);
  const r2 = await fetch(`${APP}/api/push/run`, { method: "POST", headers: { "x-push-secret": "0".repeat(64) } });
  ok(r2.status === 401 || (await r2.json()).skipped, "push/run với mã sai bị từ chối");

  ok(errors.length === 0, `không có lỗi JavaScript (${errors.join(" | ")})`);
  await b.close();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
