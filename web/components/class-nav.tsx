"use client";
// Thanh mục của trang lớp (24/12/2026): hàng trên là 5 nhóm việc (Hôm nay · Lên lớp · Bài & điểm · Sinh viên & nhóm ·
// Lớp & cài đặt), hàng dưới là các mục trong nhóm đang mở. Mỗi ô bấm đều có khung viền, sáng lên khi rê chuột / chạm,
// nhóm và mục đang mở tô đậm. Điện thoại: 5 nhóm nằm gọn 1 hàng (biểu tượng + chữ ngắn), mục con xuống dòng, không phải vuốt ngang.
import { BookOpen, ClipboardList, Settings2, SlidersHorizontal, Sun, Users, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { CLASS_GROUPS, groupOf } from "@/lib/class-nav";
import { cx } from "./ui";

export type NavItem = { key: string; label: string; icon?: LucideIcon; badge?: ReactNode };

const GROUP_ICONS: Record<string, LucideIcon> = { "hom-nay": Sun, "len-lop": BookOpen, diem: ClipboardList, sv: Users, lop: Settings2 };

export function ClassNav({ items, active, onGroup, onSelect, onCustomize, groupBadges }: {
  items: readonly NavItem[];
  active: string;
  onGroup: (group: string) => void;
  onSelect: (tab: string) => void;
  onCustomize: () => void;
  groupBadges?: Record<string, ReactNode>;
}) {
  const cur = groupOf(active);
  const groups = CLASS_GROUPS.filter((g) => g.tabs.some((t) => items.some((i) => i.key === t)));
  const curGroup = groups.find((g) => g.key === cur) ?? groups[0];
  const subs = items.filter((i) => curGroup?.tabs.includes(i.key));
  return (
    <nav aria-label="Các mục của lớp" className="space-y-2">
      <div className="grid grid-cols-5 gap-1.5 sm:flex sm:gap-2">
        {groups.map((g) => {
          const on = g.key === curGroup?.key;
          const Icon = GROUP_ICONS[g.key] ?? Sun;
          return (
            <button
              key={g.key}
              type="button"
              onClick={() => onGroup(g.key)}
              data-class-group={g.key}
              aria-current={on ? "page" : undefined}
              title={g.hint}
              className={cx(
                "tap relative flex min-h-14 flex-col items-center justify-center gap-1 rounded-xl border px-1 py-1.5 text-center text-[11px] leading-tight font-medium sm:min-h-11 sm:flex-1 sm:flex-row sm:gap-2 sm:px-3 sm:text-sm",
                on
                  ? "border-[#0f766e] bg-[#0f766e] text-[#fff] shadow-[0_1px_3px_rgba(15,118,110,0.35)]"
                  : "border-white/15 bg-white/[0.02] text-slate-100 hover:border-[#0f766e]/60 hover:bg-[#0f766e]/[0.06]",
              )}
            >
              <Icon size={18} className={cx("shrink-0", on ? "text-[#fff]" : "text-[#0f766e]")} aria-hidden />
              <span className="sm:hidden">{g.short}</span>
              <span className="hidden sm:inline">{g.label}</span>
              {groupBadges?.[g.key] && <span className="absolute -top-1.5 -right-1 sm:static">{groupBadges[g.key]}</span>}
            </button>
          );
        })}
      </div>

      <div className="flex items-start gap-2">
        {subs.length > 1 ? (
          <ul className="flex min-w-0 flex-1 flex-wrap gap-1.5" aria-label={`Mục trong ${curGroup?.label}`}>
            {subs.map((t) => {
              const on = t.key === active;
              const Icon = t.icon;
              return (
                <li key={t.key}>
                  <button
                    type="button"
                    onClick={() => onSelect(t.key)}
                    aria-current={on ? "page" : undefined}
                    className={cx(
                      "tap inline-flex min-h-10 items-center gap-1.5 rounded-lg border px-3 py-1.5 text-sm",
                      on
                        ? "border-[#0f766e]/70 bg-[#0f766e]/10 font-semibold text-[#115e59] ring-1 ring-inset ring-[#0f766e]/40"
                        : "border-white/15 bg-white/[0.02] text-slate-200 hover:border-[#0f766e]/50 hover:bg-[#0f766e]/[0.05] hover:text-slate-50",
                    )}
                  >
                    {Icon && <Icon size={15} className={on ? "text-[#0f766e]" : "text-slate-400"} aria-hidden />}
                    {t.label}
                    {t.badge}
                  </button>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="min-w-0 flex-1 self-center text-xs text-slate-400">{curGroup?.hint}</p>
        )}
        <button
          type="button"
          onClick={onCustomize}
          title="Đổi tên, thứ tự, ẩn các mục"
          aria-label="Tuỳ chỉnh các mục của lớp"
          className="tap grid h-10 w-10 shrink-0 place-items-center rounded-lg border border-white/15 text-slate-300 hover:border-[#0f766e]/50 hover:bg-[#0f766e]/[0.05] hover:text-slate-50"
        >
          <SlidersHorizontal size={16} aria-hidden />
        </button>
      </div>
    </nav>
  );
}
