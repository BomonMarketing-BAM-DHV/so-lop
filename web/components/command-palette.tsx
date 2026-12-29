"use client";
// Ô lệnh Ctrl K (26/12/2026, giao diện mới): gõ vài chữ để mở trang, mở lớp hoặc làm việc hay dùng.
// Tìm không dấu ("thoi khoa" khớp "Thời khoá biểu"). Mũi tên lên / xuống để chọn, Enter để mở, Esc để đóng.
// Danh sách lớp lấy một lần rồi nhớ trong phiên (lib/swr.ts); không tìm sinh viên để khỏi tải dữ liệu cá nhân.
import { AnimatePresence, m as motion } from "framer-motion";
import { ArrowRight, CalendarOff, CalendarPlus, CornerDownLeft, LayoutGrid, ListPlus, MonitorPlay, Presentation, Search, Settings, type LucideIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { sb } from "@/lib/supabase/client";
import { peek, swr } from "@/lib/swr";
import type { NavItem } from "./app-shell";
import { cx } from "./ui";

type Cmd = { id: string; label: string; hint?: string; group: "Trang" | "Lớp học" | "Việc hay dùng"; icon: LucideIcon; href: string };

type PaletteClass = { id: string; section_code: string; label: string | null; courses: { name: string } | null; semesters: { code: string; is_current: boolean | null } | null };

const ACTIONS: Cmd[] = [
  { id: "a-len-lop", label: "Lên lớp hôm nay", hint: "Điểm danh, QR, gọi tên", group: "Việc hay dùng", icon: Presentation, href: "/len-lop" },
  { id: "a-tuong-tac", label: "Tương tác trên lớp", hint: "Bình chọn, đám mây từ, câu đố, hỏi đáp kiểu Mentimeter", group: "Việc hay dùng", icon: MonitorPlay, href: "/tuong-tac" },
  { id: "a-nghi-bu", label: "Báo nghỉ / dạy bù", group: "Việc hay dùng", icon: CalendarOff, href: "/lich/nghi-bu" },
  { id: "a-viec", label: "Thêm việc của tôi", group: "Việc hay dùng", icon: ListPlus, href: "/viec" },
  { id: "a-lich", label: "Xem thời khoá biểu tuần này", group: "Việc hay dùng", icon: CalendarPlus, href: "/lich" },
  { id: "a-cai-dat", label: "Cài đặt cá nhân", hint: "Giao diện sáng / tối, thông báo, lịch", group: "Việc hay dùng", icon: Settings, href: "/cai-dat" },
];

/** Bỏ dấu tiếng Việt, chữ thường: so khớp khi gõ không dấu. */
export function fold(s: string) {
  return s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d").replace(/Đ/g, "d").toLowerCase();
}

/** Mọi từ gõ vào đều phải có trong nhãn hoặc gợi ý (không dấu, không phân biệt hoa thường). */
export function matches(q: string, ...texts: (string | null | undefined)[]) {
  const hay = fold(texts.filter(Boolean).join(" "));
  return fold(q).split(/\s+/).filter(Boolean).every((w) => hay.includes(w));
}

async function fetchPaletteClasses() {
  const { data, error } = await sb()
    .from("classes")
    .select("id, section_code, label, courses(name), semesters(code, is_current)")
    .order("created_at", { ascending: false })
    .limit(300);
  if (error) throw error;
  return (data ?? []) as unknown as PaletteClass[];
}

export function CommandPalette({ nav, onClose }: { nav: NavItem[]; onClose: () => void }) {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [sel, setSel] = useState(0);
  const [classes, setClasses] = useState<PaletteClass[]>(() => peek<PaletteClass[]>("palette:classes") ?? []);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);

  useEffect(() => swr("palette:classes", fetchPaletteClasses, setClasses), []);
  useEffect(() => {
    input.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const all = useMemo<Cmd[]>(() => {
    const pages: Cmd[] = nav.map((n) => ({ id: `p-${n.href}`, label: n.label, group: "Trang", icon: n.icon, href: n.href }));
    // Lớp của học kỳ hiện tại lên trước
    const sorted = [...classes].sort((a, b) => Number(!!b.semesters?.is_current) - Number(!!a.semesters?.is_current));
    const cls: Cmd[] = sorted.map((c) => ({
      id: `c-${c.id}`,
      label: c.courses?.name ? `${c.courses.name}` : c.section_code,
      hint: [c.section_code, c.label, c.semesters?.code].filter(Boolean).join(" · "),
      group: "Lớp học",
      icon: LayoutGrid,
      href: `/lop/${c.id}`,
    }));
    return [...pages, ...ACTIONS, ...cls];
  }, [nav, classes]);

  const shown = useMemo(() => {
    if (!q.trim()) return [...all.filter((c) => c.group !== "Lớp học"), ...all.filter((c) => c.group === "Lớp học").slice(0, 6)];
    return all.filter((c) => matches(q, c.label, c.hint)).slice(0, 40);
  }, [all, q]);
  const cur = Math.min(sel, Math.max(0, shown.length - 1));

  useEffect(() => {
    list.current?.querySelector(`[data-i="${cur}"]`)?.scrollIntoView({ block: "nearest" });
  }, [cur]);

  function run(c: Cmd | undefined) {
    if (!c) return;
    onClose();
    router.push(c.href);
  }

  let lastGroup = "";
  return (
    <AnimatePresence>
      <motion.div
        key="ov"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.12 }}
        className="fixed inset-0 z-50 flex items-start justify-center bg-[#0b0d10]/40 px-3 pt-[12vh] backdrop-blur-[2px]"
        onPointerDown={(e) => e.target === e.currentTarget && onClose()}
        role="dialog"
        aria-modal="true"
        aria-label="Tìm nhanh"
      >
        <motion.div
          initial={{ opacity: 0, y: -10, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ type: "spring", stiffness: 520, damping: 38 }}
          className="w-full max-w-xl overflow-hidden rounded-2xl border border-[var(--line)] bg-galaxy-900 shadow-[var(--shadow-3)]"
        >
          <div className="flex items-center gap-3 border-b border-[var(--line)] px-4">
            <Search size={18} aria-hidden className="shrink-0 text-slate-400" />
            <input
              ref={input}
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                setSel(0);
              }}
              onKeyDown={(e) => {
                if (e.key === "ArrowDown") {
                  e.preventDefault();
                  setSel(Math.min(cur + 1, shown.length - 1));
                } else if (e.key === "ArrowUp") {
                  e.preventDefault();
                  setSel(Math.max(cur - 1, 0));
                } else if (e.key === "Enter") {
                  e.preventDefault();
                  run(shown[cur]);
                }
              }}
              placeholder="Gõ tên lớp, mã lớp, trang hoặc việc cần làm…"
              aria-label="Tìm lớp, trang hoặc lệnh"
              aria-controls="palette-list"
              aria-activedescendant={shown[cur] ? `pal-${shown[cur].id}` : undefined}
              className="h-14 min-w-0 flex-1 bg-transparent text-[16px] text-slate-50 outline-none placeholder:text-slate-500"
            />
            <kbd className="hidden rounded-md border border-[var(--line)] px-1.5 py-0.5 text-[11px] text-slate-400 sm:inline">Esc</kbd>
          </div>
          <ul ref={list} id="palette-list" role="listbox" className="max-h-[min(60vh,26rem)] overflow-y-auto p-2">
            {shown.length === 0 && <li className="px-3 py-8 text-center text-sm text-slate-400">Không thấy kết quả cho “{q}”.</li>}
            {shown.map((c, i) => {
              const head = c.group !== lastGroup ? c.group : null;
              lastGroup = c.group;
              const Icon = c.icon;
              return (
                <li key={c.id} role="presentation">
                  {head && <div className="px-3 pt-3 pb-1 text-xs font-medium text-slate-400">{head}</div>}
                  <div
                    id={`pal-${c.id}`}
                    role="option"
                    aria-selected={i === cur}
                    data-i={i}
                    onPointerMove={() => i !== cur && setSel(i)}
                    onClick={() => run(c)}
                    className={cx("flex cursor-pointer items-center gap-3 rounded-xl px-3 py-2.5 text-sm", i === cur ? "bg-[var(--accent-soft)] text-slate-50" : "text-slate-200")}
                  >
                    <span className={cx("grid h-8 w-8 shrink-0 place-items-center rounded-lg", i === cur ? "bg-[#0f766e] text-[#fff]" : "bg-white/[0.05] text-slate-300")}>
                      <Icon size={16} aria-hidden />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{c.label}</span>
                      {c.hint && <span className="block truncate text-xs text-slate-400">{c.hint}</span>}
                    </span>
                    {i === cur ? <CornerDownLeft size={15} aria-hidden className="shrink-0 text-slate-400" /> : <ArrowRight size={15} aria-hidden className="shrink-0 text-slate-500 opacity-0" />}
                  </div>
                </li>
              );
            })}
          </ul>
          <div className="flex items-center gap-4 border-t border-[var(--line)] px-4 py-2 text-[11px] text-slate-400">
            <span>↑ ↓ để chọn</span>
            <span>Enter để mở</span>
            <span className="ml-auto">Ctrl K để mở nhanh từ bất cứ đâu</span>
          </div>
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
}
