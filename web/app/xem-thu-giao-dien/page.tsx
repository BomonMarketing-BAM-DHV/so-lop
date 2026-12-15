"use client";
// TRANG TẠM để chụp ảnh trước/sau (dữ liệu giả, không đọc database). Xoá trước khi merge.
import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import { ListTodo } from "lucide-react";
import { ShellFrame, TEACHER_NAV } from "@/components/app-shell";
import { ItemRow } from "@/components/my-work";
import { TypeFilter, TypeManager } from "@/components/my-work-extra";
import { FxSection, MenuSection } from "@/components/personal-settings";
import { Badge, Card } from "@/components/ui";
import { matchType, type ItemType, type MyItem } from "@/lib/my-items";

const T = (id: string, name: string, color: ItemType["color"], sort_order: number, parent_id: string | null = null, in_report = true): ItemType =>
  ({ id, name, color, sort_order, parent_id, in_report });
const TYPES = [
  T("gd", "Giảng dạy", "cyan", 0), T("gd1", "Soạn bài", "cyan", 0, "gd"), T("gd2", "Chấm bài", "cyan", 1, "gd"),
  T("nc", "Nghiên cứu", "violet", 1), T("nc1", "Bài báo", "violet", 0, "nc"), T("nc2", "Đề tài", "violet", 1, "nc"),
  T("vk", "Việc khoa, bộ môn", "sky", 2), T("vk1", "Họp", "sky", 0, "vk"),
  T("hc", "Học cá nhân", "emerald", 3, null, false),
];
const I = (id: string, title: string, type_id: string | null, status: MyItem["status"] = "todo"): MyItem => ({
  id, kind: "task", title, notes: null, starts_at: null, ends_at: null, all_day: false, location: null, priority: "normal",
  done_at: null, source: "manual", mail_id: null, created_at: "2026-12-15T00:00:00Z", type_id, status, in_report: !!type_id,
});
const ITEMS = [
  I("1", "Chấm bài giữa kỳ lớp Marketing số", "gd2", "doing"),
  I("2", "Sửa bản thảo bài báo hội thảo kinh tế số", "nc1"),
  I("3", "Nộp thuyết minh đề tài cấp trường", "nc2"),
  I("4", "Họp bộ môn rà soát đề cương", "vk1"),
  I("5", "Đọc chương 3 sách Phân tích dữ liệu", "hc"),
  I("6", "Nhận bài chấm thi HK1", null),
];

function Demo() {
  const q = useSearchParams();
  const [filter, setFilter] = useState(q.get("loc") ?? "");
  const [open, setOpen] = useState(q.get("dlg") === "1");
  const typeOf = new Map(TYPES.map((t) => [t.id, t]));
  const shown = ITEMS.filter((i) => matchType(i.type_id, filter, TYPES));
  const noop = () => {};
  if (q.get("menu") === "1") return <div className="mx-auto max-w-3xl space-y-5"><MenuSection /><FxSection /></div>;
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">Việc của tôi</h1>
      <TypeFilter types={TYPES} value={filter} onChange={setFilter} onManage={() => setOpen(true)} />
      <Card className="p-4">
        <h2 className="mb-1 flex items-center gap-2 font-semibold"><ListTodo size={18} className="text-cyan-300" aria-hidden /> Việc cần làm <Badge tone="blue">{shown.length}</Badge></h2>
        <ul className="divide-y divide-white/10">
          {shown.map((it) => <ItemRow key={it.id} it={it} onChange={noop} onDone={noop} onStatus={noop} onReport={noop} onType={noop} typeOf={typeOf} types={TYPES} v23 />)}
        </ul>
      </Card>
      <TypeManager open={open} types={TYPES} onClose={() => setOpen(false)} onChanged={async () => {}} />
    </div>
  );
}

export default function Page() {
  return (
    <ShellFrame nav={TEACHER_NAV} fullName="Giảng viên mẫu">
      <Suspense><Demo /></Suspense>
    </ShellFrame>
  );
}
