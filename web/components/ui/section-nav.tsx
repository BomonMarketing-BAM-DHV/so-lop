"use client";
// Thanh mục dùng chung cho trang nhiều mục (lớp học phần 11 mục, bộ môn 8 mục).
// Máy tính / máy tính bảng: thanh tab cuộn ngang có biểu tượng (ScrollTabs).
// Điện thoại: một nút lớn ghi mục đang mở; bấm thì hiện bảng chọn mọi mục dạng lưới ở đáy màn hình,
// không phải vuốt ngang tìm mục bị khuất (rà soát giao diện 24/12/2026).
import { Check, ChevronDown, LayoutGrid, X, type LucideIcon } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { cx } from "./cx";
import { ScrollTabs } from "./scroll-tabs";

export type SectionItem = { key: string; label: string; icon?: LucideIcon; badge?: ReactNode };

export function SectionNav({ label, items, active, onSelect, tablist, className }: {
  label: string; items: readonly SectionItem[]; active: string; onSelect: (key: string) => void; tablist?: boolean; className?: string;
}) {
  const cur = items.find((t) => t.key === active) ?? items[0];
  const [open, setOpen] = useState(false);
  const CurIcon = cur?.icon ?? LayoutGrid;
  const idx = Math.max(0, items.findIndex((t) => t.key === cur?.key));
  return (
    <div className={cx("min-w-0", className)}>
      <ScrollTabs label={label} active={active} tablist={tablist} className="hidden sm:block">
        {items.map((t) => {
          const on = t.key === cur?.key;
          const Icon = t.icon;
          return (
            <button
              key={t.key}
              type="button"
              role={tablist ? "tab" : undefined}
              aria-selected={tablist ? on : undefined}
              aria-current={!tablist && on ? "page" : undefined}
              onClick={() => onSelect(t.key)}
              className={cx(
                "inline-flex min-h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl px-3 py-1.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/60",
                on ? "bg-violet-500/25 text-violet-50 ring-1 ring-inset ring-violet-300/40" : "text-slate-200 ring-1 ring-inset ring-white/10 hover:bg-white/[0.06] hover:text-white hover:ring-[#0f766e]/45",
              )}
            >
              {/* Biểu tượng chỉ hiện ở màn hình rất rộng, để laptop (~1400px) vẫn thấy đủ các mục trên 1 hàng */}
              {Icon && <Icon size={15} className={cx("hidden 2xl:block", on ? "text-violet-100" : "text-slate-400")} aria-hidden />}
              {t.label}
              {t.badge}
            </button>
          );
        })}
      </ScrollTabs>

      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        aria-label={`${label}: đang mở ${cur?.label}. Bấm để chọn mục khác`}
        className="mirror flex min-h-12 w-full items-center gap-3 rounded-2xl px-3 py-2 text-left sm:hidden"
      >
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-violet-500/20 text-violet-100"><CurIcon size={18} aria-hidden /></span>
        <span className="min-w-0 flex-1">
          <span className="block text-[11px] uppercase tracking-wide text-slate-400">Mục {idx + 1}/{items.length}</span>
          <span className="flex items-center gap-1.5 truncate text-base font-semibold text-slate-50">{cur?.label}{cur?.badge}</span>
        </span>
        <span className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-white/[0.06] px-2.5 py-1.5 text-sm text-slate-200">
          Mục khác <ChevronDown size={15} aria-hidden />
        </span>
      </button>
      <SectionSheet open={open} onClose={() => setOpen(false)} title={label} items={items} active={cur?.key ?? ""} onSelect={(k) => { setOpen(false); onSelect(k); }} />
    </div>
  );
}

/** Bảng chọn mục ở đáy màn hình (điện thoại): lưới 3 cột, mỗi ô có biểu tượng + tên đủ chữ. */
function SectionSheet({ open, onClose, title, items, active, onSelect }: {
  open: boolean; onClose: () => void; title: string; items: readonly SectionItem[]; active: string; onSelect: (key: string) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
      className="m-0 mt-auto max-h-[85dvh] w-full max-w-none overflow-visible bg-transparent p-0 text-slate-50"
    >
      {open && (
        <div className="mirror-dense rounded-t-3xl px-3 pt-2 pb-[calc(env(safe-area-inset-bottom)+0.75rem)]">
          <div className="mx-auto mb-1 h-1 w-10 rounded-full bg-white/20" aria-hidden />
          <div className="flex items-center justify-between px-1 pb-2">
            <h2 className="text-base font-semibold">{title}</h2>
            <button type="button" onClick={onClose} aria-label="Đóng" className="grid h-11 w-11 place-items-center rounded-xl text-slate-400 hover:bg-white/10 hover:text-white"><X size={18} /></button>
          </div>
          <ul className="grid grid-cols-3 gap-2">
            {items.map((t) => {
              const on = t.key === active;
              const Icon = t.icon ?? LayoutGrid;
              return (
                <li key={t.key}>
                  <button
                    type="button"
                    onClick={() => onSelect(t.key)}
                    aria-current={on ? "page" : undefined}
                    className={cx(
                      "relative flex h-full min-h-20 w-full flex-col items-center justify-center gap-1.5 rounded-2xl px-1.5 py-2.5 text-center text-[13px] leading-tight",
                      on ? "bg-violet-500/25 font-semibold text-violet-50 ring-1 ring-inset ring-violet-300/50" : "bg-white/[0.04] text-slate-100 ring-1 ring-inset ring-white/10 active:bg-white/[0.08]",
                    )}
                  >
                    <Icon size={20} className={on ? "text-violet-100" : "text-cyan-300"} aria-hidden />
                    <span className="break-words">{t.label}</span>
                    {on && <Check size={14} className="absolute top-1.5 right-1.5 text-violet-100" aria-hidden />}
                    {t.badge && <span className="absolute top-1.5 left-1.5">{t.badge}</span>}
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </dialog>
  );
}
