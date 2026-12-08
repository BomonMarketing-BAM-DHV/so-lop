import type { ButtonHTMLAttributes } from "react";
import { cx } from "./cx";

type Variant = "primary" | "secondary" | "ghost" | "danger";
export function GalaxyButton({ variant = "primary", className, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
  const v = {
    primary:
      "sheen bg-gradient-to-r from-cyan-500 to-violet-600 text-white shadow-[0_8px_24px_rgba(6,182,212,0.25)] hover:from-cyan-400 hover:to-violet-500 disabled:from-slate-600 disabled:to-slate-600 disabled:shadow-none",
    secondary: "mirror text-slate-100 hover:bg-white/[0.08] disabled:text-slate-500",
    ghost: "text-slate-300 hover:bg-white/[0.07] hover:text-white disabled:text-slate-600",
    danger: "bg-rose-600/90 text-white hover:bg-rose-500 disabled:bg-rose-900",
  }[variant];
  return (
    <button
      {...p}
      className={cx(
        "inline-flex items-center justify-center gap-2 rounded-xl px-3.5 py-2 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/60 disabled:cursor-not-allowed",
        v,
        className,
      )}
    />
  );
}
