"use client";
// Thẻ nhỏ của một mục lịch (buổi dạy, nghỉ, hạn chót, điểm, việc). Tách khỏi calendar.tsx (26/12/2026) để Tổng quan và Lớp học
// không phải tải cả thời khoá biểu.
// Thời khoá biểu tuần / tháng. Kính tối đặc, không hiệu ứng theo từng ô (CLAUDE.md §7.3).
import { CalendarClock, FileCheck2, ListTodo, MapPin, Users } from "lucide-react";
import Link from "next/link";
import { createContext, useContext } from "react";
import { sessionHref, vnTime, type AgendaItem } from "@/lib/agenda";
import { slotText } from "@/lib/schedule";
import type { DeptEvent } from "@/lib/dept";
import { cx } from "./ui";

export const DOW = ["Thứ 2", "Thứ 3", "Thứ 4", "Thứ 5", "Thứ 6", "Thứ 7", "Chủ nhật"];
export const dm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

const subText = (it: AgendaItem) =>
  it.sub ? (it.sub.role === "in" ? ` · Dạy thay cho ${it.sub.name}` : ` · Nhờ ${it.sub.name} dạy thay`) : "";

/** Màu khối buổi dạy (27/12/2026, thầy Kiên: "khối màu nổi lên"): màu đặc, chữ trắng, cùng môn cùng màu.
 *  Mã màu cố định (không dùng lớp Tailwind vì bảng màu bị đảo ở giao diện sáng), đủ tương phản với chữ trắng ở cả sáng / tối. */
const TONES = ["#0f766e", "#1d4ed8", "#7c3aed", "#9333ea", "#b45309", "#047857", "#0e7490", "#4338ca"];
/** Lịch họp / sự kiện bộ môn: hồng đậm, không trùng màu môn nào ở trên. */
const DEPT_TONE = "#e11d48";
export function toneOf(key: string) {
  let h = 0;
  for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) >>> 0;
  return TONES[h % TONES.length];
}
const periodText = (it: Pick<AgendaItem, "period_from" | "period_to">) =>
  it.period_from ? `Tiết ${it.period_from}${it.period_to && it.period_to !== it.period_from ? `–${it.period_to}` : ""}` : "";
const timeText = (it: Pick<AgendaItem, "start_time" | "end_time">) =>
  it.start_time ? `${it.start_time.slice(0, 5)}${it.end_time ? `–${it.end_time.slice(0, 5)}` : ""}` : "";

export function SessionChip({ it, compact }: { it: AgendaItem; compact?: boolean }) {
  const slot = slotText({ ...it, room: null });
  const time = timeText(it);
  const period = periodText(it);
  const tone = it.sub?.role === "in" ? "#6d28d9" : toneOf(it.course_name || it.section_code);
  const flag = it.makeup_of !== undefined
    ? `Dạy bù${compact || !it.makeup_of ? "" : ` (nghỉ ${dm(it.makeup_of)})`}`
    : it.sub ? `${it.sub.role === "in" ? "Dạy thay" : "Nhờ dạy thay"}${compact ? "" : `: ${it.sub.name}`}` : "";
  return (
    <Link
      href={sessionHref(it)}
      title={`${it.section_code} · ${it.course_name}${it.session_no ? ` · Buổi ${it.session_no}` : ""}${slot ? ` · ${slot}` : ""}${it.room ? ` · ${it.room}` : ""}${subText(it)}`}
      style={{ backgroundColor: tone }}
      className={cx("block rounded-xl text-[#fff] shadow-[0_1px_2px_rgb(0_0_0/0.12),0_4px_12px_-4px_rgb(0_0_0/0.25)] transition-[filter] hover:brightness-110", compact ? "px-2 py-1 text-[11px]" : "px-2.5 py-2 text-xs")}
    >
      {flag && <div className="mb-1 inline-block w-fit max-w-full truncate rounded-md bg-[#fff]/20 px-1.5 py-px text-[11px] font-semibold">{flag}</div>}
      {compact ? (
        <div className="flex items-center justify-between gap-1">
          <span className="min-w-0 truncate font-semibold">{it.course_name || it.section_code}</span>
          {it.session_no != null && <span className="shrink-0 tabular-nums opacity-80">B{it.session_no}</span>}
        </div>
      ) : (
        <>
          {it.course_name && <div className="line-clamp-2 text-[13.5px] leading-[1.25] font-semibold tracking-[-0.01em]">{it.course_name}</div>}
          <div className="mt-1 flex items-center justify-between gap-1.5 text-[11px] leading-tight">
            <span className="min-w-0 truncate font-mono opacity-85">{it.section_code}</span>
            {it.session_no != null && <span className="shrink-0 rounded-full bg-[#fff]/20 px-1.5 py-px font-semibold tabular-nums">Buổi {it.session_no}</span>}
          </div>
          {(time || period) && (
            <div className="mt-1.5 flex flex-wrap items-baseline gap-x-1.5 leading-tight tabular-nums">
              {time && <span className="text-[13px] font-semibold">{time}</span>}
              {period && <span className="text-[11px] opacity-80">{period}</span>}
            </div>
          )}
          {it.room && (
            <div className="mt-1 flex items-start gap-1 text-[11.5px] leading-snug opacity-90">
              <MapPin size={12} aria-hidden className="mt-px shrink-0" /> <span className="min-w-0 line-clamp-2">{it.room}</span>
            </div>
          )}
        </>
      )}
    </Link>
  );
}

/** Buổi nghỉ (0043): vẽ ở ngày gốc, gạch ngang, ghi ngày dạy bù; bấm mở trang Lịch nghỉ / bù. */
export function CancelChip({ it, compact }: { it: AgendaItem; compact?: boolean }) {
  const slot = slotText({ ...it, room: null });
  const bu = it.makeup_date ? `Bù ${dm(it.makeup_date)}` : "Chờ bù";
  return (
    <Link
      href={`/lich/nghi-bu?id=${it.assignment_id}`}
      title={`Nghỉ: ${it.section_code} · ${it.course_name}${it.session_no ? ` · Buổi ${it.session_no}` : ""}${slot ? ` · ${slot}` : ""} · ${it.makeup_date ? `dạy bù ngày ${dm(it.makeup_date)}` : "chưa có lịch bù"}${it.title ? ` · ${it.title}` : ""}`}
      className={cx("block rounded-xl border border-dashed border-amber-400/60 bg-[repeating-linear-gradient(135deg,transparent_0_6px,rgb(245_158_11/0.07)_6px_12px)] hover:border-amber-400", compact ? "px-2 py-1 text-[11px]" : "px-2.5 py-2 text-xs")}
    >
      <div className="mb-1 inline-block w-fit rounded-md bg-amber-400/20 px-1.5 py-px text-[11px] font-semibold text-amber-200">Nghỉ · {bu}</div>
      {it.course_name && <div className={cx("text-[var(--ink-2)] line-through", compact ? "truncate" : "line-clamp-2 text-[13px] leading-[1.25] font-medium")}>{it.course_name}</div>}
      {!compact && (
        <div className="mt-1 flex items-center justify-between gap-1 text-[11px] text-[var(--ink-3)]">
          <span className="min-w-0 truncate font-mono">{it.section_code}</span>
          {timeText(it) && <span className="shrink-0 tabular-nums">{timeText(it)}</span>}
        </div>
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

/** Lịch họp / sự kiện bộ môn (dept_events): khối màu đặc hồng đậm, chữ trắng (27/12/2026, thầy: thẻ viền trắng "vẫn mờ nhạt quá"); bấm mở lịch bộ môn. */
const DEPT_KIND: Record<string, string> = { meeting: "Họp bộ môn", event: "Sự kiện bộ môn", deadline: "Hạn bộ môn", other: "Lịch bộ môn" };
export function DeptEventChip({ ev, compact }: { ev: DeptEvent; compact?: boolean }) {
  const at = ev.all_day ? "Cả ngày" : `${vnTime(ev.starts_at)}${ev.ends_at ? `–${vnTime(ev.ends_at)}` : ""}`;
  const kind = DEPT_KIND[ev.kind] ?? "Lịch bộ môn";
  return (
    <Link href="/bo-mon?tab=lich" title={`${kind}: ${ev.title} · ${at}${ev.location ? ` · ${ev.location}` : ""}`}
      style={{ backgroundColor: DEPT_TONE }}
      className={cx("block rounded-xl text-[#fff] shadow-[0_1px_2px_rgb(0_0_0/0.12),0_4px_12px_-4px_rgb(0_0_0/0.25)] transition-[filter] hover:brightness-110", compact ? "px-2 py-1 text-[11px]" : "px-2.5 py-2 text-xs")}>
      {compact ? (
        <div className="flex min-w-0 items-center gap-1 font-semibold"><Users size={11} aria-hidden className="shrink-0" /> <span className="truncate">{ev.title}</span></div>
      ) : (
        <>
          <div className="mb-1 inline-flex w-fit items-center gap-1 rounded-md bg-[#fff]/20 px-1.5 py-px text-[11px] font-semibold"><Users size={11} aria-hidden /> {kind}</div>
          <div className="line-clamp-2 text-[13.5px] leading-[1.25] font-semibold tracking-[-0.01em]">{ev.title}</div>
          <div className="mt-1.5 text-[13px] leading-tight font-semibold tabular-nums">{at}</div>
          {ev.location && <div className="mt-1 flex items-start gap-1 text-[11.5px] leading-snug opacity-90"><MapPin size={12} aria-hidden className="mt-px shrink-0" /> <span className="min-w-0 line-clamp-2">{ev.location}</span></div>}
        </>
      )}
    </Link>
  );
}

/** Mở hộp sửa sự kiện của tôi (bấm vào chip sự kiện trên Thời khoá biểu). */
export const EditEventContext = createContext<((id: string) => void) | null>(null);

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
export const chipKey = (it: AgendaItem) => (it.kind === "session" ? `s${it.class_id}${it.session_no}` : it.kind === "cancel" ? `x${it.assignment_id}` : `${it.kind[0]}${it.assignment_id}`);

/** start / end: phút trong ngày (vẽ trên lưới giờ); không có = cả ngày / không rõ giờ. */
/** block: buổi dạy giữ đủ bề ngang trên lưới tuần; việc / hạn chót là chip nhỏ, trùng giờ thì nổi ở mép (week-grid placeDay). */
