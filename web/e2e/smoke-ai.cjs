// Bấm thử các tính năng AI với máy chủ Gemini GIẢ (e2e/gemini-mock.cjs). CHỈ chạy trên Supabase LOCAL.
// Cần đã chạy smoke-dot-cai-tien.cjs trước (tài khoản admin@example.com + lớp mẫu + bộ môn).
const { chromium } = require("playwright");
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
  const cls = (await T.from("classes").select("id").eq("section_code", "DEMO01").limit(1).single()).data.id;
  const s = (await T.from("sessions").select("id, no, date").eq("class_id", cls).not("date", "is", null).order("no", { ascending: false }).limit(1).single()).data;
  const moveTo = "2027-01-09";

  ok((await (await fetch(`${APP}/api/ai/config`)).json()).enabled === true, "có khoá Gemini → bật tính năng AI");
  const b = await chromium.launch();
  const errors = [];
  const p = await (await b.newContext({ viewport: { width: 1360, height: 900 } })).newPage();
  p.on("pageerror", (e) => errors.push(String(e)));
  await p.goto(APP);
  await p.getByLabel("Email").fill("admin@example.com");
  await p.getByLabel("Mật khẩu").fill("matkhau123");
  await p.getByRole("button", { name: "Đăng nhập" }).click();
  await p.waitForTimeout(2000);

  // Báo nghỉ / bù
  await p.goto(`${APP}/lich`);
  await p.waitForTimeout(1500);
  await p.getByRole("button", { name: /Báo nghỉ \/ bù/ }).click();
  await p.getByLabel("Nội dung cho AI đọc").fill(`Lớp DEMO01 nghỉ ngày ${s.date}, học bù ngày ${moveTo} 18:00-20:30 phòng P.501`);
  await p.getByRole("button", { name: "Đọc thông báo" }).click();
  await p.waitForTimeout(2500);
  ok(await p.getByText(new RegExp(`Buổi ${s.no} · .* → 09/01 · 18:00–20:30 · phòng P.501`)).isVisible(), "xem trước thay đổi lịch");
  await p.screenshot({ path: path.join(OUT, "6-ai-lich.png") });
  await p.getByRole("button", { name: /Lưu 1 thay đổi/ }).click();
  await p.waitForTimeout(1500);
  const after = (await T.from("sessions").select("date, start_time, room, note").eq("id", s.id).single()).data;
  ok(after.date === moveTo && after.start_time === "18:00:00" && after.room === "P.501", `buổi ${s.no} dời sang ${moveTo}, 18:00, P.501`);
  const ag = (await T.rpc("lecturer_agenda", { p_from: moveTo, p_to: moveTo })).data.filter((x) => x.kind === "session");
  ok(ag[0]?.start_time === "18:00:00", "Thời khoá biểu dùng giờ dạy bù");

  // Việc từ ảnh chụp
  await p.goto(`${APP}/bo-mon`);
  await p.waitForTimeout(1500);
  await p.getByRole("tab", { name: "Công việc" }).click();
  await p.waitForTimeout(800);
  await p.getByRole("button", { name: /Từ ảnh chụp \(AI\)/ }).click();
  await p.getByLabel("Nội dung cho AI đọc").fill("Phòng Khảo thí: các thầy cô nộp đề thi cuối kỳ MAR421 trước 16h ngày 20/12");
  await p.getByRole("button", { name: "Đọc và tạo việc" }).click();
  await p.waitForTimeout(2500);
  ok(await p.getByRole("dialog").getByRole("textbox").first().inputValue() === "Nộp đề thi cuối kỳ MAR421", "hộp Thêm việc đã điền sẵn tên việc");
  await p.screenshot({ path: path.join(OUT, "7-ai-viec.png") });
  await p.getByRole("button", { name: "Thêm việc" }).last().click();
  await p.waitForTimeout(1500);
  const t = (await T.from("dept_tasks").select("title, priority, due_at, checklist, dept_task_assignees(user_id)").eq("title", "Nộp đề thi cuối kỳ MAR421").single()).data;
  ok(t && t.priority === "high" && t.checklist.length === 3 && t.dept_task_assignees[0]?.user_id === me, "việc đã lưu, giao cho mình, có 3 bước");
  ok(new Date(t.due_at).toISOString() === "2026-12-20T09:00:00.000Z", "hạn 16:00 ngày 20/12 giờ VN");

  ok(errors.length === 0, `không có lỗi JavaScript (${errors.join(" | ")})`);
  await b.close();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
