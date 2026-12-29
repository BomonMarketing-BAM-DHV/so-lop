// POST /api/zalo/webhook — Zalo Bot Platform gửi sự kiện tin nhắn tới đây (0057).
// Header X-Bot-Api-Secret-Token = mã bí mật đã đăng ký bằng setWebhook (zalo_config.secret, database tự kiểm).
// Trả 200 ngay cho Zalo rồi mới đọc tin (after): Gemini có thể mất vài chục giây.
//   /lienket MÃ   liên kết Zalo này với Sổ lớp của giảng viên (mã lấy ở Việc của tôi → Tự động → Zalo Bot)
//   /viec         tóm tắt việc quá hạn / hôm nay / 7 ngày tới
//   /tat, /bat    tắt / bật tóm tắt 8:00 sáng
//   tin khác      (chữ, tin chuyển tiếp, ảnh chụp) → Gemini đọc → Việc của tôi, cùng luồng với email (mail_items nguồn 'zalo')
import { after, connection } from "next/server";
import { AiError, aiConfigured } from "@/lib/ai";
import { PRODUCTION_URL } from "@/lib/brand";
import { json } from "@/lib/r2";
import { anonClient, fetchPhoto, readZalo, sendText, typing, zaloConfigured } from "@/lib/zalo-bot";
import { ackText, digestText, HELP_TEXT, NOT_LINKED_TEXT, parseCommand, parseUpdate, type Digest, type ZaloUpdate } from "@/lib/zalo-bot-text";

export const maxDuration = 300;

const LINK = `${PRODUCTION_URL}/viec`;

export async function POST(req: Request) {
  await connection();
  const secret = (req.headers.get("x-bot-api-secret-token") ?? "").trim();
  if (!/^[0-9a-f]{64}$/.test(secret)) return json({ error: "Sai mã" }, 401);
  const sb = anonClient();
  const { data: ok, error } = await sb.rpc("zalo_hit", { p_secret: secret });
  if (error) return json({ error: "Lỗi database" }, 503);
  if (ok !== true) return json({ error: "Sai mã" }, 401);
  const u = parseUpdate(await req.json().catch(() => null));
  if (!u) return json({ ok: true, skipped: "không phải tin nhắn" });
  after(() => handle(secret, u).catch((e) => console.error("zalo webhook", e)));
  return json({ ok: true });
}

async function handle(secret: string, u: ZaloUpdate) {
  const sb = anonClient();
  const reply = (text: string) => (zaloConfigured() ? sendText(u.chatId, text) : Promise.resolve(false));
  const cmd = parseCommand(u.text);

  if (cmd?.cmd === "giup") return reply(HELP_TEXT);
  if (cmd?.cmd === "lienket") {
    if (cmd.code.length !== 6) return reply("Mã liên kết gồm 6 chữ số, ví dụ: /lienket 123456");
    const { data, error } = await sb.rpc("zalo_link", { p_secret: secret, p_code: cmd.code, p_zalo_user: u.userId, p_chat: u.chatId, p_name: u.name });
    if (error) return reply(/hết hạn|không đúng/.test(error.message) ? "Mã không đúng hoặc đã hết hạn (15 phút). Thầy/cô lấy mã mới ở Sổ lớp rồi gửi lại." : "Chưa liên kết được, thử lại sau ít phút.");
    return reply(`✅ Đã liên kết Zalo này với Sổ lớp của ${data}.\n\n${HELP_TEXT}`);
  }
  if (cmd?.cmd === "tat" || cmd?.cmd === "bat") {
    const { data } = await sb.rpc("zalo_set_digest_by_zalo", { p_secret: secret, p_zalo_user: u.userId, p_on: cmd.cmd === "bat" });
    if (data !== true) return reply(NOT_LINKED_TEXT);
    return reply(cmd.cmd === "bat" ? "Đã bật tin tóm tắt việc lúc 8:00 sáng mỗi ngày." : "Đã tắt tin tóm tắt 8:00 sáng. Gõ /bat để bật lại.");
  }
  if (cmd?.cmd === "viec") {
    const { data, error } = await sb.rpc("zalo_digest", { p_secret: secret, p_zalo_user: u.userId });
    const row = (data as Digest[] | null)?.[0];
    if (error || !row) return reply(NOT_LINKED_TEXT);
    return reply(digestText(row, new Date(), LINK));
  }
  if (!u.text.trim() && !u.photo) {
    return reply("Em chỉ đọc được chữ và ảnh chụp. Thầy/cô chuyển tiếp tin giao việc, hoặc gửi ảnh chụp màn hình tin nhắn.");
  }

  // Tin giao việc: ghi vào hàng chờ (như email) rồi đọc
  const { data: ing, error: e1 } = await sb.rpc("zalo_ingest", {
    p_secret: secret, p_zalo_user: u.userId, p_chat: u.chatId, p_message_id: u.messageId,
    p_text: u.text.trim() || "[Ảnh chụp gửi qua Zalo]", p_sender: u.name, p_date: u.date,
  });
  if (e1) return reply("Sổ lớp đang bận, thầy/cô gửi lại tin này sau ít phút giúp em.");
  const r = ing as { linked: boolean; mail_id: string | null; duplicate: boolean; auto: boolean };
  if (!r.linked) return reply(NOT_LINKED_TEXT);
  if (r.duplicate || !r.mail_id) return;
  if (!aiConfigured()) return reply("Đã nhận. Sổ lớp chưa có khoá Gemini nên tin đang chờ đọc ở Việc của tôi.");

  await typing(u.chatId);
  const photo = u.photo ? await fetchPhoto(u.photo) : null;
  if (u.photo && !photo && !u.text.trim()) {
    await sb.rpc("zalo_store", { p_secret: secret, p_mail: r.mail_id, p_summary: null, p_items: [], p_error: null });
    return reply("Em chưa tải được ảnh này. Thầy/cô gửi lại ảnh, hoặc chép chữ trong tin giao việc gửi em.");
  }
  try {
    const res = await readZalo(u, photo);
    const { error: e2 } = await sb.rpc("zalo_store", { p_secret: secret, p_mail: r.mail_id, p_summary: res.summary, p_items: res.items });
    if (e2) throw e2;
    return reply(ackText(res.items, r.auto, LINK));
  } catch (e) {
    const msg = e instanceof AiError ? e.message : "Không đọc được tin này.";
    await sb.rpc("zalo_store", { p_secret: secret, p_mail: r.mail_id, p_summary: null, p_items: null, p_error: msg });
    return reply(`Em chưa đọc được tin này (${msg}). Sổ lớp sẽ tự đọc lại sau ít phút và báo ở chuông thông báo.`);
  }
}
