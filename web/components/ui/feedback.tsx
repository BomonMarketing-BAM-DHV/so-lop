import type { ReactNode } from "react";

export function Spinner({ label = "Đang tải…" }: { label?: string }) {
  return (
    <div className="flex items-center gap-2 p-6 text-sm text-slate-400" role="status">
      <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/20 border-t-cyan-300" />
      {label}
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
