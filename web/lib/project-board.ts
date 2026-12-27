// "Theo dự án" ở Việc của tôi: mỗi nhóm lớn (vd NCS) là một khối, mỗi hạng mục (danh mục con) là một thẻ.
// Thuần (không gọi database) để kiểm thử được.
import { parseQuick, quickWhen, vnIso } from "./quick-todo";
import { linkOf } from "./repeat";
import { subtreeIds } from "./tree";
import type { ItemType, MyItem } from "./my-items";

export type BoardCard = {
  /** Hạng mục; null = việc gắn thẳng vào nhóm lớn ("Việc chung"). */
  type: ItemType | null;
  items: MyItem[];
};

const byDue = (a: MyItem, b: MyItem) => (a.starts_at ?? "9999").localeCompare(b.starts_at ?? "9999") || a.created_at.localeCompare(b.created_at);

/** Chia việc của một nhóm lớn vào các thẻ hạng mục (việc ở mục cháu gom vào thẻ hạng mục cha của nó). */
export function boardOf(groupId: string, types: ItemType[], items: MyItem[]): BoardCard[] {
  const kids = types.filter((t) => t.parent_id === groupId && !t.hidden).sort((a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name, "vi"));
  const cards: BoardCard[] = kids.map((t) => {
    const ids = subtreeIds(t.id, types);
    return { type: t, items: items.filter((i) => i.type_id && ids.has(i.type_id)).sort(byDue) };
  });
  const own = items.filter((i) => i.type_id === groupId).sort(byDue);
  return own.length ? [{ type: null, items: own }, ...cards] : cards;
}

/** Nhóm lớn: danh mục gốc đang hiện có mục con hoặc có việc. */
export function groupsOf(types: ItemType[], items: Pick<MyItem, "type_id">[]): ItemType[] {
  const used = new Set(items.map((i) => i.type_id));
  return types
    .filter((t) => !t.parent_id && !t.hidden && (types.some((k) => k.parent_id === t.id && !k.hidden) || used.has(t.id)))
    .sort((a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name, "vi"));
}

/** Câu gõ trong thẻ: "Bài 2 t6 9h https://…" → tên, hạn (tuỳ chọn), link nộp. Không gõ ngày = không có hạn. */
export function parseCardInput(text: string, today: string) {
  const link = linkOf(text);
  const rest = link ? text.replace(link, " ").replace(/\s+/g, " ").trim() : text.trim();
  const p = parseQuick(rest || link || "", today);
  const w = quickWhen(p, null, today);
  return { title: (p.title || rest || link || "").trim(), starts_at: w.starts_at, all_day: w.all_day, priority: p.priority, location: link };
}

/** Ngày (yyyy-mm-dd) + giờ (HH:MM, tuỳ chọn) của một lần ghi chỉ tiêu. Không ngày → không lên lịch. */
export function entryWhen(day: string | null | undefined, time: string | null | undefined): { starts_at: string | null; all_day: boolean } {
  if (!day) return { starts_at: null, all_day: false };
  return time ? { starts_at: vnIso(day, time), all_day: false } : { starts_at: vnIso(day, "23:59"), all_day: true };
}

/** Ô chỉ tiêu: các lần đã ghi (đã dự trước, theo ngày), rồi số ô còn trống tới chỉ tiêu. */
export function slotsOf(items: MyItem[], target: number) {
  const done = items.filter((i) => i.done_at).sort(byDue);
  const planned = items.filter((i) => !i.done_at).sort(byDue);
  return { done, planned, empty: Math.max(0, target - done.length - planned.length) };
}
