"use client";
// Thời khoá biểu tuần / tháng. Kính tối đặc, không hiệu ứng theo từng ô (CLAUDE.md §7.3).
import { AnimatePresence, motion } from "framer-motion";
import { CalendarClock, ChevronLeft, ChevronRight, ListTodo, MapPin } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { fetchAgendaAll, vnTime, type AgendaItem } from "@/lib/agenda";
import { addDays, mondayOf, slotText, todayVN } from "@/lib/schedule";
import { viError } from "@/lib/supabase/client";
import { Button, Card, cx, ErrorText, HoloBadge } from "./ui";

const DOW = ["Thứ 2", "Thứ 3", "Thứ 4", "Thứ 5", "Thứ 6", "Thứ 7", "Chủ nhật"];
const MONTHS = (iso: string) => {
  const [y, m] = iso.split("-").map(Number);
  return `Tháng ${m}/${y}`;
};
const dm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

type View = "week" | "month";

function rangeOf(view: View, anchor: string): [string, string] {
  if (view === "week") {
    const mon = mondayOf(anchor);
    return [mon, addDays(mon, 6)];
  }
  const first = anchor.slice(0, 8) + "01";
  const start = mondayOf(first);
  return [start, addDays(start, 41)];
}

function SessionChip({ it, compact }: { it: AgendaItem; compact?: boolean }) {
  const slot = slotText({ ...it, room: null });
  return (
    <Link
      href={`/lop/${it.class_id}`}
      title={`${it.section_code} · ${it.course_name}${it.session_no ? ` · Buổi ${it.session_no}` : ""}${slot ? ` · ${slot}` : ""}${it.room ? ` · ${it.room}` : ""}`}
      className="block rounded-lg border border-cyan-300/25 bg-cyan-400/[0.08] px-2 py-1 text-xs hover:bg-cyan-400/[0.16]"
    >
      <div className="flex items-center justify-between gap-1">
        <span className="font-mono font-semibold text-cyan-100">{it.section_code}</span>
        {it.session_no != null && <span className="text-slate-400 tabular-nums">B{it.session_no}</span>}
      </div>
      {!compact && (
        <>
          {slot && <div className="text-slate-200 tabular-nums">{slot}</div>}
          {it.room && (
            <div className="flex items-center gap-1 text-slate-300">
              <MapPin size={11} aria-hidden /> {it.room}
            </div>
          )}
        </>
      )}
    </Link>
  );
}

function DeadlineChip({ it, compact }: { it: AgendaItem; compact?: boolean }) {
  return (
    <Link
      href={`/lop/${it.class_id}`}
      title={`Hạn chót: ${it.title} · ${it.section_code} · ${vnTime(it.due_at)}`}
      className="block rounded-lg border border-amber-300/30 bg-amber-400/[0.08] px-2 py-1 text-xs hover:bg-amber-400/[0.16]"
    >
      <div className="flex items-center gap-1 text-amber-100">
        <CalendarClock size={11} aria-hidden />
        <span className="truncate font-medium">Hạn: {it.title}</span>
      </div>
      {!compact && (
        <div className="text-slate-300 tabular-nums">
          {it.section_code} · {vnTime(it.due_at)} · {it.submitted}/{it.total} đã nộp
        </div>
      )}
    </Link>
  );
}

function TaskChip({ it, compact }: { it: AgendaItem; compact?: boolean }) {
  const done = it.status === "done";
  return (
    <Link
      href="/bo-mon"
      title={`Hạn công việc bộ môn: ${it.title} · ${vnTime(it.due_at)} · ${it.department}`}
      className={cx("block rounded-lg border border-fuchsia-300/30 bg-fuchsia-400/[0.08] px-2 py-1 text-xs hover:bg-fuchsia-400/[0.16]", done && "opacity-60")}
    >
      <div className="flex items-center gap-1 text-fuchsia-100">
        <ListTodo size={11} aria-hidden />
        <span className={cx("truncate font-medium", done && "line-through")}>Việc: {it.title}</span>
      </div>
      {!compact && <div className="text-slate-300 tabular-nums">{vnTime(it.due_at)} · {it.department}{done ? " · Hoàn thành" : ""}</div>}
    </Link>
  );
}

function AgendaChip({ it, compact }: { it: AgendaItem; compact?: boolean }) {
  if (it.kind === "session") return <SessionChip it={it} compact={compact} />;
  if (it.kind === "task") return <TaskChip it={it} compact={compact} />;
  return <DeadlineChip it={it} compact={compact} />;
}
const chipKey = (it: AgendaItem) => (it.kind === "session" ? `s${it.class_id}${it.session_no}` : `${it.kind[0]}${it.assignment_id}`);

export function TeachingCalendar({ initialView = "week" }: { initialView?: View }) {
  const today = todayVN();
  const [view, setView] = useState<View>(initialView);
  const [anchor, setAnchor] = useState(today);
  const [from, to] = rangeOf(view, anchor);
  const [data, setData] = useState<{ key: string; items: AgendaItem[] } | null>(null);
  const [err, setErr] = useState("");
  const key = `${from}|${to}`;

  useEffect(() => {
    let alive = true;
    fetchAgendaAll(from, to).then(
      (items) => alive && setData({ key, items }),
      (e) => alive && setErr(viError(e)),
    );
    return () => {
      alive = false;
    };
  }, [from, to, key]);

  const byDay = useMemo(() => {
    const m = new Map<string, AgendaItem[]>();
    if (data?.key === key) for (const it of data.items) m.set(it.at_date, [...(m.get(it.at_date) ?? []), it]);
    return m;
  }, [data, key]);
  const loading = data?.key !== key;

  function shift(dir: number) {
    if (view === "week") setAnchor(addDays(anchor, 7 * dir));
    else {
      const [y, m] = anchor.split("-").map(Number);
      const d = new Date(Date.UTC(y, m - 1 + dir, 1));
      setAnchor(d.toISOString().slice(0, 10));
    }
  }

  const days = Array.from({ length: view === "week" ? 7 : 42 }, (_, i) => addDays(from, i));
  const month = anchor.slice(0, 7);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1">
          <Button variant="secondary" className="px-2" onClick={() => shift(-1)} aria-label={view === "week" ? "Tuần trước" : "Tháng trước"}>
            <ChevronLeft size={16} />
          </Button>
          <Button variant="secondary" onClick={() => setAnchor(today)}>Hôm nay</Button>
          <Button variant="secondary" className="px-2" onClick={() => shift(1)} aria-label={view === "week" ? "Tuần sau" : "Tháng sau"}>
            <ChevronRight size={16} />
          </Button>
        </div>
        <h2 className="text-lg font-semibold tabular-nums">
          {view === "week" ? `Tuần ${dm(from)} – ${dm(to)}/${to.slice(0, 4)}` : MONTHS(anchor)}
        </h2>
        {loading && !err && <span className="text-xs text-slate-400">Đang tải…</span>}
        <div className="mirror ml-auto flex rounded-xl p-0.5" role="tablist" aria-label="Kiểu xem">
          {(["week", "month"] as const).map((v) => (
            <button
              key={v}
              role="tab"
              aria-selected={view === v}
              onClick={() => setView(v)}
              className={cx("rounded-lg px-3 py-1 text-sm", view === v ? "bg-violet-500/30 text-violet-50" : "text-slate-300 hover:text-white")}
            >
              {v === "week" ? "Tuần" : "Tháng"}
            </button>
          ))}
        </div>
      </div>
      <ErrorText>{err}</ErrorText>

      <AnimatePresence mode="wait" initial={false}>
        <motion.div key={view} initial={{ scale: 0.96, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }}>
          <Card dense className="overflow-hidden">
            <div className="hidden grid-cols-7 border-b border-white/10 text-center text-xs text-slate-300 md:grid">
              {DOW.map((d) => (
                <div key={d} className="py-2">{d}</div>
              ))}
            </div>
            <div className={cx("grid grid-cols-1 md:grid-cols-7", view === "month" && "md:auto-rows-[minmax(6.5rem,1fr)]")}>
              {days.map((d, i) => {
                const items = byDay.get(d) ?? [];
                const out = view === "month" && d.slice(0, 7) !== month;
                const isToday = d === today;
                if (view === "month" && items.length === 0 && out) {
                  return <div key={d} className="hidden border-white/[0.06] p-1.5 md:block md:border-r md:border-b" />;
                }
                return (
                  <div
                    key={d}
                    className={cx(
                      "border-b border-white/[0.06] p-1.5 md:border-r",
                      view === "week" && "md:min-h-64",
                      view === "month" && items.length === 0 && "hidden md:block",
                      out && "opacity-50",
                      isToday && "bg-violet-500/[0.10]",
                    )}
                  >
                    <div className={cx("mb-1 flex items-center gap-1 text-xs tabular-nums", isToday ? "text-violet-200" : "text-slate-400")}>
                      <span className="md:hidden">{DOW[i % 7]}</span>
                      <span className={cx(isToday && "rounded-full bg-violet-500/40 px-1.5 font-semibold text-white")}>{dm(d)}</span>
                      {isToday && <span className="sr-only">(hôm nay)</span>}
                    </div>
                    <div className="space-y-1">
                      {(view === "month" ? items.slice(0, 3) : items).map((it) => (
                        <AgendaChip key={chipKey(it)} it={it} compact={view === "month"} />
                      ))}
                      {view === "month" && items.length > 3 && (
                        <button className="text-xs text-cyan-300 hover:underline" onClick={() => { setAnchor(d); setView("week"); }}>
                          +{items.length - 3} mục khác
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
            {!loading && byDay.size === 0 && (
              <p className="p-4 text-center text-sm text-slate-400">Không có buổi dạy, hạn chót hay công việc nào trong {view === "week" ? "tuần" : "tháng"} này.</p>
            )}
          </Card>
        </motion.div>
      </AnimatePresence>
      <div className="flex flex-wrap gap-2 text-xs">
        <HoloBadge tone="cyan">Buổi dạy</HoloBadge>
        <HoloBadge tone="amber">Hạn chót bài tập</HoloBadge>
        <span className="inline-flex items-center gap-1 rounded-full bg-fuchsia-400/10 px-2 py-0.5 text-xs font-medium text-fuchsia-200 ring-1 ring-inset ring-fuchsia-300/30">Hạn công việc bộ môn</span>
      </div>
    </div>
  );
}

/** Khung nhỏ ở Dashboard: ca dạy 7 ngày tới + hạn chót 14 ngày tới. */
export function UpcomingPanel({ refreshKey = 0 }: { refreshKey?: number }) {
  const today = todayVN();
  const [items, setItems] = useState<AgendaItem[] | null>(null);
  const [err, setErr] = useState("");
  useEffect(() => {
    let alive = true;
    fetchAgendaAll(today, addDays(today, 13)).then(
      (x) => alive && setItems(x),
      (e) => alive && setErr(viError(e)),
    );
    return () => {
      alive = false;
    };
  }, [today, refreshKey]);
  const week = addDays(today, 6);
  const sessions = items?.filter((x) => x.kind === "session" && x.at_date <= week) ?? [];
  const deadlines = items?.filter((x) => x.kind === "deadline" || (x.kind === "task" && x.status !== "done")) ?? [];
  const label = (iso: string) => (iso === today ? "Hôm nay" : iso === addDays(today, 1) ? "Ngày mai" : `${DOW[(new Date(iso + "T00:00:00Z").getUTCDay() + 6) % 7]} ${dm(iso)}`);

  return (
    <Card dense className="space-y-4 p-4">
      <div>
        <div className="mb-2 flex items-center justify-between">
          <h2 className="font-semibold">Lịch dạy 7 ngày tới</h2>
          <Link href="/lich" className="text-xs text-cyan-300 hover:underline">Xem thời khoá biểu →</Link>
        </div>
        <ErrorText>{err}</ErrorText>
        {items === null && !err && <p className="text-sm text-slate-400">Đang tải…</p>}
        {items && sessions.length === 0 && <p className="text-sm text-slate-400">Không có buổi dạy nào. Lớp cần có lịch học cố định để hiện ở đây.</p>}
        <ul className="space-y-1.5">
          {sessions.map((it) => (
            <li key={`${it.class_id}${it.session_no}`} className="flex items-start gap-2 text-sm">
              <span className={cx("w-20 shrink-0 text-xs tabular-nums", it.at_date === today ? "font-semibold text-violet-200" : "text-slate-400")}>{label(it.at_date)}</span>
              <div className="min-w-0 flex-1"><SessionChip it={it} /></div>
            </li>
          ))}
        </ul>
      </div>
      <div>
        <h2 className="mb-2 font-semibold">Hạn chót sắp tới</h2>
        {items && deadlines.length === 0 && <p className="text-sm text-slate-400">Chưa có hạn chót nào trong 2 tuần tới.</p>}
        <ul className="space-y-1.5">
          {deadlines.map((it) => (
            <li key={chipKey(it)} className="flex items-start gap-2 text-sm">
              <span className="w-20 shrink-0 text-xs text-slate-400 tabular-nums">{label(it.at_date)}</span>
              <div className="min-w-0 flex-1"><AgendaChip it={it} /></div>
            </li>
          ))}
        </ul>
      </div>
    </Card>
  );
}
