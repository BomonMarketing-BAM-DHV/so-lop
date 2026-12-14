"use client";
// Việc của tôi (0023): loại việc riêng, trạng thái, tick "đưa vào báo cáo", việc bộ môn giao cho tôi.
import { Building2, FileText, Plus, Tags, Trash2 } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { CAT_COLORS } from "@/lib/dept";
import { dueIn } from "@/lib/datetime";
import {
  deleteType, ITEM_STATUS, saveType, setDeptTaskReport, setDeptTaskStatus,
  type ItemStatus, type ItemType, type MyDeptTask, type TypeColor,
} from "@/lib/my-items";
import { viError } from "@/lib/supabase/client";
import { Badge, Button, Card, cx, Dialog, ErrorText, Input, Select } from "./ui";

/** Nút tick "đưa vào báo cáo tháng". */
export function ReportToggle({ on, title, onChange, disabled }: { on: boolean; title: string; onChange: (on: boolean) => void; disabled?: boolean }) {
  return (
    <button type="button" disabled={disabled} aria-pressed={on} onClick={() => onChange(!on)}
      title={on ? "Đang đưa vào báo cáo tháng (bấm để bỏ)" : "Đưa vào báo cáo tháng"}
      aria-label={`${on ? "Bỏ khỏi" : "Đưa vào"} báo cáo tháng: ${title}`}
      className={cx("grid h-9 w-9 shrink-0 place-items-center rounded-lg disabled:opacity-40",
        on ? "bg-cyan-400/15 text-cyan-200 ring-1 ring-cyan-300/40" : "text-slate-500 hover:bg-white/10 hover:text-slate-200")}>
      <FileText size={16} aria-hidden />
    </button>
  );
}

/** Chọn trạng thái Chưa làm / Đang làm / Xong. */
export function StatusSelect({ value, title, onChange }: { value: ItemStatus; title: string; onChange: (s: ItemStatus) => void }) {
  return (
    <Select value={value} onChange={(e) => onChange(e.target.value as ItemStatus)} aria-label={`Trạng thái: ${title}`}
      className={cx("w-auto py-1 text-xs", value === "doing" && "text-amber-200", value === "done" && "text-emerald-200")}>
      {ITEM_STATUS.map((s) => <option key={s.v} value={s.v}>{s.label}</option>)}
    </Select>
  );
}

export function TypeBadge({ type }: { type: ItemType | undefined }) {
  if (!type) return null;
  return <span className={cx("inline-flex items-center rounded-full px-2 py-0.5 text-[11px] ring-1", CAT_COLORS[type.color].cls)}>{type.name}</span>;
}

/** Thêm / sửa / xoá loại việc riêng. */
export function TypeManager({ open, types, onClose, onChanged }: { open: boolean; types: ItemType[]; onClose: () => void; onChanged: () => Promise<void> }) {
  const [name, setName] = useState("");
  const [color, setColor] = useState<TypeColor>("cyan");
  const [rep, setRep] = useState(false);
  const [err, setErr] = useState("");
  const run = async (fn: () => Promise<unknown>) => {
    setErr("");
    try {
      await fn();
      await onChanged();
    } catch (e) {
      setErr(viError(e));
    }
  };
  return (
    <Dialog open={open} onClose={onClose} title="Loại việc của tôi">
      <div className="space-y-3 text-sm">
        <p className="text-slate-300">Tự đặt loại việc để lọc và gom trong báo cáo, ví dụ Học cá nhân, Nghiên cứu, Việc khoa. Chỉ thầy/cô thấy.</p>
        {types.length > 0 && (
          <ul className="divide-y divide-white/10">
            {types.map((t) => (
              <li key={t.id} className="flex flex-wrap items-center gap-2 py-2">
                <Input defaultValue={t.name} aria-label="Tên loại" className="min-w-0 flex-1"
                  onBlur={(e) => e.target.value.trim() && e.target.value.trim() !== t.name && run(() => saveType({ ...t, name: e.target.value }))} />
                <Select value={t.color} aria-label="Màu" className="w-auto" onChange={(e) => run(() => saveType({ ...t, color: e.target.value as TypeColor }))}>
                  {Object.entries(CAT_COLORS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
                </Select>
                <label className="flex items-center gap-1.5 text-xs text-slate-300">
                  <input type="checkbox" className="h-4 w-4 accent-cyan-400" checked={t.in_report} onChange={(e) => run(() => saveType({ ...t, in_report: e.target.checked }))} />
                  Tự tick báo cáo
                </label>
                <button className="grid h-9 w-9 place-items-center rounded-lg text-slate-400 hover:bg-white/10 hover:text-rose-300" aria-label={`Xoá loại ${t.name}`}
                  onClick={() => confirm(`Xoá loại “${t.name}”? Các việc thuộc loại này vẫn giữ, chỉ thành chưa phân loại.`) && run(() => deleteType(t.id))}>
                  <Trash2 size={15} aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        )}
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-white/10 p-3">
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Tên loại mới, vd Học cá nhân" aria-label="Tên loại mới" className="min-w-0 flex-1" />
          <Select value={color} onChange={(e) => setColor(e.target.value as TypeColor)} aria-label="Màu" className="w-auto">
            {Object.entries(CAT_COLORS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
          </Select>
          <label className="flex items-center gap-1.5 text-xs text-slate-300">
            <input type="checkbox" className="h-4 w-4 accent-cyan-400" checked={rep} onChange={(e) => setRep(e.target.checked)} /> Tự tick báo cáo
          </label>
          <Button disabled={!name.trim()} onClick={() => run(async () => {
            await saveType({ name, color, in_report: rep, sort_order: types.length });
            setName("");
            setRep(false);
          })}><Plus size={15} aria-hidden /> Thêm</Button>
        </div>
        <ErrorText>{err}</ErrorText>
        <div className="flex justify-end"><Button variant="ghost" onClick={onClose}>Đóng</Button></div>
      </div>
    </Dialog>
  );
}

const DEPT_STATUS: { v: MyDeptTask["status"]; label: string }[] = [
  { v: "todo", label: "Chưa làm" },
  { v: "doing", label: "Đang làm" },
  { v: "review", label: "Chờ duyệt" },
  { v: "done", label: "Xong" },
];

/** Việc bộ môn giao cho tôi: đổi trạng thái, tick báo cáo, mở ở trang Bộ môn. */
export function DeptTasksCard({ tasks, canReport, onChange }: { tasks: MyDeptTask[]; canReport: boolean; onChange: (fn: () => Promise<unknown>) => void }) {
  const open = tasks.filter((t) => t.status !== "done");
  const done = tasks.filter((t) => t.status === "done");
  const row = (t: MyDeptTask) => {
    const due = t.status !== "done" ? dueIn(t.due_at) : null;
    return (
      <li key={t.id} className="flex items-start gap-2 py-2">
        <div className="min-w-0 flex-1">
          <Link href={`/bo-mon?task=${t.id}`} className={cx("text-sm font-medium hover:underline", t.status === "done" ? "text-slate-400 line-through" : "text-slate-50")}>{t.title}</Link>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-400">
            <span>{t.department}</span>
            {due && <span className={due.late ? "font-medium text-rose-300" : "text-slate-300"}>{due.text}</span>}
            {t.priority !== "normal" && <Badge tone={t.priority === "urgent" ? "rose" : "amber"}>{t.priority === "urgent" ? "Gấp" : "Quan trọng"}</Badge>}
          </div>
        </div>
        <Select value={t.status} aria-label={`Trạng thái: ${t.title}`} className="w-auto py-1 text-xs"
          onChange={(e) => onChange(() => setDeptTaskStatus(t.id, e.target.value as MyDeptTask["status"]))}>
          {DEPT_STATUS.map((s) => <option key={s.v} value={s.v}>{s.label}</option>)}
        </Select>
        <ReportToggle on={t.in_report} title={t.title} disabled={!canReport} onChange={(on) => onChange(() => setDeptTaskReport(t.id, on))} />
      </li>
    );
  };
  return (
    <Card className="p-4">
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <h2 className="flex items-center gap-2 font-semibold"><Building2 size={18} className="text-sky-300" aria-hidden /> Việc bộ môn giao cho tôi <Badge tone="blue">{open.length}</Badge></h2>
        <span className="flex-1" />
        <Link href="/bo-mon?tab=cong-viec" className="rounded-xl px-3 py-1.5 text-sm text-cyan-300 hover:bg-white/5">Giao việc trong bộ môn →</Link>
      </div>
      {tasks.length === 0 ? (
        <p className="text-sm text-slate-400">Chưa có việc bộ môn nào giao cho thầy/cô. Giao việc cho giảng viên khác ở trang Bộ môn → Công việc.</p>
      ) : (
        <ul className="divide-y divide-white/10">{open.map(row)}</ul>
      )}
      {done.length > 0 && (
        <details className="mt-2 text-sm">
          <summary className="cursor-pointer text-slate-400">Đã xong trong 7 ngày ({done.length})</summary>
          <ul className="divide-y divide-white/10">{done.map(row)}</ul>
        </details>
      )}
    </Card>
  );
}

/** Thanh lọc theo loại việc. "" = tất cả, "none" = chưa phân loại. */
export function TypeFilter({ types, value, onChange, onManage }: { types: ItemType[]; value: string; onChange: (v: string) => void; onManage: () => void }) {
  const chip = (v: string, label: string, dot?: string) => (
    <button key={v || "all"} type="button" onClick={() => onChange(v)} aria-pressed={value === v}
      className={cx("inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs ring-1",
        value === v ? "bg-white/15 text-white ring-white/30" : "text-slate-300 ring-white/10 hover:bg-white/5")}>
      {dot && <span className={cx("h-2 w-2 rounded-full", dot)} aria-hidden />}{label}
    </button>
  );
  return (
    <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Lọc theo loại việc">
      {chip("", "Tất cả")}
      {types.map((t) => chip(t.id, t.name, CAT_COLORS[t.color].dot))}
      {types.length > 0 && chip("none", "Chưa phân loại")}
      <button type="button" onClick={onManage} className="inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs text-cyan-300 hover:bg-white/5">
        <Tags size={13} aria-hidden /> {types.length ? "Sửa loại việc" : "Tạo loại việc"}
      </button>
    </div>
  );
}
