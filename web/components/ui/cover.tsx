"use client";
// Ảnh bìa vẽ bằng CSS cho thẻ lớp / thẻ môn (lib/covers.ts) + hộp chọn tông màu, hoa văn.
// Bấm từ thẻ vào trang chi tiết: ảnh bìa "bay" từ thẻ thành dải đầu trang (View Transition dùng chung tên cover-<id>).
import {
  BadgeCheck, BookOpen, Building2, ConciergeBell, Globe, HeartHandshake, Lightbulb, Megaphone, Microscope,
  MonitorSmartphone, Palette as PaletteIcon, PenLine, Search, ShoppingBag, Sparkles, Target, TrendingUp, Truck, type LucideIcon,
} from "lucide-react";
import { lazy, Suspense, useState, ViewTransition, type ReactNode } from "react";
import { coverFor, hash, plain, useCoverPicks } from "@/lib/covers";
import { cx } from "./cx";

// Hộp chọn chỉ tải khi bấm nút (không nặng thêm lần mở trang)
const CoverPicker = lazy(() => import("./cover-picker"));

const ICONS: Record<string, LucideIcon> = {
  ai: Sparkles, crm: HeartHandshake, brand: BadgeCheck, kenh: Truck, "dau-tu": TrendingUp, "du-an": Target,
  "noi-dung": PenLine, seo: Search, "dich-vu": ConciergeBell, "ban-hang": ShoppingBag, "nghien-cuu": Microscope,
  "truyen-thong": Megaphone, so: MonitorSmartphone, "quoc-te": Globe, "doanh-nghiep": Building2, marketing: Lightbulb, khac: BookOpen,
};

type Props = {
  /** id lớp / thư mục: khoá lưu lựa chọn + tên chuyển cảnh */
  id: string;
  seed: string;
  name: string;
  className?: string;
  /** Biểu tượng to hay nhỏ (thẻ hay dải đầu trang) */
  size?: "card" | "band";
  /** Xem thử một lựa chọn (hộp chọn); bỏ trống = lựa chọn đã lưu */
  pick?: string | null;
  /** false: không tham gia chuyển cảnh (ảnh xem thử) */
  morph?: boolean;
  children?: ReactNode;
};

/** Ảnh bìa. children (mã lớp, nhãn…) đặt đè lên, chữ trắng. */
export function CoverArt({ id, seed, name, className, size = "card", pick, morph = true, children }: Props) {
  const picks = useCoverPicks();
  const c = coverFor(seed, name, pick === undefined ? picks[id] : pick);
  const Icon = ICONS[c.topic] ?? BookOpen;
  const tilt = (hash(plain(seed || name)) % 24) - 12;
  const art = (
      <div className={cx("cover relative isolate overflow-hidden text-[#fff]", className)} style={c.style}>
        <Icon
          aria-hidden
          strokeWidth={1.25}
          className={cx("cover-icon pointer-events-none absolute text-[#fff]/30", size === "band" ? "-right-3 -bottom-8 h-32 w-32 sm:right-6" : "-right-4 -bottom-6 h-28 w-28")}
          style={{ rotate: `${tilt}deg` }}
        />
        <span aria-hidden className="cover-gloss pointer-events-none absolute inset-0" />
        {children}
      </div>
  );
  if (!morph) return art;
  return (
    <ViewTransition name={`cover-${id}`} share="cover-morph" default="none">
      {art}
    </ViewTransition>
  );
}

/** Nút nhỏ "Đổi ảnh bìa" (đặt trong ảnh bìa) + hộp chọn. */
export function CoverButton({ id, seed, name, label }: { id: string; seed: string; name: string; label: string }) {
  const [open, setOpen] = useState(false);
  // Bọc lại để bấm / gõ phím trong hộp chọn không lan ra thẻ (thẻ thư mục mở khi bấm)
  return (
    <span className="contents" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
      <button
        type="button"
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setOpen(true);
        }}
        aria-label={`Đổi ảnh bìa ${label}`}
        title="Đổi ảnh bìa"
        className="relative z-[3] grid h-9 w-9 place-items-center rounded-full bg-[#000]/25 text-[#fff] opacity-90 transition-[opacity,background-color] hover:bg-[#000]/40 focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-[#fff]/80 focus-visible:outline-none md:h-8 md:w-8 md:opacity-0 md:group-hover:opacity-100"
      >
        <PaletteIcon size={15} aria-hidden />
      </button>
      {open && (
        <Suspense fallback={null}>
          <CoverPicker id={id} seed={seed} name={name} label={label} onClose={() => setOpen(false)} />
        </Suspense>
      )}
    </span>
  );
}
