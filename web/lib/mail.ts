// Phía MÁY CHỦ: đọc 1 email (hoặc file lịch .ics đính kèm) thành các mục cho "Việc của tôi" (0019).
import "server-only";
import { extractMail, type AiOptions, type MailDraft } from "./ai";
import { todayVNText } from "./ai-route";
import { parseIcs } from "./ics";

export type ItemDraft = {
  kind: "task" | "event";
  title: string;
  notes: string | null;
  starts_at: string | null;
  ends_at: string | null;
  all_day: boolean;
  location: string | null;
  priority: "normal" | "high" | "urgent";
  source?: "mail" | "ics";
};

export type MailInput = { subject?: string | null; from?: string | null; date?: string | null; text?: string | null; ics?: string[] | null };

/** "2026-12-20" + "14:00" giờ Việt Nam → ISO. Việc chỉ có ngày → 17:00; sự kiện chỉ có ngày → cả ngày. */
export function vnIso(date: string, time: string | null) {
  return new Date(`${date}T${time ?? "00:00"}:00+07:00`).toISOString();
}

const okDate = (s: string | null) => (s && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00+07:00`)) ? s : null);
const okTime = (s: string | null) => (s && /^([01]\d|2[0-3]):[0-5]\d$/.test(s) ? s : null);

export function draftToItems(d: MailDraft): ItemDraft[] {
  if (!d.relevant) return [];
  // AI đôi khi trả ngày / giờ sai (vd 25:00, 2026-02-30): bỏ phần sai, không để cả thư lỗi.
  return d.items.map((i) => ({ ...i, date: okDate(i.date), time: okTime(i.time), end_time: okTime(i.end_time) })).flatMap((i): ItemDraft[] => {
    const title = i.title.replace(/\s+/g, " ").trim().slice(0, 300);
    if (!title) return [];
    if (i.kind === "event") {
      if (!i.date) return [{ kind: "task", title, notes: i.notes, starts_at: null, ends_at: null, all_day: false, location: i.location, priority: i.priority }];
      const start = vnIso(i.date, i.time);
      const end = i.time && i.end_time && i.end_time > i.time ? vnIso(i.date, i.end_time) : null;
      return [{ kind: "event", title, notes: i.notes, starts_at: start, ends_at: i.time ? end : vnIso(i.date, "23:59"), all_day: !i.time, location: i.location, priority: i.priority }];
    }
    return [{ kind: "task", title, notes: i.notes, starts_at: i.date ? vnIso(i.date, i.time ?? "17:00") : null, ends_at: null, all_day: false, location: i.location, priority: i.priority }];
  });
}

/** Lời mời họp (.ics đính kèm): lấy thẳng, không cần AI. Chỉ lấy sự kiện từ hôm qua trở đi, tối đa 10. */
export function icsToItems(ics: string[]): ItemDraft[] {
  const since = Date.now() - 24 * 3600e3;
  const out: ItemDraft[] = [];
  for (const body of ics) {
    let evs;
    try {
      evs = parseIcs(body);
    } catch {
      continue;
    }
    for (const e of evs) {
      if (new Date(e.starts_at).getTime() < since) continue;
      out.push({ kind: "event", title: e.title.slice(0, 300), notes: e.description?.slice(0, 1000) ?? null, starts_at: e.starts_at, ends_at: e.ends_at,
        all_day: e.all_day, location: e.location, priority: "normal", source: "ics" });
      if (out.length >= 10) return out;
    }
  }
  return out;
}

/** Gọn nội dung email trước khi gửi AI (bớt lượt / token): bỏ link dài, dòng trống thừa, khoảng trắng lặp;
 *  cắt bớt phần trích dẫn thư cũ (dòng "> ...") khi thư mới đã đủ dài; tối đa 8000 ký tự. */
export function compactMailText(t: string): string {
  let s = t.replace(/\r\n?/g, "\n").replace(/https?:\/\/([^\s/<>"]+)[^\s<>"]*/g, (_, host: string) => `[link ${host}]`);
  const lines = s.split("\n");
  const own = lines.filter((l) => !/^\s*>/.test(l));
  if (own.join("").replace(/\s/g, "").length > 300) s = own.join("\n");
  s = s.replace(/[ \t\u00a0]+/g, " ").replace(/ *\n */g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  return s.length > 8000 ? `${s.slice(0, 8000)}\n[...đã cắt bớt]` : s;
}

/** Đọc 1 email: có .ics thì lấy lịch trong đó; còn lại cho Gemini đọc. Trả tóm tắt + các mục. */
export async function readMail(m: MailInput, opts: AiOptions = {}): Promise<{ summary: string | null; items: ItemDraft[] }> {
  const fromIcs = m.ics?.length ? icsToItems(m.ics) : [];
  if (fromIcs.length) return { summary: m.subject ? `Lời mời: ${m.subject}` : "Lời mời lịch", items: fromIcs };
  const text = [`Người gửi: ${m.from ?? ""}`, `Tiêu đề: ${m.subject ?? ""}`, `Ngày gửi: ${m.date ?? ""}`, "", compactMailText(m.text ?? "")].join("\n");
  const sent = m.date ? new Date(m.date) : null;
  const sentText = sent && !isNaN(+sent) ? new Date(+sent + 7 * 3600e3).toISOString().slice(0, 16).replace("T", " ") : null;
  const d = await extractMail([{ kind: "text", text }], todayVNText(), sentText, { fast: true, ...opts });
  return { summary: d.summary, items: draftToItems(d) };
}
