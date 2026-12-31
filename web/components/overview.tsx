"use client";
// Trang Tổng quan (/tong-quan, thầy Kiên yêu cầu 24/12/2026; 26/12 xếp lại thành một bảng bento vừa màn hình đầu): ô Hôm nay có ảnh, lời chào, buổi dạy tiếp theo,
// khung chào có chuyển động theo phong cách mẫu MotionSites
// (chữ gõ dần, nền vệt màu, nút tắt), 4 thẻ số liệu đếm lên, lịch dạy hôm nay dạng dòng thời gian, việc cần xử lý,
// lịch 7 ngày tới. Dữ liệu thật: lecturer_agenda + my_task_deadlines + hạn nộp điểm + Việc của tôi (fetchAgendaAll) và my_today.
// Chuyển động nhẹ, chỉ opacity / transform; máy bật "Giảm chuyển động" hoặc mức hiệu ứng Nhẹ / Tắt thì đứng yên.
import { m as motion } from "framer-motion";
import {
  ArrowRight,
  CalendarClock,
  CalendarDays,
  ClipboardList,
  Hourglass,
  MapPin,
  Presentation,
  QrCode,
  Tags,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useState, useSyncExternalStore } from "react";
import { peek, swr } from "@/lib/swr";
import { fetchAgendaAll, sessionHref, type AgendaItem } from "@/lib/agenda";
import { fetchPending } from "@/lib/evidence";
import { addDays, cmpSlotStart, shortDate, slotStartKey, todayVN } from "@/lib/schedule";
import { sb } from "@/lib/supabase/client";
import { UpcomingPanel } from "./upcoming-panel";
import { TODAY_KIND, type TodayRow } from "./today-panel";
import { TodayTodos } from "./today-todos";
import { WelcomeTile } from "./welcome-hero";
import { cx, Skeleton } from "./ui";
import { CountUp, DUR, EASE, useMotionLevel } from "./ui/motion";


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

/** Tông nền khung chào theo buổi: sáng (ngọc + nắng), trưa (trời xanh), chiều (hoàng hôn), tối (tím đêm). */
const timeOf = (s: AgendaItem) =>
  s.start_time ? `${s.start_time.slice(0, 5)}${s.end_time ? `–${s.end_time.slice(0, 5)}` : ""}` : s.period_from ? `Tiết ${s.period_from}${s.period_to && s.period_to !== s.period_from ? `–${s.period_to}` : ""}` : "";

type Data = { agenda: AgendaItem[]; today: TodayRow[]; tags: number; failed: boolean };

export function Overview() {
  const today = todayVN();
  const cacheKey = `overview:${today}`;
  const [data, setData] = useState<Data | null>(() => peek<Data>(cacheKey) ?? null);
  const [now, setNow] = useState(() => nowMinutesVN());
  const { reduce } = useMotionLevel();
  const wide = useWide();

  useEffect(() => {
    // Quay lại Tổng quan: hiện ngay số đã xem (lib/swr.ts), tải bản mới ở nền
    const stop = swr(
      cacheKey,
      async (): Promise<Data> => {
        let failed = false;
        const [agenda, rows, tags] = await Promise.all([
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
        ]);
        return { agenda, today: rows, tags, failed };
      },
      setData,
    );
    // Cập nhật trạng thái "Đang dạy / Sắp tới" và đồng hồ đếm ngược mỗi phút
    const t = setInterval(() => setNow(nowMinutesVN()), 60_000);
    return () => {
      stop();
      clearInterval(t);
    };
  }, [today, cacheKey]);

  const agenda = data?.agenda ?? [];
  const sessions = agenda.filter((x) => x.kind === "session");
  const todaySessions = sessions.filter((x) => x.at_date === today).sort(cmpSlotStart);
  const nextSession = sessions
    .filter((x) => {
      if (x.at_date > today) return true;
      if (x.at_date !== today) return false;
      const sp = sessionSpan(x);
      return !sp || sp[0] > now; // buổi hôm nay chưa xếp giờ vẫn là buổi tiếp theo (31/12/2026)
    })
    .sort((a, b) => a.at_date.localeCompare(b.at_date) || cmpSlotStart(a, b))[0];
  const deadlines = agenda.filter((x) => x.kind === "deadline" || x.kind === "grade" || ((x.kind === "task" || x.kind === "mine") && x.status !== "done" && x.mine_kind !== "event"));
  const week = Array.from({ length: 7 }, (_, i) => addDays(today, i));
  const perDay = week.map((d) => sessions.filter((x) => x.at_date === d).length);
  const fortnight = Array.from({ length: 14 }, (_, i) => addDays(today, i));
  const dlPerDay = fortnight.map((d) => deadlines.filter((x) => x.at_date === d).length);
  const rows = data?.today ?? [];
  const parts = (["unmarked", "ungraded", "request", "dispute"] as const).map((k) => ({ k, n: rows.filter((r) => r.kind === k).reduce((n, r) => n + r.n, 0) }));
  const backlog = parts.reduce((n, x) => n + x.n, 0);

  const live = data ? todaySessions.find((s) => {
    const sp = sessionSpan(s);
    return sp && now >= sp[0] && now < sp[1];
  }) : undefined;

  // Điện thoại (26/12/2026, thầy Kiên xem trên iPhone: "tối ưu hơn"): ô Hôm nay gọn ~nửa màn hình, một hàng số nhỏ,
  // một danh sách hôm nay (lịch dạy + việc cần xử lý); bỏ cột 7 ngày. Lịch 7 ngày tới vẫn ở dưới.
  if (!wide)
    return (
      <div className="space-y-3">
        <motion.div initial={reduce ? false : { opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: DUR.slow, ease: EASE }}>
          <WelcomeTile today={today} now={now} compact>
            <NextUp data={!!data} live={live} next={nextSession} today={today} now={now} />
          </WelcomeTile>
        </motion.div>
        <nav aria-label="Số liệu nhanh" className="grid grid-cols-3 gap-2">
          <StatChip href="#viec-hom-nay" label="Việc tồn" value={data ? backlog : null} tone="text-amber-300" />
          <StatChip href="/viec" label="Hạn chót 14 ngày" value={data ? deadlines.length : null} tone="text-rose-300" />
          <StatChip href="/lich" label="Buổi 7 ngày tới" value={data ? perDay.reduce((a, b) => a + b, 0) : null} tone="text-sky-300" />
        </nav>
        <section id="viec-hom-nay" aria-labelledby="hn-h" className="scroll-mt-20 space-y-3 rounded-3xl border border-[var(--line)] bg-[var(--surface)] p-4">
          <div className="flex items-center justify-between gap-2">
            <h2 id="hn-h" className="text-[15px] font-semibold text-[var(--ink)]">Hôm nay</h2>
            <Link href="/lich" className="inline-flex min-h-9 items-center gap-1 rounded-lg px-2 text-xs font-medium text-[var(--accent)]">
              Thời khoá biểu <ArrowRight size={13} aria-hidden />
            </Link>
          </div>
          <TodayTimeline items={data ? todaySessions : null} now={now} next={nextSession} today={today} />
          <div className="border-t border-[var(--line)] pt-3">
            <NeedsAttention data={data} bare />
          </div>
        </section>
        {data?.failed && <p className="text-sm text-rose-300" role="alert">Chưa tải được đủ dữ liệu. Kiểm tra mạng rồi mở lại trang.</p>}
        <UpcomingPanel />
      </div>
    );

  return (
    <div className="space-y-5">
      {/* Vạch tiến độ cuộn trang (CSS scroll timeline, không JS) */}
      <i aria-hidden className="scroll-progress" />

      {/* Bảng bento (26/12/2026): ô "Hôm nay" thật to bên trái (ảnh, lời chào, buổi dạy tiếp theo + nút Lên lớp),
          các ô số liệu lệch kích thước bên phải; cả bảng nằm gọn trong màn hình đầu trên máy tính. */}
      <section id="tong-hop" aria-label="Tổng quan hôm nay" className="grid scroll-mt-20 grid-cols-2 gap-3 lg:auto-rows-[minmax(11rem,auto)] lg:grid-cols-4">
        <motion.div
          className="col-span-2 lg:row-span-2"
          initial={reduce ? false : { opacity: 0, y: 12, scale: 0.985 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: DUR.slow, ease: EASE }}
        >
          <WelcomeTile today={today} now={now} className="h-full">
            <NextUp data={!!data} live={live} next={nextSession} today={today} now={now} />
          </WelcomeTile>
        </motion.div>
        <BentoCard i={1} className="col-span-2" icon={CalendarClock} tone="teal" label="Lịch dạy hôm nay" value={data ? todaySessions.length : null} unit="buổi" more={{ href: "/lich", label: "Thời khoá biểu" }}>
          <TodayTimeline items={data ? todaySessions : null} now={now} next={nextSession} today={today} />
        </BentoCard>
        <BentoCard i={2} icon={ClipboardList} tone="amber" label="Việc tồn" value={data ? backlog : null} href="#can-xu-ly">
          <StackBar parts={data ? parts : null} />
        </BentoCard>
        <BentoCard i={3} icon={Hourglass} tone="rose" label="Hạn chót 14 ngày" value={data ? deadlines.length : null} href="/viec">
          <Sparkline values={data ? dlPerDay : null} />
        </BentoCard>
        <BentoCard i={4} className="col-span-2" icon={CalendarDays} tone="sky" label="Buổi dạy 7 ngày tới" value={data ? perDay.reduce((a, b) => a + b, 0) : null} unit="buổi" href="/lich">
          <WeekBars days={week} counts={data ? perDay : null} today={today} />
        </BentoCard>
        <motion.div
          className="col-span-2"
          initial={reduce ? false : { opacity: 0, y: 10, scale: 0.985 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: DUR.slow, delay: 0.26, ease: EASE }}
        >
          <NeedsAttention data={data} />
        </motion.div>
      </section>

      {data?.failed && <p className="text-sm text-rose-300" role="alert">Chưa tải được đủ dữ liệu. Kiểm tra mạng rồi mở lại trang.</p>}

      <div className="reveal min-w-0">
        <UpcomingPanel />
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------- Thẻ chào (25/12/2026: gọn, nền sáng cùng tông thẻ bento) */

function untilText(mins: number) {
  if (mins < 60) return `${mins} phút`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m ? `${h} giờ ${m} phút` : `${h} giờ`;
}

/** Khối "Buổi dạy tiếp theo" trong ô Hôm nay: đang dạy / sắp tới (đếm ngược), nút Lên lớp và Điểm danh. */
function NextUp({ data, live, next, today, now }: { data: boolean; live?: AgendaItem; next?: AgendaItem; today: string; now: number }) {
  const glass = "max-w-xl rounded-2xl border border-[#fff]/15 bg-[#0b1026]/45 p-4 backdrop-blur-md sm:p-5";
  if (!data)
    return (
      <div className={glass}>
        <span className="block h-3 w-32 rounded-full bg-[#fff]/15" />
        <span className="mt-3 block h-6 w-64 max-w-full rounded-lg bg-[#fff]/15" />
        <span className="mt-4 block h-11 w-40 rounded-xl bg-[#fff]/15" />
      </div>
    );
  const s = live ?? next;
  if (!s)
    return (
      <div className={glass}>
        <p className="text-[15px] font-medium text-[#fff]">Không có buổi dạy nào trong 14 ngày tới.</p>
        <Link href="/lich" className="mt-3 inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-[#fff] px-4 text-sm font-semibold text-[#0b1026] transition-transform hover:-translate-y-0.5 active:translate-y-0">
          Xem thời khoá biểu <ArrowRight size={15} aria-hidden />
        </Link>
      </div>
    );
  const span = sessionSpan(s);
  const mins = live && span ? span[1] - now : s.at_date === today && span ? span[0] - now : null;
  const when = live ? (mins != null ? `Đang dạy · còn ${untilText(Math.max(mins, 1))}` : "Đang dạy") : mins != null ? (mins <= 0 ? "Buổi tiếp theo · đang bắt đầu" : `Buổi tiếp theo · còn ${untilText(mins)}`) : s.at_date === today ? "Buổi tiếp theo · hôm nay, chưa có giờ" : `Buổi tiếp theo · ${shortDate(s.at_date)}`;
  return (
    <div className={glass}>
      <p className="flex items-center gap-2 text-xs font-semibold tracking-wide text-[#a7f3d0] uppercase">
        <span className={cx("h-2 w-2 rounded-full bg-[#5eead4]", live && "animate-pulse motion-reduce:animate-none")} aria-hidden />
        <span className="tabular-nums">{when}</span>
      </p>
      <p className="mt-1.5 truncate text-xl leading-tight font-semibold text-[#fff] sm:text-2xl">{s.course_name || s.section_code}</p>
      <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm text-[#fff]/75">
        {timeOf(s) && <span className="tabular-nums">{timeOf(s)}</span>}
        {s.room && (
          <span className="inline-flex items-center gap-1">
            <MapPin size={13} aria-hidden /> {s.room}
          </span>
        )}
        <span className="font-mono text-[13px]">{s.section_code}{s.session_no ? ` · buổi ${s.session_no}` : ""}</span>
      </p>
      <div className="mt-4 flex flex-wrap gap-2">
        <Link
          href={sessionHref(s)}
          data-hotkey="l"
          title="Phím L"
          className="group inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#fff] px-4 text-sm font-semibold text-[#0b1026] shadow-[0_10px_30px_-10px_rgba(94,234,212,0.6)] transition-transform duration-200 hover:-translate-y-0.5 active:translate-y-0 focus-visible:ring-2 focus-visible:ring-[#5eead4] focus-visible:outline-none motion-reduce:hover:translate-y-0"
        >
          <Presentation size={16} aria-hidden /> Lên lớp
          <ArrowRight size={15} className="transition-transform duration-200 group-hover:translate-x-0.5" aria-hidden />
        </Link>
        <Link
          href={sessionHref(s, "diem-danh")}
          data-hotkey="d"
          title="Phím D"
          className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-[#fff]/25 bg-[#fff]/10 px-4 text-sm font-medium text-[#fff] transition-colors hover:bg-[#fff]/20 focus-visible:ring-2 focus-visible:ring-[#5eead4] focus-visible:outline-none"
        >
          <QrCode size={16} aria-hidden /> Điểm danh
        </Link>
      </div>
    </div>
  );
}

const TONE = {
  teal: { chip: "bg-[#0f766e]/10 text-[#0f766e]", bar: "#0f766e", glow: "rgba(15,118,110,0.14)" },
  sky: { chip: "bg-[#0369a1]/10 text-[#0369a1]", bar: "#0284c7", glow: "rgba(2,132,199,0.13)" },
  amber: { chip: "bg-[#b45309]/10 text-[#b45309]", bar: "#d97706", glow: "rgba(217,119,6,0.13)" },
  rose: { chip: "bg-[#be123c]/10 text-[#be123c]", bar: "#e11d48", glow: "rgba(225,29,72,0.12)" },
} as const;

/** Đèn theo con trỏ: đặt --sx / --sy cho lớp .spot (chỉ máy có chuột, CSS lo phần vẽ). */
function spotMove(e: React.PointerEvent<HTMLElement>) {
  if (e.pointerType !== "mouse") return;
  const r = e.currentTarget.getBoundingClientRect();
  e.currentTarget.style.setProperty("--sx", `${e.clientX - r.left}px`);
  e.currentTarget.style.setProperty("--sy", `${e.clientY - r.top}px`);
  // Nghiêng 3D theo con trỏ ở giao diện Neon (globals.css): -0,5 … 0,5
  e.currentTarget.style.setProperty("--tx", ((e.clientX - r.left) / r.width - 0.5).toFixed(3));
  e.currentTarget.style.setProperty("--ty", ((e.clientY - r.top) / r.height - 0.5).toFixed(3));
}

function BentoCard({
  i,
  className,
  icon: Icon,
  tone,
  label,
  value,
  unit,
  href,
  more,
  children,
}: {
  i: number;
  className?: string;
  icon: LucideIcon;
  tone: keyof typeof TONE;
  label: string;
  value: number | null;
  unit?: string;
  href?: string;
  more?: { href: string; label: string };
  children?: React.ReactNode;
}) {
  const { reduce } = useMotionLevel();
  const t = TONE[tone];
  const inner = (
    <>
      <span className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-2 text-sm font-medium text-[var(--ink-2)]">
          <span className={cx("grid h-8 w-8 shrink-0 place-items-center rounded-xl", t.chip)}>
            <Icon size={16} aria-hidden />
          </span>
          {label}
        </span>
        {more && (
          <Link href={more.href} className="inline-flex min-h-9 items-center gap-1 rounded-lg px-2 text-xs font-medium text-[#0f766e] hover:bg-[#0f766e]/[0.07]">
            {more.label} <ArrowRight size={13} aria-hidden />
          </Link>
        )}
        {href && <ArrowRight size={15} className="text-[#9ca3af] transition-transform group-hover:translate-x-0.5 group-hover:text-[#0f766e]" aria-hidden />}
      </span>
      <span className="mt-3 flex items-baseline gap-1.5">
        <span className="text-[44px] leading-none font-semibold tracking-[-0.04em] text-[var(--ink)] tabular-nums">
          {value == null ? <span className="inline-block h-10 w-14 shimmer rounded-lg bg-[var(--ink)]/[0.06] align-middle" /> : <CountUp value={value} instant={reduce} />}
        </span>
        {unit && <span className="text-sm text-[var(--ink-3)]">{unit}</span>}
      </span>
      {children && <div className="mt-4 flex-1">{children}</div>}
    </>
  );
  const cls = cx(
    "spot group relative flex h-full flex-col overflow-hidden rounded-3xl border border-[var(--line)] bg-[var(--surface)] p-5 transition-[border-color,box-shadow,transform] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] hover:border-[#0f766e]/30 hover:shadow-[var(--shadow-3)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0f766e]/50",
    href && "hover:-translate-y-0.5 motion-reduce:hover:translate-y-0",
  );
  const style = { "--spot": t.glow } as React.CSSProperties;
  return (
    <motion.div
      className={className}
      initial={reduce ? false : { opacity: 0, y: 10, scale: 0.985 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: DUR.slow, delay: 0.06 + i * 0.04, ease: EASE }}
    >
      {href ? (
        <Link href={href} className={cls} style={style} onPointerMove={spotMove}>
          {inner}
        </Link>
      ) : (
        <div className={cls} style={style} onPointerMove={spotMove}>
          {inner}
        </div>
      )}
    </motion.div>
  );
}

const DOW_SHORT = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"];

/** Cột số buổi dạy từng ngày, 7 ngày tới (dữ liệu thật). */
function WeekBars({ days, counts, today }: { days: string[]; counts: number[] | null; today: string }) {
  const { reduce } = useMotionLevel();
  const max = Math.max(1, ...(counts ?? [0]));
  return (
    <div className="flex h-24 items-end gap-2" role="img" aria-label={counts ? `Số buổi dạy từng ngày: ${days.map((d, i) => `${shortDate(d)} ${counts[i]}`).join(", ")}` : "Đang tải"}>
      {days.map((d, i) => {
        const n = counts?.[i] ?? 0;
        const wd = new Date(d + "T00:00:00Z").getUTCDay();
        return (
          <div key={d} className="flex min-w-0 flex-1 flex-col items-center gap-1.5">
            <span className="text-[11px] font-medium text-[var(--ink-3)] tabular-nums">{counts && n ? n : ""}</span>
            <div className="relative flex h-16 w-full items-end overflow-hidden rounded-lg bg-[#0284c7]/[0.06]">
              <motion.div
                className={cx("w-full rounded-lg", d === today ? "bg-[#0284c7]" : "bg-[#0284c7]/55")}
                style={{ height: `${counts ? Math.max(n ? (n / max) * 100 : 6, 6) : 6}%`, originY: 1 }}
                initial={reduce ? false : { scaleY: 0 }}
                animate={{ scaleY: 1 }}
                transition={{ duration: DUR.slow, delay: 0.12 + i * 0.025, ease: EASE }}
              />
            </div>
            <span className={cx("text-[11px]", d === today ? "font-semibold text-[#0284c7]" : "text-[var(--ink-3)]")}>{d === today ? "Nay" : DOW_SHORT[wd]}</span>
          </div>
        );
      })}
    </div>
  );
}

const PART = {
  unmarked: { label: "Chưa điểm danh", color: "#d97706" },
  ungraded: { label: "Bài chưa chấm", color: "#7c3aed" },
  request: { label: "Đơn chờ duyệt", color: "#0284c7" },
  dispute: { label: "Khiếu nại điểm", color: "#e11d48" },
} as const;

/** Thanh chia phần việc tồn theo loại. */
function StackBar({ parts }: { parts: { k: keyof typeof PART; n: number }[] | null }) {
  const { reduce } = useMotionLevel();
  if (!parts) return <span className="block h-2.5 w-full shimmer rounded-full bg-[var(--ink)]/[0.06]" />;
  const total = parts.reduce((a, b) => a + b.n, 0);
  if (!total) return <p className="text-xs text-[var(--ink-3)]">Không còn việc tồn.</p>;
  const shownParts = parts.filter((p) => p.n);
  return (
    <div className="space-y-2.5">
      <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-[var(--ink)]/[0.06]">
        {shownParts.map((p, i) => (
          <motion.span
            key={p.k}
            className="h-full"
            style={{ width: `${(p.n / total) * 100}%`, background: PART[p.k].color, originX: 0 }}
            initial={reduce ? false : { scaleX: 0 }}
            animate={{ scaleX: 1 }}
            transition={{ duration: DUR.slow, delay: 0.16 + i * 0.04, ease: EASE }}
          />
        ))}
      </div>
      <ul className="space-y-0.5 text-xs text-[var(--ink-2)]">
        {shownParts.map((p) => (
          <li key={p.k} className="flex items-center gap-1.5">
            <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: PART[p.k].color }} aria-hidden />
            <span className="min-w-0 flex-1 truncate">{PART[p.k].label}</span>
            <span className="tabular-nums">{p.n}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Đường hạn chót từng ngày, 14 ngày tới. */
function Sparkline({ values }: { values: number[] | null }) {
  const { reduce } = useMotionLevel();
  if (!values) return <span className="block h-10 w-full shimmer rounded-lg bg-[var(--ink)]/[0.06]" />;
  const W = 160;
  const H = 44;
  const max = Math.max(1, ...values);
  const pts = values.map((v, i) => [(i / (values.length - 1)) * W, H - 4 - (v / max) * (H - 10)] as const);
  const line = pts.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
  const area = `${line} L${W},${H} L0,${H} Z`;
  return (
    <div>
      <svg viewBox={`0 0 ${W} ${H}`} className="h-11 w-full overflow-visible" preserveAspectRatio="none" role="img" aria-label={`Hạn chót từng ngày trong 14 ngày tới: ${values.join(", ")}`}>
        <defs>
          <linearGradient id="spark-fill" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor="#e11d48" stopOpacity="0.22" />
            <stop offset="100%" stopColor="#e11d48" stopOpacity="0" />
          </linearGradient>
        </defs>
        <motion.path d={area} fill="url(#spark-fill)" initial={reduce ? false : { opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: DUR.slow, delay: 0.2 }} />
        <motion.path
          d={line}
          fill="none"
          stroke="#e11d48"
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
          initial={reduce ? false : { pathLength: 0 }}
          animate={{ pathLength: 1 }}
          transition={{ duration: DUR.slow, delay: 0.14, ease: EASE }}
        />
      </svg>
      <div className="mt-1 flex justify-between text-[10px] text-[#9ca3af]">
        <span>Hôm nay</span>
        <span>+14 ngày</span>
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------- Dòng thời gian hôm nay (trong thẻ bento lớn) */

function TodayTimeline({ items, now, next, today }: { items: AgendaItem[] | null; now: number; next?: AgendaItem; today: string }) {
  const { reduce } = useMotionLevel();
  if (items === null)
    return (
      <div className="space-y-2.5">
        <span className="block h-14 w-full shimmer rounded-xl bg-[var(--ink)]/[0.06]" />
        <span className="block h-14 w-full shimmer rounded-xl bg-[var(--ink)]/[0.06]" />
      </div>
    );
  if (items.length === 0)
    return (
      <div className="flex h-full min-h-28 flex-col justify-center rounded-2xl border border-dashed border-[var(--line)] p-4 text-sm text-[var(--ink-2)]">
        <p className="font-medium text-[var(--ink)]">Hôm nay không có buổi dạy.</p>
        {next && (
          <p className="mt-1">
            Buổi gần nhất: {shortDate(next.at_date)}
            {timeOf(next) ? ` lúc ${timeOf(next)}` : ""}, lớp <span className="font-mono">{next.section_code}</span>.
          </p>
        )}
      </div>
    );
  return (
    <ol className="relative space-y-3 pl-6 before:absolute before:top-2 before:bottom-2 before:left-[7px] before:w-px before:bg-[var(--line)]">
      {items.map((s, i) => {
        const span = sessionSpan(s);
        const state = !span || s.at_date !== today ? "later" : now >= span[1] ? "done" : now >= span[0] ? "live" : "later";
        return (
          <motion.li
            key={`${s.class_id}-${s.session_no}-${i}`}
            className="relative"
            initial={reduce ? false : { opacity: 0, x: -8 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: DUR.slow, delay: 0.14 + Math.min(i, 5) * 0.04, ease: EASE }}
          >
            <span
              aria-hidden
              className={cx(
                "absolute top-4 -left-6 grid h-[15px] w-[15px] place-items-center rounded-full border-2 bg-[var(--surface)]",
                state === "live" ? "border-[#0f766e]" : state === "done" ? "border-[#b9bcc2]" : "border-[#0f766e]/50",
              )}
            >
              {state === "live" && <span className="h-[7px] w-[7px] animate-ping rounded-full bg-[#0f766e] motion-reduce:animate-none" />}
            </span>
            <Link
              href={sessionHref(s, "diem-danh")}
              className={cx(
                "flex items-center gap-3 rounded-2xl px-3 py-2.5 text-sm ring-1 ring-inset transition-colors",
                state === "live" ? "bg-[#0f766e]/[0.07] ring-[#0f766e]/30 hover:bg-[#0f766e]/[0.11]" : "ring-[var(--line)] hover:bg-[var(--ink)]/[0.03]",
                state === "done" && "opacity-70",
              )}
            >
              <span className="w-[5.5rem] shrink-0 font-medium text-[#0f766e] tabular-nums sm:w-24">{timeOf(s) || <span className="text-xs font-normal text-[var(--ink-3)]">Chưa có giờ</span>}</span>
              <span className="min-w-0 flex-1">
                <span className="line-clamp-2 block text-[15px] leading-snug font-semibold break-words text-[var(--ink)] sm:line-clamp-1">{s.course_name || s.section_code}</span>
                <span className="block truncate text-xs text-[var(--ink-2)]">
                  <span className="font-mono">{s.section_code}</span>
                  {s.session_no ? ` · buổi ${s.session_no}` : ""}
                  {s.sub ? (s.sub.role === "in" ? ` · dạy thay cho ${s.sub.name}` : ` · nhờ ${s.sub.name} dạy thay`) : ""}
                </span>
                {s.room && (
                  <span className="mt-0.5 flex items-center gap-1 text-xs text-[var(--ink-2)]">
                    <MapPin size={12} aria-hidden />
                    {s.room}
                  </span>
                )}
              </span>
              <span
                className={cx(
                  "shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium",
                  state === "live" ? "bg-[#0f766e] text-[#fff]" : state === "done" ? "bg-[var(--ink)]/[0.05] text-[var(--ink-3)]" : "bg-[#0f766e]/10 text-[#0f766e]",
                )}
              >
                {state === "live" ? "Đang dạy" : state === "done" ? "Đã xong" : "Sắp tới"}
              </span>
            </Link>
          </motion.li>
        );
      })}
    </ol>
  );
}

/* ---------------------------------------------------------------- Cần xử lý */

function NeedsAttention({ data, bare }: { data: Data | null; bare?: boolean }) {
  const grades = (data?.agenda ?? []).filter((x) => x.kind === "grade" && x.at_date === todayVN());
  const rows = data?.today ?? [];
  const empty = data && !rows.length && !grades.length && !data.tags;
  const body = (
    <>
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
    </>
  );
  if (bare) return <div className="space-y-2.5">{body}</div>;
  return (
    <section id="can-xu-ly" className="h-full scroll-mt-24 space-y-2.5 rounded-3xl border border-[var(--line)] bg-[var(--surface)] p-5" aria-labelledby="cx-h">
      <h2 id="cx-h" className="flex items-center gap-2 text-sm font-medium text-[var(--ink-2)]">
        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-[#b45309]/10 text-[#b45309]">
          <ClipboardList size={16} aria-hidden />
        </span>
        Cần xử lý
      </h2>
      {body}
    </section>
  );
}

/** Từ 768px trở lên (máy tính bảng, máy tính) dùng bảng bento; nhỏ hơn dùng bố cục gọn cho điện thoại. */
const WIDE = "(min-width: 768px)";
function useWide() {
  return useSyncExternalStore(
    (cb) => {
      const mq = matchMedia(WIDE);
      mq.addEventListener("change", cb);
      return () => mq.removeEventListener("change", cb);
    },
    () => matchMedia(WIDE).matches,
    () => true,
  );
}

/** Ô số nhỏ trên điện thoại: nhãn + số đếm chạy, bấm để mở trang chi tiết. */
function StatChip({ href, label, value, tone }: { href: string; label: string; value: number | null; tone: string }) {
  const { reduce } = useMotionLevel();
  return (
    <Link href={href} className="flex min-h-[4.5rem] flex-col justify-between rounded-2xl border border-[var(--line)] bg-[var(--surface)] px-3 py-2.5 active:scale-[0.98] motion-reduce:active:scale-100">
      <span className="text-[11px] leading-tight text-[var(--ink-3)]">{label}</span>
      <span className={cx("text-2xl leading-none font-semibold tracking-[-0.03em] tabular-nums", tone)}>
        {value == null ? <span className="inline-block h-6 w-8 shimmer rounded-md align-middle" /> : <CountUp value={value} instant={reduce} />}
      </span>
    </Link>
  );
}
