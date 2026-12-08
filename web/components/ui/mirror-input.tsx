import type { InputHTMLAttributes, ReactNode, SelectHTMLAttributes, TextareaHTMLAttributes } from "react";
import { cx } from "./cx";

const FIELD =
  "w-full rounded-xl border border-white/15 bg-white/[0.05] px-3 py-2 text-sm text-slate-50 placeholder:text-slate-500 outline-none transition-colors focus:border-cyan-400/70 focus:bg-white/[0.08] focus:ring-2 focus:ring-cyan-400/25";

export function MirrorInput({ className, ...p }: InputHTMLAttributes<HTMLInputElement>) {
  return <input {...p} className={cx(FIELD, className)} />;
}
export function MirrorTextarea({ className, ...p }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea {...p} className={cx(FIELD, "min-h-20", className)} />;
}
export function MirrorSelect({ className, ...p }: SelectHTMLAttributes<HTMLSelectElement>) {
  return <select {...p} className={cx(FIELD, "[&>option]:bg-galaxy-panel", className)} />;
}
export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block space-y-1">
      <span className="text-sm font-medium text-slate-200">{label}</span>
      {children}
      {hint && <span className="block text-xs text-slate-400">{hint}</span>}
    </label>
  );
}
