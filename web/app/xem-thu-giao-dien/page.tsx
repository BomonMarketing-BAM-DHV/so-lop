"use client";
// TRANG TẠM để chụp ảnh trước / sau (dữ liệu giả). Sẽ xoá trước khi merge.
import { useEffect, useState } from "react";
import { FileText, Mail, MapPin, Trash2 } from "lucide-react";
import { ItemRow } from "@/components/my-work";
import { DeptTasksCard } from "@/components/my-work-extra";
import { Badge, Card, Select } from "@/components/ui";
import type { MyDeptTask, MyItem } from "@/lib/my-items";

const base = { notes: null, ends_at: null, all_day: false, done_at: null, mail_id: null, created_at: "2026-12-14T00:00:00Z", type_id: null, in_report: false } as const;
const items: MyItem[] = [
  { ...base, id: "1", kind: "task", title: "Nhận bài chấm thi HK1 NH 2026-2027", starts_at: null, location: "Văn phòng TT KT&ĐBCL (Phòng HEC810)", priority: "normal", source: "mail", status: "todo" },
  { ...base, id: "2", kind: "task", title: "Chấm thi và nộp điểm HK1 NH 2026-2027", starts_at: "2026-12-26T10:00:00Z", location: null, priority: "high", source: "mail", status: "doing", in_report: true },
  { ...base, id: "3", kind: "task", title: "Chuẩn bị buổi 6 QTTT Marketing tích hợp", starts_at: "2026-12-19T01:00:00Z", location: null, priority: "normal", source: "manual", status: "todo" },
];
const dept: MyDeptTask[] = [
  { id: "d1", title: "Rà soát đề cương Marketing số theo mẫu kiểm định", status: "doing", priority: "urgent", due_at: "2026-12-18T10:00:00Z", completed_at: null, department: "Bộ môn Marketing", in_report: true },
];
const noop = () => {};

function OldRow({ it }: { it: MyItem }) {
  return (
    <li className="flex items-start gap-3 py-2">
      <label className="mt-0.5 grid min-h-8 min-w-8 place-items-center"><input type="checkbox" className="h-5 w-5 accent-emerald-400" readOnly /></label>
      <div className="min-w-0 flex-1">
        <div className="text-sm font-medium text-slate-50">{it.title}</div>
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-400">
          <span>{it.starts_at ? "26/12 17:00" : "Chưa có hạn"}</span>
          {it.source !== "manual" && <Badge tone="slate"><Mail size={11} aria-hidden /> Từ email</Badge>}
          {it.location && <span className="inline-flex items-center gap-1"><MapPin size={11} aria-hidden /> {it.location}</span>}
        </div>
      </div>
      <Select value={it.status} onChange={noop} className="w-auto py-1 text-xs"><option value="todo">Chưa làm</option><option value="doing">Đang làm</option></Select>
      <button className="grid h-9 w-9 shrink-0 place-items-center rounded-lg text-slate-500"><FileText size={16} /></button>
      <button className="grid h-9 w-9 shrink-0 place-items-center rounded-lg text-slate-400"><Trash2 size={16} /></button>
    </li>
  );
}

export default function Page() {
  const rowProps = { onChange: noop, onDone: noop, onStatus: noop, onReport: noop, typeOf: new Map(), v23: true };
  const [which, setWhich] = useState<string | null>(null);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- trang tạm
  useEffect(() => { setWhich(new URLSearchParams(window.location.search).get("v") ?? "sau"); }, []);
  if (!which) return null;
  return (
    <main className="mx-auto max-w-[1400px] space-y-4 p-4">
      {which === "truoc" ? (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card className="p-4"><h2 className="mb-2 font-semibold">Việc cần làm (trước)</h2><ul className="divide-y divide-white/10">{items.map((t) => <OldRow key={t.id} it={t} />)}</ul></Card>
          <Card className="p-4"><h2 className="mb-2 font-semibold">Lịch sắp tới</h2><p className="text-sm text-slate-400">Chưa có lịch họp / sự kiện.</p></Card>
        </div>
      ) : (
        <>
          <Card className="p-4"><h2 className="mb-1 font-semibold">Việc cần làm (sau)</h2><ul className="divide-y divide-white/10">{items.map((t) => <ItemRow key={t.id} it={t} {...rowProps} />)}</ul></Card>
          <DeptTasksCard tasks={dept} canReport onChange={noop} />
        </>
      )}
    </main>
  );
}
