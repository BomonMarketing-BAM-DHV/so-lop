// Biến danh sách thay đổi lịch (AI đọc từ thông báo nghỉ / bù / đổi phòng) thành các lệnh sửa buổi học.
import { xhWord } from "@/lib/xung-ho";
// Hàm thuần, không gọi mạng: có kiểm thử ở tests/schedule-ai.test.ts.

export type ChangeAction = "doi_ngay" | "nghi" | "bu" | "doi_phong" | "doi_gio";
export type Change = {
  section_code: string; action: ChangeAction; date: string | null; new_date: string | null; session_no: number | null;
  start_time: string | null; end_time: string | null; period_from: number | null; period_to: number | null; room: string | null; note: string | null;
};
export type Sess = {
  id: string; no: number; date: string | null; room: string | null;
  start_time: string | null; end_time: string | null; period_from: number | null; period_to: number | null; note: string | null;
  /** Số lượt điểm danh đã có của buổi (để cảnh báo báo nghỉ nhầm buổi đã dạy). */
  marked?: number;
};
export type Cls = { id: string; section_code: string; course_name: string; sessions: Sess[] };
export type SessPatch = Partial<Pick<Sess, "date" | "room" | "start_time" | "end_time" | "period_from" | "period_to" | "note">>;
export type PlanItem = {
  i: number; change: Change; cls: Cls | null; session: Sess | null; patch: SessPatch | null; problem: string | null;
  /** Dòng có vẻ nhầm (báo nghỉ buổi đã điểm danh / đã qua): hộp xem trước bỏ tick sẵn và tô vàng. */
  warn?: string | null;
};

/** Loại dòng ở Lịch nghỉ / bù (0043) của một thay đổi AI đọc được. */
export const moveKindOf = (a: ChangeAction): "nghi" | "doi_phong" | "doi_gio" => (a === "doi_phong" ? "doi_phong" : a === "doi_gio" ? "doi_gio" : "nghi");

export const ACTION_LABEL: Record<ChangeAction, string> = {
  doi_ngay: "Nghỉ + dạy bù", nghi: "Nghỉ (chưa có ngày bù)", bu: "Dạy bù", doi_phong: "Đổi phòng", doi_gio: "Đổi giờ",
};
const dm = (d: string | null) => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}` : "?");
const norm = (s: string) => s.replace(/\s+/g, "").toUpperCase();

export function findClass(classes: Cls[], code: string): Cls | null {
  const c = norm(code);
  if (!c) return null;
  return classes.find((x) => norm(x.section_code) === c)
    ?? (classes.filter((x) => norm(x.section_code).includes(c) || c.includes(norm(x.section_code))).length === 1
      ? classes.find((x) => norm(x.section_code).includes(c) || c.includes(norm(x.section_code)))!
      : null);
}

function timePatch(ch: Change): SessPatch {
  const p: SessPatch = {};
  if (ch.start_time) p.start_time = ch.start_time;
  if (ch.end_time) p.end_time = ch.end_time;
  if (ch.period_from) {
    p.period_from = ch.period_from;
    p.period_to = ch.period_to ?? ch.period_from;
  }
  if (ch.room) p.room = ch.room;
  return p;
}

/** Lập kế hoạch sửa buổi học. Mỗi buổi chỉ bị sửa 1 lần; "bù" ghép với buổi "nghỉ" trong cùng thông báo hoặc buổi đang chờ bù. */
export function planChanges(classes: Cls[], changes: Change[], today?: string): PlanItem[] {
  const used = new Set<string>();
  const items: PlanItem[] = changes.map((change, i) => ({ i, change, cls: findClass(classes, change.section_code), session: null, patch: null, problem: null }));
  const byDate = (c: Cls, ch: Change) => {
    if (ch.session_no) return c.sessions.find((s) => s.no === ch.session_no) ?? null;
    return c.sessions.find((s) => s.date === ch.date) ?? null;
  };
  for (const it of items) {
    const { change: ch, cls } = it;
    if (!cls) { it.problem = `Không có lớp ${ch.section_code} trong Sổ lớp của ${xhWord()}.`; continue; }
    if (ch.action === "bu") continue; // xử lý sau, để ghép với buổi nghỉ
    const s = byDate(cls, ch);
    if (!s) { it.problem = `Lớp ${cls.section_code} không có buổi nào ngày ${dm(ch.date)}.`; continue; }
    if (used.has(s.id)) { it.problem = `Buổi ${s.no} đã có thay đổi khác ở trên.`; continue; }
    if (ch.action === "doi_ngay" || ch.action === "nghi") {
      const w: string[] = [];
      if (s.marked) w.push(`buổi này đã có ${s.marked} lượt điểm danh`);
      if (today && s.date && s.date < today) w.push("ngày này đã qua");
      if (w.length) it.warn = `Kiểm tra lại: ${w.join(", ")}. Lớp ${cls.section_code} có đúng là nghỉ ${dm(s.date)} không?`;
    }
    if (ch.action === "doi_ngay") {
      if (!ch.new_date) { it.problem = "Thiếu ngày dạy bù."; continue; }
      it.patch = { date: ch.new_date, ...timePatch(ch), note: `Dạy bù cho buổi nghỉ ${dm(s.date)}` };
    } else if (ch.action === "nghi") {
      it.patch = { date: null, note: `Nghỉ ${dm(s.date)}, chưa có lịch bù` };
    } else if (ch.action === "doi_phong") {
      if (!ch.room) { it.problem = "Thiếu phòng mới."; continue; }
      it.patch = { room: ch.room, note: `Đổi phòng ${dm(s.date)}` };
    } else {
      const p = timePatch(ch);
      if (!Object.keys(p).length) { it.problem = "Thiếu giờ / tiết mới."; continue; }
      it.patch = { ...p, note: `Đổi giờ ${dm(s.date)}` };
    }
    it.session = s;
    used.add(s.id);
  }
  for (const it of items) {
    const { change: ch, cls } = it;
    if (!cls || ch.action !== "bu") continue;
    const day = ch.new_date ?? ch.date;
    if (!day) { it.problem = "Thiếu ngày dạy bù."; continue; }
    // 1) buổi "nghỉ" trong cùng thông báo  2) buổi đang chờ bù (chưa có ngày)
    const pair = items.find((x) => x.cls?.id === cls.id && x.change.action === "nghi" && x.session && x.patch?.date === null && !x.problem);
    if (pair) {
      it.session = pair.session;
      it.patch = { date: day, ...timePatch(ch), note: `Dạy bù cho buổi nghỉ ${dm(pair.session!.date)}` };
      pair.problem = `Gộp với dòng dạy bù ${dm(day)} bên dưới.`;
      pair.patch = null;
      continue;
    }
    const wait = cls.sessions.filter((s) => !s.date && !used.has(s.id)).sort((a, b) => a.no - b.no)[0];
    if (!wait) { it.problem = `Lớp ${cls.section_code} không có buổi nào đang chờ dạy bù.`; continue; }
    it.session = wait;
    const off = wait.note?.match(/[Nn]ghỉ (\d{2}\/\d{2})/)?.[1];
    it.patch = { date: day, ...timePatch(ch), note: off ? `Dạy bù cho buổi nghỉ ${off}` : `Dạy bù${wait.note ? ` (${wait.note})` : ""}` };
    used.add(wait.id);
  }
  return items;
}

/** "Buổi 5 · 17/12 → 26/12 · 07:30–10:00 · P.301" */
export function describe(it: PlanItem): string {
  const s = it.session, p = it.patch;
  if (!s || !p) return "";
  const parts = [`Buổi ${s.no}`];
  if ("date" in p) parts.push(p.date ? `${s.date ? dm(s.date) : "chưa có ngày"} → ${dm(p.date)}` : `${dm(s.date)} → nghỉ, chờ bù`);
  else parts.push(dm(s.date));
  if (p.start_time) parts.push(`${p.start_time}${p.end_time ? `–${p.end_time}` : ""}`);
  if (p.period_from) parts.push(`tiết ${p.period_from}${p.period_to && p.period_to !== p.period_from ? `–${p.period_to}` : ""}`);
  if (p.room) parts.push(`phòng ${p.room}`);
  return parts.join(" · ");
}
