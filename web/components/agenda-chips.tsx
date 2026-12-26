"use client";
// Thẻ nhỏ của một mục lịch (buổi dạy, nghỉ, hạn chót, điểm, việc). Tách khỏi calendar.tsx (26/12/2026) để Tổng quan và Lớp học
// không phải tải cả thời khoá biểu.
// Thời khoá biểu tuần / tháng. Kính tối đặc, không hiệu ứng theo từng ô (CLAUDE.md §7.3).
import { CalendarClock, FileCheck2, ListTodo, MapPin } from "lucide-react";
import Link from "next/link";
import { createContext, useContext } from "react";
import { sessionHref, vnTime, type AgendaItem } from "@/lib/agenda";
import { slotText } from "@/lib/schedule";
import { cx } from "./ui";

export const DOW = ["Thứ 2", "Thứ 3", "Thứ 4", "Thứ 5", "Thứ 6", "Thứ 7", "Chủ nhật"];
export const dm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

const subText = (it: AgendaItem) =>
  it.sub ? (it.sub.role === "in" ? ` · Dạy thay cho ${it.sub.name}` : ` · Nhờ ${it.sub.name} dạy thay`) : "";

export function SessionChip({ it, compact }: { it: AgendaItem; compact?: boolean }) {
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
export function CancelChip({ it, compact }: { it: AgendaItem; compact?: boolean }) {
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
