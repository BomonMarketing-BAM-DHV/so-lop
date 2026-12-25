import type { ButtonHTMLAttributes } from "react";
import { cx } from "./cx";

type Variant = "primary" | "secondary" | "ghost" | "danger";
export function GalaxyButton({ variant = "primary", className, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
  const v = {
    primary:
      "bg-[var(--accent)] text-[#fff] shadow-[0_1px_2px_rgba(15,23,42,0.12),inset_0_1px_0_rgba(255,255,255,0.12)] hover:bg-[var(--accent-hover)] hover:shadow-[0_6px_16px_-6px_rgba(15,118,110,0.55)] disabled:bg-[#b9bcc2] disabled:shadow-none",
    secondary: "mirror text-slate-100 hover:border-[#0f766e]/50 hover:bg-[#0f766e]/[0.05] disabled:text-slate-500",
    // Nút phụ cũng có khung mảnh để thấy rõ đâu là chỗ bấm (24/12/2026)
    ghost: "border border-white/10 text-slate-300 hover:border-[#0f766e]/45 hover:bg-[#0f766e]/[0.05] hover:text-white disabled:border-white/5 disabled:text-slate-600",
    danger: "bg-[#be123c] text-[#fff] hover:bg-[#9f1239] disabled:bg-[#e8b4be]",
  }[variant];
  return (
    <button
      {...p}
      className={cx(
        "inline-flex items-center justify-center gap-2 rounded-xl px-3.5 py-2 text-sm font-medium transition-[color,background-color,border-color,box-shadow,transform] duration-[var(--dur-2)] ease-[var(--ease-out)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-ring)] focus-visible:ring-offset-1 focus-visible:ring-offset-[#fff] enabled:active:scale-[0.97] enabled:active:duration-[var(--dur-1)] disabled:cursor-not-allowed",
        v,
        className,
      )}
    />
  );
}
