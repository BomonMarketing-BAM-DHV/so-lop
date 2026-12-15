"use client";
// Việc của tôi (0023): loại việc riêng (0025: danh mục có mục con), trạng thái, tick "đưa vào báo cáo", việc bộ môn giao cho tôi.
import { ArrowDown, ArrowUp, Building2, ChevronDown, CornerDownRight, FileText, Plus, Tags, Trash2, Wand2 } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { CAT_COLORS } from "@/lib/dept";
import { dueIn } from "@/lib/datetime";
import {
  addTypeTree, deleteType, hasSubtypes, ITEM_STATUS, reorderTypes, saveType, setDeptTaskReport, setDeptTaskStatus, typeTree,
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
      className={cx("grid h-8 w-8 shrink-0 place-items-center rounded-lg disabled:opacity-40",
        on ? "bg-cyan-400/15 text-cyan-200 ring-1 ring-cyan-300/40" : "text-slate-500 hover:bg-white/10 hover:text-slate-200")}>
      <FileText size={16} aria-hidden />
    </button>
  );
}

const PILL: Record<string, string> = {
  todo: "bg-white/[0.06] text-slate-200 ring-white/15",
  doing: "bg-amber-400/15 text-amber-100 ring-amber-300/40",
  review: "bg-violet-400/15 text-violet-100 ring-violet-300/40",
  done: "bg-emerald-400/15 text-emerald-100 ring-emerald-300/40",
};

/** Nhãn trạng thái nhỏ (bấm để đổi): dùng select gốc để điện thoại hiện bảng chọn quen thuộc. */
export function StatusPill<T extends string>({ value, options, label, onChange }: {
  value: T; options: { v: T; label: string }[]; label: string; onChange: (v: T) => void;
}) {
  return (
    <span className="relative inline-flex shrink-0">
      <select data-compact value={value} onChange={(e) => onChange(e.target.value as T)} aria-label={label}
        className={cx("cursor-pointer appearance-none rounded-full py-1.5 pr-6 pl-2.5 text-xs font-medium md:py-0.5 md:text-[11px] ring-1 outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/60 [&>option]:bg-galaxy-panel [&>option]:text-slate-50", PILL[value] ?? PILL.todo)}>
        {options.map((s) => <option key={s.v} value={s.v}>{s.label}</option>)}
      </select>
      <ChevronDown size={12} className="pointer-events-none absolute top-1/2 right-2 -translate-y-1/2 opacity-70" aria-hidden />
    </span>
  );
}

/** Chọn trạng thái Chưa làm / Đang làm / Xong. */
export function StatusSelect({ value, title, onChange }: { value: ItemStatus; title: string; onChange: (s: ItemStatus) => void }) {
  return <StatusPill value={value} options={ITEM_STATUS} label={`Trạng thái: ${title}`} onChange={onChange} />;
}

export function TypeBadge({ type, typeOf }: { type: ItemType | undefined; typeOf?: Map<string, ItemType> }) {
  if (!type) return null;
  const parent = type.parent_id ? typeOf?.get(type.parent_id) : undefined;
  return (
    <span className={cx("inline-flex max-w-full items-center gap-1 rounded-full px-2 py-0.5 text-[11px] ring-1", CAT_COLORS[type.color].cls)}>
      {parent && <span className="truncate opacity-70">{parent.name} ›</span>}
      <span className="truncate">{type.name}</span>
    </span>
  );
}

/** Nhãn danh mục trên mỗi việc, bấm để đổi (select gốc: điện thoại hiện bảng chọn quen thuộc). */
export function TypePill({ value, types, typeOf, title, onChange }: {
  value: string | null; types: ItemType[]; typeOf: Map<string, ItemType>; title: string; onChange: (v: string | null) => void;
}) {
  const t = value ? typeOf.get(value) : undefined;
  return (
    <span className="relative inline-flex max-w-full shrink-0">
      <select data-compact value={value ?? ""} onChange={(e) => onChange(e.target.value || null)} aria-label={`Danh mục: ${title}`}
        className={cx("max-w-56 cursor-pointer appearance-none truncate rounded-full py-1.5 pr-6 pl-2.5 text-xs md:py-0.5 md:text-[11px] ring-1 outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/60 [&>option]:bg-galaxy-panel [&>option]:text-slate-50",
          t ? CAT_COLORS[t.color].cls : "border-dashed text-slate-400 ring-white/15 hover:text-slate-200")}>
        <option value="">{t ? "Bỏ danh mục" : "+ Danh mục"}</option>
        {typeTree(types).flatMap(({ type: r, children }) => [
          <option key={r.id} value={r.id}>{r.name}</option>,
          ...children.map((c) => <option key={c.id} value={c.id}>{`${r.name} › ${c.name}`}</option>),
        ])}
      </select>
      <ChevronDown size={12} className="pointer-events-none absolute top-1/2 right-2 -translate-y-1/2 opacity-70" aria-hidden />
    </span>
  );
}

/** Bộ danh mục gợi ý cho người chưa tạo gì (sửa, xoá thoải mái sau đó). */
const STARTER: { name: string; color: TypeColor; in_report?: boolean; children?: string[] }[] = [
  { name: "Giảng dạy", color: "cyan", in_report: true, children: ["Soạn bài", "Chấm bài", "Coi thi"] },
  { name: "Nghiên cứu", color: "violet", in_report: true, children: ["Bài báo", "Đề tài", "Hội thảo"] },
  { name: "Việc khoa, bộ môn", color: "sky", in_report: true, children: ["Họp", "Báo cáo"] },
  { name: "Học cá nhân", color: "emerald" },
];

const iconBtn = "grid h-9 w-9 shrink-0 place-items-center rounded-lg text-slate-400 hover:bg-white/10 hover:text-white disabled:opacity-30 disabled:hover:bg-transparent";

/** Nút lên / xuống để đổi thứ tự trong cùng một cấp. */
function MoveButtons({ list, i, label, onMove }: { list: ItemType[]; i: number; label: string; onMove: (ids: string[]) => void }) {
  const swap = (j: number) => {
    const ids = list.map((t) => t.id);
    [ids[i], ids[j]] = [ids[j], ids[i]];
    onMove(ids);
  };
  return (
    <span className="flex shrink-0">
      <button type="button" className={iconBtn} disabled={i === 0} aria-label={`Đưa ${label} lên trên`} onClick={() => swap(i - 1)}><ArrowUp size={15} aria-hidden /></button>
      <button type="button" className={iconBtn} disabled={i === list.length - 1} aria-label={`Đưa ${label} xuống dưới`} onClick={() => swap(i + 1)}><ArrowDown size={15} aria-hidden /></button>
    </span>
  );
}

/** Ô thêm mục con ngay dưới một danh mục. */
function AddChild({ parent, count, run }: { parent: ItemType; count: number; run: (fn: () => Promise<unknown>) => Promise<boolean> }) {
  const [name, setName] = useState("");
  const add = async () => {
    if (!name.trim()) return;
    if (await run(() => saveType({ name, color: parent.color, in_report: parent.in_report, sort_order: count, parent_id: parent.id }))) setName("");
  };
  return (
    <div className="flex items-center gap-2 pl-6">
      <CornerDownRight size={14} className="shrink-0 text-slate-500" aria-hidden />
      <Input value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && add()}
        placeholder={`Thêm mục con cho ${parent.name}`} aria-label={`Tên mục con mới trong ${parent.name}`} className="min-w-0 flex-1 py-1.5!" />
      <Button variant="secondary" disabled={!name.trim()} onClick={add} className="shrink-0"><Plus size={15} aria-hidden /> Thêm</Button>
    </div>
  );
}

/** Thêm / sửa / xoá / sắp xếp danh mục việc và mục con (0025). Trước 0025: danh sách phẳng như cũ. */
export function TypeManager({ open, types, onClose, onChanged }: { open: boolean; types: ItemType[]; onClose: () => void; onChanged: () => Promise<void> }) {
  const [name, setName] = useState("");
  const [color, setColor] = useState<TypeColor>("cyan");
  const [rep, setRep] = useState(false);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const run = async (fn: () => Promise<unknown>) => {
    setErr("");
    setBusy(true);
    try {
      await fn();
      await onChanged();
      return true;
    } catch (e) {
      setErr(viError(e));
      return false;
    } finally {
      setBusy(false);
    }
  };
  const tree = typeTree(types);
  const roots = tree.map((n) => n.type);
  const colorSelect = (t: ItemType) => (
    <Select data-compact value={t.color} aria-label={`Màu của ${t.name}`} className="w-auto! py-1.5!" onChange={(e) => run(() => saveType({ ...t, color: e.target.value as TypeColor }))}>
      {Object.entries(CAT_COLORS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
    </Select>
  );
  const nameInput = (t: ItemType, label: string) => (
    <Input key={`${t.id}:${t.name}`} defaultValue={t.name} aria-label={label} className="min-w-0 flex-1 py-1.5!"
      onBlur={(e) => e.target.value.trim() && e.target.value.trim() !== t.name && run(() => saveType({ ...t, name: e.target.value }))}
      onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()} />
  );
  const del = (t: ItemType, kids: number) => (
    <button type="button" className={cx(iconBtn, "hover:text-rose-300")} aria-label={`Xoá ${t.name}`}
      onClick={() => confirm(kids
        ? `Xoá danh mục “${t.name}” và ${kids} mục con? Các việc đã gắn vẫn giữ, chỉ thành chưa phân loại.`
        : `Xoá “${t.name}”? Các việc đã gắn vẫn giữ, chỉ thành chưa phân loại.`) && run(() => deleteType(t.id))}>
      <Trash2 size={15} aria-hidden />
    </button>
  );
  return (
    <Dialog open={open} onClose={onClose} title="Danh mục việc của tôi">
      <div className="space-y-3 text-sm">
        <p className="text-slate-300">
          Tự đặt danh mục và mục con để lọc việc và gom trong báo cáo tháng, ví dụ Nghiên cứu → Bài báo. Đổi tên bằng cách sửa chữ, đổi thứ tự bằng mũi tên. Chỉ thầy/cô thấy.
        </p>
        {types.length === 0 && hasSubtypes() && (
          <div className="rounded-xl border border-cyan-300/25 bg-cyan-400/[0.06] p-3">
            <p className="font-medium text-cyan-100">Chưa có danh mục nào</p>
            <p className="mt-1 text-slate-300">{STARTER.map((t) => t.children ? `${t.name} (${t.children.join(", ")})` : t.name).join(" · ")}</p>
            <Button className="mt-2" disabled={busy} onClick={() => run(() => addTypeTree(STARTER))}><Wand2 size={15} aria-hidden /> Dùng bộ gợi ý này</Button>
          </div>
        )}
        {tree.length > 0 && (
          <ul className="space-y-2">
            {tree.map(({ type: t, children }, i) => (
              <li key={t.id} className="rounded-xl border border-white/10 bg-white/[0.02] p-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className={cx("h-2.5 w-2.5 shrink-0 rounded-full", CAT_COLORS[t.color].dot)} aria-hidden />
                  {nameInput(t, "Tên danh mục")}
                  <span className="flex items-center gap-1">
                    {colorSelect(t)}
                    {hasSubtypes() && <MoveButtons list={roots} i={i} label={t.name} onMove={(ids) => run(() => reorderTypes(ids))} />}
                    {del(t, children.length)}
                  </span>
                  <label className="flex w-full items-center gap-1.5 pl-4 text-xs text-slate-400">
                    <input type="checkbox" className="h-4 w-4 accent-cyan-400" checked={t.in_report} onChange={(e) => run(() => saveType({ ...t, in_report: e.target.checked }))} />
                    Việc mới trong danh mục này tự tick “đưa vào báo cáo”
                  </label>
                </div>
                {children.length > 0 && (
                  <ul className="mt-1 space-y-1">
                    {children.map((c, j) => (
                      <li key={c.id} className="flex flex-wrap items-center gap-1.5 pl-6">
                        <CornerDownRight size={14} className="shrink-0 text-slate-500" aria-hidden />
                        {nameInput(c, `Tên mục con trong ${t.name}`)}
                        <span className="flex items-center gap-1">
                          <Select data-compact value={c.parent_id ?? ""} aria-label={`Chuyển ${c.name} sang danh mục khác`} className="w-auto! max-w-36 py-1.5!"
                            onChange={(e) => run(() => saveType({ ...c, parent_id: e.target.value || null, sort_order: e.target.value ? 999 : roots.length }))}>
                            {roots.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
                            <option value="">Thành danh mục chính</option>
                          </Select>
                          <MoveButtons list={children} i={j} label={c.name} onMove={(ids) => run(() => reorderTypes(ids))} />
                          {del(c, 0)}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
                {hasSubtypes() && <div className="mt-1"><AddChild parent={t} count={children.length} run={run} /></div>}
              </li>
            ))}
          </ul>
        )}
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-dashed border-white/15 p-3">
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Danh mục mới, vd Học cá nhân" aria-label="Tên danh mục mới" className="min-w-0 flex-1" />
          <Select value={color} onChange={(e) => setColor(e.target.value as TypeColor)} aria-label="Màu" className="w-auto!">
            {Object.entries(CAT_COLORS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
          </Select>
          <label className="flex items-center gap-1.5 text-xs text-slate-300">
            <input type="checkbox" className="h-4 w-4 accent-cyan-400" checked={rep} onChange={(e) => setRep(e.target.checked)} /> Tự tick báo cáo
          </label>
          <Button disabled={!name.trim() || busy} onClick={async () => {
            if (await run(() => saveType({ name, color, in_report: rep, sort_order: roots.length }))) {
              setName("");
              setRep(false);
            }
          }}><Plus size={15} aria-hidden /> Thêm danh mục</Button>
        </div>
        <ErrorText>{err}</ErrorText>
        <div className="flex justify-end"><Button variant="ghost" onClick={onClose}>Xong</Button></div>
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
      <li key={t.id} className="py-2.5">
        <div className="flex items-start gap-2">
          <Link href={`/bo-mon?task=${t.id}`} className={cx("min-w-0 flex-1 text-sm leading-snug font-medium break-words hover:underline", t.status === "done" ? "text-slate-400 line-through" : "text-slate-50")}>{t.title}</Link>
          <ReportToggle on={t.in_report} title={t.title} disabled={!canReport} onChange={(on) => onChange(() => setDeptTaskReport(t.id, on))} />
        </div>
        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-400">
          <StatusPill value={t.status} options={DEPT_STATUS} label={`Trạng thái: ${t.title}`}
            onChange={(v) => onChange(() => setDeptTaskStatus(t.id, v))} />
          <span>{t.department}</span>
          {due && <span className={due.late ? "font-medium text-rose-300" : "text-slate-300"}>{due.text}</span>}
          {t.priority !== "normal" && <Badge tone={t.priority === "urgent" ? "rose" : "amber"}>{t.priority === "urgent" ? "Gấp" : "Quan trọng"}</Badge>}
        </div>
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

/** Thanh lọc theo danh mục. "" = tất cả, "none" = chưa phân loại. Chọn một danh mục có mục con thì hiện thêm hàng mục con. */
export function TypeFilter({ types, value, onChange, onManage }: { types: ItemType[]; value: string; onChange: (v: string) => void; onManage: () => void }) {
  const tree = typeTree(types);
  const cur = types.find((t) => t.id === value);
  const rootId = cur?.parent_id ?? cur?.id;
  const kids = tree.find((n) => n.type.id === rootId)?.children ?? [];
  const chip = (v: string, label: string, dot?: string, active = value === v) => (
    <button key={v || "all"} type="button" onClick={() => onChange(v)} aria-pressed={active}
      className={cx("inline-flex min-h-8 items-center gap-1.5 rounded-full px-3 py-1 text-xs ring-1 transition-colors",
        active ? "bg-white/15 text-white ring-white/30" : "text-slate-300 ring-white/10 hover:bg-white/5")}>
      {dot && <span className={cx("h-2 w-2 rounded-full", dot)} aria-hidden />}{label}
    </button>
  );
  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Lọc theo danh mục việc">
        {chip("", "Tất cả")}
        {tree.map(({ type: t }) => chip(t.id, t.name, CAT_COLORS[t.color].dot, rootId === t.id))}
        {types.length > 0 && chip("none", "Chưa phân loại")}
        <button type="button" onClick={onManage} className="inline-flex min-h-8 items-center gap-1 rounded-full px-3 py-1 text-xs text-cyan-300 hover:bg-white/5">
          <Tags size={13} aria-hidden /> {types.length ? "Sửa danh mục" : "Tạo danh mục việc"}
        </button>
      </div>
      {kids.length > 0 && rootId && (
        <div className="motion-safe:animate-[fade-up_0.25s_ease-out] flex flex-wrap items-center gap-1.5 pl-3" role="group" aria-label="Lọc theo mục con">
          <CornerDownRight size={13} className="text-slate-500" aria-hidden />
          {chip(rootId, "Tất cả trong danh mục")}
          {kids.map((c) => chip(c.id, c.name, CAT_COLORS[c.color].dot))}
        </div>
      )}
    </div>
  );
}
