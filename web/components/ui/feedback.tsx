import type { ReactNode } from "react";
import { cx } from "./cx";

/** Khối xám nhấp nháy giữ chỗ cho nội dung đang tải (giảm nhảy trang). */
export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden className={cx("rounded-lg bg-white/[0.07] motion-safe:animate-pulse", className)} />;
}

/** Đang tải: vòng quay nhỏ + chữ, kèm vài dòng giữ chỗ (lines = 0 để chỉ hiện chữ). */
export function Spinner({ label = "Đang tải…", lines = 3 }: { label?: string; lines?: number }) {
  return (
    <div className="space-y-3 p-4" role="status" aria-live="polite">
      <div className="flex items-center gap-2 text-sm text-slate-400">
        <span className="h-4 w-4 shrink-0 rounded-full border-2 border-white/20 border-t-cyan-300 motion-safe:animate-spin" aria-hidden />
        {label}
      </div>
      {lines > 0 && (
        <div className="space-y-2">
          {Array.from({ length: lines }, (_, i) => (
            <Skeleton key={i} className={cx("h-4", ["w-3/4", "w-full", "w-5/6", "w-2/3"][i % 4])} />
          ))}
        </div>
      )}
    </div>
  );
}

export function ErrorText({ children }: { children: ReactNode }) {
  if (!children) return null;
  return <p className="rounded-xl border border-rose-400/30 bg-rose-500/10 px-3 py-2 text-sm text-rose-200" role="alert">{children}</p>;
}
export function Notice({ children }: { children: ReactNode }) {
  if (!children) return null;
  return <p className="rounded-xl border border-emerald-400/30 bg-emerald-500/10 px-3 py-2 text-sm text-emerald-200">{children}</p>;
}
