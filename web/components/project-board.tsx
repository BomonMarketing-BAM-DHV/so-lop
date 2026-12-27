"use client";
// Việc của tôi → "Theo dự án" (27/12/2026, thầy Kiên). Một cây duy nhất: Danh mục › Hạng mục › Việc.
// - Hàng chip = danh mục chính, có "+ Danh mục". Bấm thẻ dự án (có mục con) để mở; dòng "Học cá nhân › NCS" để quay lại.
// - Mọi cấp có cùng menu ⋯: Đổi tên, Thêm hạng mục con, Kiểu hạng mục (danh sách việc / đếm số lần), Chuyển vào…, Gộp vào…, Xoá.
// - Thêm việc: gõ trong thẻ rồi Enter (hiểu "t6 9h", dán link nộp); chi tiết (hạn, lặp lại) mở bằng Sửa.
// - Dòng việc: tick, bấm tên để sửa, ⋯ để chuyển hạng mục / xoá; trên máy tính kéo thả dòng sang thẻ khác.
import { CalendarClock, Check, ChevronLeft, ChevronRight, ExternalLink, FolderOpen, GraduationCap, GripVertical, ListChecks, MoreHorizontal, Plus, ShieldCheck, Target } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent, type ReactNode } from "react";
import { dueIn } from "@/lib/datetime";
import { goalState, hasNcs, NCS_STARTER } from "@/lib/goals";
import * as real from "@/lib/my-items";
import type { ItemType, MyItem } from "@/lib/my-items";
import {
  boardOf, crumbsOf, deleteOps, entryNoun, entryWhen, goalLists, goalVerb, groupsOf, isNcs, kidsOf, mergeOps, mergeTargets, moveTargets,
  ncsDuplicate, ncsMove, parseCardInput, parseGoalName, studyGroup, uniqueName, type BoardCard, type TypeOp,
} from "@/lib/project-board";
import { parseHint, parseQuick } from "@/lib/quick-todo";
import { linkOf } from "@/lib/repeat";
import { todayVN } from "@/lib/schedule";
import { viError } from "@/lib/supabase/client";
import { subtreeIds } from "@/lib/tree";
import { Button, Card, cx, Dialog, ErrorText, Field, Input, Textarea } from "./ui";

/** Các hàm đọc / ghi database mà bảng dùng (thay được bằng bản giả khi thử giao diện). */
export type BoardApi = {
  fetchItemsOfTypes: (ids: string[]) => Promise<MyItem[]>;
  fetchTypes: () => Promise<ItemType[]>;
  addTaskIn: typeof real.addTaskIn;
  addGoalEntry: typeof real.addGoalEntry;
  setItemDone: (id: string, done: boolean) => Promise<void>;
  updateItem: (id: string, patch: Partial<MyItem>) => Promise<void>;
  deleteItem: (id: string) => Promise<void>;
  saveType: typeof real.saveType;
  deleteType: (id: string) => Promise<void>;
  moveItemsType: (from: string, to: string | null) => Promise<void>;
  addTypeTree: typeof real.addTypeTree;
  hasTargets: () => boolean;
};
const REAL: BoardApi = {
  fetchItemsOfTypes: real.fetchItemsOfTypes, fetchTypes: real.fetchTypes, addTaskIn: real.addTaskIn, addGoalEntry: real.addGoalEntry,
  setItemDone: real.setItemDone, updateItem: real.updateItem, deleteItem: real.deleteItem, saveType: real.saveType, deleteType: real.deleteType,
  moveItemsType: real.moveItemsType, addTypeTree: real.addTypeTree, hasTargets: real.hasTargets,
};

const PREF = "so-lop:board-node";
const DRAG = "application/x-so-lop-item";
const BAR: Record<string, string> = { done: "bg-emerald-400", ok: "bg-[var(--accent)]", warn: "bg-amber-400", late: "bg-rose-400" };
const TXT: Record<string, string> = { done: "text-emerald-300", ok: "text-slate-400", warn: "text-amber-200", late: "text-rose-300" };
const dayText = (iso: string | null, allDay: boolean) =>
  !iso ? "" : new Date(iso).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", day: "2-digit", month: "2-digit", year: "numeric", ...(allDay ? {} : { hour: "2-digit", minute: "2-digit" }) });
const iconBtn = "grid h-8 w-8 shrink-0 place-items-center rounded-lg text-slate-400 hover:bg-white/[0.07] hover:text-[var(--ink)] focus-visible:ring-2 focus-visible:ring-cyan-400/60 outline-none";

type Props = {
  types: ItemType[];
  /** Việc đang có ở trang (để biết nhóm nào có việc) — đổi khi trang tải lại. */
  items: MyItem[];
  evCounts: Map<string, number> | null;
  onEvidence: (it: MyItem) => void;
  onEdit: (it: MyItem) => void;
  onChanged: () => Promise<void>;
  api?: BoardApi;
};
type Run = (fn: () => Promise<unknown>) => Promise<boolean>;
/** Hộp thoại đang mở. */
type Modal =
  | { k: "name"; parent: ItemType | null; type?: ItemType }
  | { k: "move" | "merge" | "delete" | "goal"; type: ItemType }
  | { k: "moveItem" | "deleteItem"; item: MyItem }
  | null;

export function ProjectBoard({ types, items, evCounts, onEvidence, onEdit, onChanged, api = REAL }: Props) {
  const visible = useMemo(() => types.filter((t) => !t.hidden), [types]);
  const groups = useMemo(() => {
    const g = groupsOf(types, items);
    // danh mục chính mới tạo (chưa có gì) vẫn hiện để thêm hạng mục
    return [...g, ...visible.filter((t) => !t.parent_id && !g.some((x) => x.id === t.id))];
  }, [types, items, visible]);
  const [pick, setPick] = useState<string>(() => localStorage.getItem(PREF) ?? "");
  const fallback = visible.find((t) => isNcs(t.name))?.id ?? groups[0]?.id;
  const crumbs = useMemo(() => {
    const c = crumbsOf(pick, types);
    return c.length && !c.some((t) => t.hidden) ? c : crumbsOf(fallback, types);
  }, [pick, types, fallback]);
  const root = crumbs[0];
  const node = crumbs[crumbs.length - 1];
  const inRoot = (t: ItemType) => crumbsOf(t.id, types)[0]?.id === root?.id;
  const [list, setList] = useState<MyItem[] | null>(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [modal, setModal] = useState<Modal>(null);
  const move = ncsMove(types);
  const dupAll = ncsDuplicate(types);
  // gợi ý gộp NCS trùng chỉ hiện khi đang xem danh mục chính chứa một trong hai
  const dup = dupAll && (inRoot(dupAll.src) || inRoot(dupAll.dst)) ? dupAll : null;
  const today = todayVN();

  const open = (id: string) => {
    setPick(id);
    localStorage.setItem(PREF, id);
  };

  const reload = useCallback(async () => {
    if (!root) return setList([]);
    try {
      setList(await api.fetchItemsOfTypes([...subtreeIds(root.id, types)]));
    } catch (e) {
      setErr(viError(e));
    }
  }, [root, types, api]);
  useEffect(() => {
    Promise.resolve().then(reload);
  }, [reload, items]);

  const run: Run = async (fn) => {
    setErr("");
    setBusy(true);
    try {
      await fn();
      await onChanged();
      await reload();
      return true;
    } catch (e) {
      setErr(viError(e));
      return false;
    } finally {
      setBusy(false);
    }
  };

  /** Chạy lần lượt các bước xoá / gộp. */
  async function runOps(ops: TypeOp[]) {
    let cur = types;
    for (const o of ops) {
      if (o.op === "parent") {
        const t = cur.find((x) => x.id === o.id);
        if (!t) continue;
        const sort_order = cur.filter((x) => (x.parent_id ?? null) === o.parent_id).length;
        await api.saveType({ ...t, parent_id: o.parent_id, name: o.name, sort_order });
        cur = cur.map((x) => (x.id === o.id ? { ...x, parent_id: o.parent_id, name: o.name, sort_order } : x));
      } else if (o.op === "items") await api.moveItemsType(o.from, o.to);
      else await api.deleteType(o.id);
    }
  }

  async function addNcs() {
    let id = "";
    await run(async () => {
      await api.addTypeTree([{ name: NCS_STARTER.name, color: NCS_STARTER.color, in_report: false, children: NCS_STARTER.children.map((c) => c.name) }], types.filter((t) => !t.parent_id).length);
      const fresh = await api.fetchTypes();
      const ncs = fresh.find((t) => !t.parent_id && t.name === NCS_STARTER.name);
      if (!ncs) return;
      id = ncs.id;
      const study = studyGroup(fresh);
      if (study) await api.saveType({ ...ncs, parent_id: study.id, sort_order: kidsOf(study.id, fresh).length });
      for (const c of NCS_STARTER.children.filter((c) => c.target)) {
        const t = fresh.find((x) => x.parent_id === ncs.id && x.name === c.name);
        if (t && api.hasTargets()) await api.saveType({ ...t, target: c.target });
      }
    });
    if (id) open(id);
  }

  /** Thả một việc vào thẻ. */
  const dropTo = (typeId: string) => (e: DragEvent) => {
    const id = e.dataTransfer.getData(DRAG);
    if (!id) return;
    e.preventDefault();
    const it = list?.find((x) => x.id === id);
    if (it && it.type_id !== typeId) run(() => api.updateItem(id, { type_id: typeId }));
  };

  const same = (a: string, b: string) => a.trim().toLocaleLowerCase("vi") === b.trim().toLocaleLowerCase("vi");
  const siblingsOf = (pid: string | null, except?: string) => types.filter((x) => (x.parent_id ?? null) === pid && x.id !== except);
  /** Thêm danh mục / hạng mục. "Hội thảo x8" = hạng mục đếm 8 lần. Trả về lỗi (chuỗi) hoặc null khi xong. */
  async function addType(parent: ItemType | null, raw: string, goal?: { target: number; due: string | null } | null): Promise<string | null> {
    const g = parseGoalName(raw);
    const name = g.name.slice(0, 60);
    if (!name) return "Gõ tên trước đã.";
    const sibs = siblingsOf(parent?.id ?? null);
    if (sibs.some((x) => same(x.name, name))) return `Đã có “${name}” ở đây. Đặt tên khác, hoặc dùng “Gộp vào…”.`;
    const target = goal?.target ?? (api.hasTargets() && parent ? g.target : null);
    const ok = await run(() => api.saveType({
      name, color: parent?.color ?? "cyan", in_report: parent?.in_report ?? false, sort_order: sibs.length,
      ...(parent ? { parent_id: parent.id } : {}), ...(target ? { target, target_due: goal?.due ?? null } : {}),
    }));
    if (!ok) return "";
    if (!parent) {
      const made = (await api.fetchTypes()).find((x) => !x.parent_id && x.name === name);
      if (made) open(made.id);
    }
    return null;
  }

  const cards = node && list ? boardOf(node.id, types, list) : [];
  const mine = node && list ? list.filter((i) => i.type_id && subtreeIds(node.id, types).has(i.type_id)) : [];
  const done = mine.filter((i) => i.done_at).length;
  const study = studyGroup(types);
  const menuFor = (t: ItemType) => (
    <TypeMenu type={t} canGoal={api.hasTargets() && !kidsOf(t.id, types).length}
      onPick={(k) => (k === "unGoal" ? run(() => api.saveType({ ...t, target: null, target_due: null })) : setModal(k === "name" ? { k, parent: null, type: t } : k === "child" ? { k: "name", parent: t } : { k, type: t }))} />
  );
  const cardProps = { today, evCounts, onEvidence, onEdit, run, api, onItemMenu: (k: "moveItem" | "deleteItem", item: MyItem) => setModal({ k, item }) };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2" role="toolbar" aria-label="Danh mục chính">
        {groups.map((g) => (
          <button key={g.id} type="button" aria-pressed={g.id === root?.id} onClick={() => open(g.id)}
            className={cx("tap min-h-9 rounded-full px-3.5 text-sm font-medium ring-1 ring-inset",
              g.id === root?.id ? "bg-[var(--accent-soft)] text-[var(--accent)] ring-[#0f766e]/60" : "text-[var(--ink)] ring-[var(--line)] hover:ring-[#0f766e]/50")}>
            {g.name}
          </button>
        ))}
        <button type="button" onClick={() => setModal({ k: "name", parent: null })}
          className="tap inline-flex min-h-9 items-center gap-1 rounded-full border border-dashed border-white/25 px-3.5 text-sm text-slate-300 hover:border-[#0f766e]/60 hover:text-[var(--accent)]">
          <Plus size={14} aria-hidden /> Danh mục
        </button>
        {!hasNcs(types) && (
          <Button variant="secondary" className="px-3 py-1.5 text-sm" disabled={busy} onClick={addNcs}
            title={`Tạo ${study ? `${study.name} › ` : ""}NCS › ${NCS_STARTER.children.map((c) => c.name).join(", ")}`}>
            <GraduationCap size={15} aria-hidden /> {study ? `Thêm NCS mẫu vào ${study.name}` : "Thêm dự án NCS mẫu"}
          </Button>
        )}
      </div>

      {dup ? (
        <Hint>
          Có 2 danh mục nghiên cứu sinh: “{dup.src.name}” và “{dup.dst.name}”. Gộp làm một để không phải nhớ việc nằm ở đâu: hạng mục và việc của “{dup.src.name}” chuyển vào “{dup.dst.name}”
          (hạng mục cùng tên thì nhập chung), rồi “{dup.src.name}” được xoá.
          <Button className="px-3 py-1.5 text-sm" disabled={busy} onClick={async () => { if (await run(() => runOps(mergeOps(dup.src.id, dup.dst.id, types)))) open(dup.dst.id); }}>
            Gộp vào “{dup.dst.name}”
          </Button>
        </Hint>
      ) : move ? (
        <Hint>
          {move.ncs.name} đang là một danh mục chính riêng, ngang hàng với {move.into.name}. Chuyển vào {move.into.name} cho gọn; việc bên trong giữ nguyên.
          <Button className="px-3 py-1.5 text-sm" disabled={busy} onClick={async () => {
            if (await run(() => api.saveType({ ...move.ncs, parent_id: move.into.id, sort_order: kidsOf(move.into.id, types).length }))) open(move.ncs.id);
          }}>Chuyển {move.ncs.name} vào {move.into.name}</Button>
        </Hint>
      ) : null}
      <ErrorText>{err}</ErrorText>

      {!node ? (
        <Card className="rounded-3xl p-5 text-sm text-slate-300">
          Chưa có danh mục nào. Bấm “+ Danh mục” để tạo, vd Học cá nhân, rồi thêm hạng mục bên trong như NCS, Hội thảo.
        </Card>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
            {crumbs.length > 1 && (
              <button type="button" onClick={() => open(crumbs[crumbs.length - 2].id)} className={iconBtn} aria-label={`Quay lại ${crumbs[crumbs.length - 2].name}`} title="Quay lại">
                <ChevronLeft size={17} aria-hidden />
              </button>
            )}
            <nav aria-label="Đang xem" className="flex min-w-0 flex-wrap items-center gap-1 text-[15px]">
              {crumbs.map((c, i) => (
                <span key={c.id} className="inline-flex items-center gap-1">
                  {i > 0 && <ChevronRight size={14} className="text-slate-500" aria-hidden />}
                  {i < crumbs.length - 1 ? (
                    <button type="button" className="text-slate-400 hover:text-[var(--accent)] hover:underline" onClick={() => open(c.id)}>{c.name}</button>
                  ) : (
                    <span className="font-semibold text-slate-50" aria-current="page">{c.name}</span>
                  )}
                </span>
              ))}
            </nav>
            {menuFor(node)}
            {mine.length > 0 && (
              <div className="flex min-w-40 flex-1 items-center gap-2">
                <div className="h-1.5 max-w-xs flex-1 overflow-hidden rounded-full bg-white/10" aria-hidden>
                  <div className="h-full rounded-full bg-[var(--accent)]" style={{ width: `${Math.round((done / mine.length) * 100)}%` }} />
                </div>
                <span className="tabular-nums text-xs text-slate-400">Xong {done}/{mine.length} việc</span>
              </div>
            )}
          </div>

          {list == null ? (
            <p className="text-sm text-slate-400">Đang tải…</p>
          ) : (
            <div className="gap-3 md:columns-2 [&>*]:mb-3 [&>*]:break-inside-avoid">
              {cards.map((c) =>
                c.kind === "folder" ? (
                  <FolderCard key={c.type!.id} card={c} types={types} menu={menuFor(c.type!)} onOpen={() => open(c.type!.id)} onDrop={dropTo(c.type!.id)} />
                ) : c.kind === "goal" ? (
                  <GoalCard key={c.type!.id} card={c} menu={menuFor(c.type!)} onDrop={dropTo(c.type!.id)} onGoal={() => setModal({ k: "goal", type: c.type! })} {...cardProps} />
                ) : (
                  <TaskCard key={c.type?.id ?? "chung"} card={c} typeId={c.type?.id ?? node.id} title={c.type?.name ?? `Việc chưa vào hạng mục nào của ${node.name}`}
                    menu={c.type ? menuFor(c.type) : undefined} onDrop={dropTo(c.type?.id ?? node.id)} {...cardProps} />
                ),
              )}
              {cards.length === 0 && (
                <TaskCard card={{ type: node, kind: "tasks", items: [] }} typeId={node.id} title={`Việc trong ${node.name}`} onDrop={dropTo(node.id)} {...cardProps} />
              )}
              <AddTypeCell key={node.id} nodeName={node.name} canGoal={api.hasTargets()} onAdd={(text) => addType(node, text)} />
            </div>
          )}
        </>
      )}

      {modal?.k === "name" && (
        <NameDialog parent={modal.parent} type={modal.type} canGoal={api.hasTargets()} onClose={() => setModal(null)}
          onSave={async (name, goal) => {
            const t = modal.type;
            if (t) {
              if (siblingsOf(t.parent_id ?? null, t.id).some((x) => same(x.name, name))) return `Đã có “${name}” ở đây. Đặt tên khác, hoặc dùng “Gộp vào…”.`;
              if (await run(() => api.saveType({ ...t, name }))) setModal(null);
              return null;
            }
            const r = await addType(modal.parent, name, goal);
            if (r === null) setModal(null);
            return r;
          }} />
      )}
      {modal?.k === "goal" && (
        <GoalDialog type={modal.type} onClose={() => setModal(null)}
          onSave={async (target, due) => { if (await run(() => api.saveType({ ...modal.type, target, target_due: due }))) setModal(null); }} />
      )}
      {(modal?.k === "move" || modal?.k === "merge") && (
        <PickDialog
          title={modal.k === "move" ? `Chuyển “${modal.type.name}” vào…` : `Gộp “${modal.type.name}” vào…`}
          note={modal.k === "move"
            ? "Cả hạng mục con và việc bên trong đi theo."
            : `Mọi việc và hạng mục con của “${modal.type.name}” chuyển sang mục được chọn (hạng mục cùng tên thì nhập chung), rồi “${modal.type.name}” được xoá.`}
          types={types} allowed={new Set((modal.k === "move" ? moveTargets(modal.type.id, types) : mergeTargets(modal.type.id, types)).map((t) => t.id))}
          rootOption={modal.k === "move" && !!modal.type.parent_id ? "Đưa ra ngoài thành danh mục chính" : undefined}
          action={modal.k === "move" ? "Chuyển" : "Gộp"} onClose={() => setModal(null)}
          onPick={async (to) => {
            const t = modal.type;
            const ok = modal.k === "move"
              ? await run(() => api.saveType({ ...t, parent_id: to, name: uniqueName(t.name, types.filter((x) => (x.parent_id ?? null) === to && x.id !== t.id)), sort_order: types.filter((x) => (x.parent_id ?? null) === to).length }))
              : await run(() => runOps(mergeOps(t.id, to!, types)));
            if (ok) {
              setModal(null);
              open(modal.k === "move" ? t.id : to!);
            }
          }} />
      )}
      {modal?.k === "delete" && (() => {
        const t = modal.type;
        const ids = subtreeIds(t.id, types);
        const n = list?.filter((i) => i.type_id === t.id).length ?? 0;
        const kids = kidsOf(t.id, types).length;
        const parent = types.find((x) => x.id === t.parent_id);
        const where = parent ? `“${parent.name}”` : "mục “chưa có danh mục” ở chế độ Danh sách";
        return (
          <ConfirmDialog title={`Xoá “${t.name}”?`} action="Xoá" onClose={() => setModal(null)}
            onYes={async () => { if (await run(() => runOps(deleteOps(t.id, types)))) { setModal(null); if (ids.has(node!.id)) open(parent?.id ?? ""); } }}>
            {kids || n ? (
              <>Chỉ xoá tên danh mục. {[kids ? `${kids} hạng mục con` : "", n ? `${n} việc` : ""].filter(Boolean).join(" và ")} bên trong chuyển lên {where}, không mất việc nào.</>
            ) : (
              <>Danh mục này đang trống.</>
            )}
          </ConfirmDialog>
        );
      })()}
      {modal?.k === "moveItem" && (
        <PickDialog title={`Chuyển việc “${modal.item.title}” sang…`} note="Chọn hạng mục mới cho việc này. Trên máy tính có thể kéo dòng việc thả vào thẻ khác."
          types={types} allowed={new Set(visible.filter((t) => t.id !== modal.item.type_id).map((t) => t.id))} action="Chuyển" onClose={() => setModal(null)}
          onPick={async (to) => { if (await run(() => api.updateItem(modal.item.id, { type_id: to }))) setModal(null); }} />
      )}
      {modal?.k === "deleteItem" && (
        <ConfirmDialog title={`Xoá việc “${modal.item.title}”?`} action="Xoá việc" onClose={() => setModal(null)}
          onYes={async () => { if (await run(() => api.deleteItem(modal.item.id))) setModal(null); }}>
          Việc bị xoá hẳn, không lấy lại được. Muốn giữ lại để xem sau thì tick xong thay vì xoá.
        </ConfirmDialog>
      )}
    </div>
  );
}

function Hint({ children }: { children: ReactNode }) {
  return (
    <Card className="flex flex-wrap items-center gap-3 rounded-2xl p-3.5 text-sm">
      <GraduationCap size={18} className="shrink-0 text-[var(--accent)]" aria-hidden />
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-2 text-slate-300">{children}</div>
    </Card>
  );
}

// ===== Menu ⋯ =====
type MenuItem = { label: string; onClick: () => void; danger?: boolean; hint?: string };
function Menu({ label, items }: { label: string; items: MenuItem[] }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const off = (e: Event) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", off);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("pointerdown", off); document.removeEventListener("keydown", esc); };
  }, [open]);
  return (
    <div ref={ref} className="relative shrink-0" onClick={(e) => e.stopPropagation()}>
      <button type="button" className={iconBtn} aria-label={label} aria-haspopup="menu" aria-expanded={open} title={label} onClick={() => setOpen((v) => !v)}>
        <MoreHorizontal size={17} aria-hidden />
      </button>
      {open && (
        <div role="menu" className="absolute right-0 z-30 mt-1 w-60 overflow-hidden rounded-xl border border-white/15 bg-[var(--surface)] py-1 shadow-[var(--shadow-3)]">
          {items.map((it) => (
            <button key={it.label} type="button" role="menuitem" onClick={() => { setOpen(false); it.onClick(); }}
              className={cx("block w-full px-3 py-2 text-left text-sm hover:bg-white/[0.06]", it.danger ? "text-rose-300" : "text-[var(--ink)]")}>
              {it.label}
              {it.hint && <span className="block text-[11px] text-slate-400">{it.hint}</span>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function TypeMenu({ type, onPick, canGoal }: { type: ItemType; onPick: (k: "name" | "child" | "goal" | "unGoal" | "move" | "merge" | "delete") => void; canGoal: boolean }) {
  return (
    <Menu label={`Sửa “${type.name}”`} items={[
      { label: "Đổi tên", onClick: () => onPick("name") },
      ...(type.target ? [] : [{ label: "Thêm hạng mục con", onClick: () => onPick("child") }]),
      ...(canGoal && !type.target ? [{ label: "Đổi sang đếm số lần", hint: "vd cần dự 8 hội thảo: thẻ hiện 0/8", onClick: () => onPick("goal") }] : []),
      ...(type.target ? [
        { label: "Sửa số lần cần đạt", onClick: () => onPick("goal") },
        { label: "Đổi về danh sách việc", hint: "bỏ đếm, giữ nguyên các dòng đã ghi", onClick: () => onPick("unGoal") },
      ] : []),
      { label: "Chuyển vào…", hint: "đặt vào danh mục khác", onClick: () => onPick("move") },
      { label: "Gộp vào…", hint: "nhập chung với danh mục khác", onClick: () => onPick("merge") },
      { label: "Xoá danh mục", danger: true, onClick: () => onPick("delete") },
    ]} />
  );
}

// ===== Thẻ =====
function Progress({ done, total, tone = "ok", label }: { done: number; total: number; tone?: string; label: string }) {
  const pct = total ? Math.min(100, Math.round((done / total) * 100)) : 0;
  return (
    <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-white/10" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={label}>
      <div className={cx("h-full rounded-full transition-[width] duration-300", BAR[tone])} style={{ width: `${pct}%` }} />
    </div>
  );
}

/** Khung thẻ nhận thả việc. */
function DropCard({ onDrop, children }: { onDrop: (e: DragEvent) => void; children: ReactNode }) {
  const [over, setOver] = useState(false);
  return (
    <div onDragOver={(e) => { if (e.dataTransfer.types.includes(DRAG)) { e.preventDefault(); setOver(true); } }} onDragLeave={() => setOver(false)}
      onDrop={(e) => { setOver(false); onDrop(e); }} className={cx("rounded-2xl transition-shadow", over && "ring-2 ring-[#0f766e]/70")}>
      {children}
    </div>
  );
}

function FolderCard({ card, types, menu, onOpen, onDrop }: { card: BoardCard; types: ItemType[]; menu: ReactNode; onOpen: () => void; onDrop: (e: DragEvent) => void }) {
  const t = card.type!;
  const done = card.items.filter((i) => i.done_at).length;
  const next = card.items.find((i) => !i.done_at && i.starts_at);
  const nextLate = next && dueIn(next.starts_at)?.late;
  const kids = kidsOf(t.id, types);
  return (
    <DropCard onDrop={onDrop}>
      <Card className="rounded-2xl p-3.5">
        <div className="flex items-center gap-2">
          <button type="button" onClick={onOpen} className="flex min-w-0 flex-1 items-center gap-2 text-left">
            <FolderOpen size={17} className="shrink-0 text-[var(--accent)]" aria-hidden />
            <h3 className="min-w-0 flex-1 truncate font-semibold text-slate-50 hover:underline">{t.name}</h3>
          </button>
          {menu}
        </div>
        <button type="button" onClick={onOpen} className="mt-1 block w-full text-left">
          {card.items.length > 0 ? (
            <>
              <Progress done={done} total={card.items.length} label={`Tiến độ ${t.name}`} />
              <p className="mt-1 text-xs text-slate-400">Xong {done}/{card.items.length} việc{next ? ` · ${nextLate ? "Trễ hạn" : "Sắp tới"}: ${next.title} (${dayText(next.starts_at, next.all_day)})` : ""}</p>
            </>
          ) : (
            <p className="text-xs text-slate-400">Chưa có việc.</p>
          )}
          <p className="mt-2 line-clamp-2 text-xs text-slate-300">{kids.length} hạng mục: {kids.map((k) => k.name).join(" · ")}</p>
          <span className="mt-2 inline-flex items-center gap-0.5 text-sm font-medium text-[var(--accent)]">Mở {t.name} <ChevronRight size={15} aria-hidden /></span>
        </button>
      </Card>
    </DropCard>
  );
}

type CardProps = {
  today: string; evCounts: Map<string, number> | null; onEvidence: (it: MyItem) => void; onEdit: (it: MyItem) => void; run: Run; api: BoardApi;
  onItemMenu: (k: "moveItem" | "deleteItem", it: MyItem) => void;
};

function TaskCard({ card, typeId, title, menu, onDrop, today, onEdit, run, api, onItemMenu }: CardProps & {
  card: BoardCard; typeId: string; title: string; menu?: ReactNode; onDrop: (e: DragEvent) => void;
}) {
  const [text, setText] = useState("");
  const [focus, setFocus] = useState(false);
  const [showDone, setShowDone] = useState(false);
  const open = card.items.filter((i) => !i.done_at);
  const done = card.items.filter((i) => i.done_at);
  const parsed = text.trim() ? parseCardInput(text, today) : null;
  const hint = parsed ? [parseHint(parseQuick(text.replace(parsed.location ?? "", ""), today), null, today), parsed.location ? "có link nộp" : ""].filter(Boolean).join(" · ") : "";

  async function add() {
    if (!parsed?.title) return;
    const p = parsed;
    setText("");
    if (!(await run(() => api.addTaskIn({ type_id: typeId, ...p, in_report: card.type?.in_report })))) setText(text);
  }

  return (
    <DropCard onDrop={onDrop}>
      <Card className="rounded-2xl p-3.5">
        <div className="flex items-center gap-2">
          <ListChecks size={16} className="shrink-0 text-slate-400" aria-hidden />
          <h3 className="min-w-0 flex-1 truncate font-semibold text-slate-50">{title}</h3>
          {card.items.length > 0 && <span className="shrink-0 tabular-nums text-xs text-slate-400">Xong {done.length}/{card.items.length}</span>}
          {menu}
        </div>
        {card.items.length > 0 && <Progress done={done.length} total={card.items.length} label={`Tiến độ ${title}`} />}
        {open.length > 0 && <ul className="mt-1 divide-y divide-white/[0.06]">{open.map((it) => <TaskLine key={it.id} it={it} onEdit={onEdit} run={run} api={api} onItemMenu={onItemMenu} />)}</ul>}
        {open.length === 0 && done.length > 0 && <p className="mt-1.5 text-xs text-emerald-300">Đã xong hết.</p>}
        {done.length > 0 && (
          <>
            <button type="button" className="mt-1 text-xs text-slate-400 hover:underline" onClick={() => setShowDone((v) => !v)}>
              {showDone ? "Ẩn việc đã xong" : `Xem ${done.length} việc đã xong`}
            </button>
            {showDone && <ul className="divide-y divide-white/[0.06]">{done.map((it) => <TaskLine key={it.id} it={it} onEdit={onEdit} run={run} api={api} onItemMenu={onItemMenu} />)}</ul>}
          </>
        )}
        <div className="mt-2">
          <label className="flex items-center gap-1.5 rounded-lg px-1 ring-1 ring-transparent focus-within:bg-white/[0.04] focus-within:ring-[#0f766e]/60 hover:bg-white/[0.03]">
            <Plus size={15} className="shrink-0 text-[var(--accent)]" aria-hidden />
            <input value={text} onChange={(e) => setText(e.target.value)} onFocus={() => setFocus(true)} onBlur={() => setFocus(false)} onKeyDown={(e) => { if (e.key === "Enter" && !e.nativeEvent.isComposing) { e.preventDefault(); add(); } if (e.key === "Escape") setText(""); }}
              placeholder="Thêm việc rồi Enter" aria-label={`Thêm việc vào ${title}`}
              className="min-w-0 flex-1 bg-transparent py-2 text-sm outline-none placeholder:text-[var(--accent)]/90" />
            {text.trim() && <Button className="px-2 py-1 text-xs" onClick={add}>Lưu</Button>}
          </label>
          {(hint || focus) && (
            <p className="mt-0.5 pl-6 text-[11px] text-slate-400">
              {hint ? `${hint} · Enter để lưu` : "Gõ tên việc. Có hạn thì thêm “t6 9h” hoặc “15/1”, có link nộp thì dán vào cuối."}
            </p>
          )}
        </div>
      </Card>
    </DropCard>
  );
}

function TaskLine({ it, onEdit, run, api, onItemMenu }: { it: MyItem; onEdit: (it: MyItem) => void; run: Run; api: BoardApi; onItemMenu: CardProps["onItemMenu"] }) {
  const due = !it.done_at ? dueIn(it.starts_at) : null;
  const soon = due && !due.late && /giờ|phút|^còn 1 ngày/.test(due.text);
  const link = linkOf(it.location);
  return (
    <li draggable onDragStart={(e) => { e.dataTransfer.setData(DRAG, it.id); e.dataTransfer.effectAllowed = "move"; }}
      className="group flex items-start gap-1.5 py-1.5">
      <GripVertical size={14} className="mt-1 hidden shrink-0 cursor-grab text-slate-600 opacity-0 group-hover:opacity-100 md:block" aria-hidden />
      <input type="checkbox" className="mt-1 h-4 w-4 shrink-0 accent-emerald-400" checked={!!it.done_at} aria-label={`Xong: ${it.title}`}
        onChange={(e) => run(() => api.setItemDone(it.id, e.target.checked))} />
      <div className="min-w-0 flex-1">
        <button type="button" onClick={() => onEdit(it)} className={cx("text-left text-sm leading-snug break-words hover:underline", it.done_at ? "text-slate-400 line-through" : "text-slate-100")} title="Sửa: hạn, link, lặp lại, ghi chú">
          {it.title}
        </button>
        {(it.starts_at || link) && (
          <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px]">
            {it.starts_at && (
              <span className={cx("inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 tabular-nums ring-1 ring-inset",
                due?.late ? "bg-rose-400/10 text-rose-300 ring-rose-400/30" : soon ? "bg-amber-400/10 text-amber-200 ring-amber-400/30" : "text-slate-300 ring-white/15")}>
                <CalendarClock size={11} aria-hidden /> Hạn {dayText(it.starts_at, it.all_day)}{due ? ` · ${due.text}` : ""}
              </span>
            )}
            {link && (
              <a href={link} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded-md bg-cyan-400/10 px-1.5 py-0.5 text-cyan-300 ring-1 ring-inset ring-cyan-400/30 hover:underline">
                <ExternalLink size={11} aria-hidden /> Mở link nộp
              </a>
            )}
          </div>
        )}
      </div>
      <Menu label={`Việc “${it.title}”`} items={[
        { label: "Sửa chi tiết", hint: "hạn, link nộp, lặp lại, ghi chú", onClick: () => onEdit(it) },
        { label: "Chuyển sang hạng mục khác…", onClick: () => onItemMenu("moveItem", it) },
        { label: "Xoá việc", danger: true, onClick: () => onItemMenu("deleteItem", it) },
      ]} />
    </li>
  );
}

function GoalCard({ card, menu, onDrop, onGoal, today, evCounts, onEvidence, onEdit, run, api, onItemMenu }: CardProps & {
  card: BoardCard; menu: ReactNode; onDrop: (e: DragEvent) => void; onGoal: () => void;
}) {
  const t = card.type!;
  const target = t.target ?? 0;
  const s = goalLists(card.items);
  const g = goalState({ total: card.items.length, done: s.done.length }, target, t.target_due, today);
  const noun = entryNoun(t.name);
  const verb = goalVerb(t.name);
  const [adding, setAdding] = useState(false);
  const [bump, setBump] = useState(false);
  const [last, setLast] = useState<MyItem | null>(null);
  async function plusOne() {
    setBump(true);
    let made: MyItem | null = null;
    await run(async () => { made = await api.addGoalEntry({ type_id: t.id, in_report: t.in_report, title: `${t.name} lần ${card.items.length + 1}`, starts_at: null, all_day: false, done: true }); });
    setLast(made);
    setBump(false);
  }

  const row = (it: MyItem) => {
    const ev = evCounts?.get(it.id) ?? 0;
    return (
      <li key={it.id} draggable onDragStart={(e) => { e.dataTransfer.setData(DRAG, it.id); e.dataTransfer.effectAllowed = "move"; }} className="flex items-start gap-2 py-2">
        <input type="checkbox" className="mt-1 h-4 w-4 shrink-0 accent-emerald-400" checked={!!it.done_at} aria-label={`Đã ${verb}: ${it.title}`}
          title={it.done_at ? `Đã ${verb}` : `Tick khi đã ${verb}`} onChange={(e) => run(() => api.setItemDone(it.id, e.target.checked))} />
        <div className="min-w-0 flex-1">
          <button type="button" onClick={() => onEdit(it)} className="text-left text-sm leading-snug break-words text-slate-100 hover:underline" title="Sửa">{it.title}</button>
          <p className="text-[11px] tabular-nums text-slate-400">{it.starts_at ? dayText(it.starts_at, it.all_day) : "Chưa ghi ngày"}</p>
        </div>
        {evCounts && (
          <button type="button" onClick={() => onEvidence(it)} className={cx("inline-flex shrink-0 items-center gap-0.5 rounded-md px-1.5 py-1 text-[11px] hover:bg-white/10", ev ? "text-emerald-300" : "text-slate-400")}
            aria-label={`Minh chứng của ${it.title}`} title="Minh chứng (giấy mời, ảnh, chứng nhận)">
            <ShieldCheck size={14} aria-hidden /> {ev ? `${ev} minh chứng` : "Minh chứng"}
          </button>
        )}
        <Menu label={`“${it.title}”`} items={[
          { label: "Sửa", onClick: () => onEdit(it) },
          { label: "Chuyển sang hạng mục khác…", onClick: () => onItemMenu("moveItem", it) },
          { label: "Xoá", danger: true, onClick: () => onItemMenu("deleteItem", it) },
        ]} />
      </li>
    );
  };

  return (
    <DropCard onDrop={onDrop}>
      <Card className="rounded-2xl p-3.5">
        <div className="flex items-center gap-2">
          <Target size={16} className="shrink-0 text-[var(--accent)]" aria-hidden />
          <h3 className="min-w-0 flex-1 truncate font-semibold text-slate-50">{t.name}</h3>
          {menu}
        </div>
        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
          <p className="text-sm text-slate-200">Đã {verb} <b className="tabular-nums text-slate-50">{s.done.length}/{target}</b> lần</p>
          <Button className="px-2.5 py-1 text-sm" disabled={bump} onClick={plusOne} title={`Ghi ngay một lần đã ${verb}; tên, ngày, minh chứng điền sau`} aria-label={`Cộng một lần đã ${verb} ${noun}`}>
            +1
          </Button>
          <button type="button" onClick={onGoal} className="text-xs text-slate-400 hover:text-[var(--accent)] hover:underline">Sửa số lần cần đạt</button>
        </div>
        {last && (
          <p className="mt-1 text-xs text-emerald-300" role="status">
            Đã ghi “{last.title}”. Bấm vào tên bên dưới để thêm tên thật, ngày, minh chứng.{" "}
            <button type="button" className="text-slate-300 underline" onClick={async () => { const id = last.id; setLast(null); await run(() => api.deleteItem(id)); }}>Hoàn tác</button>
          </p>
        )}
        <Progress done={s.done.length} total={target} tone={g.tone} label={`Đã ${verb} ${s.done.length} trên ${target}`} />
        <p className={cx("mt-1 text-xs", TXT[g.tone])}>{g.text}</p>

        {card.items.length === 0 ? (
          <p className="mt-2 text-xs text-slate-400">Chưa ghi {noun} nào. Đã {verb} xong thì bấm +1; muốn ghi tên, ngày (để hiện trên lịch) thì bấm “Ghi chi tiết”.</p>
        ) : (
          <>
            {s.planned.length > 0 && (
              <>
                <p className="mt-2 text-[11px] font-medium uppercase tracking-wide text-slate-400">{verb === "dự" ? "Sắp dự" : "Chưa xong"} · {s.planned.length}</p>
                <ul className="divide-y divide-white/[0.06]">{s.planned.map(row)}</ul>
              </>
            )}
            {s.done.length > 0 && (
              <>
                <p className="mt-2 text-[11px] font-medium uppercase tracking-wide text-slate-400">Đã {verb} · {s.done.length}</p>
                <ul className="divide-y divide-white/[0.06]">{s.done.map(row)}</ul>
              </>
            )}
          </>
        )}
        <Button variant="secondary" className="mt-2 px-3 py-1.5 text-sm" onClick={() => setAdding(true)}>
          <Plus size={15} aria-hidden /> Ghi chi tiết một {noun}
        </Button>
        {adding && (
          <EntryDialog noun={noun} verb={verb} today={today} canEvidence={!!evCounts} onClose={() => setAdding(false)}
            onSave={async (d, withEvidence) => {
              let made: MyItem | null = null;
              const ok = await run(async () => { made = await api.addGoalEntry({ type_id: t.id, in_report: t.in_report, ...d }); });
              if (ok) {
                setAdding(false);
                if (withEvidence && made) onEvidence(made);
              }
            }} />
        )}
      </Card>
    </DropCard>
  );
}

/** Ô thêm hạng mục ngay trên bảng: gõ tên rồi Enter; "Hội thảo x8" = thẻ đếm 8 lần. */
function AddTypeCell({ nodeName, canGoal, onAdd }: { nodeName: string; canGoal: boolean; onAdd: (text: string) => Promise<string | null> }) {
  const [text, setText] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const g = canGoal ? parseGoalName(text) : { name: text.trim(), target: null };
  async function add() {
    if (!text.trim() || busy) return;
    setBusy(true);
    const r = await onAdd(text);
    setBusy(false);
    if (r === null) setText("");
    else setErr(r);
  }
  return (
    <div className="rounded-2xl border border-dashed border-white/20 p-3.5 focus-within:border-[#0f766e]/60">
      <label className="flex items-center gap-1.5">
        <Plus size={16} className="shrink-0 text-[var(--accent)]" aria-hidden />
        <input value={text} onChange={(e) => { setText(e.target.value); setErr(""); }} disabled={busy}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.nativeEvent.isComposing) { e.preventDefault(); add(); } if (e.key === "Escape") setText(""); }}
          placeholder={`Thêm hạng mục trong ${nodeName}`} aria-label={`Thêm hạng mục trong ${nodeName}`}
          className="min-w-0 flex-1 bg-transparent py-1.5 text-sm outline-none placeholder:text-slate-300" />
        {text.trim() && <Button className="px-2 py-1 text-xs" disabled={busy} onClick={add}>Thêm</Button>}
      </label>
      <p className={cx("mt-1 pl-6 text-[11px]", err ? "text-rose-300" : "text-slate-400")}>
        {err || (text.trim()
          ? g.target ? `Thẻ đếm số lần: “${g.name}”, cần ${g.target} lần · Enter để thêm` : `Thẻ danh sách việc: “${g.name}” · Enter để thêm`
          : canGoal ? "Gõ tên rồi Enter. Thêm “x8” ở cuối (vd “Hội thảo x8”) để có thẻ đếm số lần." : "Gõ tên rồi Enter.")}
      </p>
    </div>
  );
}

// ===== Hộp thoại =====
function NameDialog({ parent, type, canGoal, onSave, onClose }: {
  parent: ItemType | null; type?: ItemType; canGoal: boolean; onClose: () => void;
  onSave: (name: string, goal: { target: number; due: string | null } | null) => Promise<string | null>;
}) {
  const [name, setName] = useState(type?.name ?? "");
  const [kind, setKind] = useState<"tasks" | "goal">("tasks");
  const [n, setN] = useState("8");
  const [due, setDue] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const title = type ? `Đổi tên “${type.name}”` : parent ? `Thêm hạng mục trong “${parent.name}”` : "Thêm danh mục chính";
  async function save() {
    if (!name.trim()) return;
    let goal = null;
    if (!type && kind === "goal") {
      const v = Number(n);
      if (!Number.isInteger(v) || v < 1 || v > 999) return setErr("Số lần cần đạt là số từ 1 đến 999.");
      goal = { target: v, due: due || null };
    }
    setBusy(true);
    const r = await onSave(name.trim().slice(0, 60), goal);
    setBusy(false);
    if (r) setErr(r);
  }
  const opt = (v: "tasks" | "goal", label: string, sub: string) => (
    <button type="button" aria-pressed={kind === v} onClick={() => setKind(v)}
      className={cx("rounded-xl p-2.5 text-left ring-1 ring-inset", kind === v ? "bg-[var(--accent-soft)] ring-[#0f766e]/60" : "ring-white/15 hover:ring-[#0f766e]/40")}>
      <span className="block text-sm font-medium text-slate-50">{label}</span>
      <span className="block text-[11px] text-slate-400">{sub}</span>
    </button>
  );
  return (
    <Dialog open onClose={onClose} title={title}>
      <div className="space-y-3">
        <Field label="Tên">
          <Input value={name} onChange={(e) => { setName(e.target.value); setErr(""); }} onKeyDown={(e) => e.key === "Enter" && !e.nativeEvent.isComposing && save()}
            placeholder={parent ? "vd Kinh tế định lượng, Hội thảo x8" : "vd Học cá nhân"} autoFocus />
        </Field>
        {!type && parent && canGoal && kind === "tasks" && (
          <p className="-mt-1 text-[11px] text-slate-400">
            {parseGoalName(name).target ? `Sẽ tạo thẻ đếm: “${parseGoalName(name).name}”, cần ${parseGoalName(name).target} lần.` : "Mẹo: gõ “Hội thảo x8” là tạo luôn thẻ đếm 8 lần, khỏi chọn bên dưới."}
          </p>
        )}
        {!type && parent && canGoal && (
          <>
            <div className="grid grid-cols-2 gap-2" role="group" aria-label="Kiểu hạng mục">
              {opt("tasks", "Danh sách việc", "vd một môn học: bài tập, hạn nộp, link nộp")}
              {opt("goal", "Đếm số lần (chỉ tiêu)", "vd cần dự 8 hội thảo: ghi từng lần đã dự")}
            </div>
            {kind === "goal" && (
              <div className="grid grid-cols-2 gap-2">
                <Field label="Số lần cần đạt"><Input type="number" min={1} max={999} value={n} onChange={(e) => setN(e.target.value)} /></Field>
                <Field label="Hạn đạt (không bắt buộc)"><Input type="date" value={due} onChange={(e) => setDue(e.target.value)} /></Field>
              </div>
            )}
          </>
        )}
        <ErrorText>{err}</ErrorText>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>Huỷ</Button>
          <Button disabled={busy || !name.trim()} onClick={save}>{type ? "Lưu tên" : "Thêm"}</Button>
        </div>
      </div>
    </Dialog>
  );
}

function PickDialog({ title, note, types, allowed, rootOption, action, onPick, onClose }: {
  title: string; note: string; types: ItemType[]; allowed: Set<string>; rootOption?: string; action: string; onClose: () => void; onPick: (to: string | null) => Promise<void>;
}) {
  const [sel, setSel] = useState<string | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const rows: { t: ItemType; depth: number }[] = [];
  const walk = (pid: string | null, depth: number) => {
    for (const t of types.filter((x) => (x.parent_id ?? null) === pid && !x.hidden).sort((a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name, "vi"))) {
      rows.push({ t, depth });
      walk(t.id, depth + 1);
    }
  };
  walk(null, 0);
  return (
    <Dialog open onClose={onClose} title={title}>
      <div className="space-y-3">
        <p className="text-sm text-slate-300">{note}</p>
        <ul className="max-h-[50dvh] space-y-0.5 overflow-auto rounded-xl ring-1 ring-white/10 p-1" role="listbox" aria-label="Chọn nơi đến">
          {rootOption && (
            <li>
              <button type="button" role="option" aria-selected={sel === null} onClick={() => setSel(null)}
                className={cx("w-full rounded-lg px-2.5 py-2 text-left text-sm", sel === null ? "bg-[var(--accent-soft)] text-[var(--accent)]" : "hover:bg-white/[0.05]")}>
                {rootOption}
              </button>
            </li>
          )}
          {rows.map(({ t, depth }) => {
            const ok = allowed.has(t.id);
            return (
              <li key={t.id}>
                <button type="button" role="option" aria-selected={sel === t.id} disabled={!ok} onClick={() => setSel(t.id)} style={{ paddingLeft: `${0.625 + depth * 1.1}rem` }}
                  className={cx("flex w-full items-center gap-1.5 rounded-lg py-2 pr-2.5 text-left text-sm", sel === t.id ? "bg-[var(--accent-soft)] text-[var(--accent)]" : ok ? "hover:bg-white/[0.05]" : "cursor-not-allowed text-slate-500")}>
                  {depth > 0 && <ChevronRight size={12} className="shrink-0 text-slate-500" aria-hidden />}
                  {t.name}
                </button>
              </li>
            );
          })}
        </ul>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>Huỷ</Button>
          <Button disabled={busy || sel === undefined} onClick={async () => { setBusy(true); await onPick(sel ?? null); setBusy(false); }}>{action}</Button>
        </div>
      </div>
    </Dialog>
  );
}

function ConfirmDialog({ title, action, children, onYes, onClose }: { title: string; action: string; children: ReactNode; onYes: () => Promise<void>; onClose: () => void }) {
  const [busy, setBusy] = useState(false);
  return (
    <Dialog open onClose={onClose} title={title}>
      <div className="space-y-3">
        <p className="text-sm text-slate-300">{children}</p>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>Huỷ</Button>
          <Button variant="danger" disabled={busy} onClick={async () => { setBusy(true); await onYes(); setBusy(false); }}>{action}</Button>
        </div>
      </div>
    </Dialog>
  );
}

function EntryDialog({ noun, verb, today, canEvidence, onSave, onClose }: {
  noun: string; verb: string; today: string; canEvidence: boolean; onClose: () => void;
  onSave: (d: { title: string; starts_at: string | null; all_day: boolean; done: boolean; notes: string | null }, withEvidence: boolean) => Promise<void>;
}) {
  const [f, setF] = useState({ name: "", day: "", time: "", notes: "" });
  const [state, setState] = useState<"done" | "plan" | null>(null);
  const [ev, setEv] = useState(true);
  const [busy, setBusy] = useState(false);
  const attended = state ? state === "done" : !(f.day && f.day > today);
  async function save() {
    if (!f.name.trim()) return;
    setBusy(true);
    await onSave({ title: f.name, ...entryWhen(f.day || null, f.time || null), done: attended, notes: f.notes.trim() || null }, canEvidence && attended && ev);
    setBusy(false);
  }
  const opt = (v: "done" | "plan", label: string, sub: string) => (
    <button type="button" aria-pressed={attended === (v === "done")} onClick={() => setState(v)}
      className={cx("rounded-xl p-2.5 text-left ring-1 ring-inset", attended === (v === "done") ? "bg-[var(--accent-soft)] ring-[#0f766e]/60" : "ring-white/15 hover:ring-[#0f766e]/40")}>
      <span className="block text-sm font-medium text-slate-50">{label}</span>
      <span className="block text-[11px] text-slate-400">{sub}</span>
    </button>
  );
  return (
    <Dialog open onClose={onClose} title={`Ghi một ${noun}`}>
      <div className="space-y-3">
        <Field label={`Tên ${noun}`}><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder={verb === "dự" ? "vd Hội thảo khoa học UFM 2027" : `vd tên ${noun}`} autoFocus /></Field>
        <div className="grid grid-cols-2 gap-2">
          <Field label="Ngày (không bắt buộc)"><Input type="date" value={f.day} onChange={(e) => setF({ ...f, day: e.target.value })} /></Field>
          <Field label="Giờ"><Input type="time" value={f.time} disabled={!f.day} onChange={(e) => setF({ ...f, time: e.target.value })} /></Field>
        </div>
        <div className="grid grid-cols-2 gap-2" role="group" aria-label="Tình trạng">
          {opt("done", `Đã ${verb}`, "Tính vào chỉ tiêu ngay")}
          {opt("plan", verb === "dự" ? "Sắp dự" : "Chưa xong", `Tick “đã ${verb}” sau`)}
        </div>
        <Field label="Ghi chú (không bắt buộc)"><Textarea rows={2} value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} placeholder="Địa điểm, vai trò (dự / báo cáo)…" /></Field>
        {canEvidence && attended && (
          <label className="flex items-center gap-2 text-sm text-slate-300">
            <input type="checkbox" className="h-4 w-4 accent-emerald-400" checked={ev} onChange={(e) => setEv(e.target.checked)} />
            Lưu xong thì mở phần minh chứng (giấy mời, ảnh, chứng nhận)
          </label>
        )}
        <p className="text-[11px] text-slate-400">Có ngày thì {noun} hiện trên Thời khoá biểu. Không ghi ngày thì chỉ nằm ở đây.</p>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>Huỷ</Button>
          <Button disabled={busy || !f.name.trim()} onClick={save}><Check size={14} aria-hidden /> Lưu</Button>
        </div>
      </div>
    </Dialog>
  );
}

export function GoalDialog({ type, onClose, onSave }: { type: ItemType; onClose: () => void; onSave: (target: number | null, due: string | null) => Promise<void> }) {
  const [n, setN] = useState(type.target ? String(type.target) : "8");
  const [due, setDue] = useState(type.target_due ?? "");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  async function save(clear = false) {
    const v = clear ? null : Number(n);
    if (!clear && (!Number.isInteger(v) || v! < 1 || v! > 999)) return setErr("Số lần cần đạt là số từ 1 đến 999.");
    setBusy(true);
    await onSave(v, clear ? null : due || null);
    setBusy(false);
  }
  return (
    <Dialog open onClose={onClose} title={`Đếm số lần: ${type.name}`}>
      <div className="space-y-3">
        <p className="text-sm text-slate-300">
          Dùng cho việc cần đạt đủ số lần, vd dự 8 hội thảo trong 2 năm. Thẻ sẽ hiện “Đã dự x/8”, ghi từng lần với tên, ngày và minh chứng.
        </p>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Số lần cần đạt"><Input type="number" min={1} max={999} value={n} onChange={(e) => setN(e.target.value)} autoFocus /></Field>
          <Field label="Hạn đạt (không bắt buộc)"><Input type="date" value={due} onChange={(e) => setDue(e.target.value)} /></Field>
        </div>
        <ErrorText>{err}</ErrorText>
        <div className="flex flex-wrap justify-end gap-2">
          {type.target && <Button variant="ghost" className="mr-auto" disabled={busy} onClick={() => save(true)}>Thôi đếm, về danh sách việc</Button>}
          <Button variant="ghost" onClick={onClose}>Huỷ</Button>
          <Button disabled={busy} onClick={() => save()}>Lưu</Button>
        </div>
      </div>
    </Dialog>
  );
}
