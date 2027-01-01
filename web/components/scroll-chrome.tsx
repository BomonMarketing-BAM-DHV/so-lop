"use client";
// 02/01/2027 (học từ tienbuibds.vn): thanh trên thu thành thanh nổi bo tròn khi cuộn + nút quay lên đầu trang.
import { ArrowUp } from "lucide-react";
import { useEffect, useState } from "react";
import { cx } from "./ui";
import { useMotionLevel } from "./ui/motion";

/** true khi trang đã cuộn quá `px` điểm ảnh. Chỉ đổi state khi vượt ngưỡng (không vẽ lại theo từng lần cuộn). */
export function useScrolled(px: number) {
  const [on, setOn] = useState(false);
  useEffect(() => {
    let raf = 0;
    const read = () => {
      raf = 0;
      setOn(window.scrollY > px);
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(read);
    };
    read();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      if (raf) cancelAnimationFrame(raf);
    };
  }, [px]);
  return on;
}

/** Nút tròn góc dưới bên phải, hiện khi đã cuộn xuống quá một màn hình. Điện thoại: nằm trên thanh dưới đáy. */
export function BackToTop() {
  const show = useScrolled(700);
  const { still } = useMotionLevel();
  return (
    <button
      type="button"
      aria-label="Lên đầu trang"
      title="Lên đầu trang"
      tabIndex={show ? 0 : -1}
      aria-hidden={!show}
      onClick={() => window.scrollTo({ top: 0, behavior: still ? "auto" : "smooth" })}
      className={cx(
        "back-to-top fixed right-[max(1rem,env(safe-area-inset-right))] bottom-[calc(5rem+env(safe-area-inset-bottom))] z-30 grid h-11 w-11 place-items-center rounded-full border border-[var(--line)] bg-[var(--surface)] text-[var(--ink)] shadow-[var(--shadow-3)] hover:text-[var(--accent)] md:right-6 md:bottom-6",
        show ? "opacity-100" : "pointer-events-none translate-y-3 opacity-0",
      )}
    >
      <ArrowUp size={18} aria-hidden />
    </button>
  );
}
