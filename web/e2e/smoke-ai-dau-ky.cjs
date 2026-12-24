// Bấm thử AI đầu kỳ với Gemini GIẢ (e2e/gemini-mock.cjs). CHỈ chạy trên Supabase LOCAL.
// Cần đã chạy smoke-dot-cai-tien.cjs trước (admin@example.com "GV Quản trị", bộ môn, học kỳ "2026-2027 HK2").
// Kiểm: nhập phân công từ file → tạo hàng loạt lớp của tôi (có lịch) → nhập đề cương → soạn thông báo cho lớp.
const { chromium, devices } = require("playwright");
const path = require("path");
const { createClient } = require(path.join(__dirname, "..", "node_modules", "@supabase/supabase-js"));
const APP = process.env.APP_URL || "http://127.0.0.1:3000";
const API = process.env.SUPABASE_URL || "http://127.0.0.1:54321";
const KEY = process.env.SUPABASE_KEY || "sb_publishable_ACJWlzQHlZjBrEguHvfOxg_3BJgxAaH";
const OUT = process.env.OUT_DIR || path.join(__dirname, "out");
if (!/127\.0\.0\.1|localhost/.test(API)) throw new Error("Chỉ chạy trên Supabase local.");
const ok = (c, m) => { if (!c) throw new Error("FAIL: " + m); console.log("✓", m); };

(async () => {
  const T = createClient(API, KEY, { auth: { persistSession: false } });
  await T.auth.signInWithPassword({ email: "admin@example.com", password: "matkhau123" });
  const me = (await T.auth.getUser()).data.user.id;
  const b = await chromium.launch();
  const errors = [];
  const ctx = await b.newContext({ viewport: { width: 1360, height: 900 } });
  await ctx.grantPermissions(["clipboard-read", "clipboard-write"], { origin: APP });
  const p = await ctx.newPage();
  p.on("pageerror", (e) => errors.push(String(e)));
  await p.goto(APP);
  await p.getByLabel("Email").fill("admin@example.com");
  await p.getByLabel("Mật khẩu").fill("matkhau123");
  await p.getByRole("button", { name: "Đăng nhập" }).click();
  await p.waitForTimeout(2000);

  // 1. Phân công từ file
  await p.goto(`${APP}/bo-mon`);
  await p.waitForTimeout(1500);
  await p.getByRole("tab", { name: /Học kỳ/ }).first().click();
  await p.waitForTimeout(1000);
  await p.getByRole("tab", { name: "Phân công giảng dạy" }).click();
  await p.getByRole("button", { name: "Nhập từ file (AI)" }).click();
  await p.getByLabel("Nội dung cho AI đọc").fill("STT | Mã HP | Tên HP | Lớp | GV | Thứ | Tiết | Phòng\n1 | MAR101 | Marketing căn bản | MK2701 | ThS. GV Quản trị | 2 | 1-4 | P.301");
  await p.getByRole("button", { name: "Đọc phân công" }).click();
  await p.waitForTimeout(2500);
  ok(await p.getByText("AI đọc được 2 lớp · 1 lớp khớp giảng viên trong bộ môn.").isVisible(), "xem trước phân công: 2 lớp, 1 lớp khớp GV");
  ok(await p.getByLabel("Giảng viên lớp MK2701").inputValue() === me, "tự chọn đúng giảng viên trong bộ môn");
  await p.screenshot({ path: path.join(OUT, "8-ai-phan-cong.png") });
  await p.getByRole("button", { name: "Lưu 2 lớp vào phân công" }).click();
  await p.waitForTimeout(2000);
  const secs = (await T.from("dept_sections").select("id, section_code, lecturer_id, lecturer_name, schedule, start_date, exam_form").in("section_code", ["MK2701", "MK2702"]).order("section_code")).data;
  ok(secs.length === 2 && secs[0].lecturer_id === me && secs[0].schedule?.[0]?.room === "P.301" && secs[0].exam_form === "tieu_luan", "lưu lớp MK2701: GV, lịch học, hình thức thi");
  ok(secs[1].lecturer_id === null && secs[1].lecturer_name === "Cô Khách Mời", "lớp MK2702: GV ngoài bộ môn ghi tên");
  ok(await p.getByText("T2 tiết 1–4 P.301").first().isVisible(), "phân công hiện lịch học");

  // 2. Tạo hàng loạt lớp của tôi
  await p.getByRole("button", { name: /Tạo \d+ lớp của tôi trong Sổ lớp/ }).click();
  await p.getByRole("button", { name: /^Tạo \d+ lớp$/ }).click();
  await p.waitForTimeout(4000);
  ok(await p.getByText(/Đã tạo \d+ lớp/).isVisible(), "tạo lớp hàng loạt xong");
  await p.screenshot({ path: path.join(OUT, "9-tao-lop-hang-loat.png") });
  const cls = (await T.from("classes").select("id, school, exam_date, exam_form, start_date, class_schedules(weekday, period_from, room), semesters(code)").eq("dept_section_id", secs[0].id).single()).data;
  ok(cls && cls.class_schedules[0]?.weekday === 1 && cls.class_schedules[0]?.room === "P.301" && cls.exam_date === "2027-06-20" && cls.semesters.code === "2026-2027 HK2",
    "lớp MK2701 có trong Sổ lớp: lịch T2 P.301, ngày thi, đúng học kỳ");
  const ss = (await T.from("sessions").select("id, no, date").eq("class_id", cls.id).order("no")).data;
  ok(ss[0].date === "2027-02-15" && ss[1].date === "2027-02-22", "buổi học đã xếp ngày từ 15/02/2027, mỗi thứ Hai");

  // 3. Đề cương
  await p.goto(`${APP}/lop/${cls.id}`);
  await p.waitForTimeout(1500);
  await p.getByRole("button", { name: "Lên lớp" }).click(); // nhóm việc (24/12/2026)
  await p.getByRole("button", { name: "Buổi học", exact: true }).click();
  await p.waitForTimeout(800);
  await p.getByRole("button", { name: "Nhập đề cương (AI)" }).click();
  await p.getByLabel("Nội dung cho AI đọc").fill("Tuần 1: Chương 1 Tổng quan... Tuần 2: Chương 2... Bài tập 1 nộp buổi 3. Tiểu luận nhóm nộp 10/6/2027.");
  await p.getByRole("button", { name: "Đọc đề cương" }).click();
  await p.waitForTimeout(2500);
  ok(await p.getByRole("dialog").getByLabel("Nội dung mới buổi 3").inputValue() === "Chương 3: Hành vi khách hàng; kiểm tra 15 phút", "xem trước nội dung buổi");
  ok(await p.getByLabel("Hạn nộp: Bài tập 1: Phân tích SWOT").inputValue() === ss[2].date, "hạn bài tập = ngày buổi 3");
  await p.screenshot({ path: path.join(OUT, "10-ai-de-cuong.png") });
  await p.getByRole("button", { name: "Lưu 3 buổi + 2 bài tập" }).click();
  await p.waitForTimeout(2000);
  const topics = (await T.from("sessions").select("no, topic").eq("class_id", cls.id).not("topic", "is", null).order("no")).data;
  ok(topics.length === 3 && topics[0].topic === "Chương 1: Tổng quan về marketing", "lưu nội dung 3 buổi");
  const asg = (await T.from("assignments").select("no, title, kind, due_at, published").eq("class_id", cls.id).order("no")).data;
  ok(asg.length === 2 && asg.every((a) => !a.published) && asg[1].kind === "group_final", "tạo 2 bài tập chưa công bố, tiểu luận là nhóm cuối kỳ");
  ok(new Date(asg[0].due_at).toISOString() === new Date(`${ss[2].date}T23:59:00+07:00`).toISOString(), "hạn bài tập 1: 23:59 ngày buổi 3");
  ok(await p.getByLabel("Nội dung buổi 2").inputValue() === "Chương 2: Môi trường marketing", "tab Buổi học hiện nội dung đã lưu");

  // 4. Soạn thông báo
  await p.getByRole("button", { name: "Soạn thông báo (AI)" }).click();
  await p.getByLabel("Nội dung cho AI đọc").fill("dời buổi 15 sang thứ 6");
  await p.getByRole("button", { name: "Viết thông báo" }).click();
  await p.waitForTimeout(2000);
  const msg = await p.getByLabel("Thông báo AI soạn (sửa được)").inputValue();
  ok(msg.startsWith("Thông báo lớp MK2701"), "AI soạn thông báo đúng lớp");
  await p.getByRole("button", { name: "Chép thông báo" }).click();
  ok(await p.getByRole("button", { name: "Đã chép" }).waitFor({ timeout: 5000 }).then(() => true, () => false), "bấm Chép → đã chép");
  await p.screenshot({ path: path.join(OUT, "11-ai-thong-bao.png") });

  // 5. Thời khoá biểu có nút Soạn thông báo; điện thoại xem tab Buổi học không tràn ngang
  await p.goto(`${APP}/lich`);
  await p.waitForTimeout(1500);
  ok(await p.getByRole("button", { name: "Soạn thông báo" }).isVisible(), "Thời khoá biểu có nút Soạn thông báo");
  const m = await (await b.newContext({ ...devices["iPhone 13"] })).newPage();
  m.on("pageerror", (e) => errors.push(String(e)));
  await m.goto(APP);
  await m.getByLabel("Email").fill("admin@example.com");
  await m.getByLabel("Mật khẩu").fill("matkhau123");
  await m.getByRole("button", { name: "Đăng nhập" }).click();
  await m.waitForTimeout(2000);
  await m.goto(`${APP}/lop/${cls.id}?tab=buoi`);
  await m.waitForTimeout(2000);
  const over = await m.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  ok(over <= 1, `tab Buổi học trên điện thoại không tràn ngang (${over}px)`);
  await m.screenshot({ path: path.join(OUT, "12-buoi-hoc-dt.png") });

  ok(errors.length === 0, `không có lỗi JavaScript (${errors.join(" | ")})`);
  await b.close();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
