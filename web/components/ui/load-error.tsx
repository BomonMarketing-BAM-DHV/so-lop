"use client";
import { RotateCw, WifiOff } from "lucide-react";
import type { ReactNode } from "react";

/** Tải dữ liệu thất bại: nói rõ lỗi và cho bấm "Tải lại" (mặc định tải lại cả trang). */
export function LoadError({ children, onRetry }: { children: ReactNode; onRetry?: () => void }) {
  return (
    <div className="space-y-3 rounded-2xl border border-rose-400/30 bg-rose-500/10 p-4 text-sm" role="alert">
      <p className="flex items-center gap-2 font-medium text-rose-100"><WifiOff size={16} aria-hidden /> Chưa tải được dữ liệu</p>
      {children && <p className="text-rose-200/90">{children}</p>}
      <button
        type="button"
        onClick={onRetry ?? (() => window.location.reload())}
        className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-white/[0.08] px-4 font-medium text-slate-50 ring-1 ring-inset ring-white/15 hover:bg-white/[0.14] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/60"
      >
        <RotateCw size={15} aria-hidden /> Tải lại
      </button>
    </div>
  );
}
