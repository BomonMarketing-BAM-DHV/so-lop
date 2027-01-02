"use client";
// 02/01/2027 (thầy Kiên: "dạng như macbook hoặc những giọt nước đưa vào tự nó bung ra… Làm cả giọt nước"):
// thanh menu bên trái trên máy tính có chuột.
// - Kiểu Dock macOS: biểu tượng dưới con trỏ phóng to, hai mục bên cạnh to theo ít hơn (chỉ transform, hàng không đổi
//   kích thước nên bấm vẫn trúng). Menu chỉ có biểu tượng thì hiện nhãn tên trang bên phải mục đang rê.
// - Giọt nước: một khối mềm "bung ra" ở mục đang rê, kèm một giọt nhỏ chạy theo con trỏ; hai khối dính nhau
//   kiểu chất lỏng (bộ lọc SVG gooey trên một lớp nhỏ sau các mục, không phủ nội dung).
// Chỉ chạy khi có chuột; điện thoại / màn hình cảm ứng không tải phần này. Giảm chuyển động / mức Nhẹ / Tắt:
// không phóng to, không giọt nước, chỉ giữ nhãn tên trang (hiện ngay, không chuyển động).
import { useEffect, useRef, useState, type RefObject } from "react";
import { createPortal } from "react-dom";
import { useMotionLevel } from "./ui/motion";

const GOO_ID = "dock-goo";
/** Độ phóng to tối đa của biểu tượng và độ rộng vùng ảnh hưởng (px). */
const MAX = 0.55;
const SIGMA = 34;

export function DockFx({ navRef }: { navRef: RefObject<HTMLElement | null> }) {
  const { still } = useMotionLevel();
  const pillRef = useRef<HTMLSpanElement>(null);
  const dropRef = useRef<HTMLSpanElement>(null);
  const [tip, setTip] = useState<{ label: string; x: number; y: number } | null>(null);

  useEffect(() => {
    const nav = navRef.current;
    if (!nav) return;
    if (!still) nav.classList.add("dock-on");
    let raf = 0;
    let py = 0;
    let inside = false;
    let lastTip = "";
    const showTip = (t: { label: string; x: number; y: number } | null) => {
      const key = t ? `${t.label}|${Math.round(t.x)}|${Math.round(t.y)}` : "";
      if (key === lastTip) return;
      lastTip = key;
      setTip(t);
    };
    const links = () => Array.from(nav.querySelectorAll<HTMLAnchorElement>(":scope > a"));
    const frame = () => {
      raf = 0;
      if (!inside) return;
      const navBox = nav.getBoundingClientRect();
      let best: HTMLAnchorElement | null = null;
      let bestD = Infinity;
      for (const a of links()) {
        const r = a.getBoundingClientRect();
        const d = py - (r.top + r.height / 2);
        if (Math.abs(d) < bestD && py >= r.top - 2 && py <= r.bottom + 2) { best = a; bestD = Math.abs(d); }
        if (!still) a.style.setProperty("--dock-s", (1 + MAX * Math.exp(-(d * d) / (2 * SIGMA * SIGMA))).toFixed(3));
      }
      const pill = pillRef.current;
      const drop = dropRef.current;
      if (!still && pill && drop) {
        if (best) {
          const r = best.getBoundingClientRect();
          pill.style.transform = `translateY(${r.top - navBox.top}px) scale(1)`;
          pill.style.opacity = "1";
        }
        drop.style.transform = `translateY(${py - navBox.top - 11}px) scale(1)`;
        drop.style.opacity = "1";
      }
      const label = best?.querySelector<HTMLElement>("[data-dock-label]");
      if (best && label && getComputedStyle(label).display === "none") {
        const r = best.getBoundingClientRect();
        const right = (nav.closest("aside") ?? nav).getBoundingClientRect().right;
        showTip({ label: best.getAttribute("title") ?? label.textContent ?? "", x: right + 10, y: r.top + r.height / 2 });
      } else showTip(null);
    };
    const move = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      py = e.clientY;
      if (!inside) {
        inside = true;
        // Vào thanh: khối nước bung ra từ nhỏ ngay tại mục đang rê
        const pill = pillRef.current;
        const a = (e.target as Element | null)?.closest?.("a");
        if (!still && pill && a && nav.contains(a)) {
          const top = a.getBoundingClientRect().top - nav.getBoundingClientRect().top;
          pill.style.transition = "none";
          pill.style.transform = `translateY(${top}px) scale(0.3)`;
          pill.getBoundingClientRect();
          pill.style.transition = "";
        }
      }
      if (!raf) raf = requestAnimationFrame(frame);
    };
    const leave = () => {
      inside = false;
      cancelAnimationFrame(raf);
      raf = 0;
      for (const a of links()) a.style.removeProperty("--dock-s");
      const pill = pillRef.current;
      const drop = dropRef.current;
      if (pill) { pill.style.opacity = "0"; pill.style.transform = pill.style.transform.replace(/scale\([^)]*\)/, "scale(0.4)"); }
      if (drop) { drop.style.opacity = "0"; drop.style.transform = drop.style.transform.replace(/scale\([^)]*\)/, "scale(0.2)"); }
      showTip(null);
    };
    const hide = () => showTip(null);
    nav.addEventListener("pointermove", move);
    nav.addEventListener("pointerleave", leave);
    nav.addEventListener("pointerdown", hide);
    nav.parentElement?.addEventListener("scroll", leave, { passive: true });
    return () => {
      leave();
      nav.classList.remove("dock-on");
      nav.removeEventListener("pointermove", move);
      nav.removeEventListener("pointerleave", leave);
      nav.removeEventListener("pointerdown", hide);
      nav.parentElement?.removeEventListener("scroll", leave);
    };
  }, [navRef, still]);

  return (
    <>
      {!still && (
        <span aria-hidden className="dock-goo" style={{ filter: `url(#${GOO_ID})` }}>
          <svg width="0" height="0" className="absolute">
            <filter id={GOO_ID} x="-50%" y="-20%" width="200%" height="140%">
              <feGaussianBlur in="SourceGraphic" stdDeviation="5" result="b" />
              <feColorMatrix in="b" mode="matrix" values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 18 -8" />
            </filter>
          </svg>
          <span ref={pillRef} className="dock-pill" />
          <span ref={dropRef} className="dock-drop" />
        </span>
      )}
      {tip && typeof document !== "undefined" &&
        createPortal(
          <span role="tooltip" className={still ? "dock-tip dock-tip-still" : "dock-tip"} style={{ left: tip.x, top: tip.y }}>
            {tip.label}
          </span>,
          document.body,
        )}
    </>
  );
}
