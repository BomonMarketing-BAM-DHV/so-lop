"use client";
// "Tiến độ & chỉ tiêu" ở Việc của tôi (0049): cây danh mục (Nhóm lớn › Hạng mục › Việc con) với thanh tiến độ,
// danh mục có chỉ tiêu (vd 8 hội thảo) ghi từng lần kèm minh chứng, báo còn thiếu bao nhiêu trước hạn.
import { ChevronDown, ChevronRight, GraduationCap, Plus, ShieldCheck, Target, Wand2 } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { goalState, hasNcs, NCS_STARTER, rollup, type Tally } from "@/lib/goals";
import { addGoalEntry, addTypeTree, fetchGoalEntries, fetchTypeCounts, fetchTypes, hasTargets, saveType, type ItemType, type MyItem } from "@/lib/my-items";
import { todayVN } from "@/lib/schedule";
import { viError } from "@/lib/supabase/client";
import { buildTree, flatten, subtreeIds } from "@/lib/tree";
import { Button, cx, Dialog, ErrorText, Field, FoldCard, Input, Textarea } from "./ui";

const BAR: Record<string, string> = { done: "bg-emerald-400", ok: "bg-[var(--accent)]", warn: "bg-amber-400", late: "bg-rose-400" };
const TXT: Record<string, string> = { done: "text-emerald-300", ok: "text-slate-400", warn: "text-amber-200", late: "text-rose-300" };

export function GoalPanel({ types, reloadKey, evCounts, onFilter, onEvidence, onChanged }: {
  types: ItemType[];
  /** Đổi khi danh sách việc tải lại (tick xong…) để đếm lại. */
  reloadKey: unknown;
  evCounts: Map<string, number> | null;
  onFilter: (typeId: string) => void;
  onEvidence: (it: MyItem) => void;
  onChanged: () => Promise<void>;
}) {
  const [rows, setRows] = useState<{ type_id: string; done: boolean }[] | null>(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [goalOf, setGoalOf] = useState<ItemType | null>(null);
  const [logOf, setLogOf] = useState<ItemType | null>(null);
  const [entries, setEntries] = useState<Map<string, MyItem[]>>(new Map());
  const v49 = hasTargets();
  const today = todayVN();

  const loadCounts = useCallback(() => fetchTypeCounts().then(setRows, (e) => setErr(viError(e))), []);
  useEffect(() => {
    Promise.resolve().then(loadCounts);
  }, [loadCounts, reloadKey]);

  const visible = useMemo(() => types.filter((t) => !t.hidden), [types]);
  const tally = useMemo(() => rollup(visible, rows ?? []), [visible, rows]);
  // Chỉ hiện nhánh có việc hoặc có chỉ tiêu (cả mục cha của chúng)
  const tree = useMemo(() => {
    const keep = new Set<string>();
    for (const t of visible) {
      if ((tally.get(t.id)?.total ?? 0) > 0 || t.target) {
        let cur: ItemType | undefined = t;
        while (cur && !keep.has(cur.id)) {
          keep.add(cur.id);
          cur = cur.parent_id ? visible.find((x) => x.id === cur!.parent_id) : undefined;
        }
      }
    }
    return flatten(buildTree(visible.filter((t) => keep.has(t.id))));
  }, [visible, tally]);

  // Mặc định chỉ hiện nhóm lớn (đã gập); bấm mũi tên để mở hạng mục bên trong
  const closed = (id: string) => !open.has(id);
  const shownRows = tree.filter((r) => {
    let p = r.node.parent_id;
    while (p) {
      if (closed(p)) return false;
      p = types.find((x) => x.id === p)?.parent_id ?? null;
    }
    return true;
  });

  async function loadEntries(t: ItemType) {
    const ids = [...subtreeIds(t.id, types)];
    try {
      const list = await fetchGoalEntries(ids);
      setEntries((m) => new Map(m).set(t.id, list));
    } catch (e) {
      setErr(viError(e));
    }
  }

  async function addNcs() {
    setBusy(true);
    setErr("");
    try {
      await addTypeTree([{ name: NCS_STARTER.name, color: NCS_STARTER.color, in_report: false, children: NCS_STARTER.children.map((c) => c.name) }], types.filter((t) => !t.parent_id).length);
      const fresh = await fetchTypes();
      const root = fresh.find((t) => !t.parent_id && t.name === NCS_STARTER.name);
      for (const c of NCS_STARTER.children.filter((c) => c.target)) {
        const t = fresh.find((x) => x.parent_id === root?.id && x.name === c.name);
        if (t && v49) await saveType({ ...t, target: c.target });
      }
      if (root) setOpen((s) => new Set(s).add(root.id));
      await onChanged();
    } catch (e) {
      setErr(viError(e));
    } finally {
      setBusy(false);
    }
  }

  const summary = tree.filter((r) => r.node.target).map((r) => `${r.node.name} ${goalState(tally.get(r.node.id) ?? { total: 0, done: 0 }, r.node.target, r.node.target_due, today).count}`).join(" · ");

  return (
    <FoldCard icon={Target} title="Tiến độ & chỉ tiêu" summary={summary || (tree.length ? `${tree.filter((r) => r.depth === 1).length} nhóm` : "Chưa có")}
      hint="Danh mục nhiều cấp làm phân cấp: Nhóm lớn (vd NCS) › Hạng mục (môn học phần, bài báo, hội thảo…) › Việc con. Tick xong việc con thì thanh tự tăng. Danh mục có chỉ tiêu (vd 8 hội thảo) thì bấm “Ghi 1 lần” mỗi khi làm được, kèm minh chứng.">
      <div className="space-y-2 text-sm">
        {!hasNcs(types) && (
          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-violet-300/25 bg-violet-400/[0.06] p-3">
            <GraduationCap size={16} className="text-violet-300" aria-hidden />
            <span className="min-w-0 flex-1 text-slate-300">
              Bộ mẫu NCS: {NCS_STARTER.children.map((c) => (c.target ? `${c.name} (chỉ tiêu ${c.target})` : c.name)).join(", ")}. Không tự vào báo cáo tháng.
            </span>
            <Button variant="secondary" className="px-2.5 py-1 text-xs" disabled={busy} onClick={addNcs}><Wand2 size={14} aria-hidden /> Thêm bộ mẫu NCS</Button>
          </div>
        )}
        {rows == null && !err && <p className="text-slate-400">Đang đếm…</p>}
        {rows && tree.length === 0 && <p className="text-slate-400">Chưa có danh mục nào có việc. Gắn danh mục cho việc (nút ⋯ ở mỗi việc) để thấy tiến độ ở đây.</p>}
        <ul className="space-y-1">
          {shownRows.map(({ node: t, depth }) => {
            const tl: Tally = tally.get(t.id) ?? { total: 0, done: 0 };
            const g = goalState(tl, t.target, t.target_due, today);
            const hasKids = tree.some((r) => r.node.parent_id === t.id);
            const list = entries.get(t.id);
            return (
              <li key={t.id} style={{ paddingLeft: `${(depth - 1) * 1.1}rem` }}>
                <div className="flex items-center gap-1.5">
                  {hasKids ? (
                    <button type="button" className="grid h-7 w-7 shrink-0 place-items-center rounded-lg text-slate-400 hover:bg-white/10" aria-label={closed(t.id) ? `Mở ${t.name}` : `Thu gọn ${t.name}`}
                      onClick={() => setOpen((s) => { const n = new Set(s); if (n.has(t.id)) n.delete(t.id); else n.add(t.id); return n; })}>
                      {closed(t.id) ? <ChevronRight size={15} /> : <ChevronDown size={15} />}
                    </button>
                  ) : <span className="w-7 shrink-0" />}
                  <button type="button" className={cx("min-w-0 truncate text-left hover:text-[var(--accent)] hover:underline", depth === 1 ? "font-semibold text-slate-50" : "text-slate-200")} onClick={() => onFilter(t.id)} title="Lọc việc theo danh mục này">
                    {t.name}
                  </button>
                  <span className="ml-auto shrink-0 tabular-nums text-xs text-slate-300">{g.count}</span>
                </div>
                <div className="ml-8">
                  <div className="h-1.5 overflow-hidden rounded-full bg-white/10" role="progressbar" aria-valuenow={g.pct} aria-valuemin={0} aria-valuemax={100} aria-label={`Tiến độ ${t.name}`}>
                    <div className={cx("h-full rounded-full transition-[width] duration-300", BAR[g.tone])} style={{ width: `${g.pct}%` }} />
                  </div>
                  <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                    <span className={TXT[g.tone]}>{g.text}</span>
                    {t.target ? (
                      <>
                        <button type="button" className="inline-flex items-center gap-0.5 text-[var(--accent)] hover:underline" onClick={() => setLogOf(t)}><Plus size={12} aria-hidden /> Ghi 1 lần</button>
                        <button type="button" className="text-slate-400 hover:underline" onClick={() => (list ? setEntries((m) => { const n = new Map(m); n.delete(t.id); return n; }) : loadEntries(t))}>
                          {list ? "Ẩn các lần đã ghi" : "Xem các lần đã ghi"}
                        </button>
                      </>
                    ) : null}
                    {v49 && (
                      <button type="button" className="text-slate-400 hover:underline" onClick={() => setGoalOf(t)}>{t.target ? "Sửa chỉ tiêu" : "Đặt chỉ tiêu"}</button>
                    )}
                  </div>
                  {list && (
                    <ul className="mt-1 space-y-0.5 rounded-lg bg-white/[0.03] p-2 text-xs">
                      {list.length === 0 && <li className="text-slate-400">Chưa ghi lần nào.</li>}
                      {list.map((it, i) => {
                        const ev = evCounts?.get(it.id) ?? 0;
                        return (
                          <li key={it.id} className="flex items-center gap-2">
                            <span className="w-5 shrink-0 text-right tabular-nums text-slate-400">{list.length - i}</span>
                            <span className="min-w-0 flex-1 truncate text-slate-200">{it.title}</span>
                            <span className="shrink-0 tabular-nums text-slate-400">{it.starts_at ? new Date(it.starts_at).toLocaleDateString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" }) : ""}</span>
                            {evCounts && (
                              <button type="button" onClick={() => onEvidence(it)} className={cx("inline-flex shrink-0 items-center gap-0.5 rounded px-1 hover:bg-white/10", ev ? "text-emerald-300" : "text-slate-400")} aria-label={`Minh chứng của ${it.title}`}>
                                <ShieldCheck size={12} aria-hidden /> {ev || "+"}
                              </button>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
        {!v49 && tree.length > 0 && <p className="text-xs text-slate-400">Đặt chỉ tiêu (vd 8 hội thảo) cần chạy file SQL 2026-12-27-chi-tieu.sql trên Supabase.</p>}
        <ErrorText>{err}</ErrorText>
      </div>

      {goalOf && (
        <GoalDialog type={goalOf} onClose={() => setGoalOf(null)}
          onSave={async (target, due) => {
            await saveType({ ...goalOf, target, target_due: due });
            setGoalOf(null);
            await onChanged();
          }} />
      )}
      {logOf && (
        <LogDialog type={logOf} onClose={() => setLogOf(null)}
          onSave={async (title, day, notes) => {
            const it = await addGoalEntry({ type_id: logOf.id, title, day, notes, in_report: logOf.in_report });
            const t = logOf;
            setLogOf(null);
            await onChanged();
            await loadCounts();
            await loadEntries(t);
            onEvidence(it); // mở ngay khung minh chứng để tải giấy chứng nhận / ảnh
          }} />
      )}
    </FoldCard>
  );
}

function GoalDialog({ type, onClose, onSave }: { type: ItemType; onClose: () => void; onSave: (target: number | null, due: string | null) => Promise<void> }) {
  const [n, setN] = useState(type.target ? String(type.target) : "");
  const [due, setDue] = useState(type.target_due ?? "");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  async function save(clear = false) {
    const v = clear ? null : Number(n);
    if (!clear && (!Number.isInteger(v) || v! < 1 || v! > 999)) return setErr("Chỉ tiêu là số từ 1 đến 999.");
    setBusy(true);
    try {
      await onSave(v, clear ? null : due || null);
    } catch (e) {
      setErr(viError(e));
      setBusy(false);
    }
  }
  return (
    <Dialog open onClose={onClose} title={`Chỉ tiêu: ${type.name}`}>
      <div className="space-y-3">
        <p className="text-sm text-slate-300">Số việc cần làm xong trong danh mục này (tính cả mục con), vd tham gia 8 hội thảo, 2 bài báo.</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Chỉ tiêu"><Input type="number" min={1} max={999} value={n} onChange={(e) => setN(e.target.value)} autoFocus /></Field>
          <Field label="Hạn đạt (tuỳ chọn)"><Input type="date" value={due} onChange={(e) => setDue(e.target.value)} /></Field>
        </div>
        <ErrorText>{err}</ErrorText>
        <div className="flex flex-wrap justify-end gap-2">
          {type.target && <Button variant="ghost" className="mr-auto" disabled={busy} onClick={() => save(true)}>Bỏ chỉ tiêu</Button>}
          <Button variant="ghost" onClick={onClose}>Huỷ</Button>
          <Button disabled={busy} onClick={() => save()}>Lưu</Button>
        </div>
      </div>
    </Dialog>
  );
}

function LogDialog({ type, onClose, onSave }: { type: ItemType; onClose: () => void; onSave: (title: string, day: string, notes: string) => Promise<void> }) {
  const [title, setTitle] = useState("");
  const [day, setDay] = useState(todayVN());
  const [notes, setNotes] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  async function save() {
    if (!title.trim()) return setErr("Nhập tên, vd tên hội thảo.");
    if (!day) return setErr("Chọn ngày.");
    setBusy(true);
    try {
      await onSave(title, day, notes);
    } catch (e) {
      setErr(viError(e));
      setBusy(false);
    }
  }
  return (
    <Dialog open onClose={onClose} title={`Ghi 1 lần: ${type.name}`}>
      <div className="space-y-3">
        <Field label="Tên"><Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Vd Hội thảo khoa học quốc gia UFM 2026" autoFocus /></Field>
        <Field label="Ngày diễn ra"><Input type="date" value={day} onChange={(e) => setDay(e.target.value)} /></Field>
        <Field label="Ghi chú (tuỳ chọn)"><Textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Vai trò: dự / báo cáo / tham luận…" /></Field>
        <p className="text-xs text-slate-400">Lưu xong sẽ mở khung Minh chứng để thầy tải giấy chứng nhận hoặc ảnh.</p>
        <ErrorText>{err}</ErrorText>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>Huỷ</Button>
          <Button disabled={busy} onClick={save}>{busy ? "Đang lưu…" : "Lưu"}</Button>
        </div>
      </div>
    </Dialog>
  );
}
