"use client";
// Phần vẽ kết quả dùng chung cho màn chiếu (to) và trang sinh viên (gọn): cột bình chọn, đám mây từ,
// thẻ câu hỏi mở, danh sách hỏi đáp, bảng xếp hạng. Chỉ transform / opacity / width khi đổi số (≤ 0,3 giây).
import { Check, ThumbsUp, Trophy } from "lucide-react";
import { letter, type LiveOption } from "@/lib/live";
import { cx } from "../ui";

/** Màu đặc cho 8 lựa chọn (chữ trắng), giống khối màu Thời khoá biểu; không dùng lớp màu Tailwind vì bảng màu bị đảo. */
export const OPTION_COLORS = ["#0f766e", "#2563eb", "#d97706", "#db2777", "#7c3aed", "#059669", "#dc2626", "#0891b2"];

export function Bars({ rows, correct, hideCounts, big }: {
  rows: { id: string; label: string; n: number; pct: number }[];
  correct?: string[] | null;
  hideCounts?: boolean;
  big?: boolean;
}) {
  const max = Math.max(1, ...rows.map((r) => r.n));
  return (
    <ul className={cx("w-full", big ? "space-y-4" : "space-y-2")}>
      {rows.map((r, i) => {
        const right = correct?.includes(r.id);
        const dim = correct && correct.length > 0 && !right;
        return (
          <li key={r.id} className={cx("transition-opacity duration-300", dim && "opacity-45")}>
            <div className={cx("mb-1 flex items-baseline justify-between gap-3", big ? "text-2xl" : "text-sm")}>
              <span className="flex min-w-0 items-center gap-2 font-medium text-slate-50">
                <span className={cx("grid shrink-0 place-items-center rounded-md font-bold text-[#fff]", big ? "h-9 w-9 text-lg" : "h-6 w-6 text-xs")}
                  style={{ background: OPTION_COLORS[i % OPTION_COLORS.length] }}>{letter(i)}</span>
                <span className="truncate">{r.label}</span>
                {right && <Check className="shrink-0 text-emerald-300" size={big ? 30 : 18} aria-label="Đáp án đúng" />}
              </span>
              {!hideCounts && (
                <span className="shrink-0 tabular-nums text-slate-300">
                  <b className="text-slate-50">{r.n}</b> · {r.pct}%
                </span>
              )}
            </div>
            <div className={cx("overflow-hidden rounded-full bg-white/[0.07]", big ? "h-8" : "h-3")}>
              <div
                className="h-full origin-left rounded-full transition-[width] duration-300 ease-out"
                style={{ width: hideCounts ? "0%" : `${Math.max(r.n ? 2 : 0, (r.n / max) * 100)}%`, background: OPTION_COLORS[i % OPTION_COLORS.length] }}
              />
            </div>
          </li>
        );
      })}
    </ul>
  );
}

const CLOUD_SIZE = ["", "text-lg", "text-2xl", "text-3xl", "text-5xl", "text-6xl"];
const CLOUD_SIZE_SMALL = ["", "text-sm", "text-base", "text-lg", "text-2xl", "text-3xl"];

export function Cloud({ words, big }: { words: { word: string; n: number; size: number }[]; big?: boolean }) {
  if (!words.length) return <Empty big={big}>Chưa có từ nào</Empty>;
  return (
    <div className={cx("flex flex-wrap items-center justify-center", big ? "gap-x-6 gap-y-3" : "gap-x-3 gap-y-1")}>
      {words.map((w, i) => (
        <span key={w.word} title={`${w.n} lần`}
          className={cx("font-bold leading-tight transition-transform duration-300", (big ? CLOUD_SIZE : CLOUD_SIZE_SMALL)[w.size])}
          style={{ color: OPTION_COLORS[i % OPTION_COLORS.length] }}>
          {w.word}
        </span>
      ))}
    </div>
  );
}

export function OpenCards({ items, big }: { items: { id: string; text: string }[]; big?: boolean }) {
  if (!items.length) return <Empty big={big}>Chưa có câu trả lời</Empty>;
  return (
    <div className={cx("grid gap-3", big ? "grid-cols-2 lg:grid-cols-3 xl:grid-cols-4" : "grid-cols-1")}>
      {items.map((x, i) => (
        <div key={x.id} className={cx("mirror rounded-2xl border-l-4 p-3 text-slate-50", big ? "text-xl" : "text-sm")}
          style={{ borderLeftColor: OPTION_COLORS[i % OPTION_COLORS.length] }}>
          {x.text}
        </div>
      ))}
    </div>
  );
}

export function QaList({ items, big, onVote, onToggle, voted }: {
  items: { id: string; body: string; votes: number; answered: boolean; hidden?: boolean; mine?: boolean }[];
  big?: boolean;
  voted?: Set<string>;
  onVote?: (id: string) => void;
  onToggle?: (id: string, field: "answered" | "hidden") => void;
}) {
  if (!items.length) return <Empty big={big}>Chưa có câu hỏi</Empty>;
  return (
    <ul className={cx("w-full", big ? "space-y-3" : "space-y-2")}>
      {items.map((q) => (
        <li key={q.id} className={cx("mirror flex items-start gap-3 rounded-2xl p-3", q.answered && "opacity-55", q.hidden && "border-dashed opacity-40")}>
          <button type="button" disabled={!onVote || q.mine} onClick={() => onVote?.(q.id)}
            aria-label={voted?.has(q.id) ? "Bỏ thích" : "Thích câu hỏi này"} aria-pressed={voted?.has(q.id)}
            className={cx("flex shrink-0 flex-col items-center rounded-xl px-2 py-1 tabular-nums",
              big ? "min-w-16 text-2xl" : "min-w-12 text-sm",
              voted?.has(q.id) ? "bg-[var(--accent)] text-[#fff]" : "bg-white/[0.06] text-slate-200",
              onVote && !q.mine && "active:scale-95")}>
            <ThumbsUp size={big ? 22 : 16} aria-hidden />
            <b>{q.votes}</b>
          </button>
          <div className="min-w-0 flex-1">
            <p className={cx("break-words text-slate-50", big ? "text-2xl" : "text-sm")}>{q.body}</p>
            <div className="mt-1 flex flex-wrap gap-2 text-xs text-slate-400">
              {q.mine && <span>Câu của bạn</span>}
              {q.answered && <span className="text-emerald-300">Đã trả lời</span>}
              {q.hidden && <span>Đang ẩn với sinh viên</span>}
            </div>
          </div>
          {onToggle && (
            <div className="flex shrink-0 flex-col gap-1 text-xs">
              <button type="button" onClick={() => onToggle(q.id, "answered")} className="rounded-lg border border-white/15 px-2 py-1 text-slate-200 hover:border-[var(--accent)]">
                {q.answered ? "Chưa trả lời" : "Đã trả lời"}
              </button>
              <button type="button" onClick={() => onToggle(q.id, "hidden")} className="rounded-lg border border-white/15 px-2 py-1 text-slate-200 hover:border-[var(--accent)]">
                {q.hidden ? "Hiện lại" : "Ẩn"}
              </button>
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}

export function Leaderboard({ rows, big, limit = 10 }: { rows: { id: string; name: string; points: number; rank: number; right: number }[]; big?: boolean; limit?: number }) {
  const top = rows.filter((r) => r.points > 0).slice(0, limit);
  if (!top.length) return <Empty big={big}>Chưa có ai được điểm</Empty>;
  return (
    <ol className={cx("w-full", big ? "space-y-2" : "space-y-1")}>
      {top.map((r) => (
        <li key={r.id} className={cx("mirror flex items-center gap-3 rounded-2xl px-4", big ? "py-3 text-2xl" : "py-2 text-sm")}>
          <span className={cx("grid shrink-0 place-items-center rounded-full font-bold tabular-nums",
            big ? "h-11 w-11" : "h-7 w-7", r.rank <= 3 ? "text-[#fff]" : "bg-white/[0.07] text-slate-200")}
            style={r.rank <= 3 ? { background: ["#d97706", "#64748b", "#b45309"][r.rank - 1] } : undefined}>
            {r.rank === 1 ? <Trophy size={big ? 22 : 14} aria-label="Hạng 1" /> : r.rank}
          </span>
          <span className="min-w-0 flex-1 truncate font-medium text-slate-50">{r.name}</span>
          <span className="shrink-0 text-slate-400">{r.right} câu đúng</span>
          <b className="w-24 shrink-0 text-right tabular-nums text-slate-50">{r.points}</b>
        </li>
      ))}
    </ol>
  );
}

function Empty({ children, big }: { children: string; big?: boolean }) {
  return <p className={cx("py-8 text-center text-slate-400", big ? "text-2xl" : "text-sm")}>{children}</p>;
}

/** Danh sách lựa chọn khi chưa ai trả lời (màn chiếu). */
export function OptionList({ options, big }: { options: LiveOption[]; big?: boolean }) {
  return (
    <div className={cx("grid gap-3", options.length > 2 && "sm:grid-cols-2")}>
      {options.map((o, i) => (
        <div key={o.id} className={cx("flex items-center gap-3 rounded-2xl px-4 font-semibold text-[#fff]", big ? "py-5 text-3xl" : "py-3 text-base")}
          style={{ background: OPTION_COLORS[i % OPTION_COLORS.length] }}>
          <span className="opacity-80">{letter(i)}</span>
          {o.label}
        </div>
      ))}
    </div>
  );
}
