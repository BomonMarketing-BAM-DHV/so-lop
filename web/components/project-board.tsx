"use client";
// Việc của tôi → "Theo dự án" (27/12/2026, thầy Kiên: việc NCS gồm nhiều loại đầu việc, có việc không hạn, có chỉ tiêu
// "dự 8 hội thảo trong 2 năm"). Mỗi nhóm lớn (danh mục gốc, vd NCS) là một khối; mỗi hạng mục (danh mục con) là một thẻ:
// - thẻ thường: việc có / không có hạn, link nộp bấm mở được, gõ thêm việc ngay trong thẻ;
// - thẻ chỉ tiêu: N ô, ghi tên (ngày giờ tuỳ chọn; có ngày giờ thì lên Thời khoá biểu), tick "đã dự" mới tính.
import { CalendarClock, Check, ExternalLink, GraduationCap, Plus, ShieldCheck, Target } from "lucide-react";
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { dueIn } from "@/lib/datetime";
import { goalState, hasNcs, NCS_STARTER } from "@/lib/goals";
import { addGoalEntry, addTaskIn, addTypeTree, fetchItemsOfTypes, fetchTypes, hasTargets, saveType, setItemDone, type ItemType, type MyItem } from "@/lib/my-items";
import { boardOf, entryWhen, groupsOf, parseCardInput, slotsOf, type BoardCard } from "@/lib/project-board";
import { parseHint, parseQuick } from "@/lib/quick-todo";
import { linkOf } from "@/lib/repeat";
import { todayVN } from "@/lib/schedule";
import { viError } from "@/lib/supabase/client";
import { subtreeIds } from "@/lib/tree";
import { Button, Card, cx, Dialog, ErrorText, Field, Input } from "./ui";

const PREF = "so-lop:board-group";
const BAR: Record<string, string> = { done: "bg-emerald-400", ok: "bg-[var(--accent)]", warn: "bg-amber-400", late: "bg-rose-400" };
const TXT: Record<string, string> = { done: "text-emerald-300", ok: "text-slate-400", warn: "text-amber-200", late: "text-rose-300" };
const dayText = (iso: string | null, allDay: boolean) =>
  !iso ? "" : new Date(iso).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", day: "2-digit", month: "2-digit", year: "numeric", ...(allDay ? {} : { hour: "2-digit", minute: "2-digit" }) });

type Props = {
  types: ItemType[];
  /** Việc đang có ở trang (để biết nhóm nào có việc) — đổi khi trang tải lại. */
  items: MyItem[];
  evCounts: Map<string, number> | null;
  onEvidence: (it: MyItem) => void;
  onEdit: (it: MyItem) => void;
  onChanged: () => Promise<void>;
};

export function ProjectBoard({ types, items, evCounts, onEvidence, onEdit, onChanged }: Props) {
  const groups = useMemo(() => groupsOf(types, items), [types, items]);
  const [pick, setPick] = useState<string>(() => localStorage.getItem(PREF) ?? "");
  const group = groups.find((g) => g.id === pick) ?? groups.find((g) => hasNcs([g])) ?? groups[0];
  const [list, setList] = useState<MyItem[] | null>(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [goalOf, setGoalOf] = useState<ItemType | null>(null);
  const today = todayVN();

  const reload = useCallback(async () => {
    if (!group) return setList([]);
    try {
      setList(await fetchItemsOfTypes([...subtreeIds(group.id, types)]));
    } catch (e) {
      setErr(viError(e));
    }
  }, [group, types]);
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

  async function addNcs() {
    setBusy(true);
    await run(async () => {
      await addTypeTree([{ name: NCS_STARTER.name, color: NCS_STARTER.color, in_report: false, children: NCS_STARTER.children.map((c) => c.name) }], types.filter((t) => !t.parent_id).length);
      const fresh = await fetchTypes();
      const root = fresh.find((t) => !t.parent_id && t.name === NCS_STARTER.name);
      for (const c of NCS_STARTER.children.filter((c) => c.target)) {
        const t = fresh.find((x) => x.parent_id === root?.id && x.name === c.name);
        if (t && hasTargets()) await saveType({ ...t, target: c.target });
      }
      if (root) {
        setPick(root.id);
        localStorage.setItem(PREF, root.id);
      }
    });
    setBusy(false);
  }

  const cards = group && list ? boardOf(group.id, types, list) : [];
  const total = list?.length ?? 0;
  const done = list?.filter((i) => i.done_at).length ?? 0;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        {groups.map((g) => (
          <button key={g.id} type="button" aria-pressed={g.id === group?.id}
            onClick={() => { setPick(g.id); localStorage.setItem(PREF, g.id); }}
            className={cx("tap min-h-9 rounded-full px-3.5 text-sm font-medium ring-1 ring-inset",
              g.id === group?.id ? "bg-[var(--accent-soft)] text-[var(--accent)] ring-[#0f766e]/60" : "text-[var(--ink)] ring-[var(--line)] hover:ring-[#0f766e]/50")}>
            {g.name}
          </button>
        ))}
        {!hasNcs(types) && (
          <Button variant="secondary" className="px-3 py-1.5 text-sm" disabled={busy} onClick={addNcs} title={`Tạo NCS › ${NCS_STARTER.children.map((c) => c.name).join(", ")}`}>
            <GraduationCap size={15} aria-hidden /> Thêm dự án NCS mẫu
          </Button>
        )}
      </div>
      <ErrorText>{err}</ErrorText>

      {!group ? (
        <Card className="rounded-3xl p-5 text-sm text-slate-300">
          Chưa có dự án nào. Dự án là một danh mục có danh mục con (bấm “Danh mục” để tạo), vd NCS › Kinh tế định lượng, Hội thảo.
        </Card>
      ) : (
        <>
          <div className="flex items-center gap-3 text-sm">
            <span className="font-semibold text-slate-50">{group.name}</span>
            <div className="h-1.5 max-w-xs flex-1 overflow-hidden rounded-full bg-white/10" aria-hidden>
              <div className="h-full rounded-full bg-[var(--accent)]" style={{ width: `${total ? Math.round((done / total) * 100) : 0}%` }} />
            </div>
            <span className="tabular-nums text-xs text-slate-400">{done}/{total} việc xong</span>
          </div>
          {list == null ? (
            <p className="text-sm text-slate-400">Đang tải…</p>
          ) : cards.length === 0 ? (
            <Card className="rounded-3xl p-5 text-sm text-slate-300">Dự án này chưa có hạng mục. Bấm “Danh mục” rồi dấu + cạnh {group.name} để thêm hạng mục, vd một môn học phần.</Card>
          ) : (
            <div className="grid items-start gap-3 md:grid-cols-2">
              {cards.map((c) =>
                c.type?.target ? (
                  <GoalCard key={c.type.id} card={c} today={today} evCounts={evCounts} onEvidence={onEvidence} onEdit={onEdit} run={run} onGoal={setGoalOf} />
                ) : (
                  <TaskCard key={c.type?.id ?? "chung"} card={c} groupId={group.id} today={today} onEdit={onEdit} run={run} onGoal={hasTargets() && c.type ? () => setGoalOf(c.type) : undefined} />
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

type Run = (fn: () => Promise<unknown>) => Promise<boolean>;

function Head({ name, count, pct, tone, text, extra }: { name: string; count: string; pct: number; tone: string; text?: string; extra?: ReactNode }) {
  return (
    <div className="mb-2">
      <div className="flex items-center gap-2">
        <h3 className="min-w-0 flex-1 truncate font-semibold text-slate-50">{name}</h3>
        <span className="shrink-0 tabular-nums text-xs text-slate-300">{count}</span>
      </div>
      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-white/10" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={`Tiến độ ${name}`}>
        <div className={cx("h-full rounded-full transition-[width] duration-300", BAR[tone])} style={{ width: `${pct}%` }} />
      </div>
      {(text || extra) && (
        <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs">
          {text && <span className={TXT[tone]}>{text}</span>}
          {extra}
        </div>
      )}
    </div>
  );
}

function TaskCard({ card, groupId, today, onEdit, run, onGoal }: { card: BoardCard; groupId: string; today: string; onEdit: (it: MyItem) => void; run: Run; onGoal?: () => void }) {
  const [text, setText] = useState("");
  const [showDone, setShowDone] = useState(false);
  const open = card.items.filter((i) => !i.done_at);
  const done = card.items.filter((i) => i.done_at);
  const g = goalState({ total: card.items.length, done: done.length }, null, null, today);
  const typeId = card.type?.id ?? groupId;
  const parsed = text.trim() ? parseCardInput(text, today) : null;
  const hint = parsed ? [parseHint(parseQuick(text.replace(parsed.location ?? "", ""), today), null, today), parsed.location ? "có link nộp" : ""].filter(Boolean).join(" · ") : "";

  async function add() {
    if (!parsed?.title) return;
    const p = parsed;
    setText("");
    const ok = await run(() => addTaskIn({ type_id: typeId, ...p, in_report: card.type?.in_report }));
    if (!ok) setText(text);
  }

  return (
    <Card className="rounded-2xl p-3.5">
      <Head name={card.type?.name ?? "Việc chung"} count={`${done.length}/${card.items.length}`} pct={g.pct} tone={g.tone}
        extra={onGoal && <button type="button" className="text-slate-400 hover:underline" onClick={onGoal}>Đặt chỉ tiêu</button>} />
      <ul className="divide-y divide-white/[0.06]">
        {open.map((it) => <TaskLine key={it.id} it={it} onEdit={onEdit} run={run} />)}
        {open.length === 0 && <li className="py-1.5 text-xs text-slate-400">{done.length ? "Đã xong hết." : "Chưa có việc."}</li>}
      </ul>
      {done.length > 0 && (
        <>
          <button type="button" className="mt-1 text-xs text-slate-400 hover:underline" onClick={() => setShowDone((v) => !v)}>
            {showDone ? "Ẩn việc đã xong" : `Đã xong ${done.length}`}
          </button>
          {showDone && <ul className="divide-y divide-white/[0.06]">{done.map((it) => <TaskLine key={it.id} it={it} onEdit={onEdit} run={run} />)}</ul>}
        </>
      )}
      <div className="mt-2">
        <div className="flex items-center gap-1 rounded-lg ring-1 ring-white/15 focus-within:ring-[#0f766e]/60">
          <Plus size={14} className="ml-2 shrink-0 text-slate-400" aria-hidden />
          <input value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.nativeEvent.isComposing) { e.preventDefault(); add(); } }}
            placeholder="Thêm việc… vd “Bài 2 t6 9h” + dán link nộp" aria-label={`Thêm việc vào ${card.type?.name ?? "việc chung"}`}
            className="min-w-0 flex-1 bg-transparent px-1.5 py-1.5 text-sm outline-none placeholder:text-slate-500" />
        </div>
        {hint && <p className="mt-0.5 pl-1 text-[11px] text-slate-400">{hint} · Enter để thêm</p>}
      </div>
    </Card>
  );
}

function TaskLine({ it, onEdit, run }: { it: MyItem; onEdit: (it: MyItem) => void; run: Run }) {
  const due = !it.done_at ? dueIn(it.starts_at) : null;
  const link = linkOf(it.location);
  return (
    <li className="flex items-start gap-2 py-1.5">
      <input type="checkbox" className="mt-1 h-4 w-4 shrink-0 accent-emerald-400" checked={!!it.done_at} aria-label={`Xong: ${it.title}`}
        onChange={(e) => run(() => setItemDone(it.id, e.target.checked))} />
      <div className="min-w-0 flex-1">
        <button type="button" onClick={() => onEdit(it)} className={cx("text-left text-sm leading-snug break-words hover:underline", it.done_at ? "text-slate-400 line-through" : "text-slate-100")} title="Sửa việc">
          {it.title}
        </button>
        <div className="flex flex-wrap items-center gap-x-2 text-[11px] text-slate-400">
          {it.starts_at ? <span className={cx("tabular-nums", due?.late && "font-medium text-rose-300")}>{due ? `${due.text} · ` : ""}{dayText(it.starts_at, it.all_day)}</span> : <span>Không có hạn</span>}
          {link && (
            <a href={link} target="_blank" rel="noreferrer" className="inline-flex items-center gap-0.5 text-cyan-300 hover:underline"><ExternalLink size={11} aria-hidden /> Link nộp</a>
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
  const s = slotsOf(card.items, target);
  const g = goalState({ total: card.items.length, done: s.done.length }, target, t.target_due, today);
  const [adding, setAdding] = useState(false);
  const [f, setF] = useState({ name: "", day: "", time: "", done: true });

  async function save() {
    if (!f.name.trim()) return;
    const w = entryWhen(f.day || null, f.time || null);
    const ok = await run(() => addGoalEntry({ type_id: t.id, title: f.name, ...w, done: f.done, in_report: t.in_report }));
    if (ok) {
      setAdding(false);
      setF({ name: "", day: "", time: "", done: true });
    }
  }

  const slot = (it: MyItem) => {
    const ev = evCounts?.get(it.id) ?? 0;
    return (
      <li key={it.id} className={cx("flex items-start gap-2 rounded-xl p-2 ring-1", it.done_at ? "bg-emerald-400/[0.07] ring-emerald-400/30" : "ring-white/15")}>
        <input type="checkbox" className="mt-0.5 h-4 w-4 shrink-0 accent-emerald-400" checked={!!it.done_at} aria-label={`Đã dự: ${it.title}`}
          onChange={(e) => run(() => setItemDone(it.id, e.target.checked))} title={it.done_at ? "Đã dự" : "Tick khi đã dự"} />
        <div className="min-w-0 flex-1">
          <button type="button" onClick={() => onEdit(it)} className="text-left text-sm leading-snug break-words text-slate-100 hover:underline">{it.title}</button>
          <div className="flex flex-wrap items-center gap-x-2 text-[11px] text-slate-400">
            {it.starts_at ? <span className="inline-flex items-center gap-0.5 tabular-nums"><CalendarClock size={11} aria-hidden /> {dayText(it.starts_at, it.all_day)}</span> : <span>Chưa ghi ngày</span>}
            {!it.done_at && <span className="text-amber-200">Chưa dự</span>}
          </div>
        </div>
        {evCounts && (
          <button type="button" onClick={() => onEvidence(it)} className={cx("inline-flex shrink-0 items-center gap-0.5 rounded px-1 py-0.5 text-[11px] hover:bg-white/10", ev ? "text-emerald-300" : "text-slate-400")} aria-label={`Minh chứng của ${it.title}`} title="Minh chứng">
            <ShieldCheck size={13} aria-hidden /> {ev || ""}
          </button>
        )}
      </li>
    );
  };

  return (
    <Card className="rounded-2xl p-3.5">
      <Head name={t.name} count={`${s.done.length}/${target}`} pct={g.pct} tone={g.tone} text={g.text}
        extra={<button type="button" className="text-slate-400 hover:underline" onClick={() => onGoal(t)}><Target size={11} className="mr-0.5 inline" aria-hidden />Sửa chỉ tiêu</button>} />
      <ul className="grid gap-1.5 sm:grid-cols-2">
        {[...s.done, ...s.planned].map(slot)}
        {Array.from({ length: s.empty }, (_, i) => (
          <li key={`e${i}`}>
            <button type="button" onClick={() => setAdding(true)} className="flex h-full min-h-12 w-full items-center justify-center gap-1 rounded-xl border border-dashed border-white/20 text-xs text-slate-400 hover:border-[#0f766e]/60 hover:text-[var(--accent)]">
              <Plus size={13} aria-hidden /> Ghi
            </button>
          </li>
        ))}
        {s.empty === 0 && (
          <li>
            <button type="button" onClick={() => setAdding(true)} className="flex h-full min-h-12 w-full items-center justify-center gap-1 rounded-xl border border-dashed border-white/20 text-xs text-slate-400 hover:text-[var(--accent)]">
              <Plus size={13} aria-hidden /> Ghi thêm
            </button>
          </li>
        )}
      </ul>
      {adding && (
        <div className="mt-2 space-y-2 rounded-xl bg-white/[0.04] p-2.5 ring-1 ring-white/10">
          <Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder={`Tên, vd tên ${t.name.toLowerCase()}`} aria-label="Tên" autoFocus />
          <div className="grid grid-cols-2 gap-2">
            <Field label="Ngày (tuỳ chọn)">
              <Input type="date" value={f.day} onChange={(e) => setF({ ...f, day: e.target.value, done: !e.target.value || e.target.value <= today })} />
            </Field>
            <Field label="Giờ (tuỳ chọn)">
              <Input type="time" value={f.time} disabled={!f.day} onChange={(e) => setF({ ...f, time: e.target.value })} />
            </Field>
          </div>
          <label className="flex items-center gap-2 text-sm text-slate-300">
            <input type="checkbox" className="h-4 w-4 accent-emerald-400" checked={f.done} onChange={(e) => setF({ ...f, done: e.target.checked })} />
            Đã dự (tính vào chỉ tiêu)
          </label>
          <p className="text-[11px] text-slate-400">Có ngày thì hiện trên Thời khoá biểu. Chưa dự thì tick sau khi dự xong.</p>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" className="px-2.5 py-1 text-xs" onClick={() => setAdding(false)}>Huỷ</Button>
            <Button className="px-2.5 py-1 text-xs" disabled={!f.name.trim()} onClick={save}><Check size={13} aria-hidden /> Lưu</Button>
          </div>
        </div>
      )}
    </Card>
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
        <p className="text-sm text-slate-300">Số lần cần đạt, vd dự 8 hội thảo, 2 bài báo. Hạng mục có chỉ tiêu hiện thành các ô để ghi từng lần.</p>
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

