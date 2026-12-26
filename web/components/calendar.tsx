"use client";
// Thời khoá biểu tuần / tháng. Kính tối đặc, không hiệu ứng theo từng ô (CLAUDE.md §7.3).
import { m as motion } from "framer-motion";
import { CalendarClock, CalendarPlus, ChevronLeft, FileCheck2, ChevronRight, ListTodo, MapPin, Plus, RefreshCw } from "lucide-react";
import Link from "next/link";
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { fetchAgendaAll, sessionHref, vnTime, type AgendaItem } from "@/lib/agenda";
import { NoticeAiButton } from "./notice-ai";
import { ScheduleAiButton } from "./schedule-ai";
import { addDays, mondayOf, slotStartKey, slotText, todayVN } from "@/lib/schedule";
import { viError } from "@/lib/supabase/client";
import { fetchFeeds, fetchOutlookEvents, outlookDays, syncFeed, syncStaleFeeds, type CalendarFeed, type OutlookEvent } from "@/lib/outlook";
import { OutlookChip, OutlookDialog } from "./outlook-event";
import { dedupeOutlook } from "@/lib/outlook-dedupe";
import { bandOf, placeDay, sessionEnd, toMin } from "@/lib/week-grid";
import { WeekGrid } from "./week-grid";
import { EventDialog, type EventTarget } from "./event-dialog";
import { fetchItem } from "@/lib/my-items";
import { peek, swr } from "@/lib/swr";
import { Button, Card, cx, ErrorText, HoloBadge } from "./ui";
import { DUR, EASE, useMotionLevel } from "./ui/motion";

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

const subText = (it: AgendaItem) =>
  it.sub ? (it.sub.role === "in" ? ` · Dạy thay cho ${it.sub.name}` : ` · Nhờ ${it.sub.name} dạy thay`) : "";

function SessionChip({ it, compact }: { it: AgendaItem; compact?: boolean }) {
  const slot = slotText({ ...it, room: null });
  return (
    <Link
      href={sessionHref(it)}
      title={`${it.section_code} · ${it.course_name}${it.session_no ? ` · Buổi ${it.session_no}` : ""}${slot ? ` · ${slot}` : ""}${it.room ? ` · ${it.room}` : ""}${subText(it)}`}
      className={cx("block rounded-lg border px-2 py-1 text-xs", it.sub?.role === "in" ? "border-violet-300/40 bg-violet-400/[0.12] hover:bg-violet-400/[0.2]" : "border-cyan-300/25 bg-cyan-400/[0.08] hover:bg-cyan-400/[0.16]")}
    >
      {!compact && it.course_name && <div className="text-[13px] font-bold leading-snug text-slate-50 line-clamp-2">{it.course_name}</div>}
      <div className="flex flex-wrap items-center justify-between gap-x-1">
        <span className={cx("min-w-0 truncate font-mono", compact ? "font-semibold text-cyan-100" : "text-cyan-200")}>{it.section_code}</span>
        {it.session_no != null && <span className="shrink-0 text-slate-400 tabular-nums">{compact ? `B${it.session_no}` : `Buổi ${it.session_no}`}</span>}
      </div>
      {it.makeup_of !== undefined && <div className="truncate font-medium text-emerald-200">Dạy bù{compact || !it.makeup_of ? "" : ` (nghỉ ${dm(it.makeup_of)})`}</div>}
      {it.sub && <div className={cx("truncate font-medium", it.sub.role === "in" ? "text-violet-200" : "text-amber-200")}>{it.sub.role === "in" ? "Dạy thay" : "Nhờ dạy thay"}{compact ? "" : `: ${it.sub.name}`}</div>}
      {!compact && (
        <>
          {slot && <div className="text-slate-200 tabular-nums">{slot}</div>}
          {it.room && (
            <div className="flex items-start gap-1 text-slate-300">
              <MapPin size={11} aria-hidden className="mt-0.5 shrink-0" /> <span className="min-w-0 line-clamp-2">{it.room}</span>
            </div>
          )}
        </>
      )}
    </Link>
  );
}

/** Buổi nghỉ (0043): vẽ ở ngày gốc, gạch ngang, ghi ngày dạy bù; bấm mở trang Lịch nghỉ / bù. */
function CancelChip({ it, compact }: { it: AgendaItem; compact?: boolean }) {
  const slot = slotText({ ...it, room: null });
  const bu = it.makeup_date ? `Bù ${dm(it.makeup_date)}` : "Chờ bù";
  return (
    <Link
      href={`/lich/nghi-bu?id=${it.assignment_id}`}
      title={`Nghỉ: ${it.section_code} · ${it.course_name}${it.session_no ? ` · Buổi ${it.session_no}` : ""}${slot ? ` · ${slot}` : ""} · ${it.makeup_date ? `dạy bù ngày ${dm(it.makeup_date)}` : "chưa có lịch bù"}${it.title ? ` · ${it.title}` : ""}`}
      className="block rounded-lg border border-dashed border-amber-300/40 bg-amber-400/[0.05] px-2 py-1 text-xs opacity-80 hover:bg-amber-400/[0.12] hover:opacity-100"
    >
      {!compact && it.course_name && <div className="text-[13px] font-semibold leading-snug text-slate-300 line-through line-clamp-2">{it.course_name}</div>}
      <div className="flex items-center justify-between gap-1">
        <span className="font-mono text-slate-300 line-through">{it.section_code}</span>
        {it.session_no != null && <span className="shrink-0 text-slate-500 tabular-nums line-through">{compact ? `B${it.session_no}` : `Buổi ${it.session_no}`}</span>}
      </div>
      <div className="truncate font-medium text-amber-200">Nghỉ · {bu}</div>
      {!compact && slot && <div className="text-slate-400 tabular-nums line-through">{slot}</div>}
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

function GradeChip({ it, compact }: { it: AgendaItem; compact?: boolean }) {
  return (
    <Link
      href={`/lop/${it.class_id}?tab=cai-dat`}
      title={`Hạn nộp điểm cuối kỳ · ${it.section_code} · ${it.course_name}`}
      className="block rounded-lg border border-rose-300/35 bg-rose-400/[0.09] px-2 py-1 text-xs hover:bg-rose-400/[0.17]"
    >
      <div className="flex items-center gap-1 text-rose-100">
        <FileCheck2 size={11} aria-hidden />
        <span className="truncate font-medium">Nộp điểm: {it.section_code}</span>
      </div>
      {!compact && <div className="truncate text-slate-300">{it.course_name}{it.exam_date ? ` · thi ${dm(it.exam_date)}` : ""}</div>}
    </Link>
  );
}

function TaskChip({ it, compact }: { it: AgendaItem; compact?: boolean }) {
  const done = it.status === "done";
  return (
    <Link
      href={`/bo-mon?task=${it.assignment_id}`}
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

/** Mở hộp sửa sự kiện của tôi (bấm vào chip sự kiện trên Thời khoá biểu). */
const EditEventContext = createContext<((id: string) => void) | null>(null);

function MineChip({ it, compact }: { it: AgendaItem; compact?: boolean }) {
  const openEdit = useContext(EditEventContext);
  const done = it.status === "done";
  const ev = it.mine_kind === "event";
  const at = it.all_day ? "cả ngày" : vnTime(it.due_at);
  const title = `${ev ? "Sự kiện" : "Việc của tôi"}: ${it.title} · ${at}${it.location ? ` · ${it.location}` : ""}`;
  const cls = cx(
    "block w-full rounded-lg border px-2 py-1 text-left text-xs",
    ev ? "border-violet-300/30 bg-violet-400/[0.09] hover:bg-violet-400/[0.17]" : "border-emerald-300/30 bg-emerald-400/[0.08] hover:bg-emerald-400/[0.16]",
    done && "opacity-60",
  );
  const body = (
    <>
      <div className={cx("flex items-center gap-1", ev ? "text-violet-100" : "text-emerald-100")}>
        {ev ? <CalendarClock size={11} aria-hidden /> : <ListTodo size={11} aria-hidden />}
        <span className={cx("truncate font-medium", done && "line-through")}>{ev ? "" : "Việc: "}{it.title}</span>
      </div>
      {!compact && <div className="truncate text-slate-300 tabular-nums">{at}{it.location ? ` · ${it.location}` : ""}{done ? " · Xong" : ""}</div>}
    </>
  );
  const id = it.assignment_id;
  if (ev && openEdit && id) {
    return (
      <button type="button" title={`${title} (bấm để sửa)`} className={cls} onClick={() => openEdit(id)}>
        {body}
      </button>
    );
  }
  return (
    <Link href="/viec" title={title} className={cls}>
      {body}
    </Link>
  );
}

export function AgendaChip({ it, compact }: { it: AgendaItem; compact?: boolean }) {
  if (it.kind === "mine") return <MineChip it={it} compact={compact} />;
  if (it.kind === "session") return <SessionChip it={it} compact={compact} />;
  if (it.kind === "cancel") return <CancelChip it={it} compact={compact} />;
  if (it.kind === "task") return <TaskChip it={it} compact={compact} />;
  if (it.kind === "grade") return <GradeChip it={it} compact={compact} />;
  return <DeadlineChip it={it} compact={compact} />;
}
const chipKey = (it: AgendaItem) => (it.kind === "session" ? `s${it.class_id}${it.session_no}` : it.kind === "cancel" ? `x${it.assignment_id}` : `${it.kind[0]}${it.assignment_id}`);

/** start / end: phút trong ngày (vẽ trên lưới giờ); không có = cả ngày / không rõ giờ. */
/** block: buổi dạy giữ đủ bề ngang trên lưới tuần; việc / hạn chót là chip nhỏ, trùng giờ thì nổi ở mép (week-grid placeDay). */
type Entry = { key: string; sort: string; it?: AgendaItem; ev?: OutlookEvent; start?: number; end?: number; block?: boolean };

const blockOf = (it: AgendaItem): boolean | undefined =>
  it.kind === "session" || it.kind === "cancel" ? true : it.kind === "mine" && it.mine_kind === "event" ? undefined : false;

/** Giờ bắt đầu – kết thúc của một mục trên Thời khoá biểu (phút trong ngày), hoặc {} nếu cả ngày / không rõ giờ. */
function timeOf(it: AgendaItem): { start?: number; end?: number } {
  if (it.kind === "session" || it.kind === "cancel") {
    const start = toMin(slotStartKey(it));
    if (start == null) return {};
    const end = toMin(it.end_time);
    return { start, end: end != null && end > start ? end : sessionEnd(start, it.period_from, it.period_to) };
  }
  if (it.kind === "grade" || it.all_day || !it.due_at) return {};
  const start = toMin(vnTime(it.due_at));
  if (start == null) return {};
  const end = toMin(it.end_time);
  return { start, end: end != null && end > start ? end : start };
}
const OUTLOOK_PREF = "solop.showOutlook";

/** Lớp lịch Outlook: danh sách lịch đã kết nối, tự đồng bộ khi mở (nếu cũ hơn 30 phút), nút "Đồng bộ ngay". */
function useOutlookLayer(from: string, to: string) {
  const [feeds, setFeeds] = useState<CalendarFeed[]>([]);
  const [events, setEvents] = useState<{ key: string; items: OutlookEvent[] } | null>(null);
  const [rev, setRev] = useState(0);
  const [syncing, setSyncing] = useState(false);
  const [syncErr, setSyncErr] = useState("");
  const [show, setShow] = useState(() => typeof window === "undefined" || localStorage.getItem(OUTLOOK_PREF) !== "0");
  const key = `${from}|${to}|${rev}`;

  useEffect(() => {
    let alive = true;
    fetchFeeds().then((f) => {
      if (!alive) return;
      setFeeds(f);
      if (f.length) syncStaleFeeds(30).then((changed) => alive && changed && setRev((r) => r + 1));
    }, () => {});
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    let alive = true;
    fetchOutlookEvents(from, to).then((items) => alive && setEvents({ key, items }));
    return () => {
      alive = false;
    };
  }, [from, to, key]);

  const syncNow = useCallback(async () => {
    setSyncing(true);
    setSyncErr("");
    const fs = await fetchFeeds().catch(() => feeds);
    const res = await Promise.allSettled(fs.map((f) => syncFeed(f.id)));
    const bad = res.find((r): r is PromiseRejectedResult => r.status === "rejected");
    if (bad) setSyncErr(String(bad.reason?.message ?? bad.reason));
    setFeeds(await fetchFeeds().catch(() => fs));
    setRev((r) => r + 1);
    setSyncing(false);
  }, [feeds]);

  const toggle = () => {
    localStorage.setItem(OUTLOOK_PREF, show ? "0" : "1");
    setShow(!show);
  };
  const colorOf = useMemo(() => new Map(feeds.map((f) => [f.id, f])), [feeds]);
  return { feeds, events: show && events?.key === key ? events.items : [], show, toggle, syncNow, syncing, syncErr, colorOf };
}

export function TeachingCalendar({ initialView = "week" }: { initialView?: View }) {
  const today = todayVN();
  const [view, setView] = useState<View>(initialView);
  const [anchor, setAnchor] = useState(today);
  const [dir, setDir] = useState<number | null>(null); // −1 lùi, 1 tới, 0 đổi kiểu xem: lịch trượt theo hướng bấm (null: mới mở trang)
  const { still } = useMotionLevel();
  const [from, to] = rangeOf(view, anchor);
  const [err, setErr] = useState("");
  const [rev, setRev] = useState(0); // tăng sau khi AI cập nhật lịch → tải lại
  const key = `${from}|${to}|${rev}`;
  const [data, setData] = useState<{ key: string; items: AgendaItem[] } | null>(() => {
    const items = peek<AgendaItem[]>(`agenda:${key}`);
    return items ? { key, items } : null;
  });

  // Quay lại tuần / tháng đã xem: hiện ngay (lib/swr.ts), tải bản mới ở nền. rev đổi (AI vừa sửa lịch) thì tải lại từ đầu.
  useEffect(
    () =>
      swr(
        `agenda:${key}`,
        () => fetchAgendaAll(from, to),
        (items) => {
          setData({ key, items });
          setErr("");
        },
        (e) => setErr(viError(e)),
      ),
    [from, to, key],
  );

  const outlook = useOutlookLayer(from, to);
  const [openEv, setOpenEv] = useState<OutlookEvent | null>(null);
  const [eventTarget, setEventTarget] = useState<EventTarget>(null);
  const addEventOn = (d: string) => setEventTarget({ date: d });
  const openEdit = useCallback((id: string) => {
    fetchItem(id).then(
      (item) => (item ? setEventTarget({ item }) : setErr("Không tìm thấy sự kiện này (có thể đã bị xoá).")),
      (e) => setErr(viError(e)),
    );
  }, []);

  // Lịch ngoài trùng buổi dạy (lịch trường đồng bộ về, cuộc họp Teams của buổi học) thì ẩn, chỉ giữ thẻ buổi của Sổ lớp.
  const outlookView = useMemo(
    () => dedupeOutlook(outlook.events, data?.key === key ? data.items : []),
    [outlook.events, data, key],
  );

  const byDay = useMemo(() => {
    const m = new Map<string, Entry[]>();
    const add = (d: string, e: Entry) => m.set(d, [...(m.get(d) ?? []), e]);
    if (data?.key === key) {
      for (const it of data.items) {
        const t = it.kind === "session" || it.kind === "cancel" ? (slotStartKey(it) ?? "") : it.all_day ? "00" : vnTime(it.due_at);
        add(it.at_date, { key: chipKey(it), sort: t || "99", it, block: blockOf(it), ...timeOf(it) });
      }
    }
    for (const ev of outlookView.shown) {
      outlookDays(ev).forEach((d, i) => {
        const timed = !ev.all_day && i === 0;
        const start = timed ? toMin(vnTime(ev.starts_at)) : null;
        const sameDay = outlookDays(ev).length === 1;
        const end = start != null && sameDay ? toMin(vnTime(ev.ends_at)) : null;
        add(d, { key: `o${ev.id}`, sort: timed ? vnTime(ev.starts_at) : "00", ev, ...(start != null ? { start, end: end != null && end > start ? end : 24 * 60 } : {}) });
      });
    }
    for (const list of m.values()) list.sort((a, b) => a.sort.localeCompare(b.sort));
    return m;
  }, [data, key, outlookView]);
  const loading = data?.key !== key;

  function shift(dir: number) {
    setDir(dir);
    if (view === "week") setAnchor(addDays(anchor, 7 * dir));
    else {
      const [y, m] = anchor.split("-").map(Number);
      const d = new Date(Date.UTC(y, m - 1 + dir, 1));
      setAnchor(d.toISOString().slice(0, 10));
    }
  }

  const days = Array.from({ length: view === "week" ? 7 : 42 }, (_, i) => addDays(from, i));
  const month = anchor.slice(0, 7);
  const renderEntry = (e: Entry, compact = false) =>
    e.it ? (
      <AgendaChip key={e.key} it={e.it} compact={compact} />
    ) : (
      <OutlookChip key={e.key} ev={e.ev!} color={outlook.colorOf.get(e.ev!.feed_id)?.color} compact={compact} onOpen={setOpenEv} />
    );

  return (
    <EditEventContext.Provider value={openEdit}>
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <h2 className="order-1 text-lg font-semibold tabular-nums md:order-2">
          {view === "week" ? (
            <>
              Tuần {dm(from)} – {dm(to)}<span className="hidden sm:inline">/{to.slice(0, 4)}</span>
            </>
          ) : (
            MONTHS(anchor)
          )}
        </h2>
        <div className="mirror order-2 ml-auto flex rounded-xl p-0.5 md:order-5 md:ml-0" role="tablist" aria-label="Kiểu xem">
          {(["week", "month"] as const).map((v) => (
            <button
              key={v}
              role="tab"
              aria-selected={view === v}
              onClick={() => {
                setDir(0);
                setView(v);
              }}
              className={cx("relative min-h-9 rounded-lg px-3 py-1 text-sm transition-colors", view === v ? "font-medium text-[#fff]" : "text-slate-300 hover:text-white")}
            >
              {view === v && (
                <motion.span layoutId="cal-view-pill" aria-hidden className="absolute inset-0 rounded-lg bg-[var(--accent)] shadow-[var(--shadow-2)]" transition={still ? { duration: 0 } : { duration: DUR.slow, ease: EASE }} />
              )}
              <span className="relative">{v === "week" ? "Tuần" : "Tháng"}</span>
            </button>
          ))}
        </div>
        <div className="order-3 flex items-center gap-1 md:order-1">
          <Button variant="secondary" className="px-2" onClick={() => shift(-1)} aria-label={view === "week" ? "Tuần trước" : "Tháng trước"}>
            <ChevronLeft size={16} />
          </Button>
          <Button
            variant="secondary"
            onClick={() => {
              setDir(anchor > today ? -1 : anchor < today ? 1 : 0);
              setAnchor(today);
            }}
          >
            Hôm nay
          </Button>
          <Button variant="secondary" className="px-2" onClick={() => shift(1)} aria-label={view === "week" ? "Tuần sau" : "Tháng sau"}>
            <ChevronRight size={16} />
          </Button>
        </div>
        {loading && !err && (
          <span className="order-4 inline-flex items-center gap-1.5 text-xs text-slate-400 md:order-3" role="status">
            <span className="h-3 w-3 rounded-full border-2 border-white/15 border-t-[var(--accent)] motion-safe:animate-spin" aria-hidden />
            Đang tải…
          </span>
        )}
        <div className="order-5 flex w-full flex-wrap items-center gap-2 md:order-4 md:ml-auto md:w-auto">
          <Button onClick={() => addEventOn(anchor >= from && anchor <= to ? anchor : from)}>
            <CalendarPlus size={16} aria-hidden /> Thêm sự kiện
          </Button>
          <ScheduleAiButton onDone={() => setRev((r) => r + 1)} />
          <NoticeAiButton label="Soạn thông báo" />
          <Link href="/lich/nghi-bu" className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-white/[0.06] px-3 text-sm font-medium text-slate-100 ring-1 ring-inset ring-white/15 hover:bg-white/10">
            Lịch nghỉ / bù
          </Link>
          <Link href="/day-thay" className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-white/[0.06] px-3 text-sm font-medium text-slate-100 ring-1 ring-inset ring-white/15 hover:bg-white/10">
            Dạy thay
          </Link>
          {outlook.feeds.length > 0 ? (
            <>
              <label className="flex min-h-10 items-center gap-1.5 text-sm text-slate-300">
                <input type="checkbox" checked={outlook.show} onChange={outlook.toggle} className="h-5 w-5 accent-sky-400" /> Lịch ngoài
              </label>
              {outlook.show && outlookView.hidden.length > 0 && (
                <span className="text-xs text-slate-400" title="Sự kiện lịch ngoài trùng giờ với buổi dạy trong Sổ lớp (lịch trường, cuộc họp Teams của buổi học) được ẩn để không hiện 2 lần.">
                  Ẩn {outlookView.hidden.length} lịch trùng buổi dạy
                </span>
              )}
              <Button variant="secondary" onClick={outlook.syncNow} disabled={outlook.syncing} aria-label="Đồng bộ lịch Outlook ngay">
                <RefreshCw size={15} className={cx(outlook.syncing && "motion-safe:animate-spin")} aria-hidden />
                <span className="hidden sm:inline">{outlook.syncing ? "Đang đồng bộ…" : "Đồng bộ ngay"}</span>
              </Button>
            </>
          ) : (
            <Link href="/cai-dat" className="text-sm text-sky-300 hover:underline">+ Thêm lịch Outlook / Google</Link>
          )}
        </div>
      </div>
      <ErrorText>{err}</ErrorText>
      {outlook.syncErr && (
        <ErrorText>
          Đồng bộ Outlook lỗi: {outlook.syncErr} <Link href="/cai-dat" className="underline">Kiểm tra trong Cài đặt</Link>
        </ErrorText>
      )}

      {/* Đổi tuần / tháng: lịch trượt nhẹ theo hướng bấm (24px, 0,22 giây); đổi kiểu xem: mờ dần + phóng nhẹ */}
        <motion.div
          key={`${view}|${from}`}
          initial={still || dir == null ? false : dir ? { x: dir * 24, opacity: 0 } : { scale: 0.985, opacity: 0 }}
          animate={{ x: 0, scale: 1, opacity: 1 }}
          transition={{ duration: 0.22, ease: EASE }}
        >
          {view === "week" && (
            <>
              <div className="lg:hidden">
                <MobileWeek days={days} today={today} byDay={byDay} render={(e) => renderEntry(e)} onAdd={addEventOn} />
              </div>
              <div className="hidden lg:block">
                <WeekGrid days={days} today={today} byDay={byDay} render={renderEntry} onAdd={addEventOn} />
              </div>
              {!loading && byDay.size === 0 && (
                <p className="p-4 text-center text-sm text-slate-400">Không có buổi dạy, hạn chót, công việc hay lịch họp nào trong tuần này.</p>
              )}
            </>
          )}
          {view === "month" && (
          <>
          <div className="md:hidden">
            <MobileMonth days={days} month={month} today={today} byDay={byDay} render={(e) => renderEntry(e)} />
          </div>
          <Card dense className="hidden overflow-hidden md:block">
            <div className="hidden grid-cols-7 border-b border-white/10 text-center text-xs text-slate-300 md:grid">
              {DOW.map((d) => (
                <div key={d} className="py-2">{d}</div>
              ))}
            </div>
            <div className={cx("grid grid-cols-1 md:grid-cols-7", view === "month" && "md:auto-rows-[minmax(6.5rem,1fr)]")}>
              {days.map((d, i) => {
                const items = byDay.get(d) ?? [];
                // Hai buổi dạy / cuộc họp trùng giờ trong ngày: viền cam để thấy ngay ở chế độ Tháng.
                const clash = new Set(
                  [...placeDay(items.filter((e) => e.start != null).map((e) => ({ key: e.key, start: e.start!, end: e.end ?? e.start!, block: e.block })))]
                    .filter(([, p]) => p.mode === "block" && p.clash)
                    .map(([k]) => k),
                );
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
                      view === "month" && items.length === 0 && "hidden md:block",
                      out && "opacity-50",
                      isToday && "bg-violet-500/[0.10]",
                    )}
                  >
                    <div className={cx("mb-1 flex items-center gap-1 text-xs tabular-nums", isToday ? "text-violet-200" : "text-slate-400")}>
                      <span className="md:hidden">{DOW[i % 7]}</span>
                      <span className={cx(isToday && "rounded-full bg-violet-500/40 px-1.5 font-semibold text-white")}>{dm(d)}</span>
                      {isToday && <span className="sr-only">(hôm nay)</span>}
                      <button
                        type="button"
                        onClick={() => addEventOn(d)}
                        aria-label={`Thêm sự kiện ngày ${dm(d)}`}
                        title="Thêm sự kiện ngày này"
                        className="ml-auto grid h-6 w-6 place-items-center rounded-md text-slate-400 hover:bg-white/10 hover:text-violet-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-300/60"
                      >
                        <Plus size={13} aria-hidden />
                      </button>
                    </div>
                    <div className="space-y-1">
                      {(view === "month" ? items.slice(0, 3) : items).map((e) => (
                        <div key={e.key} className={cx(clash.has(e.key) && "rounded-lg ring-2 ring-amber-400/70")} title={clash.has(e.key) ? "Trùng giờ với một lịch khác cùng ngày" : undefined}>
                          {e.it ? (
                            <AgendaChip it={e.it} compact={view === "month"} />
                          ) : (
                            <OutlookChip ev={e.ev!} color={outlook.colorOf.get(e.ev!.feed_id)?.color} compact={view === "month"} onOpen={setOpenEv} />
                          )}
                        </div>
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
              <p className="p-4 text-center text-sm text-slate-400">Không có buổi dạy, hạn chót, công việc hay lịch họp nào trong tháng này.</p>
            )}
          </Card>
          </>
          )}
        </motion.div>
      <div className="flex flex-wrap items-center gap-2 text-xs" aria-label="Chú thích màu">
        <span className="text-slate-400">Chú thích:</span>
        <HoloBadge tone="cyan">Buổi dạy</HoloBadge>
        <HoloBadge tone="amber">Hạn chót bài tập</HoloBadge>
        <span className="inline-flex items-center gap-1 rounded-full bg-violet-400/10 px-2 py-0.5 text-xs font-medium text-violet-200 ring-1 ring-inset ring-violet-300/30">Sự kiện của tôi</span>
        <span className="inline-flex items-center gap-1 rounded-full bg-fuchsia-400/10 px-2 py-0.5 text-xs font-medium text-fuchsia-200 ring-1 ring-inset ring-fuchsia-300/30">Hạn công việc bộ môn</span>
        <span className="inline-flex items-center gap-1 rounded-full bg-rose-400/10 px-2 py-0.5 text-xs font-medium text-rose-200 ring-1 ring-inset ring-rose-300/30">Hạn nộp điểm</span>
        {outlook.feeds.length > 0 && (
          <span className="inline-flex items-center gap-1 rounded-full border border-dashed border-sky-300/40 bg-sky-400/10 px-2 py-0.5 text-xs font-medium text-sky-200">Lịch Outlook / Google (viền nét đứt)</span>
        )}
      </div>
      <OutlookDialog ev={openEv} feedName={openEv ? outlook.colorOf.get(openEv.feed_id)?.name : undefined} onClose={() => setOpenEv(null)} />
      <EventDialog
        target={eventTarget}
        onClose={() => setEventTarget(null)}
        onSaved={() => {
          setEventTarget(null);
          setRev((r) => r + 1);
        }}
      />
    </div>
    </EditEventContext.Provider>
  );
}

const DOW_SHORT = ["T2", "T3", "T4", "T5", "T6", "T7", "CN"];
const dotTone = (e: Entry) =>
  e.ev ? "bg-sky-300" : e.it?.kind === "mine" ? (e.it.mine_kind === "event" ? "bg-violet-300" : "bg-emerald-300") : e.it?.kind === "session" ? "bg-cyan-300" : e.it?.kind === "task" ? "bg-fuchsia-300" : e.it?.kind === "grade" ? "bg-rose-300" : "bg-amber-300";

/** Điện thoại · tuần: mỗi ngày một dòng (thứ + ngày bên trái, lịch bên phải); ngày trống gọn một dòng. */
function MobileWeek({ days, today, byDay, render, onAdd }: { days: string[]; today: string; byDay: Map<string, Entry[]>; render: (e: Entry) => React.ReactNode; onAdd: (d: string) => void }) {
  return (
    <Card dense className="divide-y divide-white/[0.07] overflow-hidden">
      {days.map((d, i) => {
        const items = byDay.get(d) ?? [];
        const isToday = d === today;
        return (
          <div key={d} className={cx("flex gap-3 px-3", items.length ? "py-2.5" : "py-1.5", isToday && "bg-violet-500/[0.12]")}>
            <div className={cx("w-11 shrink-0 text-center tabular-nums", isToday ? "text-violet-100" : d < today ? "text-slate-500" : "text-slate-300")}>
              <div className="text-[11px] leading-4">{DOW_SHORT[i]}</div>
              <div className={cx("mx-auto grid h-7 w-7 place-items-center rounded-full text-sm font-semibold", isToday && "bg-violet-500/60 text-white")}>{Number(d.slice(8, 10))}</div>
              {isToday && <span className="sr-only">hôm nay</span>}
            </div>
            <div className="min-w-0 flex-1 space-y-1.5 self-center">
              {items.length ? items.map((e, k) => {
                const b = e.start == null ? null : bandOf(e.start);
                const prev = k > 0 && items[k - 1].start != null ? bandOf(items[k - 1].start) : null;
                const head = b && (k === 0 || b.key !== prev?.key);
                return (
                  <div key={e.key}>
                    {head && <div className="mb-0.5 text-[11px] font-semibold uppercase tracking-wide text-slate-400">{b.label}</div>}
                    {render(e)}
                  </div>
                );
              }) : <p className="text-xs text-slate-500">Không có lịch</p>}
            </div>
            <button
              type="button"
              onClick={() => onAdd(d)}
              aria-label={`Thêm sự kiện ${DOW_SHORT[i]} ${dm(d)}`}
              className="grid h-9 w-9 shrink-0 place-items-center self-center rounded-lg text-slate-400 hover:bg-white/10 hover:text-violet-100"
            >
              <Plus size={16} aria-hidden />
            </button>
          </div>
        );
      })}
    </Card>
  );
}

/** Điện thoại · tháng: lịch tháng thu nhỏ (chấm màu theo loại), bấm một ngày để xem chi tiết bên dưới. */
function MobileMonth({ days, month, today, byDay, render }: { days: string[]; month: string; today: string; byDay: Map<string, Entry[]>; render: (e: Entry) => React.ReactNode }) {
  const [picked, setPicked] = useState<string | null>(null);
  const sel = picked && picked.startsWith(month) ? picked : today.startsWith(month) ? today : `${month}-01`;
  const weeks = days.slice(35).some((d) => d.startsWith(month)) ? 6 : 5;
  const items = byDay.get(sel) ?? [];
  const di = (new Date(sel + "T00:00:00Z").getUTCDay() + 6) % 7;
  return (
    <div className="space-y-3">
      <Card dense className="p-2">
        <div className="grid grid-cols-7 pb-1 text-center text-[11px] text-slate-400">
          {DOW_SHORT.map((d) => <div key={d}>{d}</div>)}
        </div>
        <div className="grid grid-cols-7 gap-y-0.5">
          {days.slice(0, weeks * 7).map((d) => {
            const list = byDay.get(d) ?? [];
            const out = !d.startsWith(month);
            const isSel = d === sel;
            const isToday = d === today;
            return (
              <button
                key={d}
                onClick={() => setPicked(d)}
                aria-pressed={isSel}
                aria-label={`${dm(d)}${list.length ? `, ${list.length} mục` : ""}${isToday ? ", hôm nay" : ""}`}
                className={cx("flex h-12 flex-col items-center justify-start gap-1 rounded-xl pt-1.5 tabular-nums", isSel ? "bg-violet-500/35 ring-1 ring-inset ring-violet-300/40" : "active:bg-white/10", out && "opacity-40")}
              >
                <span className={cx("grid h-6 w-6 place-items-center rounded-full text-sm", isToday ? "bg-cyan-400/80 font-semibold text-slate-950" : isSel ? "font-semibold text-white" : "text-slate-200")}>
                  {Number(d.slice(8, 10))}
                </span>
                <span className="flex h-1.5 gap-0.5" aria-hidden>
                  {list.slice(0, 3).map((e) => <span key={e.key} className={cx("h-1.5 w-1.5 rounded-full", dotTone(e))} />)}
                </span>
              </button>
            );
          })}
        </div>
      </Card>
      <Card dense className="space-y-2 p-3">
        <h3 className="text-sm font-semibold text-slate-100">
          {DOW[di]}, {dm(sel)}{sel === today && <span className="ml-1.5 font-normal text-violet-200">· Hôm nay</span>}
        </h3>
        {items.length ? <div className="space-y-1.5">{items.map(render)}</div> : <p className="text-sm text-slate-400">Không có buổi dạy, hạn chót hay lịch họp.</p>}
      </Card>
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
  const sessions = items?.filter((x) => (x.kind === "session" || x.kind === "cancel") && x.at_date <= week) ?? [];
  const deadlines = items?.filter((x) => x.kind === "deadline" || x.kind === "grade" || ((x.kind === "task" || x.kind === "mine") && x.status !== "done")) ?? [];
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
            <li key={chipKey(it)} className="flex items-start gap-2 text-sm">
              <span className={cx("w-20 shrink-0 text-xs tabular-nums", it.at_date === today ? "font-semibold text-violet-200" : "text-slate-400")}>{label(it.at_date)}</span>
              <div className="min-w-0 flex-1">{it.kind === "cancel" ? <CancelChip it={it} /> : <SessionChip it={it} />}</div>
            </li>
          ))}
        </ul>
      </div>
      <div>
        <div className="mb-2 flex items-center justify-between">
          <h2 className="font-semibold">Hạn chót & lịch họp sắp tới</h2>
          <Link href="/viec" className="text-xs text-cyan-300 hover:underline">Việc của tôi →</Link>
        </div>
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
