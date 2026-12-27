// Thanh tiến độ buổi dạy: mỗi buổi một vạch (đã dạy · hôm nay · nghỉ chờ bù · đã xếp bù · chưa dạy).
// Dùng ở thẻ lớp (Lớp học) và đầu trang lớp. Số liệu từ lib/session-progress.ts.
import { shortDate } from "@/lib/schedule";
import type { SegState, SessionProgress } from "@/lib/session-progress";
import { cx } from "./ui";

// Mã màu cố định cho hổ phách (bảng màu Tailwind bị đảo ở chế độ sáng, xem CLAUDE.md §7).
const SEG: Record<SegState, string> = {
  done: "bg-[var(--accent)]",
  today: "bg-[var(--accent)]/45 ring-1 ring-inset ring-[var(--accent)]",
  wait: "bg-[repeating-linear-gradient(135deg,#d97706_0_3px,#fcd34d_3px_6px)]",
  makeup: "bg-[#d97706]/15 ring-1 ring-inset ring-[#d97706]",
  todo: "bg-[var(--ink)]/[0.08]",
};
const LABEL: Record<SegState, string> = { done: "đã dạy", today: "hôm nay", wait: "nghỉ, chờ bù", makeup: "đã xếp bù", todo: "chưa dạy" };

const nos = (a: number[]) => a.map((n) => `B${n}`).join(", ");

export function nextLabel(p: SessionProgress) {
  if (!p.next) return null;
  return `${p.next.makeup ? `Bù B${p.next.no}` : `Buổi ${p.next.no}`} · ${shortDate(p.next.date)}`;
}

export function SessionProgressBar({ p, compact = false, className }: { p: SessionProgress; compact?: boolean; className?: string }) {
  const pct = Math.round((p.taught / p.total) * 100);
  const makeups = p.segs.filter((s) => s.state === "makeup").map((s) => s.no);
  return (
    <div className={className}>
      <div className={cx("flex items-baseline justify-between gap-2", compact ? "text-[11px]" : "text-xs")}>
        <span className="text-[var(--ink-3)]">
          Đã dạy <span className={cx("font-semibold tabular-nums text-[var(--ink)]", !compact && "text-sm")}>{p.taught}/{p.total}</span> buổi
          {!compact && <span className="tabular-nums"> · {pct}%</span>}
        </span>
        {p.waiting.length > 0 && (
          <span className="shrink-0 rounded-full bg-[#d97706]/12 px-2 py-0.5 font-medium text-[#b45309]" title={`Nghỉ chưa xếp bù: ${nos(p.waiting)}`}>
            {p.waiting.length} buổi chờ bù
          </span>
        )}
      </div>
      <div className={cx("mt-1 flex gap-[2px]", compact ? "h-1.5" : "h-2.5")} role="img"
        aria-label={`Đã dạy ${p.taught} trên ${p.total} buổi${p.waiting.length ? `, ${p.waiting.length} buổi nghỉ chờ bù` : ""}`}>
        {p.segs.map((s) => (
          <span key={s.no} className={cx("min-w-0 flex-1 rounded-[2px]", SEG[s.state])}
            title={`Buổi ${s.no}: ${LABEL[s.state]}${s.date ? ` · ${shortDate(s.date)}` : ""}`} />
        ))}
      </div>
      {!compact && (p.waiting.length > 0 || makeups.length > 0) && (
        <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-[var(--ink-3)]">
          {p.waiting.length > 0 && <span><span className="mr-1 inline-block h-2 w-3 rounded-[2px] align-middle bg-[repeating-linear-gradient(135deg,#d97706_0_3px,#fcd34d_3px_6px)]" aria-hidden />Chờ bù: {nos(p.waiting)}</span>}
          {makeups.length > 0 && <span><span className="mr-1 inline-block h-2 w-3 rounded-[2px] align-middle bg-[#d97706]/15 ring-1 ring-inset ring-[#d97706]" aria-hidden />Đã xếp bù: {makeups.map((n) => `B${n} (${shortDate(p.segs[n - 1].date)})`).join(", ")}</span>}
        </div>
      )}
    </div>
  );
}
