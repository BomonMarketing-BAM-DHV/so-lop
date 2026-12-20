"use client";
// Kế hoạch (planner) ngày / tuần: lịch dạy, lịch bộ môn, lịch ngoài, hạn chót và Việc của tôi trên một màn hình.
// Kéo việc sang ngày khác để đổi hạn (chuột hoặc giữ ngón tay rồi kéo, iPhone dùng được), hoặc bấm nút lịch nhỏ để chọn ngày.
// Ghi kiểu optimistic: màn hình đổi ngay, lỗi thì trả lại và báo; có nút Hoàn tác sau khi dời.
import { CalendarArrowUp, CalendarClock, ChevronLeft, ChevronRight, GripVertical, Inbox, MapPin, Users } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { fetchFeeds, type OutlookEvent } from "@/lib/outlook";
import { EVENT_KIND, type CatColor } from "@/lib/dept";
import { setItemDone, updateItem, type MyItem } from "@/lib/my-items";
import { fetchPlanner, groupByDay, openCount, type DayEntry, type DayPlan, type PlannerData } from "@/lib/planner";
import { dayLabel, moveToDay, vnDay, vnHm } from "@/lib/quick-todo";
import { addDays, mondayOf, todayVN } from "@/lib/schedule";
import { viError } from "@/lib/supabase/client";
import { useAuth } from "./auth";
import { AgendaChip } from "./calendar";
import { OutlookChip, OutlookDialog } from "./outlook-event";
import { DragGhost, useDayDrag } from "./planner-drag";
import { QuickAdd } from "./quick-add";
import { Button, Card, cx, ErrorText, Skeleton } from "./ui";

type View = "day" | "week";
const VIEW_PREF = "solop.plannerView";
const OUTLOOK_PREF = "solop.showOutlook"; // dùng chung với Thời khoá biểu
const DOW = ["T2", "T3", "T4", "T5", "T6", "T7", "CN"];
const DOW_FULL = ["Thứ Hai", "Thứ Ba", "Thứ Tư", "Thứ Năm", "Thứ Sáu", "Thứ Bảy", "Chủ nhật"];
const dm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

type Undo = { id: string; prev: Pick<MyItem, "starts_at" | "ends_at" | "all_day"> };
/** Dòng báo nhỏ ở đáy màn hình (đã dời / đã thêm ngoài tuần đang xem), có Hoàn tác khi dời. */
type Toast = { text: string; undo?: Undo };

export function Planner({ demo }: { demo?: PlannerData } = {}) {
  const { session } = useAuth();
  const uid = session?.user.id ?? null;
  const today = todayVN();
  const [view, setView] = useState<View>("week");
  const [anchor, setAnchor] = useState(today);
  const [data, setData] = useState<{ key: string; d: PlannerData } | null>(null);
  const [err, setErr] = useState("");
  const [toast, setToast] = useState<Toast | null>(null);
  const [openEv, setOpenEv] = useState<OutlookEvent | null>(null);
  const [colors, setColors] = useState<Map<string, { color: CatColor; name: string }>>(new Map());
  const [rev, setRev] = useState(0);
  const from = mondayOf(anchor);
  const to = addDays(from, 6);
  const days = useMemo(() => Array.from({ length: 7 }, (_, i) => addDays(from, i)), [from]);
  const key = `${from}|${uid}|${rev}`;

  // Kiểu xem: lần trước chọn gì thì giữ; lần đầu điện thoại xem Ngày, máy tính xem Tuần.
  useEffect(() => {
    const saved = localStorage.getItem(VIEW_PREF) as View | null;
    const v = saved === "day" || saved === "week" ? saved : window.matchMedia("(min-width: 1024px)").matches ? "week" : "day";
    if (v !== "week") Promise.resolve().then(() => setView(v));
  }, []);
  const pickView = (v: View) => {
    localStorage.setItem(VIEW_PREF, v);
    setView(v);
  };

  useEffect(() => {
    let alive = true;
    const withOutlook = localStorage.getItem(OUTLOOK_PREF) !== "0";
    (demo ? Promise.resolve(demo) : fetchPlanner(uid, from, to, withOutlook)).then((d) => {
      if (!alive) return;
      setData({ key, d });
      setErr(d.failed.length ? `Chưa tải được ${d.failed.join(", ")}. Phần còn lại vẫn đúng; kiểm tra mạng rồi mở lại trang.` : "");
    });
    return () => {
      alive = false;
    };
  }, [uid, from, to, key]);

  useEffect(() => {
    fetchFeeds().then((f) => setColors(new Map(f.map((x) => [x.id, { color: x.color, name: x.name }]))), () => {});
  }, []);

  const d = data?.key === key ? data.d : null;
  const plan = useMemo(() => (d ? groupByDay(d, days) : null), [d, days]);

  // ===== Sửa việc tại chỗ =====
  /** Đổi một việc trong dữ liệu đang hiện, tự xếp lại vào tuần / việc tồn theo hạn mới. */
  const patch = useCallback((id: string, fn: (it: MyItem) => MyItem | null) => {
    setData((cur) => {
      if (!cur) return cur;
      const all = [...cur.d.mine, ...cur.d.backlog];
      const old = all.find((i) => i.id === id);
      if (!old) return cur;
      const next = fn(old);
      const mine = cur.d.mine.filter((i) => i.id !== id);
      const backlog = cur.d.backlog.filter((i) => i.id !== id);
      if (next) {
        const day = next.starts_at ? vnDay(next.starts_at) : null;
        const weekFrom = cur.key.split("|")[0];
        const weekTo = addDays(weekFrom, 6);
        if (day && day >= weekFrom && day <= weekTo) mine.push(next);
        else if (!next.done_at && (!day || day < weekFrom)) backlog.unshift(next);
      }
      return { ...cur, d: { ...cur.d, mine, backlog } };
    });
  }, []);

  function tick(it: MyItem, done: boolean) {
    patch(it.id, (i) => ({ ...i, done_at: done ? new Date().toISOString() : null, status: done ? "done" : "todo" }));
    (demo ? Promise.resolve() : setItemDone(it.id, done)).catch((e) => {
      setErr(viError(e));
      setRev((r) => r + 1);
    });
  }

  const move = useCallback(
    (id: string, day: string | null, isUndo = false) => {
      const it = d ? [...d.mine, ...d.backlog].find((i) => i.id === id) : undefined;
      if (!it) return;
      if (day && it.starts_at && vnDay(it.starts_at) === day) return;
      if (!day && !it.starts_at) return;
      const next = moveToDay(it, day);
      patch(id, (i) => ({ ...i, ...next }));
      if (!isUndo)
        setToast({
          text: `Đã dời “${it.title}” ${day ? `sang ${dayLabel(day, today)}` : "về Chưa xếp ngày"}`,
          undo: { id, prev: { starts_at: it.starts_at, ends_at: it.ends_at, all_day: it.all_day } },
        });
      (demo ? Promise.resolve() : updateItem(id, next)).catch((e) => {
        setErr(`Chưa dời được “${it.title}”: ${viError(e)}`);
        setToast(null);
        setRev((r) => r + 1);
      });
    },
    [d, patch, today],
  );

  function undoMove() {
    if (!toast?.undo) return;
    const { id, prev } = toast.undo;
    setToast(null);
    patch(id, (i) => ({ ...i, ...prev }));
    (demo ? Promise.resolve() : updateItem(id, prev)).catch((e) => {
      setErr(viError(e));
      setRev((r) => r + 1);
    });
  }

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 8000);
    return () => window.clearTimeout(t);
  }, [toast]);

  const { drag, bind } = useDayDrag(move);

  function added(it: MyItem) {
    setData((cur) => {
      if (!cur || [...cur.d.mine, ...cur.d.backlog].some((i) => i.id === it.id)) return cur;
      const day = it.starts_at ? vnDay(it.starts_at) : null;
      const weekFrom = cur.key.split("|")[0];
      if (day && day >= weekFrom && day <= addDays(weekFrom, 6)) return { ...cur, d: { ...cur.d, mine: [...cur.d.mine, it] } };
      if (!day || day < weekFrom) return { ...cur, d: { ...cur.d, backlog: [it, ...cur.d.backlog] } };
      return cur;
    });
    const day = it.starts_at ? vnDay(it.starts_at) : null;
    if (day && day > to) setToast({ text: `Đã thêm “${it.title}” vào ${dayLabel(day, today)}` });
  }
  function failed(id: string) {
    patch(id, () => null);
  }

  const shift = (n: number) => setAnchor(addDays(anchor, n));
  const step = view === "week" ? 7 : 1;

  const scrollToDay = (day: string) => {
    setAnchor(day);
    if (view === "week") document.getElementById(`ngay-${day}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const entryProps = { bind, onTick: tick, onMove: move, onOpenOutlook: setOpenEv, colors, today };

  return (
    <div className="space-y-3">
      {/* Điều hướng */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1">
          <Button variant="secondary" className="px-2" onClick={() => shift(-step)} aria-label={view === "week" ? "Tuần trước" : "Ngày trước"}>
            <ChevronLeft size={16} />
          </Button>
          <Button variant="secondary" onClick={() => setAnchor(today)}>Hôm nay</Button>
          <Button variant="secondary" className="px-2" onClick={() => shift(step)} aria-label={view === "week" ? "Tuần sau" : "Ngày sau"}>
            <ChevronRight size={16} />
          </Button>
        </div>
        <h2 className="text-base font-semibold tabular-nums sm:text-lg">
          {view === "week" ? `Tuần ${dm(from)} – ${dm(to)}` : `${DOW_FULL[days.indexOf(anchor)]}, ${dm(anchor)}`}
          {view === "day" && anchor === today && <span className="ml-1.5 text-sm font-normal text-violet-200">· Hôm nay</span>}
        </h2>
        <div className="mirror ml-auto flex rounded-xl p-0.5" role="tablist" aria-label="Kiểu xem">
          {(["day", "week"] as const).map((v) => (
            <button
              key={v}
              role="tab"
              aria-selected={view === v}
              onClick={() => pickView(v)}
              className={cx("min-h-9 rounded-lg px-3 py-1 text-sm", view === v ? "bg-violet-500/30 text-violet-50" : "text-slate-300 hover:text-white")}
            >
              {v === "day" ? "Ngày" : "Tuần"}
            </button>
          ))}
        </div>
      </div>

      {/* Dải 7 ngày: chọn ngày, và là chỗ thả việc khi kéo (dính ở đầu màn hình khi cuộn) */}
      <div className={cx("sticky top-[calc(3.6rem+env(safe-area-inset-top))] z-20 -mx-1 md:top-[3.4rem]", view === "week" && "lg:hidden")}>
        <div className="grid grid-cols-7 gap-1 rounded-2xl bg-galaxy-900/95 p-1 shadow-[0_6px_16px_rgba(15,23,42,0.06)]">
          {days.map((day, i) => {
            const p = plan?.get(day);
            const n = openCount(p);
            const teach = p?.schedule.some((e) => e.k === "agenda" && e.it.kind === "session");
            const on = day === anchor;
            const over = drag?.over === day;
            return (
              <button
                key={day}
                type="button"
                data-drop-day={day}
                onClick={() => scrollToDay(day)}
                aria-pressed={on}
                aria-label={`${DOW_FULL[i]} ${dm(day)}${n ? `, ${n} việc` : ""}${day === today ? ", hôm nay" : ""}`}
                className={cx(
                  "flex h-14 flex-col items-center justify-center rounded-xl tabular-nums transition-colors",
                  over ? "bg-cyan-400/25 ring-2 ring-cyan-400" : on ? "bg-violet-500/30 ring-1 ring-inset ring-violet-300/40" : "hover:bg-white/[0.06]",
                  day < today && !on && "opacity-60",
                )}
              >
                <span className="text-[11px] leading-4 text-slate-400">{DOW[i]}</span>
                <span className={cx("grid h-6 min-w-6 place-items-center rounded-full px-1 text-sm font-semibold", day === today ? "bg-[#0f766e] text-[#fff]" : "text-slate-100")}>
                  {Number(day.slice(8, 10))}
                </span>
                <span className="flex h-3 items-center gap-0.5" aria-hidden>
                  {teach && <span className="h-1.5 w-1.5 rounded-full bg-cyan-400" />}
                  {n > 0 && <span className="text-[10px] leading-3 font-semibold text-emerald-300">{n}</span>}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <QuickAdd
        defaultDate={anchor}
        placeholder={`Thêm việc vào ${dayLabel(anchor, today).toLowerCase()}… (vd: t6 9h, 15/1)`}
        onAdd={added}
        onFail={failed}
        dry={!!demo}
      />
      <ErrorText>{err}</ErrorText>

      {!plan ? (
        <Card dense className="space-y-2 p-4" aria-busy="true">
          <Skeleton className="h-6 w-1/3" />
          <Skeleton className="h-12 w-full rounded-xl" />
          <Skeleton className="h-12 w-full rounded-xl" />
        </Card>
      ) : (
        <div className={cx("grid gap-3", view === "day" ? "lg:grid-cols-[minmax(0,1fr)_320px]" : "grid-cols-1")}>
          {view === "day" ? (
            <DayCard day={anchor} plan={plan.get(anchor)!} over={drag?.over === anchor} full {...entryProps} />
          ) : (
            <>
              {/* Máy tính: 7 cột */}
              <div className="hidden grid-cols-7 gap-2 lg:grid">
                {days.map((day) => (
                  <DayCard key={day} day={day} plan={plan.get(day)!} over={drag?.over === day} compact selected={day === anchor} onPick={() => setAnchor(day)} {...entryProps} />
                ))}
              </div>
              {/* Điện thoại / máy tính bảng: từng ngày xếp dọc */}
              <div className="space-y-2 lg:hidden">
                {days.map((day) => (
                  <DayCard key={day} day={day} plan={plan.get(day)!} over={drag?.over === day} selected={day === anchor} onPick={() => setAnchor(day)} {...entryProps} />
                ))}
              </div>
            </>
          )}
          <Backlog items={d!.backlog} from={from} over={drag?.over === "none"} wide={view === "week"} {...entryProps} />
        </div>
      )}

      <p className="text-xs text-slate-400">
        <span className="hidden md:inline">Kéo việc (thẻ màu xanh lá) sang ngày khác để đổi hạn,</span>
        <span className="md:hidden">Giữ ngón tay trên một việc rồi kéo lên dải ngày để đổi hạn,</span> hoặc bấm <CalendarArrowUp size={12} className="inline" aria-hidden /> để chọn ngày.
        {" "}Lịch dạy, lịch bộ môn và lịch ngoài chỉ xem ở đây; sửa ở <Link href="/lich" className="text-cyan-300 hover:underline">Thời khoá biểu</Link> hoặc <Link href="/bo-mon?tab=lich" className="text-cyan-300 hover:underline">Bộ môn</Link>.
      </p>

      <DragGhost drag={drag} label={(o) => (o == null ? "Thả vào một ngày" : o === "none" ? "Bỏ hạn" : `Dời sang ${dayLabel(o, today)}`)} />
      {toast && (
        <div className="fixed inset-x-0 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-40 flex justify-center px-4 md:bottom-6" role="status">
          <div className="flex max-w-md items-center gap-3 rounded-xl bg-[#16181D] px-4 py-2.5 text-sm text-[#fff] shadow-lg">
            <span className="min-w-0 flex-1 truncate">{toast.text}</span>
            {toast.undo && <button type="button" onClick={undoMove} className="shrink-0 font-semibold text-[#5eead4] hover:underline">Hoàn tác</button>}
          </div>
        </div>
      )}
      <OutlookDialog ev={openEv} feedName={openEv ? colors.get(openEv.feed_id)?.name : undefined} onClose={() => setOpenEv(null)} />
    </div>
  );
}

type EntryProps = {
  bind: ReturnType<typeof useDayDrag>["bind"];
  onTick: (it: MyItem, done: boolean) => void;
  onMove: (id: string, day: string | null) => void;
  onOpenOutlook: (ev: OutlookEvent) => void;
  colors: Map<string, { color: CatColor; name: string }>;
  today: string;
};

function DayCard({ day, plan, over, full, compact, selected, onPick, ...p }: EntryProps & { day: string; plan: DayPlan; over: boolean; full?: boolean; compact?: boolean; selected?: boolean; onPick?: () => void }) {
  const i = (new Date(day + "T00:00:00Z").getUTCDay() + 6) % 7;
  const isToday = day === p.today;
  const empty = !plan.schedule.length && !plan.todo.length;
  return (
    <div
      id={`ngay-${day}`}
      data-drop-day={day}
      className={cx(
        "mirror scroll-mt-40 rounded-2xl p-2.5 transition-colors",
        compact && "min-h-72",
        over && "ring-2 ring-cyan-400 bg-cyan-400/[0.08]",
        !over && isToday && "ring-1 ring-violet-300/50",
        !over && selected && !isToday && !full && "ring-1 ring-white/25",
      )}
    >
      {!full && (
        <button type="button" onClick={onPick} className="mb-1.5 flex w-full items-center gap-1.5 text-left text-sm tabular-nums">
          <span className={cx("font-semibold", isToday ? "text-violet-200" : day < p.today ? "text-slate-400" : "text-slate-100")}>{compact ? DOW[i] : DOW_FULL[i]}</span>
          <span className={cx("rounded-full px-1.5 text-xs", isToday ? "bg-[#0f766e] font-semibold text-[#fff]" : "text-slate-400")}>{dm(day)}</span>
          {isToday && !compact && <span className="text-xs text-violet-200">Hôm nay</span>}
        </button>
      )}
      {empty ? (
        <p className={cx("text-xs text-slate-500", full && "py-6 text-center text-sm")}>{full ? "Ngày trống. Gõ việc ở ô phía trên, hoặc kéo việc tồn vào đây." : "Trống"}</p>
      ) : (
        <div className="space-y-2">
          {plan.schedule.length > 0 && (
            <div className="space-y-1">
              {full && <h3 className="text-xs font-semibold tracking-wide text-slate-400 uppercase">Lịch</h3>}
              {plan.schedule.map((e) => <Entry key={e.key} e={e} compact={compact} {...p} />)}
            </div>
          )}
          {plan.todo.length > 0 && (
            <div className="space-y-1">
              {full && <h3 className="text-xs font-semibold tracking-wide text-slate-400 uppercase">Việc</h3>}
              {plan.todo.map((e) => <Entry key={e.key} e={e} compact={compact} {...p} />)}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function Entry({ e, compact, ...p }: EntryProps & { e: DayEntry; compact?: boolean }) {
  // Buổi dạy luôn hiện đủ tên môn, giờ, phòng (lập kế hoạch cần biết giờ); các mục khác thu gọn trong cột hẹp.
  if (e.k === "agenda") return <AgendaChip it={e.it} compact={compact && e.it.kind !== "session"} />;
  if (e.k === "outlook") return <OutlookChip ev={e.ev} color={p.colors.get(e.ev.feed_id)?.color} compact={compact} onOpen={p.onOpenOutlook} />;
  if (e.k === "dept") {
    const k = EVENT_KIND[e.ev.kind] ?? EVENT_KIND.other;
    return (
      <Link href="/bo-mon?tab=lich" title={`Lịch bộ môn · ${k.label}: ${e.ev.title}`} className={cx("block rounded-lg border px-2 py-1 text-xs hover:brightness-110", k.cls)}>
        <div className="flex items-center gap-1">
          <Users size={11} className="shrink-0" aria-hidden />
          <span className="truncate font-medium">{e.ev.title}</span>
        </div>
        {!compact && (
          <div className="truncate text-slate-300 tabular-nums">
            {e.ev.all_day ? "Cả ngày" : vnHm(e.ev.starts_at)} · {k.label}{e.ev.location ? ` · ${e.ev.location}` : ""}
          </div>
        )}
      </Link>
    );
  }
  const it = e.it;
  if (it.kind === "event") {
    return (
      <Link href="/lich" title={`Sự kiện của tôi: ${it.title}`} className="block rounded-lg border border-violet-300/30 bg-violet-400/[0.09] px-2 py-1 text-xs hover:bg-violet-400/[0.17]">
        <div className="flex items-center gap-1 text-violet-100">
          <CalendarClock size={11} className="shrink-0" aria-hidden />
          <span className="truncate font-medium">{it.title}</span>
        </div>
        {!compact && (
          <div className="truncate text-slate-300 tabular-nums">
            {it.all_day || !it.starts_at ? "Cả ngày" : `${vnHm(it.starts_at)}${it.ends_at ? `–${vnHm(it.ends_at)}` : ""}`}
            {it.location && <><MapPin size={10} className="mx-0.5 inline" aria-hidden />{it.location}</>}
          </div>
        )}
      </Link>
    );
  }
  return <TaskChip it={it} compact={compact} {...p} />;
}

function TaskChip({ it, compact, bind, onTick, onMove, today, showDay }: EntryProps & { it: MyItem; compact?: boolean; showDay?: boolean }) {
  const done = !!it.done_at;
  const day = it.starts_at ? vnDay(it.starts_at) : null;
  const late = !done && day != null && day < today;
  const meta = [
    showDay && day ? (late ? `quá hạn ${dayLabel(day, today)}` : dayLabel(day, today)) : late ? "quá hạn" : null,
    it.starts_at && !it.all_day ? vnHm(it.starts_at) : null,
    it.priority === "urgent" ? "Gấp" : it.priority === "high" ? "Quan trọng" : null,
  ].filter(Boolean);
  return (
    <div
      {...bind(it.id, it.title)}
      className={cx(
        "group flex cursor-grab touch-manipulation items-start gap-1 rounded-lg border border-emerald-300/30 bg-emerald-400/[0.07] py-0.5 pr-0.5 pl-0.5 text-sm select-none [-webkit-touch-callout:none] active:cursor-grabbing",
        done && "opacity-60",
      )}
    >
      <label className="grid h-8 w-7 shrink-0 cursor-pointer place-items-center">
        <input type="checkbox" className="h-4.5 w-4.5 accent-emerald-500" checked={done} onChange={(ev) => onTick(it, ev.target.checked)} aria-label={`Xong: ${it.title}`} />
      </label>
      <div className="min-w-0 flex-1 py-1">
        <p className={cx("leading-snug break-words", compact ? "line-clamp-3 text-xs" : "text-sm", done ? "text-slate-400 line-through" : "text-slate-50")}>
          {it.priority !== "normal" && !done && <span className={cx("mr-0.5 font-bold", it.priority === "urgent" ? "text-rose-300" : "text-amber-300")} aria-hidden>!</span>}
          {it.title}
        </p>
        {meta.length > 0 && <p className={cx("text-xs tabular-nums", late ? "text-rose-300" : "text-slate-400")}>{meta.join(" · ")}</p>}
      </div>
      <MoveButton it={it} onMove={onMove} />
      {!compact && <GripVertical size={14} className="mt-2 hidden shrink-0 text-slate-500 md:block" aria-hidden />}
    </div>
  );
}

/** Nút chọn ngày (mở bộ chọn ngày của máy: bánh xe trên iPhone). */
function MoveButton({ it, onMove }: { it: MyItem; onMove: (id: string, day: string | null) => void }) {
  const value = it.starts_at ? vnDay(it.starts_at) : "";
  return (
    <span className="relative grid h-8 w-8 shrink-0 place-items-center rounded-lg text-slate-400 hover:bg-white/10 hover:text-cyan-200" title="Dời sang ngày khác">
      <CalendarArrowUp size={15} aria-hidden />
      <input
        type="date"
        value={value}
        aria-label={`Dời “${it.title}” sang ngày khác`}
        onClick={(e) => {
          try {
            (e.currentTarget as HTMLInputElement & { showPicker?: () => void }).showPicker?.();
          } catch {
            /* trình duyệt cũ: bấm vào ô là mở */
          }
        }}
        onChange={(e) => onMove(it.id, e.target.value || null)}
        className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
      />
    </span>
  );
}

function Backlog({ items, from, over, wide, ...p }: EntryProps & { items: MyItem[]; from: string; over: boolean; wide: boolean }) {
  const [all, setAll] = useState(false);
  const late = items.filter((i) => i.starts_at);
  const undated = items.filter((i) => !i.starts_at);
  const SHOW = 8;
  const list = [...late, ...undated];
  const shown = all ? list : list.slice(0, SHOW);
  return (
    <Card dense data-drop-day="none" className={cx("h-fit space-y-2 p-3 transition-colors", over && "ring-2 ring-cyan-400")}>
      <h3 className="flex items-center gap-2 text-sm font-semibold">
        <Inbox size={16} className="text-emerald-300" aria-hidden /> Việc tồn
        <span className="text-xs font-normal text-slate-400">
          {late.length > 0 && <span className="text-rose-300">{late.length} quá hạn trước {dm(from)}</span>}
          {late.length > 0 && undated.length > 0 && " · "}
          {undated.length > 0 && `${undated.length} chưa xếp ngày`}
        </span>
      </h3>
      {list.length === 0 ? (
        <p className="text-xs text-slate-400">Không còn việc quá hạn hay chưa xếp ngày. Kéo một việc vào đây để bỏ hạn của nó.</p>
      ) : (
        <>
          <p className="text-xs text-slate-400">Kéo vào một ngày (hoặc bấm nút lịch) để xếp lịch làm.</p>
          <div className={cx("grid gap-1 sm:grid-cols-2", wide ? "xl:grid-cols-3" : "lg:grid-cols-1")}>
            {shown.map((it) => <TaskChip key={it.id} it={it} showDay {...p} />)}
          </div>
          {list.length > SHOW && (
            <button type="button" onClick={() => setAll(!all)} className="text-xs text-cyan-300 hover:underline">
              {all ? "Thu gọn" : `Xem thêm ${list.length - SHOW} việc`}
            </button>
          )}
        </>
      )}
    </Card>
  );
}
