"use client";
// Trình sửa đầu mục dạng cây dùng chung (0026): thêm mục con nhiều cấp, đổi tên, đổi màu, ẩn,
// lên / xuống, thụt vào / lùi ra, xoá. Dùng cho danh mục việc, nhóm việc bộ môn, mục riêng trong lớp.
import { ArrowDown, ArrowUp, CornerDownRight, Eye, EyeOff, IndentDecrease, IndentIncrease, Plus, Trash2 } from "lucide-react";
import { useState, type ReactNode } from "react";
import { CAT_COLORS, type CatColor } from "@/lib/dept";
import { buildTree, flatten, indentTarget, MAX_DEPTH, moveWithin, outdentTarget, subtreeIds, type TreeNode } from "@/lib/tree";
import { Button, cx, Input, Select } from "./ui";

export type EditorNode = TreeNode & { color?: CatColor };

export type TreeOps<T extends EditorNode> = {
  add: (parent: T | null, name: string, sortOrder: number) => Promise<unknown>;
  rename: (n: T, name: string) => Promise<unknown>;
  setParent: (n: T, parent: string | null, sortOrder: number) => Promise<unknown>;
  reorder: (ids: string[]) => Promise<unknown>;
  remove: (n: T) => Promise<unknown>;
  setColor?: (n: T, color: CatColor) => Promise<unknown>;
  setHidden?: (n: T, hidden: boolean) => Promise<unknown>;
};

const iconBtn =
  "grid h-9 w-9 shrink-0 place-items-center rounded-lg text-slate-400 hover:bg-white/10 hover:text-white disabled:opacity-30 disabled:hover:bg-transparent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/60";

export function TreeEditor<T extends EditorNode>({
  nodes, ops, run, busy, noun = "đầu mục", rootPlaceholder, countOf, itemNoun = "mục", extra, canEdit = true,
}: {
  nodes: T[];
  ops: TreeOps<T>;
  /** chạy một thao tác, tự báo lỗi / tải lại; trả về true nếu thành công */
  run: (fn: () => Promise<unknown>) => Promise<boolean>;
  busy?: boolean;
  noun?: string;
  rootPlaceholder?: string;
  /** số mục (việc, tài liệu…) đang gắn vào đầu mục, để cảnh báo khi xoá */
  countOf?: (id: string) => number;
  itemNoun?: string;
  /** thêm dòng riêng dưới mỗi đầu mục (vd ô tick báo cáo) */
  extra?: (n: T) => ReactNode;
  canEdit?: boolean;
}) {
  const [adding, setAdding] = useState<string | null>(null); // id mục cha đang thêm mục con
  const [childName, setChildName] = useState("");
  const [rootName, setRootName] = useState("");
  const rows = flatten(buildTree(nodes));
  const roots = rows.filter((r) => r.depth === 1).length;
  const kidsOf = (id: string) => nodes.filter((n) => n.parent_id === id).length;

  async function addChild(parent: T) {
    const name = childName.trim();
    if (!name) return;
    if (await run(() => ops.add(parent, name, kidsOf(parent.id)))) setChildName("");
  }

  function confirmDelete(n: T) {
    const ids = subtreeIds(n.id, nodes);
    const sub = ids.size - 1;
    const items = countOf ? [...ids].reduce((s, id) => s + countOf(id), 0) : 0;
    const parts = [
      sub ? `${sub} mục con bên trong cũng bị xoá.` : "",
      items ? `${items} ${itemNoun} đang gắn vẫn giữ, chỉ thành chưa phân loại.` : "",
    ].filter(Boolean);
    if (confirm(`Xoá ${noun} “${n.name}”?${parts.length ? ` ${parts.join(" ")}` : ""}`)) run(() => ops.remove(n));
  }

  return (
    <div className="space-y-2">
      {rows.length > 0 && (
        <ul className="space-y-1" aria-label={`Cây ${noun}`}>
          {rows.map(({ node: n, depth }) => {
            const up = moveWithin(n, nodes, -1);
            const down = moveWithin(n, nodes, 1);
            const inTo = indentTarget(n, nodes);
            const outTo = outdentTarget(n, nodes);
            const color = n.color ? CAT_COLORS[n.color] : undefined;
            return (
              <li key={n.id} className={cx("rounded-xl border border-white/[0.08] bg-white/[0.02] p-1.5", n.hidden && "opacity-60")} style={{ marginLeft: `${(depth - 1) * 1.1}rem` }}>
                <div className="flex flex-wrap items-center gap-1">
                  {depth > 1 ? <CornerDownRight size={13} className="shrink-0 text-slate-500" aria-hidden /> : null}
                  {color && <span className={cx("h-2.5 w-2.5 shrink-0 rounded-full", color.dot)} aria-hidden />}
                  {canEdit ? (
                    <Input key={`${n.id}:${n.name}`} defaultValue={n.name} aria-label={`Tên ${noun} cấp ${depth}`} className="min-w-0 flex-1 basis-40 py-1.5!"
                      onBlur={(e) => { const v = e.target.value.trim(); if (v && v !== n.name) run(() => ops.rename(n, v)); }}
                      onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()} />
                  ) : (
                    <span className="min-w-0 flex-1 truncate px-1 text-sm">{n.name}</span>
                  )}
                  {canEdit && (
                    <span className="flex flex-wrap items-center">
                      {ops.setColor && (
                        <Select data-compact value={n.color ?? "cyan"} aria-label={`Màu của ${n.name}`} className="w-auto! py-1.5!"
                          onChange={(e) => run(() => ops.setColor!(n, e.target.value as CatColor))}>
                          {Object.entries(CAT_COLORS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
                        </Select>
                      )}
                      <button type="button" className={iconBtn} disabled={busy || !up} aria-label={`Đưa ${n.name} lên`} title="Lên" onClick={() => up && run(() => ops.reorder(up))}><ArrowUp size={15} aria-hidden /></button>
                      <button type="button" className={iconBtn} disabled={busy || !down} aria-label={`Đưa ${n.name} xuống`} title="Xuống" onClick={() => down && run(() => ops.reorder(down))}><ArrowDown size={15} aria-hidden /></button>
                      <button type="button" className={iconBtn} disabled={busy || !outTo} aria-label={`Lùi ${n.name} ra một cấp`} title="Lùi ra một cấp"
                        onClick={() => outTo && run(() => ops.setParent(n, outTo.parent, 999))}><IndentDecrease size={15} aria-hidden /></button>
                      <button type="button" className={iconBtn} disabled={busy || !inTo} aria-label={`Đưa ${n.name} vào trong mục phía trên`} title="Thành mục con của mục phía trên"
                        onClick={() => inTo && run(() => ops.setParent(n, inTo, kidsOf(inTo)))}><IndentIncrease size={15} aria-hidden /></button>
                      {ops.setHidden && (
                        <button type="button" className={iconBtn} disabled={busy} aria-pressed={!!n.hidden} aria-label={n.hidden ? `Hiện lại ${n.name}` : `Ẩn ${n.name}`} title={n.hidden ? "Đang ẩn, bấm để hiện" : "Ẩn khỏi bộ lọc, ô chọn"}
                          onClick={() => run(() => ops.setHidden!(n, !n.hidden))}>{n.hidden ? <EyeOff size={15} aria-hidden /> : <Eye size={15} aria-hidden />}</button>
                      )}
                      <button type="button" className={iconBtn} disabled={busy || depth >= MAX_DEPTH} aria-label={`Thêm mục con trong ${n.name}`} title={depth >= MAX_DEPTH ? `Tối đa ${MAX_DEPTH} cấp` : "Thêm mục con"}
                        onClick={() => { setAdding(adding === n.id ? null : n.id); setChildName(""); }}><Plus size={15} aria-hidden /></button>
                      <button type="button" className={cx(iconBtn, "hover:text-rose-300")} disabled={busy} aria-label={`Xoá ${n.name}`} title="Xoá" onClick={() => confirmDelete(n)}><Trash2 size={15} aria-hidden /></button>
                    </span>
                  )}
                </div>
                {extra?.(n)}
                {adding === n.id && (
                  <div className="mt-1 flex items-center gap-2 pl-4">
                    <CornerDownRight size={14} className="shrink-0 text-slate-500" aria-hidden />
                    <Input autoFocus value={childName} onChange={(e) => setChildName(e.target.value)}
                      onKeyDown={(e) => { if (e.key === "Enter") addChild(n); if (e.key === "Escape") setAdding(null); }}
                      placeholder={`Mục con trong ${n.name}`} aria-label={`Tên mục con mới trong ${n.name}`} className="min-w-0 flex-1 py-1.5!" />
                    <Button variant="secondary" disabled={!childName.trim() || busy} onClick={() => addChild(n)} className="shrink-0"><Plus size={15} aria-hidden /> Thêm</Button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {canEdit && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-dashed border-white/15 p-2">
          <Input value={rootName} onChange={(e) => setRootName(e.target.value)} placeholder={rootPlaceholder ?? `Thêm ${noun} mới`} aria-label={`Tên ${noun} mới`}
            className="min-w-0 flex-1 basis-48"
            onKeyDown={async (e) => { if (e.key === "Enter" && rootName.trim() && (await run(() => ops.add(null, rootName.trim(), roots)))) setRootName(""); }} />
          <Button disabled={!rootName.trim() || busy} onClick={async () => { if (await run(() => ops.add(null, rootName.trim(), roots))) setRootName(""); }}>
            <Plus size={15} aria-hidden /> Thêm {noun}
          </Button>
        </div>
      )}
    </div>
  );
}
