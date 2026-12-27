"use client";
// Việc của tôi → "Theo dự án" (27/12/2026, thầy Kiên). Chọn nhóm lớn (vd Học cá nhân), bấm thẻ dự án con để mở
// (Học cá nhân › NCS). Mỗi mục con là một thẻ:
// - thẻ dự án (có mục con): tiến độ chung, bấm để mở;
// - thẻ việc: việc có / không có hạn, nút mở link nộp, "+ Thêm việc" mở ô ghi tên, hạn (tuỳ chọn), link nộp;
// - thẻ chỉ tiêu (vd dự 8 hội thảo): "Đã dự x/8", danh sách đã dự / sắp dự, "+ Thêm hội thảo" mở hộp ghi rõ từng lần.
import { CalendarClock, Check, ChevronLeft, ChevronRight, ExternalLink, FolderOpen, GraduationCap, Plus, ShieldCheck, Target } from "lucide-react";
import { useCallback, useEffect, useMemo, useState, type KeyboardEvent } from "react";
import { dueIn } from "@/lib/datetime";
import { goalState, hasNcs, NCS_STARTER } from "@/lib/goals";
import { addGoalEntry, addTaskIn, addTypeTree, fetchItemsOfTypes, fetchTypes, hasTargets, saveType, setItemDone, type ItemType, type MyItem } from "@/lib/my-items";
import { boardOf, crumbsOf, entryNoun, entryWhen, goalLists, groupsOf, isNcs, kidsOf, ncsMove, studyGroup, type BoardCard } from "@/lib/project-board";
import { linkOf } from "@/lib/repeat";
import { todayVN } from "@/lib/schedule";
import { viError } from "@/lib/supabase/client";
import { subtreeIds } from "@/lib/tree";
import { Button, Card, cx, Dialog, ErrorText, Field, Input, Textarea } from "./ui";

const PREF = "so-lop:board-node";
const BAR: Record<string, string> = { done: "bg-emerald-400", ok: "bg-[var(--accent)]", warn: "bg-amber-400", late: "bg-rose-400" };
const TXT: Record<string, string> = { done: "text-emerald-300", ok: "text-slate-400", warn: "text-amber-200", late: "text-rose-300" };
const dayText = (iso: string | null, allDay: boolean) =>
  !iso ? "" : new Date(iso).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", day: "2-digit", month: "2-digit", year: "numeric", ...(allDay ? {} : { hour: "2-digit", minute: "2-digit" }) });
const isFuture = (day: string, today: string) => !!day && day > today;

type Props = {
  types: ItemType[];
  /** Việc đang có ở trang (để biết nhóm nào có việc) — đổi khi trang tải lại. */
  items: MyItem[];
  evCounts: Map<string, number> | null;
  onEvidence: (it: MyItem) => void;
  onEdit: (it: MyItem) => void;
  onChanged: () => Promise<void>;
};
type Run = (fn: () => Promise<unknown>) => Promise<boolean>;

export function ProjectBoard({ types, items, evCounts, onEvidence, onEdit, onChanged }: Props) {
  const groups = useMemo(() => groupsOf(types, items), [types, items]);
  const [pick, setPick] = useState<string>(() => localStorage.getItem(PREF) ?? "");
  const fallback = types.find((t) => isNcs(t.name) && !t.hidden)?.id ?? groups[0]?.id;
  const crumbs = useMemo(() => {
    const c = crumbsOf(pick, types);
    return c.length && groups.some((g) => g.id === c[0].id) && !c.some((t) => t.hidden) ? c : crumbsOf(fallback, types);
  }, [pick, types, groups, fallback]);
  const root = crumbs[0];
  const node = crumbs[crumbs.length - 1];
  const [list, setList] = useState<MyItem[] | null>(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [goalOf, setGoalOf] = useState<ItemType | null>(null);
  const move = ncsMove(types);
  const today = todayVN();

  const open = (id: string) => {
    setPick(id);
    localStorage.setItem(PREF, id);
  };

  const reload = useCallback(async () => {
    if (!root) return setList([]);
    try {
      setList(await fetchItemsOfTypes([...subtreeIds(root.id, types)]));
    } catch (e) {
      setErr(viError(e));
    }
  }, [root, types]);
  useEffect(() => {
    Promise.resolve().then(reload);
  }, [reload, items]);

  async function run(fn: () => Promise<unknown>) {
    setErr("");
    try {
      await fn();
      await onChanged();
      await reload();
      return true;
    } catch (e) {
      setErr(viError(e));
      return false;
    }
  }

  async function moveNcs() {
    if (!move) return;
    setBusy(true);
    if (await run(() => saveType({ ...move.ncs, parent_id: move.into.id, sort_order: kidsOf(move.into.id, types).length }))) open(move.ncs.id);
    setBusy(false);
  }

  async function addNcs() {
    setBusy(true);
    let id = "";
    await run(async () => {
      await addTypeTree([{ name: NCS_STARTER.name, color: NCS_STARTER.color, in_report: false, children: NCS_STARTER.children.map((c) => c.name) }], types.filter((t) => !t.parent_id).length);
      const fresh = await fetchTypes();
      const ncs = fresh.find((t) => !t.parent_id && t.name === NCS_STARTER.name);
      if (!ncs) return;
      id = ncs.id;
      const study = studyGroup(fresh);
      if (study) await saveType({ ...ncs, parent_id: study.id, sort_order: kidsOf(study.id, fresh).length });
      for (const c of NCS_STARTER.children.filter((c) => c.target)) {
        const t = fresh.find((x) => x.parent_id === ncs.id && x.name === c.name);
        if (t && hasTargets()) await saveType({ ...t, target: c.target });
      }
    });
    if (id) open(id);
    setBusy(false);
  }

  const cards = node && list ? boardOf(node.id, types, list) : [];
  const mine = node && list ? list.filter((i) => i.type_id && subtreeIds(node.id, types).has(i.type_id)) : [];
  const done = mine.filter((i) => i.done_at).length;
  const study = studyGroup(types);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        {groups.map((g) => (
          <button key={g.id} type="button" aria-pressed={g.id === root?.id} onClick={() => open(g.id)}
            className={cx("tap min-h-9 rounded-full px-3.5 text-sm font-medium ring-1 ring-inset",
              g.id === root?.id ? "bg-[var(--accent-soft)] text-[var(--accent)] ring-[#0f766e]/60" : "text-[var(--ink)] ring-[var(--line)] hover:ring-[#0f766e]/50")}>
            {g.name}
          </button>
        ))}
        {!hasNcs(types) && (
          <Button variant="secondary" className="px-3 py-1.5 text-sm" disabled={busy} onClick={addNcs}
            title={`Tạo ${study ? `${study.name} › ` : ""}NCS › ${NCS_STARTER.children.map((c) => c.name).join(", ")}`}>
            <GraduationCap size={15} aria-hidden /> {study ? `Thêm NCS mẫu vào ${study.name}` : "Thêm dự án NCS mẫu"}
          </Button>
        )}
      </div>

      {move && (
        <Card className="flex flex-wrap items-center gap-3 rounded-2xl p-3.5 text-sm">
          <GraduationCap size={18} className="shrink-0 text-[var(--accent)]" aria-hidden />
          <p className="min-w-0 flex-1 text-slate-300">
            {move.ncs.name} đang là một nhóm riêng, ngang hàng với {move.into.name}. Chuyển vào {move.into.name} để gọn: việc và chỉ tiêu bên trong giữ nguyên.
          </p>
          <Button className="px-3 py-1.5 text-sm" disabled={busy} onClick={moveNcs}>Chuyển {move.ncs.name} vào {move.into.name}</Button>
        </Card>
      )}
      <ErrorText>{err}</ErrorText>

      {!node ? (
        <Card className="rounded-3xl p-5 text-sm text-slate-300">
          Chưa có dự án nào. Dự án là một danh mục có danh mục con (bấm “Danh mục” để tạo), vd Học cá nhân › NCS › Hội thảo.
        </Card>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
            {crumbs.length > 1 && (
              <button type="button" onClick={() => open(crumbs[crumbs.length - 2].id)} className="tap inline-flex min-h-8 items-center gap-0.5 rounded-lg px-1.5 text-sm text-slate-300 hover:bg-white/[0.06]" aria-label={`Quay lại ${crumbs[crumbs.length - 2].name}`}>
                <ChevronLeft size={16} aria-hidden />
              </button>
            )}
            <nav aria-label="Đang xem" className="flex min-w-0 flex-wrap items-center gap-1 text-sm">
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
          ) : cards.length === 0 ? (
            <TaskCard card={{ type: node, kind: "tasks", items: mine }} nodeId={node.id} onEdit={onEdit} run={run} lone />
          ) : (
            <div className="grid items-start gap-3 md:grid-cols-2">
              {cards.map((c) =>
                c.kind === "folder" ? (
                  <FolderCard key={c.type!.id} card={c} types={types} onOpen={() => open(c.type!.id)} />
                ) : c.kind === "goal" ? (
                  <GoalCard key={c.type!.id} card={c} today={today} evCounts={evCounts} onEvidence={onEvidence} onEdit={onEdit} run={run} onGoal={setGoalOf} />
                ) : (
                  <TaskCard key={c.type?.id ?? "chung"} card={c} nodeId={node.id} onEdit={onEdit} run={run}
                    onGoal={hasTargets() && c.type ? () => setGoalOf(c.type) : undefined} />
                ),
              )}
            </div>
          )}
        </>
      )}

      {goalOf && (
        <GoalDialog type={goalOf} onClose={() => setGoalOf(null)}
          onSave={async (target, due) => {
            if (await run(() => saveType({ ...goalOf, target, target_due: due }))) setGoalOf(null);
          }} />
      )}
    </div>
  );
}

function Progress({ done, total, tone = "ok", label }: { done: number; total: number; tone?: string; label: string }) {
  const pct = total ? Math.min(100, Math.round((done / total) * 100)) : 0;
  return (
    <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-white/10" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={label}>
      <div className={cx("h-full rounded-full transition-[width] duration-300", BAR[tone])} style={{ width: `${pct}%` }} />
    </div>
  );
}

function FolderCard({ card, types, onOpen }: { card: BoardCard; types: ItemType[]; onOpen: () => void }) {
  const t = card.type!;
  const done = card.items.filter((i) => i.done_at).length;
  const next = card.items.find((i) => !i.done_at && i.starts_at);
  const kids = kidsOf(t.id, types);
  return (
    <button type="button" onClick={onOpen} className="lift block w-full rounded-2xl border border-white/15 bg-[var(--surface)] p-3.5 text-left hover:border-[#0f766e]/60">
      <div className="flex items-center gap-2">
        <FolderOpen size={17} className="shrink-0 text-[var(--accent)]" aria-hidden />
        <h3 className="min-w-0 flex-1 truncate font-semibold text-slate-50">{t.name}</h3>
        <span className="inline-flex shrink-0 items-center gap-0.5 text-xs text-[var(--accent)]">Mở <ChevronRight size={14} aria-hidden /></span>
      </div>
      {card.items.length > 0 ? (
        <>
          <Progress done={done} total={card.items.length} label={`Tiến độ ${t.name}`} />
          <p className="mt-1 text-xs text-slate-400">Xong {done}/{card.items.length} việc{next ? ` · Sắp tới: ${next.title} (${dayText(next.starts_at, next.all_day)})` : ""}</p>
        </>
      ) : (
        <p className="mt-1 text-xs text-slate-400">Chưa có việc. Bấm để mở và thêm việc.</p>
      )}
      <p className="mt-2 line-clamp-2 text-xs text-slate-300">{kids.map((k) => k.name).join(" · ")}</p>
    </button>
  );
}

function TaskCard({ card, nodeId, onEdit, run, onGoal, lone }: { card: BoardCard; nodeId: string; onEdit: (it: MyItem) => void; run: Run; onGoal?: () => void; lone?: boolean }) {
  const [adding, setAdding] = useState(false);
  const [showDone, setShowDone] = useState(false);
  const open = card.items.filter((i) => !i.done_at);
  const done = card.items.filter((i) => i.done_at);
  const name = card.type?.name ?? "Việc chung";
  const typeId = card.type?.id ?? nodeId;

  return (
    <Card className="rounded-2xl p-3.5">
      <div className="flex items-center gap-2">
        <h3 className="min-w-0 flex-1 truncate font-semibold text-slate-50">{lone ? "Việc" : name}</h3>
        {card.items.length > 0 && <span className="shrink-0 tabular-nums text-xs text-slate-400">Xong {done.length}/{card.items.length}</span>}
        {onGoal && (
          <button type="button" onClick={onGoal} className="grid h-7 w-7 shrink-0 place-items-center rounded-lg text-slate-500 hover:bg-white/[0.06] hover:text-[var(--accent)]"
            aria-label={`Đặt chỉ tiêu cho ${name}`} title="Đặt chỉ tiêu (vd cần đạt 8 lần)">
            <Target size={14} aria-hidden />
          </button>
        )}
      </div>
      {card.items.length > 0 && <Progress done={done.length} total={card.items.length} label={`Tiến độ ${name}`} />}
      {open.length > 0 && <ul className="mt-1 divide-y divide-white/[0.06]">{open.map((it) => <TaskLine key={it.id} it={it} onEdit={onEdit} run={run} />)}</ul>}
      {card.items.length === 0 && !adding && <p className="mt-1.5 text-xs text-slate-400">Chưa có việc nào. Thêm việc cần làm, ghi hạn nếu có, dán link nộp bài nếu có.</p>}
      {open.length === 0 && done.length > 0 && <p className="mt-1.5 text-xs text-emerald-300">Đã xong hết.</p>}
      {done.length > 0 && (
        <>
          <button type="button" className="mt-1 text-xs text-slate-400 hover:underline" onClick={() => setShowDone((v) => !v)}>
            {showDone ? "Ẩn việc đã xong" : `Xem ${done.length} việc đã xong`}
          </button>
          {showDone && <ul className="divide-y divide-white/[0.06]">{done.map((it) => <TaskLine key={it.id} it={it} onEdit={onEdit} run={run} />)}</ul>}
        </>
      )}
      {adding ? (
        <TaskForm onCancel={() => setAdding(false)}
          onSave={(d) => run(() => addTaskIn({ type_id: typeId, priority: "normal", in_report: card.type?.in_report, ...d })).then((ok) => { if (ok) setAdding(false); return ok; })} />
      ) : (
        <button type="button" onClick={() => setAdding(true)} className="mt-2 inline-flex min-h-8 items-center gap-1 rounded-lg px-2 text-sm text-[var(--accent)] hover:bg-[var(--accent-soft)]">
          <Plus size={15} aria-hidden /> Thêm việc
        </button>
      )}
    </Card>
  );
}

function TaskForm({ onSave, onCancel }: { onSave: (d: { title: string; starts_at: string | null; all_day: boolean; location: string | null }) => Promise<boolean>; onCancel: () => void }) {
  const [f, setF] = useState({ title: "", day: "", time: "", link: "" });
  const [busy, setBusy] = useState(false);
  async function save() {
    if (!f.title.trim()) return;
    setBusy(true);
    const ok = await onSave({ title: f.title, ...entryWhen(f.day || null, f.time || null), location: linkOf(f.link) ?? (f.link.trim() || null) });
    setBusy(false);
    if (ok) setF({ title: "", day: "", time: "", link: "" });
  }
  const enter = (e: KeyboardEvent) => {
    if (e.key === "Enter" && !e.nativeEvent.isComposing) { e.preventDefault(); save(); }
    if (e.key === "Escape") onCancel();
  };
  return (
    <div className="mt-2 space-y-2 rounded-xl bg-white/[0.04] p-2.5 ring-1 ring-white/10">
      <Field label="Tên việc"><Input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} onKeyDown={enter} placeholder="vd Bài tập 2: hồi quy" autoFocus /></Field>
      <div className="grid grid-cols-2 gap-2">
        <Field label="Hạn (không bắt buộc)"><Input type="date" value={f.day} onChange={(e) => setF({ ...f, day: e.target.value })} /></Field>
        <Field label="Giờ"><Input type="time" value={f.time} disabled={!f.day} onChange={(e) => setF({ ...f, time: e.target.value })} /></Field>
      </div>
      <Field label="Link nộp bài (không bắt buộc)"><Input type="url" inputMode="url" value={f.link} onChange={(e) => setF({ ...f, link: e.target.value })} onKeyDown={enter} placeholder="https://…" /></Field>
      <p className="text-[11px] text-slate-400">Có hạn thì việc hiện trên Thời khoá biểu và được nhắc. Không có hạn thì không bao giờ báo trễ.</p>
      <div className="flex justify-end gap-2">
        <Button variant="ghost" className="px-2.5 py-1 text-sm" onClick={onCancel}>Huỷ</Button>
        <Button className="px-2.5 py-1 text-sm" disabled={busy || !f.title.trim()} onClick={save}><Check size={14} aria-hidden /> Lưu việc</Button>
      </div>
    </div>
  );
}

function TaskLine({ it, onEdit, run }: { it: MyItem; onEdit: (it: MyItem) => void; run: Run }) {
  const due = !it.done_at ? dueIn(it.starts_at) : null;
  const soon = due && !due.late && /giờ|phút|^còn 1 ngày/.test(due.text);
  const link = linkOf(it.location);
  return (
    <li className="flex items-start gap-2 py-2">
      <input type="checkbox" className="mt-0.5 h-4 w-4 shrink-0 accent-emerald-400" checked={!!it.done_at} aria-label={`Xong: ${it.title}`}
        onChange={(e) => run(() => setItemDone(it.id, e.target.checked))} />
      <div className="min-w-0 flex-1">
        <button type="button" onClick={() => onEdit(it)} className={cx("text-left text-sm leading-snug break-words hover:underline", it.done_at ? "text-slate-400 line-through" : "text-slate-100")} title="Sửa việc">
          {it.title}
        </button>
        <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px]">
          {it.starts_at ? (
            <span className={cx("inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 tabular-nums ring-1 ring-inset",
              due?.late ? "bg-rose-400/10 text-rose-300 ring-rose-400/30" : soon ? "bg-amber-400/10 text-amber-200 ring-amber-400/30" : "text-slate-300 ring-white/15")}>
              <CalendarClock size={11} aria-hidden /> Hạn {dayText(it.starts_at, it.all_day)}{due ? ` · ${due.text}` : ""}
            </span>
          ) : (
            <span className="text-slate-500">Không có hạn</span>
          )}
          {link && (
            <a href={link} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded-md bg-cyan-400/10 px-1.5 py-0.5 text-cyan-300 ring-1 ring-inset ring-cyan-400/30 hover:underline">
              <ExternalLink size={11} aria-hidden /> Mở link nộp
            </a>
          )}
        </div>
      </div>
    </li>
  );
}

function GoalCard({ card, today, evCounts, onEvidence, onEdit, run, onGoal }: {
  card: BoardCard; today: string; evCounts: Map<string, number> | null; onEvidence: (it: MyItem) => void; onEdit: (it: MyItem) => void; run: Run; onGoal: (t: ItemType) => void;
}) {
  const t = card.type!;
  const target = t.target ?? 0;
  const s = goalLists(card.items);
  const g = goalState({ total: card.items.length, done: s.done.length }, target, t.target_due, today);
  const noun = entryNoun(t.name);
  const [adding, setAdding] = useState(false);

  const row = (it: MyItem) => {
    const ev = evCounts?.get(it.id) ?? 0;
    return (
      <li key={it.id} className="flex items-start gap-2 py-2">
        <span className={cx("mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full text-[11px]", it.done_at ? "bg-emerald-400/20 text-emerald-300" : "bg-white/10 text-slate-400")} aria-hidden>
          {it.done_at ? <Check size={12} /> : <CalendarClock size={11} />}
        </span>
        <div className="min-w-0 flex-1">
          <button type="button" onClick={() => onEdit(it)} className="text-left text-sm leading-snug break-words text-slate-100 hover:underline" title="Sửa">{it.title}</button>
          <p className="text-[11px] tabular-nums text-slate-400">{it.starts_at ? dayText(it.starts_at, it.all_day) : "Chưa ghi ngày"}</p>
        </div>
        {!it.done_at && (
          <Button variant="secondary" className="shrink-0 px-2 py-0.5 text-xs" onClick={() => run(() => setItemDone(it.id, true))}>
            <Check size={12} aria-hidden /> Đã dự
          </Button>
        )}
        {evCounts && (
          <button type="button" onClick={() => onEvidence(it)} className={cx("inline-flex shrink-0 items-center gap-0.5 rounded-md px-1.5 py-1 text-[11px] hover:bg-white/10", ev ? "text-emerald-300" : "text-slate-400")}
            aria-label={`Minh chứng của ${it.title}`} title="Minh chứng (giấy mời, ảnh, chứng nhận)">
            <ShieldCheck size={14} aria-hidden /> {ev ? ev : "Minh chứng"}
          </button>
        )}
      </li>
    );
  };

  return (
    <Card className="rounded-2xl p-3.5">
      <div className="flex items-center gap-2">
        <h3 className="min-w-0 flex-1 truncate font-semibold text-slate-50">{t.name}</h3>
        <button type="button" onClick={() => onGoal(t)} className="grid h-7 w-7 shrink-0 place-items-center rounded-lg text-slate-500 hover:bg-white/[0.06] hover:text-[var(--accent)]"
          aria-label={`Sửa chỉ tiêu ${t.name}`} title="Sửa chỉ tiêu">
          <Target size={14} aria-hidden />
        </button>
      </div>
      <p className="mt-1 text-sm text-slate-200">Đã dự <b className="tabular-nums text-slate-50">{s.done.length}/{target}</b></p>
      <Progress done={s.done.length} total={target} tone={g.tone} label={`Đã dự ${s.done.length} trên ${target}`} />
      <p className={cx("mt-1 text-xs", TXT[g.tone])}>{g.text}</p>

      {card.items.length === 0 ? (
        <p className="mt-2 text-xs text-slate-400">Chưa ghi {noun} nào. Mỗi lần đăng ký hoặc đã dự, bấm “Thêm {noun}”.</p>
      ) : (
        <>
          {s.planned.length > 0 && (
            <>
              <p className="mt-2 text-[11px] font-medium uppercase tracking-wide text-slate-400">Sắp dự · {s.planned.length}</p>
              <ul className="divide-y divide-white/[0.06]">{s.planned.map(row)}</ul>
            </>
          )}
          {s.done.length > 0 && (
            <>
              <p className="mt-2 text-[11px] font-medium uppercase tracking-wide text-slate-400">Đã dự · {s.done.length}</p>
              <ul className="divide-y divide-white/[0.06]">{s.done.map(row)}</ul>
            </>
          )}
        </>
      )}
      <button type="button" onClick={() => setAdding(true)} className="mt-2 inline-flex min-h-8 items-center gap-1 rounded-lg px-2 text-sm text-[var(--accent)] hover:bg-[var(--accent-soft)]">
        <Plus size={15} aria-hidden /> Thêm {noun}
      </button>
      {adding && (
        <EntryDialog noun={noun} today={today} canEvidence={!!evCounts} onClose={() => setAdding(false)}
          onSave={async (d, withEvidence) => {
            let made: MyItem | null = null;
            const ok = await run(async () => { made = await addGoalEntry({ type_id: t.id, in_report: t.in_report, ...d }); });
            if (ok) {
              setAdding(false);
              if (withEvidence && made) onEvidence(made);
            }
            return ok;
          }} />
      )}
    </Card>
  );
}

function EntryDialog({ noun, today, canEvidence, onSave, onClose }: {
  noun: string; today: string; canEvidence: boolean; onClose: () => void;
  onSave: (d: { title: string; starts_at: string | null; all_day: boolean; done: boolean; notes: string | null }, withEvidence: boolean) => Promise<boolean>;
}) {
  const [f, setF] = useState({ name: "", day: "", time: "", notes: "" });
  const [state, setState] = useState<"done" | "plan" | null>(null);
  const [ev, setEv] = useState(true);
  const [busy, setBusy] = useState(false);
  const attended = state ? state === "done" : !isFuture(f.day, today);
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
    <Dialog open onClose={onClose} title={`Thêm ${noun}`}>
      <div className="space-y-3">
        <Field label={`Tên ${noun}`}><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="vd Hội thảo khoa học UFM 2027" autoFocus /></Field>
        <div className="grid grid-cols-2 gap-2">
          <Field label="Ngày (không bắt buộc)"><Input type="date" value={f.day} onChange={(e) => setF({ ...f, day: e.target.value })} /></Field>
          <Field label="Giờ"><Input type="time" value={f.time} disabled={!f.day} onChange={(e) => setF({ ...f, time: e.target.value })} /></Field>
        </div>
        <div className="grid grid-cols-2 gap-2" role="group" aria-label="Tình trạng">
          {opt("done", "Đã dự", "Tính vào chỉ tiêu ngay")}
          {opt("plan", "Sắp dự", "Bấm “Đã dự” sau khi dự xong")}
        </div>
        <Field label="Ghi chú (không bắt buộc)"><Textarea rows={2} value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} placeholder="Địa điểm, vai trò (dự / báo cáo)…" /></Field>
        {canEvidence && attended && (
          <label className="flex items-center gap-2 text-sm text-slate-300">
            <input type="checkbox" className="h-4 w-4 accent-emerald-400" checked={ev} onChange={(e) => setEv(e.target.checked)} />
            Lưu xong thì mở luôn phần minh chứng (giấy mời, ảnh, chứng nhận)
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
  const [n, setN] = useState(type.target ? String(type.target) : "");
  const [due, setDue] = useState(type.target_due ?? "");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  async function save(clear = false) {
    const v = clear ? null : Number(n);
    if (!clear && (!Number.isInteger(v) || v! < 1 || v! > 999)) return setErr("Chỉ tiêu là số từ 1 đến 999.");
    setBusy(true);
    await onSave(v, clear ? null : due || null);
    setBusy(false);
  }
  return (
    <Dialog open onClose={onClose} title={`Chỉ tiêu: ${type.name}`}>
      <div className="space-y-3">
        <p className="text-sm text-slate-300">Số lần cần đạt, vd dự 8 hội thảo, 2 bài báo. Thẻ có chỉ tiêu sẽ đếm “Đã dự x/8” và cho ghi từng lần.</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Chỉ tiêu"><Input type="number" min={1} max={999} value={n} onChange={(e) => setN(e.target.value)} autoFocus /></Field>
          <Field label="Hạn đạt (không bắt buộc)"><Input type="date" value={due} onChange={(e) => setDue(e.target.value)} /></Field>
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
