"use client";
// Trang Tổng quan (/tong-quan, thầy Kiên yêu cầu 24/12/2026): khung chào có chuyển động theo phong cách mẫu MotionSites
// (chữ gõ dần, nền vệt màu, nút tắt), 4 thẻ số liệu đếm lên, lịch dạy hôm nay dạng dòng thời gian, việc cần xử lý,
// lịch 7 ngày tới. Dữ liệu thật: lecturer_agenda + my_task_deadlines + hạn nộp điểm + Việc của tôi (fetchAgendaAll) và my_today.
// Chuyển động nhẹ, chỉ opacity / transform; máy bật "Giảm chuyển động" hoặc mức hiệu ứng Nhẹ / Tắt thì đứng yên.
import { animate, motion, useMotionValue, useTransform } from "framer-motion";
import {
  ArrowRight,
  BookOpen,
  Building2,
  CalendarClock,
  CalendarDays,
  ClipboardList,
  Hourglass,
  ListTodo,
  MapPin,
  Presentation,
  Tags,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { fetchAgendaAll, sessionHref, type AgendaItem } from "@/lib/agenda";
import { fetchPending } from "@/lib/evidence";
import { addDays, cmpSlotStart, shortDate, slotStartKey, todayVN } from "@/lib/schedule";
import { sb } from "@/lib/supabase/client";
import { useAuth } from "./auth";
import { UpcomingPanel } from "./calendar";
import { MotionBackdrop, useMotionLevel, useTypewriter } from "./motion-landing";
import { TODAY_KIND, type TodayRow } from "./today-panel";
import { TodayTodos } from "./today-todos";
import { Card, cx, Skeleton } from "./ui";

const THU = ["Chủ nhật", "Thứ Hai", "Thứ Ba", "Thứ Tư", "Thứ Năm", "Thứ Sáu", "Thứ Bảy"];

/** Giờ hiện tại theo giờ Việt Nam, phút tính từ 0:00. */
function nowMinutesVN(now = new Date()) {
  const vn = new Date(now.getTime() + 7 * 3600_000);
  return vn.getUTCHours() * 60 + vn.getUTCMinutes();
}

const toMin = (hhmm: string | null) => {
  if (!hhmm) return null;
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
};

/** Giờ bắt đầu / kết thúc của một buổi (phút). Không có giờ kết thúc: suy từ tiết cuối, không có nữa thì +3 giờ. */
function sessionSpan(s: AgendaItem): [number, number] | null {
  const start = toMin(slotStartKey(s));
  if (start == null) return null;
  const endKey = s.end_time ? s.end_time.slice(0, 5) : s.period_to ? slotStartKey({ period_from: s.period_to }) : null;
  const end = endKey ? toMin(endKey)! + (s.end_time ? 0 : 45) : start + 180;
  return [start, Math.max(end, start + 30)];
}

function greetingWord(min: number) {
  if (min < 11 * 60) return "Chào buổi sáng";
  if (min < 13 * 60) return "Chào buổi trưa";
  if (min < 18 * 60) return "Chào buổi chiều";
  return "Chào buổi tối";
}

function dayLine(iso: string) {
  const [y, m, d] = iso.split("-").map(Number);
  const wd = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return `${THU[wd]}, ${String(d).padStart(2, "0")}/${String(m).padStart(2, "0")}/${y}`;
}

const timeOf = (s: AgendaItem) =>
  s.start_time ? `${s.start_time.slice(0, 5)}${s.end_time ? `–${s.end_time.slice(0, 5)}` : ""}` : s.period_from ? `Tiết ${s.period_from}${s.period_to && s.period_to !== s.period_from ? `–${s.period_to}` : ""}` : "";

type Data = { agenda: AgendaItem[]; today: TodayRow[]; tags: number; failed: boolean };

export function Overview() {
  const today = todayVN();
  const [data, setData] = useState<Data | null>(null);
  const [now, setNow] = useState(() => nowMinutesVN());

  useEffect(() => {
    let alive = true;
    let failed = false;
    Promise.all([
      fetchAgendaAll(today, addDays(today, 13)).catch(() => {
        failed = true;
        return [] as AgendaItem[];
      }),
      sb()
        .rpc("my_today")
        .then(({ data: d, error }) => {
          if (error) failed = true;
          return error ? [] : ((d ?? []) as TodayRow[]);
        }),
      fetchPending().then((p) => p?.length ?? 0, () => 0),
    ]).then(([agenda, rows, tags]) => alive && setData({ agenda, today: rows, tags, failed }));
    // Cập nhật trạng thái "Đang dạy / Sắp tới" mỗi phút
    const t = setInterval(() => setNow(nowMinutesVN()), 60_000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, [today]);

  const week = addDays(today, 6);
  const agenda = data?.agenda ?? [];
  const sessions = agenda.filter((x) => x.kind === "session");
  const todaySessions = sessions.filter((x) => x.at_date === today).sort(cmpSlotStart);
  const weekSessions = sessions.filter((x) => x.at_date <= week);
  const nextSession = sessions
    .filter((x) => x.at_date > today || (x.at_date === today && (sessionSpan(x)?.[0] ?? 0) > now))
    .sort((a, b) => a.at_date.localeCompare(b.at_date) || cmpSlotStart(a, b))[0];
  const deadlines = agenda.filter((x) => x.kind === "deadline" || x.kind === "grade" || ((x.kind === "task" || x.kind === "mine") && x.status !== "done" && x.mine_kind !== "event"));
  const backlog = (data?.today ?? []).reduce((n, r) => n + (TODAY_KIND[r.kind] ? r.n : 0), 0);
  const unmarked = (data?.today ?? []).filter((r) => r.kind === "unmarked").reduce((n, r) => n + r.n, 0);
  const ungraded = (data?.today ?? []).filter((r) => r.kind === "ungraded").reduce((n, r) => n + r.n, 0);

  return (
    <div className="space-y-5">
      <WelcomeHero
        today={today}
        now={now}
        loading={!data}
        todayCount={todaySessions.length}
        next={nextSession}
        backlog={backlog}
      />

      <section aria-label="Số liệu" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard i={0} icon={Presentation} label="Buổi dạy hôm nay" value={data ? todaySessions.length : null} href="/len-lop" hint={todaySessions.length ? "Mở trang Lên lớp" : "Hôm nay không có buổi dạy"} tone="teal" />
        <StatCard i={1} icon={CalendarDays} label="Buổi dạy 7 ngày tới" value={data ? weekSessions.length : null} href="/lich" hint="Xem thời khoá biểu" tone="sky" />
        <StatCard
          i={2}
          icon={ClipboardList}
          label="Việc tồn ở các lớp"
          value={data ? backlog : null}
          href="#can-xu-ly"
          hint={backlog ? [unmarked && `${unmarked} buổi chưa điểm danh`, ungraded && `${ungraded} bài chưa chấm`].filter(Boolean).join(", ") || "Đơn chờ duyệt, khiếu nại điểm" : "Không còn việc tồn"}
          tone="amber"
        />
        <StatCard i={3} icon={Hourglass} label="Hạn chót 14 ngày tới" value={data ? deadlines.length : null} href="/viec" hint="Hạn nộp bài, nộp điểm, việc bộ môn" tone="rose" />
      </section>

      {data?.failed && <p className="text-sm text-rose-300" role="alert">Chưa tải được đủ dữ liệu. Kiểm tra mạng rồi mở lại trang.</p>}

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1fr)_380px]">
        <div className="min-w-0 space-y-5">
          <TodayTimeline items={data ? todaySessions : null} now={now} next={nextSession} today={today} />
          <NeedsAttention data={data} />
        </div>
        <div className="min-w-0">
          <UpcomingPanel />
        </div>
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------- Khung chào */

const QUICK: { href: string; label: string; icon: LucideIcon }[] = [
  { href: "/len-lop", label: "Lên lớp", icon: Presentation },
  { href: "/lich", label: "Thời khoá biểu", icon: CalendarDays },
  { href: "/viec", label: "Việc của tôi", icon: ListTodo },
  { href: "/", label: "Các lớp học", icon: BookOpen },
  { href: "/bo-mon", label: "Bộ môn", icon: Building2 },
];

function WelcomeHero({ today, now, loading, todayCount, next, backlog }: { today: string; now: number; loading: boolean; todayCount: number; next?: AgendaItem; backlog: number }) {
  const { reduce, still } = useMotionLevel();
  const name = useAuth().profile?.full_name?.trim().split(/\s+/).pop() ?? "";
  const headline = `${greetingWord(now)}${name ? `, ${name}` : ""}.`;
  // Gõ dần lần đầu mở trong phiên; quay lại trang thì hiện ngay
  const [seen, setSeen] = useState<boolean | null>(null);
  useEffect(() => {
    const t = setTimeout(() => {
      let v = false;
      try {
        v = sessionStorage.getItem("solop.overview.greeted") === "1";
        sessionStorage.setItem("solop.overview.greeted", "1");
      } catch {
        /* chế độ riêng tư */
      }
      setSeen(v);
    }, 0);
    return () => clearTimeout(t);
  }, []);
  const instant = reduce || seen === true;
  const { displayed, done } = useTypewriter(headline, 42, 300, instant || seen === null);
  const fade = (delay: number) => (instant ? {} : { initial: { opacity: 0, y: 14 }, animate: { opacity: 1, y: 0 }, transition: { duration: 0.55, delay } });

  let summary = "";
  if (!loading) {
    const parts: string[] = [];
    parts.push(todayCount ? `Hôm nay thầy cô có ${todayCount} buổi dạy.` : "Hôm nay thầy cô không có buổi dạy.");
    if (next) parts.push(`Buổi tiếp theo: ${next.course_name || next.section_code}, ${next.at_date === today ? "hôm nay" : shortDate(next.at_date)}${timeOf(next) ? ` lúc ${timeOf(next)}` : ""}${next.room ? `, ${next.room}` : ""}.`);
    parts.push(backlog ? `Các lớp còn ${backlog} việc chờ xử lý.` : "Các lớp không còn việc tồn.");
    summary = parts.join(" ");
  }

  return (
    <section className="relative isolate overflow-hidden rounded-3xl border border-[#e4e4e0] bg-[#fbfbf9] px-5 py-7 sm:px-8 sm:py-10" aria-label="Lời chào">
      <MotionBackdrop still={still} contained />
      <div className="relative z-10 max-w-3xl">
        <motion.p {...fade(0)} className="mb-3 text-xs font-semibold tracking-[0.14em] text-[#0f766e] uppercase">
          Tổng quan · {dayLine(today)}
        </motion.p>
        <h1 className="min-h-[1.15em] text-[34px] leading-[1.1] font-normal tracking-tight text-[#16181d] select-none sm:text-5xl lg:text-[56px]" aria-label={headline}>
          <span aria-hidden>
            {seen === null ? "" : displayed}
            {seen !== null && !done && <span className="animate-blink ml-[2px] inline-block h-[1em] w-[2px] bg-[#16181d] align-middle" />}
          </span>
        </h1>
        <div className="mt-4 min-h-[3.5rem] max-w-2xl text-base leading-relaxed text-[#5b6168] sm:text-lg">
          {loading ? (
            <div className="space-y-2" aria-busy="true">
              <Skeleton className="h-4 w-11/12" />
              <Skeleton className="h-4 w-2/3" />
            </div>
          ) : (
            <motion.p {...fade(0.15)}>{summary}</motion.p>
          )}
        </div>
        <motion.nav {...fade(0.25)} aria-label="Đi nhanh" className="mt-6 flex flex-wrap gap-2.5">
          {QUICK.map(({ href, label, icon: Icon }, i) => (
            <Link
              key={href}
              href={href}
              className={cx(
                "group inline-flex min-h-11 items-center gap-2 rounded-full px-4 py-2 text-sm font-medium transition-[background-color,transform] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0f766e]/50 active:scale-[0.97]",
                i === 0 ? "bg-[#134e4a] text-[#fff] shadow-md shadow-[#134e4a]/10 hover:bg-[#0f3f3c]" : "border border-[#e4e4e0] bg-[#fff] text-[#134e4a] hover:bg-[#f1f3f1]",
              )}
            >
              <Icon size={16} aria-hidden />
              {label}
              {i === 0 && <ArrowRight size={15} className="transition-transform group-hover:translate-x-0.5" aria-hidden />}
            </Link>
          ))}
        </motion.nav>
      </div>
    </section>
  );
}

/* ---------------------------------------------------------------- Thẻ số liệu */

const TONE = {
  teal: { chip: "bg-[#0f766e]/10 text-[#0f766e]", bar: "bg-[#0f766e]" },
  sky: { chip: "bg-[#0369a1]/10 text-[#0369a1]", bar: "bg-[#0369a1]" },
  amber: { chip: "bg-[#b45309]/10 text-[#b45309]", bar: "bg-[#b45309]" },
  rose: { chip: "bg-[#be123c]/10 text-[#be123c]", bar: "bg-[#be123c]" },
} as const;

function StatCard({ i, icon: Icon, label, value, href, hint, tone }: { i: number; icon: LucideIcon; label: string; value: number | null; href: string; hint: string; tone: keyof typeof TONE }) {
  const { reduce } = useMotionLevel();
  const t = TONE[tone];
  return (
    <motion.div
      initial={reduce ? false : { opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.45, delay: 0.15 + i * 0.07, ease: [0.22, 1, 0.36, 1] }}
    >
      <Link
        href={href}
        className="group relative flex h-full flex-col overflow-hidden rounded-2xl border border-[#e4e4e0] bg-[#fff] p-4 transition-[border-color,box-shadow,transform] hover:-translate-y-0.5 hover:border-[#0f766e]/40 hover:shadow-[0_12px_30px_rgba(15,23,42,0.07)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0f766e]/50 motion-reduce:hover:translate-y-0"
      >
        <span className={cx("absolute inset-x-0 top-0 h-[3px] origin-left scale-x-0 transition-transform duration-500 group-hover:scale-x-100", t.bar)} aria-hidden />
        <span className="flex items-center justify-between gap-2">
          <span className="text-sm font-medium text-[#5b6168]">{label}</span>
          <span className={cx("grid h-8 w-8 shrink-0 place-items-center rounded-xl", t.chip)}>
            <Icon size={16} aria-hidden />
          </span>
        </span>
        <span className="mt-2 text-4xl font-semibold tracking-tight text-[#16181d] tabular-nums">
          {value == null ? <Skeleton className="h-9 w-12" /> : <CountUp value={value} instant={reduce} />}
        </span>
        <span className="mt-1 line-clamp-2 text-xs text-[#6b7280]">{hint}</span>
      </Link>
    </motion.div>
  );
}

function CountUp({ value, instant }: { value: number; instant: boolean }) {
  const mv = useMotionValue(instant ? value : 0);
  const shown = useTransform(mv, (v) => Math.round(v));
  useEffect(() => {
    if (instant || value === 0) {
      mv.set(value);
      return;
    }
    const c = animate(mv, value, { duration: Math.min(1.1, 0.4 + value * 0.06), ease: [0.22, 1, 0.36, 1] });
    return () => c.stop();
  }, [mv, value, instant]);
  return <motion.span>{shown}</motion.span>;
}

/* ---------------------------------------------------------------- Dòng thời gian hôm nay */

function TodayTimeline({ items, now, next, today }: { items: AgendaItem[] | null; now: number; next?: AgendaItem; today: string }) {
  const { reduce } = useMotionLevel();
  return (
    <Card className="p-4 sm:p-5" aria-labelledby="tl-h">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 id="tl-h" className="flex items-center gap-2 font-semibold">
          <CalendarClock size={17} className="text-[#0f766e]" aria-hidden /> Lịch dạy hôm nay
        </h2>
        <Link href="/len-lop" className="inline-flex min-h-9 items-center rounded-lg px-2 text-xs font-medium text-cyan-300 hover:bg-white/[0.06]">
          Lên lớp →
        </Link>
      </div>
      {items === null ? (
        <div className="space-y-2.5">
          <Skeleton className="h-14 w-full rounded-xl" />
          <Skeleton className="h-14 w-full rounded-xl" />
        </div>
      ) : items.length === 0 ? (
        <p className="text-sm text-slate-400">
          Hôm nay không có buổi dạy.
          {next ? ` Buổi gần nhất: ${shortDate(next.at_date)}${timeOf(next) ? ` lúc ${timeOf(next)}` : ""}, lớp ${next.section_code}.` : ""}
        </p>
      ) : (
        <ol className="relative space-y-3 pl-6 before:absolute before:top-2 before:bottom-2 before:left-[7px] before:w-px before:bg-[#e4e4e0]">
          {items.map((s, i) => {
            const span = sessionSpan(s);
            const state = !span || s.at_date !== today ? "later" : now >= span[1] ? "done" : now >= span[0] ? "live" : "later";
            return (
              <motion.li
                key={`${s.class_id}-${s.session_no}-${i}`}
                className="relative"
                initial={reduce ? false : { opacity: 0, x: -10 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ duration: 0.4, delay: 0.25 + i * 0.08 }}
              >
                <span
                  aria-hidden
                  className={cx(
                    "absolute top-4 -left-6 grid h-[15px] w-[15px] place-items-center rounded-full border-2 bg-[#fff]",
                    state === "live" ? "border-[#0f766e]" : state === "done" ? "border-[#b9bcc2]" : "border-[#0f766e]/50",
                  )}
                >
                  {state === "live" && <span className="h-[7px] w-[7px] animate-pulse rounded-full bg-[#0f766e] motion-reduce:animate-none" />}
                </span>
                <Link
                  href={sessionHref(s, "diem-danh")}
                  className={cx(
                    "flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm ring-1 ring-inset transition-colors",
                    state === "live" ? "bg-[#0f766e]/[0.07] ring-[#0f766e]/30 hover:bg-[#0f766e]/[0.11]" : "ring-white/10 hover:bg-white/[0.05]",
                    state === "done" && "opacity-70",
                  )}
                >
                  <span className="w-[5.5rem] shrink-0 text-[#0f766e] tabular-nums sm:w-24">{timeOf(s)}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[15px] font-semibold text-slate-50">{s.course_name || s.section_code}</span>
                    <span className="block truncate text-xs text-slate-300">
                      <span className="font-mono">{s.section_code}</span>
                      {s.session_no ? ` · buổi ${s.session_no}` : ""}
                      {s.sub ? (s.sub.role === "in" ? ` · dạy thay cho ${s.sub.name}` : ` · nhờ ${s.sub.name} dạy thay`) : ""}
                    </span>
                    {s.room && (
                      <span className="mt-0.5 flex items-center gap-1 text-xs text-slate-300">
                        <MapPin size={12} aria-hidden />
                        {s.room}
                      </span>
                    )}
                  </span>
                  <span
                    className={cx(
                      "shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium",
                      state === "live" ? "bg-[#0f766e] text-[#fff]" : state === "done" ? "bg-white/[0.06] text-slate-400" : "bg-[#0f766e]/10 text-[#0f766e]",
                    )}
                  >
                    {state === "live" ? "Đang dạy" : state === "done" ? "Đã xong" : "Sắp tới"}
                  </span>
                </Link>
              </motion.li>
            );
          })}
        </ol>
      )}
    </Card>
  );
}

/* ---------------------------------------------------------------- Cần xử lý */

function NeedsAttention({ data }: { data: Data | null }) {
  const grades = (data?.agenda ?? []).filter((x) => x.kind === "grade" && x.at_date === todayVN());
  const rows = data?.today ?? [];
  const empty = data && !rows.length && !grades.length && !data.tags;
  return (
    <Card id="can-xu-ly" className="scroll-mt-24 space-y-2.5 p-4 sm:p-5" aria-labelledby="cx-h">
      <h2 id="cx-h" className="flex items-center gap-2 font-semibold">
        <ClipboardList size={17} className="text-[#b45309]" aria-hidden /> Cần xử lý
      </h2>
      {!data ? (
        <Skeleton className="h-10 w-full rounded-xl" />
      ) : (
        <>
          {empty && <p className="text-sm text-slate-400">Các lớp không còn việc tồn.</p>}
          {(rows.length > 0 || grades.length > 0 || data.tags > 0) && (
            <ul className="space-y-1">
              {grades.map((g) => (
                <li key={`g-${g.class_id}`}>
                  <Link href={`/lop/${g.class_id}?tab=cai-dat`} className="flex items-center gap-2 rounded-lg px-2 py-2 text-sm text-rose-200 hover:bg-white/[0.06]">
                    <Hourglass size={15} aria-hidden /> <span>Hôm nay là hạn nộp điểm cuối kỳ lớp <b className="font-mono">{g.section_code}</b></span>
                  </Link>
                </li>
              ))}
              {rows.map((r) => {
                const k = TODAY_KIND[r.kind];
                if (!k) return null;
                return (
                  <li key={`${r.kind}-${r.class_id}`}>
                    <Link href={`/lop/${r.class_id}?tab=${k.tab}`} className="flex items-center gap-2 rounded-lg px-2 py-2 text-sm hover:bg-white/[0.06]">
                      <k.icon size={15} className={k.tone} aria-hidden />
                      <span className="min-w-0 flex-1 truncate">
                        <b className="font-mono">{r.section_code}</b>: {k.text(r.n)}
                      </span>
                    </Link>
                  </li>
                );
              })}
              {data.tags > 0 && (
                <li>
                  <Link href="/viec/minh-chung" className="flex items-center gap-2 rounded-lg px-2 py-2 text-sm hover:bg-white/[0.06]">
                    <Tags size={15} className="text-amber-200" aria-hidden />
                    <span className="min-w-0 flex-1 truncate">{data.tags} minh chứng đồng nghiệp gắn thẻ, chờ xác nhận</span>
                  </Link>
                </li>
              )}
            </ul>
          )}
          <TodayTodos />
        </>
      )}
    </Card>
  );
}
