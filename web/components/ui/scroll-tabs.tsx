"use client";
// Thanh tab cuộn ngang: vệt mờ + mũi tên ở mép khi còn tab bị khuất; tự cuộn tới tab đang chọn.
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { cx } from "./cx";

/** wrap: điện thoại xếp các tab thành nhiều hàng chia đều (dùng cho thanh ít mục, ≤ 6), không phải vuốt ngang. */
export function ScrollTabs({ label, active, tablist, wrap, className, children }: { label: string; active: string; tablist?: boolean; wrap?: boolean; className?: string; children: ReactNode }) {
  const ref = useRef<HTMLElement>(null);
  const [edge, setEdge] = useState({ left: false, right: false });
  const measure = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    setEdge({ left: el.scrollLeft > 4, right: el.scrollLeft + el.clientWidth < el.scrollWidth - 4 });
  }, []);
  useEffect(() => {
    measure();
    const el = ref.current;
    el?.querySelector<HTMLElement>("[aria-current], [aria-selected=\"true\"]")?.scrollIntoView({ block: "nearest", inline: "nearest" });
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [active, measure]);
  const nudge = (d: number) => ref.current?.scrollBy({ left: d * ref.current.clientWidth * 0.7, behavior: "smooth" });
  return (
    <div className={cx("relative", className)}>
      <nav ref={ref} onScroll={measure} className={cx("mirror flex gap-1 overflow-x-auto rounded-2xl p-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden", wrap && "max-sm:flex-wrap max-sm:[&>*]:flex-[1_1_auto] max-sm:[&>*]:justify-center")} aria-label={label} role={tablist ? "tablist" : undefined}>
        {children}
      </nav>
      {edge.left && (
        <button type="button" onClick={() => nudge(-1)} aria-label="Xem các mục bên trái"
          className="absolute inset-y-0 left-0 flex w-10 items-center justify-start rounded-l-2xl bg-gradient-to-r from-galaxy-panel via-galaxy-panel/85 to-transparent pl-1 text-slate-200">
          <ChevronLeft size={18} />
        </button>
      )}
      {edge.right && (
        <button type="button" onClick={() => nudge(1)} aria-label="Xem thêm các mục bên phải"
          className="absolute inset-y-0 right-0 flex w-10 items-center justify-end rounded-r-2xl bg-gradient-to-l from-galaxy-panel via-galaxy-panel/85 to-transparent pr-1 text-slate-200">
          <ChevronRight size={18} />
        </button>
      )}
    </div>
  );
}
