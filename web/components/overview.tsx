"use client";
// Trang Tổng quan (/tong-quan, thầy Kiên yêu cầu 24/12/2026): khung chào có chuyển động theo phong cách mẫu MotionSites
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
  Image as ImageIcon,
  MapPin,
  Moon,
  Presentation,
  Sun,
  Sunrise,
  Sunset,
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
import { TODAY_KIND, type TodayRow } from "./today-panel";
import { TodayTodos } from "./today-todos";
import { HeroScene, PhotoCredit } from "./hero-scene";
import { dayIndex, QUOTES, saveScene, SCENES, useScenePick, type Scene, type ScenePick } from "@/lib/hero-scene";
import { Card, cx, Skeleton } from "./ui";
import { CountUp, DUR, EASE, useMotionLevel } from "./ui/motion";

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

/** Tông nền khung chào theo buổi: sáng (ngọc + nắng), trưa (trời xanh), chiều (hoàng hôn), tối (tím đêm). */
function skyOf(min: number): { icon: LucideIcon; ink: string } {
  if (min < 5 * 60 || min >= 18 * 60) return { icon: Moon, ink: "#c4b5fd" };
  if (min < 11 * 60) return { icon: Sunrise, ink: "#fcd34d" };
  if (min < 13 * 60) return { icon: Sun, ink: "#fde047" };
  return { icon: Sunset, ink: "#fdba74" };
}

/** Câu tục ngữ / lời danh nhân của ngày; bấm để xem câu khác. */
function Quote({ today }: { today: string }) {
  const [k, setK] = useState(0);
  const q = QUOTES[(dayIndex(today) + k) % QUOTES.length];
  return (
    <button
      type="button"
      key={k}
      onClick={() => setK((x) => x + 1)}
      title="Bấm để xem câu khác"
      className="hero-quote mt-2 block max-w-xl text-left text-sm leading-snug text-[#fff]/85 italic [text-shadow:0_1px_6px_rgba(0,0,0,0.4)] hover:text-[#fff] focus-visible:rounded focus-visible:ring-2 focus-visible:ring-[#fff]/70 focus-visible:outline-none sm:text-base"
    >
      “{q.text}” <span className="not-italic text-[#fff]/65">— {q.by}</span>
    </button>
  );
}

/** Nút đổi cảnh nền: bấm lần lượt qua các cảnh, cuối cùng về "Tự đổi mỗi ngày". */
function SceneButton({ pick, scene }: { pick: ScenePick; scene: Scene }) {
  const order: ScenePick[] = [...SCENES.map((x) => x.key), "auto"];
  const next = order[(order.indexOf(pick) + 1) % order.length];
  const label = pick === "auto" ? `Tự đổi mỗi ngày · ${scene.name}` : scene.name;
  return (
    <button
      type="button"
      onClick={() => saveScene(next).catch(() => {})}
      title="Đổi cảnh nền"
      aria-label={`Đổi cảnh nền (đang: ${label})`}
      className="absolute top-3 right-3 z-[1] inline-flex min-h-9 items-center gap-1.5 rounded-full border border-[#fff]/25 bg-[#000]/25 px-3 text-xs font-medium text-[#fff]/90 backdrop-blur-sm transition-colors hover:bg-[#000]/40 focus-visible:ring-2 focus-visible:ring-[#fff]/70 focus-visible:outline-none"
    >
      <ImageIcon size={14} aria-hidden /> {label}
    </button>
  );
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
    // Cập nhật trạng thái "Đang dạy / Sắp tới" và đồng hồ đếm ngược mỗi phút
    const t = setInterval(() => setNow(nowMinutesVN()), 60_000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, [today]);

  const agenda = data?.agenda ?? [];
  const sessions = agenda.filter((x) => x.kind === "session");
  const todaySessions = sessions.filter((x) => x.at_date === today).sort(cmpSlotStart);
  const nextSession = sessions
    .filter((x) => x.at_date > today || (x.at_date === today && (sessionSpan(x)?.[0] ?? 0) > now))
    .sort((a, b) => a.at_date.localeCompare(b.at_date) || cmpSlotStart(a, b))[0];
  const deadlines = agenda.filter((x) => x.kind === "deadline" || x.kind === "grade" || ((x.kind === "task" || x.kind === "mine") && x.status !== "done" && x.mine_kind !== "event"));
  const week = Array.from({ length: 7 }, (_, i) => addDays(today, i));
  const perDay = week.map((d) => sessions.filter((x) => x.at_date === d).length);
  const fortnight = Array.from({ length: 14 }, (_, i) => addDays(today, i));
  const dlPerDay = fortnight.map((d) => deadlines.filter((x) => x.at_date === d).length);
  const rows = data?.today ?? [];
  const parts = (["unmarked", "ungraded", "request", "dispute"] as const).map((k) => ({ k, n: rows.filter((r) => r.kind === k).reduce((n, r) => n + r.n, 0) }));
  const backlog = parts.reduce((n, x) => n + x.n, 0);

  return (
    <div className="space-y-5">
      <WelcomeHero today={today} now={now} loading={!data} todayCount={todaySessions.length} next={nextSession} backlog={backlog} />

      {/* Bảng thẻ kiểu bento: thẻ to bên trái (lịch hôm nay), các thẻ số liệu lệch kích thước bên phải */}
      <section aria-label="Số liệu" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <BentoCard i={0} className="col-span-2 lg:row-span-2" icon={CalendarClock} tone="teal" label="Lịch dạy hôm nay" value={data ? todaySessions.length : null} unit="buổi" more={{ href: "/len-lop", label: "Lên lớp" }}>
          <TodayTimeline items={data ? todaySessions : null} now={now} next={nextSession} today={today} />
        </BentoCard>
        <BentoCard i={1} className="col-span-2" icon={CalendarDays} tone="sky" label="Buổi dạy 7 ngày tới" value={data ? perDay.reduce((a, b) => a + b, 0) : null} unit="buổi" href="/lich">
          <WeekBars days={week} counts={data ? perDay : null} today={today} />
        </BentoCard>
        <BentoCard i={2} icon={ClipboardList} tone="amber" label="Việc tồn ở các lớp" value={data ? backlog : null} href="#can-xu-ly">
          <StackBar parts={data ? parts : null} />
        </BentoCard>
        <BentoCard i={3} icon={Hourglass} tone="rose" label="Hạn chót 14 ngày" value={data ? deadlines.length : null} href="/viec">
          <Sparkline values={data ? dlPerDay : null} />
        </BentoCard>
      </section>

      {data?.failed && <p className="text-sm text-rose-300" role="alert">Chưa tải được đủ dữ liệu. Kiểm tra mạng rồi mở lại trang.</p>}

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1fr)_380px]">
        <div className="min-w-0">
          <NeedsAttention data={data} />
        </div>
        <div className="min-w-0">
          <UpcomingPanel />
        </div>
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

const CHIP = {
  // Nút nằm trên cảnh nền tối: kính mờ trắng
  teal: "border-[#fff]/30 bg-[#fff]/15 text-[#fff] backdrop-blur-sm hover:bg-[#fff]/25",
  amber: "border-[#fcd34d]/50 bg-[#f59e0b]/30 text-[#fff] backdrop-blur-sm hover:bg-[#f59e0b]/40",
  plain: "border-[#fff]/25 bg-[#000]/20 text-[#fff]/90 backdrop-blur-sm hover:bg-[#000]/30",
} as const;

function HeroChip({ href, icon: Icon, tone, children }: { href: string; icon: LucideIcon; tone: keyof typeof CHIP; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      className={cx(
        "group inline-flex min-h-9 items-center gap-1.5 rounded-full border px-3 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#fff]/70",
        CHIP[tone],
      )}
    >
      <Icon size={15} aria-hidden />
      {children}
      <ArrowRight size={13} className="opacity-60 transition-transform group-hover:translate-x-0.5" aria-hidden />
    </Link>
  );
}

function WelcomeHero({ today, now, loading, todayCount, next, backlog }: { today: string; now: number; loading: boolean; todayCount: number; next?: AgendaItem; backlog: number }) {
  const { reduce } = useMotionLevel();
  const name = useAuth().profile?.full_name?.trim().split(/\s+/).pop() ?? "";
  const nextSpan = next ? sessionSpan(next) : null;
  const mins = next && next.at_date === today && nextSpan ? nextSpan[0] - now : null;
  const sky = skyOf(now);
  const SkyIcon = sky.icon;
  const pick = useScenePick();
  const scene: Scene = (pick === "auto" ? undefined : SCENES.find((x) => x.key === pick)) ?? SCENES[dayIndex(today) % SCENES.length];

  return (
    <motion.section
      aria-label="Lời chào"
      initial={reduce ? false : { opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: DUR.slow, ease: EASE }}
      className="relative isolate flex min-h-[19rem] flex-col justify-end gap-4 overflow-hidden rounded-3xl px-5 pt-16 pb-8 shadow-[var(--shadow-3)] sm:min-h-[22rem] sm:px-8 sm:pb-9 lg:min-h-[24rem] lg:flex-row lg:items-end lg:justify-between lg:gap-8"
    >
      <HeroScene scene={scene} />
      <PhotoCredit scene={scene} />
      <SceneButton pick={pick} scene={scene} />
      <div className="min-w-0 text-[#fff]">
        <p className="flex items-center gap-1.5 text-xs font-medium text-[#fff]/80">
          <SkyIcon size={15} className="hero-sky-icon" style={{ color: sky.ink }} aria-hidden />
          {dayLine(today)}
        </p>
        <h1 className="mt-1 text-[32px] leading-[1.05] font-semibold tracking-[-0.035em] [text-shadow:0_2px_18px_rgba(0,0,0,0.45)] sm:text-[48px] lg:text-[56px]">
          {greetingWord(now)}
          {name ? (
            <>
              , <span className="text-[#5eead4]">{name}</span>
            </>
          ) : null}
        </h1>
        <Quote today={today} />
        <div className="mt-3 flex min-h-9 flex-wrap gap-2">
          {loading ? (
            <>
              <span className="inline-block h-9 w-44 shimmer rounded-full bg-[#fff]/15" />
              <span className="inline-block h-9 w-40 shimmer rounded-full bg-[#fff]/15" />
            </>
          ) : (
            <>
              <HeroChip href="/len-lop" icon={CalendarClock} tone={todayCount ? "teal" : "plain"}>
                {todayCount ? `${todayCount} buổi dạy hôm nay` : "Hôm nay không có buổi dạy"}
              </HeroChip>
              <HeroChip href="#can-xu-ly" icon={ClipboardList} tone={backlog ? "amber" : "plain"}>
                {backlog ? `${backlog} việc chờ xử lý` : "Không còn việc tồn"}
              </HeroChip>
            </>
          )}
        </div>
      </div>

      {/* Buổi dạy tiếp theo: bấm vào mở lớp */}
      {loading ? (
        <span className="block h-[72px] w-full shimmer rounded-2xl bg-[#fff]/15 lg:w-[340px]" />
      ) : next ? (
        <Link
          href={sessionHref(next)}
          className="group flex w-full items-center gap-3 rounded-2xl border border-[#fff]/40 bg-[#fff]/95 px-4 py-3 shadow-[0_12px_30px_-12px_rgba(0,0,0,0.45)] transition-[border-color,box-shadow] hover:border-[#0f766e]/30 hover:shadow-[0_10px_24px_-12px_rgba(15,23,42,0.18)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0f766e]/50 lg:w-[340px] lg:shrink-0"
        >
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#0f766e]/10 text-[#0f766e]">
            <Presentation size={18} aria-hidden />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-xs text-[#6b7280]">
              Buổi dạy tiếp theo ·{" "}
              <span className="font-semibold text-[#0f766e] tabular-nums">
                {mins != null ? (mins <= 0 ? "đang bắt đầu" : `còn ${untilText(mins)}`) : shortDate(next.at_date)}
              </span>
            </span>
            <span className="mt-0.5 block truncate text-[15px] font-medium text-[#16181d]">{next.course_name || next.section_code}</span>
            <span className="flex items-center gap-1.5 truncate text-xs text-[#6b7280]">
              {timeOf(next)}
              {next.room && (
                <>
                  <MapPin size={12} aria-hidden /> {next.room}
                </>
              )}
            </span>
          </span>
          <ArrowRight size={15} className="shrink-0 text-[#9ca3af] transition-transform group-hover:translate-x-0.5 group-hover:text-[#0f766e]" aria-hidden />
        </Link>
      ) : (
        <p className="text-sm text-[#fff]/80">Chưa có buổi dạy nào trong 2 tuần tới.</p>
      )}
    </motion.section>
  );
}

/* ---------------------------------------------------------------- Thẻ bento */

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
        <span className="flex items-center gap-2 text-sm font-medium text-[#5b6168]">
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
        <span className="text-[44px] leading-none font-semibold tracking-[-0.04em] text-[#16181d] tabular-nums">
          {value == null ? <span className="inline-block h-10 w-14 shimmer rounded-lg bg-[#16181d]/[0.06] align-middle" /> : <CountUp value={value} instant={reduce} />}
        </span>
        {unit && <span className="text-sm text-[#6b7280]">{unit}</span>}
      </span>
      {children && <div className="mt-4 flex-1">{children}</div>}
    </>
  );
  const cls = cx(
    "spot group relative flex h-full flex-col overflow-hidden rounded-3xl border border-[#e4e4e0] bg-[#fff] p-5 transition-[border-color,box-shadow,transform] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] hover:border-[#0f766e]/30 hover:shadow-[var(--shadow-3)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0f766e]/50",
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
            <span className="text-[11px] font-medium text-[#6b7280] tabular-nums">{counts && n ? n : ""}</span>
            <div className="relative flex h-16 w-full items-end overflow-hidden rounded-lg bg-[#0284c7]/[0.06]">
              <motion.div
                className={cx("w-full rounded-lg", d === today ? "bg-[#0284c7]" : "bg-[#0284c7]/55")}
                style={{ height: `${counts ? Math.max(n ? (n / max) * 100 : 6, 6) : 6}%`, originY: 1 }}
                initial={reduce ? false : { scaleY: 0 }}
                animate={{ scaleY: 1 }}
                transition={{ duration: DUR.slow, delay: 0.12 + i * 0.025, ease: EASE }}
              />
            </div>
            <span className={cx("text-[11px]", d === today ? "font-semibold text-[#0284c7]" : "text-[#6b7280]")}>{d === today ? "Nay" : DOW_SHORT[wd]}</span>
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
  if (!parts) return <span className="block h-2.5 w-full shimmer rounded-full bg-[#16181d]/[0.06]" />;
  const total = parts.reduce((a, b) => a + b.n, 0);
  if (!total) return <p className="text-xs text-[#6b7280]">Không còn việc tồn.</p>;
  const shownParts = parts.filter((p) => p.n);
  return (
    <div className="space-y-2.5">
      <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-[#16181d]/[0.06]">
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
      <ul className="space-y-0.5 text-xs text-[#5b6168]">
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
  if (!values) return <span className="block h-10 w-full shimmer rounded-lg bg-[#16181d]/[0.06]" />;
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
        <span className="block h-14 w-full shimmer rounded-xl bg-[#16181d]/[0.06]" />
        <span className="block h-14 w-full shimmer rounded-xl bg-[#16181d]/[0.06]" />
      </div>
    );
  if (items.length === 0)
    return (
      <div className="flex h-full min-h-28 flex-col justify-center rounded-2xl border border-dashed border-[#e4e4e0] p-4 text-sm text-[#5b6168]">
        <p className="font-medium text-[#16181d]">Hôm nay không có buổi dạy.</p>
        {next && (
          <p className="mt-1">
            Buổi gần nhất: {shortDate(next.at_date)}
            {timeOf(next) ? ` lúc ${timeOf(next)}` : ""}, lớp <span className="font-mono">{next.section_code}</span>.
          </p>
        )}
      </div>
    );
  return (
    <ol className="relative space-y-3 pl-6 before:absolute before:top-2 before:bottom-2 before:left-[7px] before:w-px before:bg-[#e4e4e0]">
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
                "absolute top-4 -left-6 grid h-[15px] w-[15px] place-items-center rounded-full border-2 bg-[#fff]",
                state === "live" ? "border-[#0f766e]" : state === "done" ? "border-[#b9bcc2]" : "border-[#0f766e]/50",
              )}
            >
              {state === "live" && <span className="h-[7px] w-[7px] animate-ping rounded-full bg-[#0f766e] motion-reduce:animate-none" />}
            </span>
            <Link
              href={sessionHref(s, "diem-danh")}
              className={cx(
                "flex items-center gap-3 rounded-2xl px-3 py-2.5 text-sm ring-1 ring-inset transition-colors",
                state === "live" ? "bg-[#0f766e]/[0.07] ring-[#0f766e]/30 hover:bg-[#0f766e]/[0.11]" : "ring-[#e4e4e0] hover:bg-[#16181d]/[0.03]",
                state === "done" && "opacity-70",
              )}
            >
              <span className="w-[5.5rem] shrink-0 font-medium text-[#0f766e] tabular-nums sm:w-24">{timeOf(s)}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[15px] font-semibold text-[#16181d]">{s.course_name || s.section_code}</span>
                <span className="block truncate text-xs text-[#5b6168]">
                  <span className="font-mono">{s.section_code}</span>
                  {s.session_no ? ` · buổi ${s.session_no}` : ""}
                  {s.sub ? (s.sub.role === "in" ? ` · dạy thay cho ${s.sub.name}` : ` · nhờ ${s.sub.name} dạy thay`) : ""}
                </span>
                {s.room && (
                  <span className="mt-0.5 flex items-center gap-1 text-xs text-[#5b6168]">
                    <MapPin size={12} aria-hidden />
                    {s.room}
                  </span>
                )}
              </span>
              <span
                className={cx(
                  "shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium",
                  state === "live" ? "bg-[#0f766e] text-[#fff]" : state === "done" ? "bg-[#16181d]/[0.05] text-[#6b7280]" : "bg-[#0f766e]/10 text-[#0f766e]",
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
