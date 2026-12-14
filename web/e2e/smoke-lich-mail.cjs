// Bấm thử "lịch + email tự động" (0019). CHỈ chạy trên Supabase LOCAL, sau smoke-dot-cai-tien.cjs
// (cần admin@example.com "GV Quản trị"), app chạy với Gemini GIẢ (e2e/gemini-mock.cjs).
// Kiểm: /api/mail/inbound (mã sai, email công việc → việc + lịch, quảng cáo → bỏ, lời mời .ics → lịch, gửi trùng),
// trang Việc của tôi (tick xong, thêm tay, Đọc email (AI) → xem trước → lưu, chờ duyệt → duyệt), script Gmail có mã,
// Thời khoá biểu hiện Việc của tôi, chuông nhắc, /api/calendar/cron (mã sai / mã đúng), iPhone không tràn ngang.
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
const ics = (d) => `BEGIN:VCALENDAR\r\nVERSION:2.0\r\nMETHOD:REQUEST\r\nBEGIN:VEVENT\r\nUID:e2e-hoi-thao\r\nDTSTART:${d}T020000Z\r\nDTEND:${d}T040000Z\r\nSUMMARY:Hội thảo khoa học cấp trường\r\nLOCATION:Hội trường B\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n`;

async function login(p, email) {
  await p.goto(APP);
  await p.getByLabel("Email").fill(email);
  await p.getByLabel("Mật khẩu").fill("matkhau123");
  await p.getByRole("button", { name: "Đăng nhập" }).click();
  await p.waitForTimeout(2000);
}
const inbound = (token, messages) => fetch(`${APP}/api/mail/inbound`, {
  method: "POST", headers: { "Content-Type": "application/json", "x-solop-token": token }, body: JSON.stringify({ source: "gmail", messages }),
});

(async () => {
  const T = createClient(API, KEY, { auth: { persistSession: false } });
  await T.auth.signInWithPassword({ email: "admin@example.com", password: "matkhau123" });

  const b = await chromium.launch();
  const errors = [];
  const ctx = await b.newContext({ viewport: { width: 1360, height: 900 } });
  await ctx.grantPermissions(["clipboard-read", "clipboard-write"], { origin: APP });
  const p = await ctx.newPage();
  p.on("pageerror", (e) => errors.push(String(e)));
  await login(p, "admin@example.com");

  // ===== Việc của tôi: bật nhận email =====
  await p.goto(`${APP}/viec`);
  await p.waitForTimeout(1500);
  ok(await p.getByRole("heading", { name: "Việc của tôi" }).isVisible(), "trang Việc của tôi mở được (menu có mục mới)");
  ok(await p.getByRole("link", { name: /Việc của tôi/ }).first().isVisible(), "thanh menu có Việc của tôi");
  await p.getByRole("button", { name: /Bật: tạo mã nhận email/ }).click();
  await p.waitForTimeout(1200);
  const token = (await T.from("mail_inboxes").select("token").single()).data.token;
  ok(/^[0-9a-f]{64}$/.test(token), "tạo mã nhận email");
  await p.getByText("Xem script").click();
  const script = await p.locator("pre").textContent();
  ok(script.includes(token) && script.includes("/api/mail/inbound") && script.includes("function caiDat"), "script Gmail có sẵn mã + địa chỉ");
  new Function(script); // cú pháp JavaScript hợp lệ (Apps Script)
  await p.getByRole("button", { name: "Chép script" }).click();
  ok((await p.evaluate(() => navigator.clipboard.readText())).includes(token), "nút Chép script chép đúng nội dung");

  // ===== /api/mail/inbound =====
  const bad = await inbound("0".repeat(64), [{ id: "x", subject: "x", text: "x" }]);
  ok(bad.status === 401, "mã sai bị từ chối");
  const day = (n) => new Date(Date.now() + n * 86400e3).toISOString().slice(0, 10).replace(/-/g, "");
  const msgs = [
    { id: "e2e-1", from: "Phòng Khảo thí <pkt@example.edu.vn>", subject: "Nộp đề thi + họp khoa", date: new Date().toISOString(), text: "Kính gửi quý thầy cô..." },
    { id: "e2e-2", from: "Shop <ads@example.com>", subject: "Khuyến mãi cuối năm", date: new Date().toISOString(), text: "Giảm giá 50% khuyến mãi" },
    { id: "e2e-3", from: "Văn phòng trường <vp@example.edu.vn>", subject: "Mời dự hội thảo", date: new Date().toISOString(), text: "Thư mời", ics: [ics(day(5))] },
  ];
  const r1 = await (await inbound(token, msgs)).json();
  ok(r1.new === 3 && r1.created === 3, `nhận 3 email, tạo 3 mục (${JSON.stringify(r1)})`);
  const r2 = await (await inbound(token, msgs)).json();
  ok(r2.new === 0, "gửi trùng email không tạo thêm");
  const items = (await T.from("my_items").select("kind, title, source, location")).data;
  ok(items.some((i) => i.kind === "task" && i.title === "Nộp đề thi cuối kỳ MAR421"), "email công việc → việc có hạn");
  ok(items.some((i) => i.kind === "event" && i.title === "Họp khoa đầu học kỳ" && i.location === "Phòng A.201"), "email mời họp → lịch có giờ, phòng");
  ok(items.some((i) => i.source === "ics" && i.title === "Hội thảo khoa học cấp trường"), "lời mời .ics → lịch (không qua AI)");
  const mails = (await T.from("mail_items").select("subject, status, body, created_count")).data;
  ok(mails.find((m) => m.subject === "Khuyến mãi cuối năm").created_count === 0, "thư quảng cáo: không tạo việc");
  ok(mails.every((m) => m.body === null), "nội dung email không còn lưu sau khi đọc");
  ok((await T.from("notifications").select("title").like("ref_id", "mail:%")).data.length >= 2, "chuông báo việc mới từ email");

  // ===== Trang Việc của tôi =====
  await p.reload();
  await p.waitForTimeout(1800);
  ok(await p.getByText("Nộp đề thi cuối kỳ MAR421").isVisible(), "Việc cần làm hiện việc từ email");
  ok(await p.getByText("Họp khoa đầu học kỳ").isVisible() && await p.getByText("Hội thảo khoa học cấp trường").isVisible(), "Lịch sắp tới hiện 2 sự kiện");
  ok(await p.getByText("Khuyến mãi cuối năm").isVisible(), "Email đã đọc hiện cả thư bỏ qua");
  await p.screenshot({ path: path.join(OUT, "30-viec-cua-toi.png"), fullPage: true });
  await p.getByLabel("Xong: Nộp đề thi cuối kỳ MAR421").check();
  await p.waitForTimeout(1000);
  ok(!!(await T.from("my_items").select("done_at").eq("title", "Nộp đề thi cuối kỳ MAR421").single()).data.done_at, "tick xong việc");

  // Thêm tay
  await p.getByRole("button", { name: /Thêm việc \/ lịch/ }).click();
  await p.getByLabel("Tên").fill("Chấm tiểu luận lớp DEMO01");
  await p.getByLabel("Hạn chót").fill(`${new Date(Date.now() + 7 * 3600e3 + 86400e3).toISOString().slice(0, 10)}T09:00`);
  await p.getByRole("button", { name: /Lưu 1 mục/ }).click();
  await p.waitForTimeout(1200);
  ok(await p.getByText("Chấm tiểu luận lớp DEMO01").isVisible(), "thêm việc bằng tay");

  // Đọc email (AI) dán tay
  await p.getByRole("button", { name: /Đọc email \(AI\)/ }).click();
  await p.getByLabel("Nội dung email").fill("Kính gửi thầy cô, đề nghị nộp đề thi trước 16h ...");
  await p.getByRole("button", { name: /Tìm việc \+ lịch/ }).click();
  await p.getByRole("button", { name: /Lưu 2 mục/ }).waitFor({ timeout: 8000 });
  ok(await p.getByRole("dialog").getByRole("textbox", { name: "Tên" }).first().inputValue() === "Nộp đề thi cuối kỳ MAR421", "AI đọc email dán tay → xem trước 2 mục");
  await p.getByLabel("Chọn mục 2").uncheck();
  await p.getByRole("button", { name: /Lưu 1 mục/ }).click();
  await p.waitForTimeout(1200);
  ok((await T.from("my_items").select("id").eq("title", "Nộp đề thi cuối kỳ MAR421")).data.length === 2, "chỉ lưu mục đã chọn");

  // Tắt tự tạo → chờ duyệt
  await p.getByText(/Tự tạo việc \/ lịch luôn/).click();
  await p.waitForTimeout(800);
  ok((await T.from("mail_inboxes").select("auto_create").single()).data.auto_create === false, "tắt tự tạo việc");
  await inbound(token, [{ id: "e2e-4", from: "Khoa <k@example.edu.vn>", subject: "Họp giao ban", date: new Date().toISOString(), text: "Mời họp" }]);
  await p.reload();
  await p.waitForTimeout(1800);
  ok(await p.getByText("1 chờ duyệt").isVisible(), "email mới nằm ở chờ duyệt");
  await p.getByRole("button", { name: /Xem 2 mục/ }).click();
  await p.getByRole("button", { name: /Lưu 2 mục/ }).click();
  await p.waitForTimeout(1500);
  ok((await T.from("mail_items").select("status").eq("message_id", "e2e-4").single()).data.status === "done", "duyệt email → tạo việc, đánh dấu xong");

  // ===== Thời khoá biểu + chuông =====
  await p.goto(`${APP}/lich`);
  await p.waitForTimeout(2500);
  const hasWeek = await p.getByText("Họp khoa đầu học kỳ").first().isVisible().catch(() => false);
  if (!hasWeek) { await p.getByRole("tab", { name: "Tháng" }).click(); await p.waitForTimeout(1500); }
  ok(await p.getByText("Họp khoa đầu học kỳ").first().isVisible(), "Thời khoá biểu hiện lịch họp từ email");
  await p.screenshot({ path: path.join(OUT, "31-lich-viec.png") });
  await T.from("my_items").insert({ kind: "task", title: "Gửi minh chứng kiểm định", starts_at: new Date(Date.now() + 3 * 3600e3).toISOString() });
  ok((await T.rpc("refresh_item_reminders")).data === 1, "nhắc hạn việc trong 24 giờ tới");

  // ===== Cài đặt: nguồn lịch của trường =====
  await p.goto(`${APP}/cai-dat`);
  await p.waitForTimeout(1500);
  await p.getByRole("tab", { name: "Lịch sự kiện của trường" }).click();
  ok(await p.getByText("Lịch sự kiện do trường / khoa tạo").isVisible(), "Cài đặt có hướng dẫn lịch sự kiện của trường");

  // ===== /api/calendar/cron =====
  await T.from("calendar_feeds").insert({ name: "Lịch nội bộ", url: "https://localhost/lich.ics" });
  const c0 = await fetch(`${APP}/api/calendar/cron`, { method: "POST", headers: { "x-push-secret": "0".repeat(64) } });
  ok(c0.status === 401, "calendar/cron với mã sai bị từ chối");
  const secret = psql("select secret from push_config");
  const c1 = await (await fetch(`${APP}/api/calendar/cron`, { method: "POST", headers: { "x-push-secret": secret } })).json();
  ok(c1.feeds >= 1 && c1.failed >= 1, `calendar/cron chạy với mã đúng (${JSON.stringify(c1)})`);
  ok(/công khai/.test((await T.from("calendar_feeds").select("last_error").eq("name", "Lịch nội bộ").single()).data.last_error ?? ""), "link nội bộ bị chặn, ghi lỗi cho giảng viên thấy");
  ok(psql("select count(*) from cron.job where jobname = 'so-lop-calendar'") === "1", "lịch pg_cron so-lop-calendar đã tạo");

  // ===== iPhone =====
  const mctx = await b.newContext({ ...devices["iPhone 13"] });
  const m = await mctx.newPage();
  m.on("pageerror", (e) => errors.push(String(e)));
  await login(m, "admin@example.com");
  await m.goto(`${APP}/viec`);
  await m.waitForTimeout(2000);
  const over = await m.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  ok(over <= 1, `iPhone: Việc của tôi không tràn ngang (${over}px)`);
  ok(await m.getByRole("link", { name: "Việc" }).isVisible(), "iPhone: thanh dưới có mục Việc");
  await m.screenshot({ path: path.join(OUT, "32-ip-viec.png"), fullPage: true });

  ok(errors.length === 0, `không lỗi JavaScript (${errors.join(" | ")})`);
  await b.close();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
