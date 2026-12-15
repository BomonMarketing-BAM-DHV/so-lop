"use client";
// TẠM THỜI: trang xem thử giao diện với dữ liệu giả, sẽ xoá trước khi merge.
import { useState } from "react";
import { ClassTabsEditor } from "@/components/class-tabs-editor";
import { CategoryBadge, withPaths } from "@/components/dept/categories";
import { TreeEditor } from "@/components/tree-editor";
import { applyTabs, type TabPrefs } from "@/lib/class-layout";
import type { Category } from "@/lib/dept";
import { treeOptions } from "@/lib/tree";
import { Card, Select } from "@/components/ui";

const TABS = [
  { key: "diem", label: "Bảng điểm" }, { key: "sv", label: "Sinh viên" }, { key: "diem-danh", label: "Điểm danh" },
  { key: "buoi", label: "Buổi học" }, { key: "muc-rieng", label: "Mục riêng" }, { key: "cai-dat", label: "Cài đặt" },
];
const c = (id: string, name: string, parent: string | null, color: Category["color"], sort: number, hidden = false): Category =>
  ({ id, department_id: "d", name, parent_id: parent, color, sort_order: sort, hidden });
const CATS = [
  c("a", "Đào tạo", null, "violet", 0), c("a1", "Tuyển sinh", "a", "violet", 0), c("a2", "Kiểm định học liệu", "a", "violet", 1),
  c("a21", "Môn Marketing số", "a2", "violet", 0), c("b", "Nghiên cứu", null, "emerald", 1), c("b1", "Hội thảo", "b", "emerald", 0, true),
];

export default function Page() {
  const [p] = useState<TabPrefs>({ order: ["muc-rieng", "diem"], hidden: ["diem-danh"], labels: { "muc-rieng": "Ghi chú lớp" } });
  const byId = withPaths(CATS);
  return (
    <div className="mx-auto max-w-2xl space-y-4 p-4">
      <Card dense className="flex flex-wrap gap-1 p-2">
        {applyTabs(TABS, p).map((t) => <span key={t.key} className="rounded-xl px-3 py-1.5 text-sm">{t.label}</span>)}
      </Card>
      <Card dense className="flex flex-wrap gap-2 p-3">
        {[...byId.values()].map((x) => <CategoryBadge key={x.id} c={x} />)}
      </Card>
      <Select aria-label="Nhóm việc">{treeOptions(CATS).map((o) => <option key={o.id}>{o.label}</option>)}</Select>
      <Card dense className="p-3">
        <TreeEditor<Category> nodes={CATS} run={async () => true} noun="nhóm việc" ops={{
          add: async () => {}, rename: async () => {}, setParent: async () => {}, reorder: async () => {}, remove: async () => {},
          setColor: async () => {}, setHidden: async () => {},
        }} />
      </Card>
      <ClassTabsEditor tabs={TABS} prefs={p} onClose={() => {}} />
    </div>
  );
}
