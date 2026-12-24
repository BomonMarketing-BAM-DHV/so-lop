"use client";
// Thẻ kính gập / mở được (Cài đặt lớp…): tiêu đề + tóm tắt 1 dòng, bấm để mở.
// defaultOpen chỉ dùng lúc đầu: dữ liệu tải xong đổi tóm tắt cũng không tự gập / mở lại.
import { ChevronDown, type LucideIcon } from "lucide-react";
import { useState, type ReactNode } from "react";
import { cx } from "./cx";

export function FoldCard({ icon: Icon, title, summary, hint, defaultOpen, className, children }: {
  icon: LucideIcon; title: string; summary?: ReactNode; hint?: ReactNode; defaultOpen?: boolean; className?: string; children: ReactNode;
}) {
  const [open, setOpen] = useState(!!defaultOpen);
  return (
    <details open={open} onToggle={(e) => setOpen(e.currentTarget.open)} className={cx("group mirror h-fit min-w-0 rounded-2xl transition-colors hover:border-[#0f766e]/40", className)}>
      <summary className="flex min-h-12 cursor-pointer list-none items-center gap-2 rounded-2xl px-4 py-3 hover:bg-[#0f766e]/[0.04] [&::-webkit-details-marker]:hidden">
        <Icon size={18} className="shrink-0 text-cyan-300" aria-hidden />
        <span className="min-w-0 font-semibold text-slate-50">{title}</span>
        <span className="min-w-0 flex-1 truncate pl-2 text-right text-xs text-slate-400 group-open:invisible">{summary}</span>
        <ChevronDown size={18} className="shrink-0 text-slate-400 transition-transform group-open:rotate-180" aria-hidden />
      </summary>
      <div className="px-4 pb-4">
        {hint && <p className="mb-3 text-xs text-slate-400">{hint}</p>}
        {children}
      </div>
    </details>
  );
}
