// Zalo Bot (0057): đọc sự kiện webhook, nhận lệnh, soạn tin trả lời / tóm tắt 8 giờ sáng. Không gọi mạng (kiểm thử được).
// Tài liệu Zalo Bot Platform: sự kiện message.text.received / message.image.received …, trường from.id, from.display_name,
// chat.id, chat.chat_type, text, message_id, date; sendMessage nhận text 1–2000 ký tự.

export type ZaloUpdate = {
  event: string;
  messageId: string;
  userId: string;
  name: string | null;
  chatId: string;
  chatType: string | null;
  text: string;
  photo: string | null;
  date: string | null;
};

const str = (v: unknown) => (typeof v === "string" ? v : typeof v === "number" ? String(v) : null);
const obj = (v: unknown): Record<string, unknown> | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null);

/** Zalo có thể bọc sự kiện trong { ok, result } hoặc gửi thẳng; ảnh có thể ở photo / photo_url / url. */
export function parseUpdate(body: unknown): ZaloUpdate | null {
  const root = obj(body);
  if (!root) return null;
  const r = obj(root.result) ?? root;
  const m = obj(r.message);
  if (!m) return null;
  const from = obj(m.from);
  const chat = obj(m.chat);
  const userId = str(from?.id);
  const messageId = str(m.message_id);
  if (!userId || !messageId) return null;
  if (from?.is_bot === true) return null;
  const photoRaw = m.photo_url ?? m.photo ?? m.url;
  const photoArr = Array.isArray(photoRaw) ? photoRaw.map((p) => str(obj(p)?.url ?? p)).filter(Boolean) : [];
  const photo = str(photoRaw) ?? (photoArr.length ? photoArr[photoArr.length - 1]! : null);
  const d = m.date;
  const date = typeof d === "number" ? new Date(d > 1e12 ? d : d * 1000).toISOString() : str(d) && !Number.isNaN(Date.parse(str(d)!)) ? new Date(str(d)!).toISOString() : null;
  return {
    event: str(r.event_name) ?? "",
    messageId,
    userId,
    name: str(from?.display_name),
    chatId: str(chat?.id) ?? userId,
    chatType: str(chat?.chat_type),
    text: (str(m.text) ?? str(m.caption) ?? "").slice(0, 20000),
    photo: photo && /^https:\/\//.test(photo) ? photo : null,
    date,
  };
}

export type Command = { cmd: "lienket"; code: string } | { cmd: "viec" } | { cmd: "giup" } | { cmd: "tat" } | { cmd: "bat" };

/** Lệnh gõ trên Zalo: /lienket 123456, /viec, /giup (hoặc /start, /help), /tat, /bat. Không dấu, không phân biệt hoa thường. */
export function parseCommand(text: string): Command | null {
  const t = text.trim().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/gi, "d").toLowerCase();
  const m = /^\/([a-z]+)\s*([\s\S]*)$/.exec(t);
  if (!m) return null;
  const [, c, rest] = m;
  if (c === "lienket" || c === "link") {
    const code = rest.replace(/\D/g, "");
    return { cmd: "lienket", code };
  }
  if (c === "viec" || c === "homnay") return { cmd: "viec" };
  if (c === "giup" || c === "help" || c === "start" || c === "huongdan") return { cmd: "giup" };
  if (c === "tat") return { cmd: "tat" };
  if (c === "bat") return { cmd: "bat" };
  return null;
}

/** Cắt tin dài thành nhiều tin ≤ max ký tự (Zalo nhận 1–2000), ưu tiên cắt ở xuống dòng. */
export function splitText(text: string, max = 1900): string[] {
  const out: string[] = [];
  let s = text.trim();
  while (s.length > max) {
    let at = s.lastIndexOf("\n", max);
    if (at < max / 2) at = s.lastIndexOf(" ", max);
    if (at < max / 2) at = max;
    out.push(s.slice(0, at).trimEnd());
    s = s.slice(at).trimStart();
  }
  if (s) out.push(s);
  return out;
}

const DOW = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"];
const vn = (iso: string) => new Date(new Date(iso).getTime() + 7 * 3600e3);
/** "T6 02/01" theo giờ Việt Nam */
export function vnDayLabel(iso: string) {
  const d = vn(iso);
  return `${DOW[d.getUTCDay()]} ${String(d.getUTCDate()).padStart(2, "0")}/${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}
/** "17:00" theo giờ Việt Nam */
export function vnHour(iso: string) {
  const d = vn(iso);
  return `${String(d.getUTCHours()).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")}`;
}

const PRIO: Record<string, string> = { urgent: " (gấp)", high: " (quan trọng)" };
type Line = { title: string; at: string | null; priority?: string | null; all_day?: boolean | null; location?: string | null };

export type Digest = { full_name: string | null; overdue: Line[]; today: Line[]; events: Line[]; upcoming: Line[]; dept: Line[]; pending: number };

/** Bản tóm tắt gửi lúc 8:00 (và khi gõ /viec). */
export function digestText(d: Digest, now: Date, link: string): string {
  const head = `☀️ Việc của ${d.full_name?.trim() || "thầy/cô"}, ${vnDayLabel(now.toISOString())}`;
  const block = (title: string, rows: Line[], fmt: (r: Line) => string) =>
    rows.length ? [`${title} (${rows.length}):`, ...rows.map((r) => `• ${fmt(r)}`)].join("\n") : null;
  const due = (r: Line) => `${r.title}${r.at ? `, hạn ${vnHour(r.at)} ${vnDayLabel(r.at)}` : ""}${PRIO[r.priority ?? ""] ?? ""}`;
  const parts = [
    block("⚠️ Quá hạn", d.overdue, due),
    block("📌 Hạn hôm nay", d.today, (r) => `${r.title}${r.at ? `, ${vnHour(r.at)}` : ""}${PRIO[r.priority ?? ""] ?? ""}`),
    block("📅 Lịch hôm nay", d.events, (r) => `${r.all_day || !r.at ? "Cả ngày" : vnHour(r.at)} ${r.title}${r.location ? ` (${r.location})` : ""}`),
    block("🗓️ 7 ngày tới", d.upcoming, due),
    block("👥 Việc bộ môn", d.dept, due),
    d.pending ? `📨 ${d.pending} tin / email AI đã đọc đang chờ thầy/cô duyệt.` : null,
  ].filter(Boolean);
  if (!parts.length) return `${head}\n\nHôm nay không có việc nào quá hạn hay đến hạn trong 7 ngày tới.\n\nXem đầy đủ: ${link}`;
  return [head, ...parts, `Xem đầy đủ, tick xong: ${link}`].join("\n\n");
}

export type SavedItem = { kind: "task" | "event"; title: string; starts_at: string | null; all_day?: boolean; priority?: string };

/** Tin trả lời sau khi AI đọc 1 tin chuyển tiếp. */
export function ackText(items: SavedItem[], auto: boolean, link: string): string {
  if (!items.length) return "Em không thấy việc, hạn chót hay lịch họp nào trong tin này nên chưa ghi gì. Nếu có, thầy/cô nhắn thêm 1 câu, ví dụ: \"Nộp đề thi trước 17h thứ 6\".";
  const rows = items.map((i) => {
    const when = !i.starts_at ? "chưa có hạn" : i.kind === "event" ? (i.all_day ? `cả ngày ${vnDayLabel(i.starts_at)}` : `${vnHour(i.starts_at)} ${vnDayLabel(i.starts_at)}`) : `hạn ${vnHour(i.starts_at)} ${vnDayLabel(i.starts_at)}`;
    return `• ${i.kind === "event" ? "📅 " : ""}${i.title}, ${when}${PRIO[i.priority ?? ""] ?? ""}`;
  });
  return auto
    ? [`✅ Đã ghi ${items.length} mục vào Sổ lớp:`, ...rows, "", `Sửa / tick xong: ${link}`].join("\n")
    : [`📝 AI đề xuất ${items.length} mục, đang chờ thầy/cô duyệt:`, ...rows, "", `Duyệt ở Việc của tôi: ${link}`].join("\n");
}

export const HELP_TEXT = [
  "Trợ lý Sổ lớp trên Zalo:",
  "• Chuyển tiếp (forward) tin giao việc, hoặc gửi ảnh chụp tin nhắn / thông báo: em đọc người giao, việc, hạn chót và ghi vào Việc của tôi.",
  "• /viec: xem việc quá hạn, hôm nay và 7 ngày tới.",
  "• /tat hoặc /bat: tắt / bật tin tóm tắt lúc 8:00 sáng.",
  "• /lienket MÃ: liên kết Zalo này với tài khoản Sổ lớp (lấy mã ở Việc của tôi → Tự động → Zalo Bot).",
].join("\n");

export const NOT_LINKED_TEXT =
  "Tài khoản Zalo này chưa liên kết với Sổ lớp. Giảng viên: mở Sổ lớp → Việc của tôi → Tự động → Zalo Bot → \"Lấy mã liên kết\", rồi nhắn ở đây: /lienket MÃ";

/** Đưa nội dung tin Zalo cho Gemini (dùng chung lời dặn đọc email). */
export function zaloPrompt(u: Pick<ZaloUpdate, "name" | "text" | "date">, hasPhoto: boolean): string {
  const lines = [
    "Kênh: tin nhắn Zalo giảng viên chuyển tiếp (forward) hoặc tự nhắn vào trợ lý. Đây có thể là tin giao việc của đồng nghiệp,",
    "lãnh đạo khoa, phòng ban. Coi như một email gửi cho giảng viên: tìm việc phải làm, hạn chót, lịch họp; ghi người giao vào notes nếu thấy.",
  ];
  if (hasPhoto) lines.push("Kèm ảnh chụp màn hình tin nhắn / thông báo: đọc chữ trong ảnh.");
  lines.push(`Người chuyển vào trợ lý: ${u.name ?? "giảng viên"}`);
  if (u.date) lines.push(`Ngày nhận: ${new Date(new Date(u.date).getTime() + 7 * 3600e3).toISOString().slice(0, 16).replace("T", " ")}`);
  lines.push("", u.text || (hasPhoto ? "(chỉ có ảnh)" : ""));
  return lines.join("\n");
}
