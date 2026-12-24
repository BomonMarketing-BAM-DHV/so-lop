// Planner (Kế hoạch ngày / tuần): gộp lịch dạy, lịch bộ môn, lịch ngoài, hạn chót và Việc của tôi trong một tuần.
// Tải cả tuần một lần (đổi ngày trong tuần không phải tải lại), mỗi nguồn lỗi riêng thì vẫn hiện phần còn lại.
import { fetchAgendaAll, type AgendaItem } from "./agenda";
import { addDays, slotStartKey } from "./schedule";
import type { DeptEvent } from "./dept";
import { fetchBacklog, fetchMyItemsRange, type MyItem } from "./my-items";
import { fetchOutlookEvents, outlookDays, type OutlookEvent } from "./outlook";
import { dedupeOutlook } from "./outlook-dedupe";
import { vnDay } from "./quick-todo";
import { sb } from "./supabase/client";
import { isMissingObject } from "./system-status";

export type PlannerData = {
  /** Buổi dạy, hạn bài tập, hạn nộp điểm, hạn việc bộ môn (không gồm Việc của tôi) */
  agenda: AgendaItem[];
  /** Việc của tôi + sự kiện của tôi có ngày trong tuần */
  mine: MyItem[];
  /** Việc chưa xong quá hạn (trước tuần) hoặc chưa có hạn */
  backlog: MyItem[];
  dept: DeptEvent[];
  outlook: OutlookEvent[];
  /** Nguồn tải lỗi (chữ để báo) */
  failed: string[];
};

/** Lịch bộ môn có mình tham gia (thành phần trống = cả bộ môn). Chưa có bảng → []. */
export async function fetchMyDeptEvents(uid: string, from: string, to: string): Promise<DeptEvent[]> {
  const lo = new Date(`${from}T00:00:00+07:00`).toISOString();
  const hi = new Date(`${addDays(to, 1)}T00:00:00+07:00`).toISOString();
  const { data, error } = await sb()
    .from("dept_events")
    .select("id, department_id, title, kind, starts_at, ends_at, all_day, location, description, participants, created_by")
    .lt("starts_at", hi)
    .or(`starts_at.gte.${lo},ends_at.gte.${lo}`)
    .order("starts_at")
    .limit(300);
  if (error) {
    if (isMissingObject(error)) return [];
    throw error;
  }
  return ((data ?? []) as DeptEvent[]).filter((e) => !e.participants?.length || e.participants.includes(uid));
}

/** Các ngày (giờ VN) một sự kiện bộ môn chiếm, cắt trong [from, to]. */
export function deptEventDays(e: Pick<DeptEvent, "starts_at" | "ends_at">, from: string, to: string): string[] {
  const start = vnDay(e.starts_at);
  const end = e.ends_at ? vnDay(e.ends_at) : start;
  const out: string[] = [];
  for (let d = start < from ? from : start; d <= end && d <= to && out.length < 14; d = addDays(d, 1)) out.push(d);
  return out;
}

export async function fetchPlanner(uid: string | null, from: string, to: string, withOutlook: boolean): Promise<PlannerData> {
  const failed: string[] = [];
  const soft = <T,>(name: string, p: Promise<T>, empty: T) =>
    p.catch((e) => {
      console.error(name, e);
      failed.push(name);
      return empty;
    });
  const [agenda, mine, backlog, dept, outlook] = await Promise.all([
    soft("lịch dạy và hạn chót", fetchAgendaAll(from, to), [] as AgendaItem[]),
    soft("việc của tôi", fetchMyItemsRange(from, to), [] as MyItem[]),
    soft("việc tồn", fetchBacklog(from), [] as MyItem[]),
    uid ? soft("lịch bộ môn", fetchMyDeptEvents(uid, from, to), [] as DeptEvent[]) : Promise.resolve([] as DeptEvent[]),
    withOutlook ? soft("lịch ngoài", fetchOutlookEvents(from, to), [] as OutlookEvent[]) : Promise.resolve([] as OutlookEvent[]),
  ]);
  const rest = agenda.filter((a) => a.kind !== "mine");
  // Lịch ngoài trùng buổi dạy (lịch trường, phòng Teams của buổi học) thì ẩn như trang Thời khoá biểu.
  const shown = dedupeOutlook(outlook, rest).shown;
  return { agenda: rest, mine, backlog, dept, outlook: shown, failed };
}

export type DayEntry =
  | { k: "agenda"; key: string; sort: string; it: AgendaItem }
  | { k: "mine"; key: string; sort: string; it: MyItem }
  | { k: "dept"; key: string; sort: string; ev: DeptEvent }
  | { k: "outlook"; key: string; sort: string; ev: OutlookEvent };

/** Lịch (có giờ) và việc (cần làm) của từng ngày. */
export type DayPlan = { schedule: DayEntry[]; todo: DayEntry[] };

const hm = (iso: string) => new Date(new Date(iso).getTime() + 7 * 3600_000).toISOString().slice(11, 16);

/** Chia dữ liệu tuần theo ngày. Lịch xếp theo giờ; việc: chưa xong trước, có giờ trước, rồi theo tên. */
export function groupByDay(d: PlannerData, days: string[]): Map<string, DayPlan> {
  const m = new Map<string, DayPlan>(days.map((x) => [x, { schedule: [], todo: [] }]));
  const put = (day: string, part: keyof DayPlan, e: DayEntry) => m.get(day)?.[part].push(e);
  for (const it of d.agenda) {
    const e: DayEntry = { k: "agenda", key: `a${it.kind}${it.class_id}${it.session_no ?? ""}${it.assignment_id ?? ""}`, sort: (it.kind === "session" || it.kind === "cancel" ? slotStartKey(it) : it.start_time?.slice(0, 5)) ?? (it.due_at ? hm(it.due_at) : "99"), it };
    put(it.at_date, it.kind === "session" || it.kind === "cancel" ? "schedule" : "todo", e);
  }
  for (const it of d.mine) {
    if (!it.starts_at) continue;
    const e: DayEntry = { k: "mine", key: `m${it.id}`, sort: it.all_day ? "00" : hm(it.starts_at), it };
    put(vnDay(it.starts_at), it.kind === "event" ? "schedule" : "todo", e);
  }
  const first = days[0];
  const last = days[days.length - 1];
  for (const ev of d.dept) {
    deptEventDays(ev, first, last).forEach((day, i) =>
      put(day, ev.kind === "deadline" ? "todo" : "schedule", { k: "dept", key: `d${ev.id}${day}`, sort: ev.all_day || i > 0 ? "00" : hm(ev.starts_at), ev }),
    );
  }
  for (const ev of d.outlook) {
    outlookDays(ev).forEach((day, i) => put(day, "schedule", { k: "outlook", key: `o${ev.id}${day}`, sort: ev.all_day || i > 0 ? "00" : hm(ev.starts_at), ev }));
  }
  const done = (e: DayEntry) => (e.k === "mine" ? !!e.it.done_at : e.k === "agenda" ? e.it.status === "done" : false);
  for (const p of m.values()) {
    p.schedule.sort((a, b) => a.sort.localeCompare(b.sort));
    p.todo.sort((a, b) => Number(done(a)) - Number(done(b)) || a.sort.localeCompare(b.sort));
  }
  return m;
}

/** Số việc chưa xong trong ngày (chấm trên dải ngày). */
export function openCount(p: DayPlan | undefined) {
  if (!p) return 0;
  return p.todo.filter((e) => (e.k === "mine" ? !e.it.done_at : e.k === "agenda" ? e.it.status !== "done" : true)).length;
}
