"use client";
// Tương tác riêng của giao diện Neon (31/12/2026, thầy Kiên: "không muốn chỉ đổi mỗi hiệu ứng Neon… thay đổi cách trỏ chuột,
// cách các nội dung, các khối tương tác"). Theo mẫu Cyber Neon thầy gửi: thẻ nghiêng 3D theo con trỏ, nội dung hiện dần kiểu
// "tan biến" (mờ + nhoè → rõ), nút chính hút nhẹ về phía con trỏ, bấm thì loé vòng sáng, con trỏ riêng (chấm + vòng neon).
// Chỉ tải khi đang ở giao diện Neon (app-shell.tsx, next/dynamic). Không canvas, không thư viện: một vòng requestAnimationFrame
// chỉ chạy khi chuột đang di chuyển, mọi thứ vẽ bằng transform / opacity / thuộc tính rotate, translate.
//  - Máy không có chuột (điện thoại, máy tính bảng): không có con trỏ riêng, không nghiêng, không hút; vẫn có hiện dần.
//  - Giảm chuyển động (máy) hoặc mức hiệu ứng Nhẹ / Tắt (Cài đặt): tắt hết, chỉ giữ con trỏ riêng ở dạng đứng yên.
//  - Khi có hộp thoại (<dialog> nằm trên cùng): trả về con trỏ thường, vì con trỏ riêng không vẽ được lên trên hộp thoại.
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

const INTERACTIVE = "a[href], button:not(:disabled), [role='button'], [role='tab'], [role='radio'], summary, select, label:has(> input[type='checkbox']), label:has(> input[type='radio'])";
const TEXTY = "input:not([type='checkbox']):not([type='radio']):not([type='range']), textarea, [contenteditable='true']";
// Thẻ được nghiêng: thẻ kính thường + thẻ bấm được; bỏ bảng dày (mirror-dense), thẻ đã có nghiêng riêng (.spot, .tilt)
const TILTABLE = ".mirror:not(.mirror-dense):not(.spot):not(.tilt), .lift:not(.spot):not(.tilt)";
const MAGNETIC = ".bg-\\[var\\(--accent\\)\\], [class~='bg-[#0f766e]']";
const REVEAL = ".mirror, .spot, .hero-tile";

export default function NeonFx() {
  const dot = useRef<HTMLDivElement>(null);
  const ring = useRef<HTMLDivElement>(null);
  const path = usePathname();

  // Con trỏ + nghiêng thẻ + nút hút
  useEffect(() => {
    const root = document.documentElement;
    const fine = matchMedia("(hover: hover) and (pointer: fine)").matches;
    if (!fine || !dot.current || !ring.current) return;
    const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches || !!root.dataset.fx;
    const d = dot.current;
    const r = ring.current;
    let x = -100, y = -100, rx = -100, ry = -100, raf = 0, seen = false;
    let tilted: HTMLElement | null = null;
    let magnet: HTMLElement | null = null;

    const frame = () => {
      raf = 0;
      d.style.transform = `translate3d(${x}px, ${y}px, 0)`;
      if (still()) { rx = x; ry = y; } else { rx += (x - rx) * 0.22; ry += (y - ry) * 0.22; }
      r.style.transform = `translate3d(${rx}px, ${ry}px, 0)`;
      if (Math.abs(x - rx) > 0.3 || Math.abs(y - ry) > 0.3) raf = requestAnimationFrame(frame);
    };
    const kick = () => { if (!raf) raf = requestAnimationFrame(frame); };
    const release = (el: HTMLElement | null, props: string[], cls: string) => {
      if (!el) return;
      for (const p of props) el.style.removeProperty(p);
      el.classList.remove(cls);
    };

    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      x = e.clientX; y = e.clientY;
      const t = e.target instanceof Element ? e.target : null;
      // Hộp thoại đang mở: dùng con trỏ thường
      const modal = !!document.querySelector("dialog[open]");
      root.classList.toggle("neon-cursor-on", !modal);
      if (!seen) { seen = true; rx = x; ry = y; }
      root.classList.toggle("neon-cursor-link", !!t?.closest(INTERACTIVE));
      root.classList.toggle("neon-cursor-text", !!t?.closest(TEXTY));
      kick();
      if (still() || modal) return;

      // Nghiêng thẻ (chỉ thẻ vừa phải, không nghiêng khung lớn như bảng điểm / lịch tuần)
      const card = t?.closest<HTMLElement>(TILTABLE) ?? null;
      if (card !== tilted) { release(tilted, ["--ntx", "--nty"], "neon-tilting"); tilted = null; }
      if (card) {
        const b = card.getBoundingClientRect();
        if (b.height <= 420 && b.width <= 960) {
          tilted = card;
          card.classList.add("neon-tilting");
          card.style.setProperty("--ntx", ((x - b.left) / b.width - 0.5).toFixed(3));
          card.style.setProperty("--nty", ((y - b.top) / b.height - 0.5).toFixed(3));
        }
      }
      // Nút chính hút nhẹ về phía con trỏ (tối đa 4px)
      const btn = t?.closest<HTMLElement>(MAGNETIC) ?? null;
      if (btn !== magnet) { release(magnet, ["--nmx", "--nmy"], "neon-magnet"); magnet = null; }
      if (btn) {
        const b = btn.getBoundingClientRect();
        if (b.height <= 72 && b.width <= 420) {
          magnet = btn;
          btn.classList.add("neon-magnet");
          btn.style.setProperty("--nmx", `${(((x - b.left) / b.width - 0.5) * 8).toFixed(1)}px`);
          btn.style.setProperty("--nmy", `${(((y - b.top) / b.height - 0.5) * 6).toFixed(1)}px`);
        }
      }
    };
    const onDown = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      root.classList.add("neon-cursor-down");
      if (still() || document.querySelector("dialog[open]")) return;
      // Vòng sáng loé ra ở chỗ bấm
      const p = document.createElement("span");
      p.className = "neon-burst";
      p.setAttribute("aria-hidden", "true");
      p.style.left = `${e.clientX}px`;
      p.style.top = `${e.clientY}px`;
      document.body.appendChild(p);
      p.addEventListener("animationend", () => p.remove(), { once: true });
      setTimeout(() => p.remove(), 900);
    };
    const onUp = () => root.classList.remove("neon-cursor-down");
    const onLeave = (e: MouseEvent) => { if (!e.relatedTarget) root.classList.remove("neon-cursor-on"); };

    addEventListener("pointermove", onMove, { passive: true });
    addEventListener("pointerdown", onDown, { passive: true });
    addEventListener("pointerup", onUp, { passive: true });
    document.addEventListener("mouseout", onLeave);
    return () => {
      removeEventListener("pointermove", onMove);
      removeEventListener("pointerdown", onDown);
      removeEventListener("pointerup", onUp);
      document.removeEventListener("mouseout", onLeave);
      cancelAnimationFrame(raf);
      release(tilted, ["--ntx", "--nty"], "neon-tilting");
      release(magnet, ["--nmx", "--nmy"], "neon-magnet");
      root.classList.remove("neon-cursor-on", "neon-cursor-link", "neon-cursor-text", "neon-cursor-down");
    };
  }, []);

  // Nội dung hiện dần: thẻ mới xuất hiện (vừa tải xong dữ liệu, mở trang khác) thì "tan biến" vào; thẻ ở dưới màn hình
  // chờ tới khi cuộn tới. Mỗi thẻ chỉ một lần.
  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches || document.documentElement.dataset.fx) return;
    const done = new WeakSet<Element>();
    let batch = 0;
    const show = (el: Element) => {
      el.classList.remove("neon-await");
      (el as HTMLElement).style.setProperty("--neon-delay", `${Math.min(batch++, 8) * 45}ms`);
      el.classList.add("neon-reveal");
      el.addEventListener("animationend", () => { el.classList.remove("neon-reveal"); (el as HTMLElement).style.removeProperty("--neon-delay"); }, { once: true });
    };
    const io = new IntersectionObserver((list) => {
      batch = 0;
      for (const en of list) if (en.isIntersecting) { io.unobserve(en.target); show(en.target); }
    }, { rootMargin: "0px 0px -6% 0px" });
    const scan = (first: boolean) => {
      batch = 0;
      for (const el of document.querySelectorAll(REVEAL)) {
        if (done.has(el) || el.closest("dialog, header, aside, nav")) continue;
        done.add(el);
        const b = el.getBoundingClientRect();
        if (b.top > innerHeight) { el.classList.add("neon-await"); io.observe(el); }
        else if (!first) show(el);
      }
    };
    let pending = 0;
    const mo = new MutationObserver(() => { if (!pending) pending = requestAnimationFrame(() => { pending = 0; scan(false); }); });
    scan(true);
    mo.observe(document.body, { childList: true, subtree: true });
    return () => {
      mo.disconnect();
      io.disconnect();
      cancelAnimationFrame(pending);
      for (const el of document.querySelectorAll(".neon-await")) el.classList.remove("neon-await");
    };
  }, [path]);

  return (
    <div aria-hidden className="neon-cursor">
      <div ref={ring} className="neon-cursor-ring" />
      <div ref={dot} className="neon-cursor-dot" />
    </div>
  );
}
