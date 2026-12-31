"use client";
// Việc của tôi (0023): loại việc riêng (0025: mục con; 0026: nhiều cấp, ẩn), trạng thái, tick "đưa vào báo cáo", việc bộ môn giao cho tôi.
import { Building2, ChevronDown, CornerDownRight, FileText, Tags, Wand2 } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { CAT_COLORS } from "@/lib/dept";
import { dueIn } from "@/lib/datetime";
import {
  addTypeTree, deleteType, hasDeepTypes, hasSubtypes, ITEM_STATUS, reorderTypes, saveType, setDeptTaskReport, setDeptTaskStatus,
  type ItemStatus, type ItemType, type MyDeptTask, type TypeColor,
} from "@/lib/my-items";
import { buildTree, MAX_DEPTH, pathOf, treeOptions } from "@/lib/tree";
import { TreeEditor } from "./tree-editor";
import { viError } from "@/lib/supabase/client";
import { Badge, Button, Card, cx, Dialog, ErrorText } from "./ui";
import { Xh } from "./xh";

/** Nút tick "đưa vào báo cáo tháng". */
export function ReportToggle({ on, title, onChange, disabled, text }: { on: boolean; title: string; onChange: (on: boolean) => void; disabled?: boolean; text?: boolean }) {
  return (
    <button type="button" disabled={disabled} aria-pressed={on} onClick={() => onChange(!on)}
      title={on ? "Đang đưa vào báo cáo tháng (bấm để bỏ)" : "Đưa vào báo cáo tháng"}
      aria-label={`${on ? "Bỏ khỏi" : "Đưa vào"} báo cáo tháng: ${title}`}
      className={cx("h-8 shrink-0 items-center justify-center gap-1 rounded-lg disabled:opacity-40", text ? "inline-flex px-2 text-xs" : "grid w-8 place-items-center",
        on ? "bg-cyan-400/15 text-cyan-200 ring-1 ring-cyan-300/40" : text ? "text-slate-300 hover:bg-white/10" : "text-slate-500 hover:bg-white/10 hover:text-slate-200")}>
      <FileText size={16} aria-hidden />{text && (on ? "Có trong báo cáo tháng" : "Đưa vào báo cáo tháng")}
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
  const parents = typeOf ? pathOf(type.id, typeOf).slice(0, -1) : [];
  return (
    <span className={cx("inline-flex max-w-full items-center gap-1 rounded-full px-2 py-0.5 text-[11px] ring-1", CAT_COLORS[type.color].cls)}>
      {parents.length > 0 && <span className="truncate opacity-70">{parents.map((p) => p.name).join(" › ")} ›</span>}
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
        {treeOptions(types, value).map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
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

/** Thêm / sửa / xoá / sắp xếp danh mục việc, mục con nhiều cấp (0026: tối đa 5 cấp, ẩn được). */
export function TypeManager({ open, types, onClose, onChanged, countOf }: {
  open: boolean; types: ItemType[]; onClose: () => void; onChanged: () => Promise<void>; countOf?: (id: string) => number;
}) {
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
  const byId = new Map(types.map((t) => [t.id, t]));
  const deep = hasDeepTypes();
  return (
    <Dialog open={open} onClose={onClose} title="Danh mục việc của tôi">
      <div className="space-y-3 text-sm">
        <p className="text-slate-300">
          Tự đặt danh mục để lọc việc và gom trong báo cáo tháng. Bấm + để thêm mục con (tối đa {deep ? MAX_DEPTH : 2} cấp), sửa chữ để đổi tên,
          dùng mũi tên để đổi thứ tự hoặc chuyển vào / ra một cấp, con mắt để ẩn mục ít dùng. Chỉ <Xh /> thấy.
        </p>
        {types.length === 0 && hasSubtypes() && (
          <div className="rounded-xl border border-cyan-300/25 bg-cyan-400/[0.06] p-3">
            <p className="font-medium text-cyan-100">Chưa có danh mục nào</p>
            <p className="mt-1 text-slate-300">{STARTER.map((t) => t.children ? `${t.name} (${t.children.join(", ")})` : t.name).join(" · ")}</p>
            <Button className="mt-2" disabled={busy} onClick={() => run(() => addTypeTree(STARTER))}><Wand2 size={15} aria-hidden /> Dùng bộ gợi ý này</Button>
          </div>
        )}
        <TreeEditor<ItemType>
          nodes={types}
          busy={busy}
          run={run}
          noun="danh mục"
          rootPlaceholder="Danh mục mới, vd Học cá nhân"
          itemNoun="việc"
          countOf={countOf}
          ops={{
            add: (parent, name, sort_order) =>
              saveType({ name, sort_order, color: parent?.color ?? "cyan", in_report: parent?.in_report ?? false, ...(parent ? { parent_id: parent.id } : {}) }),
            rename: (t, name) => saveType({ ...t, name }),
            setColor: (t, color) => saveType({ ...t, color }),
            setHidden: deep ? (t, hidden) => saveType({ ...t, hidden }) : undefined,
            setParent: (t, parent_id, sort_order) => saveType({ ...t, parent_id, sort_order }),
            reorder: (ids) => reorderTypes(ids),
            remove: (t) => deleteType(t.id),
          }}
          extra={(t) =>
            pathOf(t.id, byId).length === 1 ? (
              <label className="mt-0.5 flex items-center gap-1.5 pl-4 text-xs text-slate-400">
                <input type="checkbox" className="h-4 w-4 accent-cyan-400" checked={t.in_report} onChange={(e) => run(() => saveType({ ...t, in_report: e.target.checked }))} />
                Việc mới trong danh mục này tự tick “đưa vào báo cáo”
              </label>
            ) : null
          }
        />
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
        <h2 className="flex items-center gap-2 font-semibold"><Building2 size={18} className="text-sky-300" aria-hidden /> Việc bộ môn giao <Badge tone="blue">{open.length}</Badge></h2>
        <span className="flex-1" />
        <Link href="/bo-mon?tab=cong-viec" className="rounded-xl px-3 py-1.5 text-sm text-cyan-300 hover:bg-white/5">Bộ môn →</Link>
      </div>
      {tasks.length === 0 ? (
        <p className="text-sm text-slate-400">Chưa có việc bộ môn nào giao cho <Xh />. Giao việc cho giảng viên khác ở trang Bộ môn → Công việc.</p>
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

/** Thanh lọc theo danh mục. "" = tất cả, "none" = chưa phân loại. Chọn một danh mục có mục con thì hiện thêm hàng mục con, cứ thế xuống từng cấp. */
export function TypeFilter({ types, value, onChange, onManage }: { types: ItemType[]; value: string; onChange: (v: string) => void; onManage: () => void }) {
  const byId = new Map(types.map((t) => [t.id, t]));
  const path = pathOf(value || null, byId); // gốc → mục đang chọn
  const visible = (t: ItemType, active: boolean) => !t.hidden || active;
  const roots = buildTree(types).map((r) => r.node);
  const chip = (v: string, label: string, dot?: string, active = value === v) => (
    <button key={v || "all"} type="button" onClick={() => onChange(v)} aria-pressed={active}
      className={cx("inline-flex min-h-8 items-center gap-1.5 rounded-full px-3 py-1 text-xs ring-1 transition-colors",
        active ? "bg-[var(--accent)] font-medium text-[#fff] ring-transparent" : "text-slate-300 ring-white/10 hover:bg-white/5")}>
      {dot && <span className={cx("h-2 w-2 rounded-full", dot)} aria-hidden />}{label}
    </button>
  );
  // mỗi cấp trên đường đang chọn có mục con thì thêm một hàng
  const levels = path
    .map((p, i) => ({ parent: p, kids: buildTree(types.filter((t) => t.parent_id === p.id)).map((r) => r.node), active: path[i + 1]?.id }))
    .filter((l) => l.kids.some((k) => visible(k, k.id === l.active)));
  return (
    <div className="space-y-1.5">
      <div className="-mx-4 flex items-center gap-1.5 overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 [&::-webkit-scrollbar]:hidden [&>*]:shrink-0" role="group" aria-label="Lọc theo danh mục việc">
        {chip("", "Tất cả")}
        {roots.filter((t) => visible(t, path[0]?.id === t.id)).map((t) => chip(t.id, t.name, CAT_COLORS[t.color].dot, path[0]?.id === t.id))}
        {types.length > 0 && chip("none", "Chưa phân loại")}
        <button type="button" onClick={onManage} className="inline-flex min-h-8 items-center gap-1 rounded-full px-3 py-1 text-xs text-cyan-300 hover:bg-white/5">
          <Tags size={13} aria-hidden /> {types.length ? "Sửa danh mục" : "Tạo danh mục việc"}
        </button>
      </div>
      {levels.map((l, i) => (
        <div key={l.parent.id} className="motion-safe:animate-[fade-up_0.25s_ease-out] flex flex-wrap items-center gap-1.5" style={{ paddingLeft: `${(i + 1) * 0.75}rem` }}
          role="group" aria-label={`Lọc trong ${l.parent.name}`}>
          <CornerDownRight size={13} className="text-slate-500" aria-hidden />
          {chip(l.parent.id, `Tất cả trong ${l.parent.name}`, undefined, value === l.parent.id)}
          {l.kids.filter((k) => visible(k, k.id === l.active)).map((k) => chip(k.id, k.name, CAT_COLORS[k.color].dot, k.id === l.active))}
        </div>
      ))}
    </div>
  );
}
