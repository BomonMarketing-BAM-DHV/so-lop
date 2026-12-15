"use client";
// TẠM: xem thử trình sửa đầu mục với dữ liệu giả. Xoá trước khi merge.
import { useState } from "react";
import { TypeFilter, TypeBadge } from "@/components/my-work-extra";
import { TreeEditor } from "@/components/tree-editor";
import type { ItemType } from "@/lib/my-items";

const T = (id: string, name: string, sort_order: number, parent_id: string | null = null, color: ItemType["color"] = "cyan", hidden = false): ItemType =>
  ({ id, name, sort_order, parent_id, color, in_report: false, hidden });
const START = [
  T("gd", "Giảng dạy", 0, null, "cyan"), T("sb", "Soạn bài", 0, "gd"), T("cb", "Chấm bài", 1, "gd"),
  T("nc", "Nghiên cứu", 1, null, "violet"), T("bb", "Bài báo", 0, "nc", "violet"), T("ht", "Hội thảo", 0, "bb", "violet"),
  T("tn", "Trong nước", 0, "ht", "violet"), T("qt", "Quốc tế", 1, "ht", "violet"), T("dt", "Đề tài", 1, "nc", "violet"),
  T("hc", "Học cá nhân", 2, null, "emerald"), T("cu", "Mục cũ", 3, null, "amber", true),
];

export default function Page() {
  const [types, setTypes] = useState(START);
  const [filter, setFilter] = useState("ht");
  const run = async (fn: () => Promise<unknown>) => { await fn(); return true; };
  const patch = (id: string, p: Partial<ItemType>) => setTypes((x) => x.map((t) => (t.id === id ? { ...t, ...p } : t)));
  const byId = new Map(types.map((t) => [t.id, t]));
  return (
    <main className="mx-auto max-w-2xl space-y-4 p-4">
      <h1 className="text-lg font-semibold">Xem thử: danh mục việc nhiều cấp (dữ liệu giả)</h1>
      <TypeFilter types={types} value={filter} onChange={setFilter} onManage={() => {}} />
      <TypeBadge type={byId.get("tn")} typeOf={byId} />
      <TreeEditor<ItemType>
        nodes={types} run={run} noun="danh mục" itemNoun="việc" countOf={(id) => (id === "bb" ? 3 : 0)}
        ops={{
          add: async (p, name, sort_order) => setTypes((x) => [...x, T(Math.random().toString(36).slice(2), name, sort_order, p?.id ?? null, p?.color ?? "cyan")]),
          rename: async (t, name) => patch(t.id, { name }),
          setColor: async (t, color) => patch(t.id, { color }),
          setHidden: async (t, hidden) => patch(t.id, { hidden }),
          setParent: async (t, parent_id, sort_order) => patch(t.id, { parent_id, sort_order }),
          reorder: async (ids) => setTypes((x) => x.map((t) => (ids.includes(t.id) ? { ...t, sort_order: ids.indexOf(t.id) } : t))),
          remove: async (t) => setTypes((x) => x.filter((y) => y.id !== t.id && y.parent_id !== t.id)),
        }}
      />
    </main>
  );
}
