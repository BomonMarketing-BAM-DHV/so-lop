import type { ReactNode } from "react";
import { cx } from "./cx";

export type Tone = "slate" | "cyan" | "violet" | "amber" | "rose" | "emerald" | "blue" | "red" | "green";
const TONES: Record<Tone, string> = {
  slate: "bg-white/[0.06] text-slate-200 ring-white/15",
  cyan: "bg-cyan-400/10 text-cyan-200 ring-cyan-300/30",
  blue: "bg-cyan-400/10 text-cyan-200 ring-cyan-300/30",
  violet: "bg-violet-400/10 text-violet-200 ring-violet-300/30",
  amber: "bg-amber-400/10 text-amber-200 ring-amber-300/30",
  rose: "bg-rose-400/10 text-rose-200 ring-rose-300/30",
  red: "bg-rose-400/10 text-rose-200 ring-rose-300/30",
  emerald: "bg-emerald-400/10 text-emerald-200 ring-emerald-300/30",
  green: "bg-emerald-400/10 text-emerald-200 ring-emerald-300/30",
};

/** Nhãn ánh hologram: nền mờ + viền phát sáng nhẹ. */
export function HoloBadge({ tone = "slate", children, className }: { tone?: Tone; children: ReactNode; className?: string }) {
  return (
    <span className={cx("inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset", TONES[tone], className)}>
      {children}
    </span>
  );
}
