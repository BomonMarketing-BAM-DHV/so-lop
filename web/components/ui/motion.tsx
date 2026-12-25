"use client";
// Chuyển động dùng chung (25/12/2026, thầy Kiên: giao diện kiểu motion site mà vẫn nhanh).
// - LazyMotion + `m`: trang chỉ nạp phần lõi rất nhỏ; bộ tính năng (hiệu ứng, layout) tải riêng sau khi trang đã hiện.
//   Mọi chỗ dùng framer-motion viết `m.div`, không viết `motion.div` (motion.* kéo cả thư viện vào lần tải đầu).
// - Chỉ động bằng transform / opacity (card đồ hoạ lo), mỗi hiệu ứng ở trang dùng hằng ngày ≤ 0,3 giây.
// - Máy bật "Giảm chuyển động" hoặc mức hiệu ứng Nhẹ / Tắt: đứng yên (xem useMotionLevel).
import { LazyMotion, m, useReducedMotion } from "framer-motion";
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { getFx } from "@/lib/fx";

const loadFeatures = () => import("./motion-features").then((r) => r.default);

export function MotionProvider({ children }: { children: ReactNode }) {
  return <LazyMotion features={loadFeatures}>{children}</LazyMotion>;
}

/** reduce: máy bật "Giảm chuyển động". still: thêm cả mức hiệu ứng Nhẹ / Tắt trong Cài đặt → đứng yên. */
export function useMotionLevel() {
  const reduce = useReducedMotion() ?? false;
  const [calm, setCalm] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setCalm(getFx() !== "full"), 0);
    return () => clearTimeout(t);
  }, []);
  return { reduce, still: reduce || calm };
}

/** Đường cong chuẩn: ra nhanh, dừng êm (giống Linear / Apple). */
export const EASE = [0.22, 1, 0.36, 1] as const;
/** Thời lượng chuẩn (giây). */
export const DUR = { fast: 0.14, base: 0.2, slow: 0.28 } as const;

/** Thẻ hiện lên lần lượt: mờ → rõ, nổi lên 8px. i = thứ tự (trễ 40ms mỗi thẻ, tối đa 200ms). */
export function rise(i = 0, still = false) {
  if (still) return { initial: false as const };
  return {
    initial: { opacity: 0, y: 8 },
    animate: { opacity: 1, y: 0 },
    transition: { duration: DUR.slow, delay: Math.min(i, 5) * 0.04, ease: EASE },
  };
}

/** Số chạy lên từ 0 (Tổng quan). Ngắn: tối đa 0,6 giây, đứng yên khi giảm chuyển động. */
export function CountUp({ value, instant }: { value: number; instant: boolean }) {
  // Vẽ bằng requestAnimationFrame, ghi thẳng vào chữ (không render lại React từng khung hình)
  const ref = useRef<HTMLSpanElement>(null);
  const from = useRef(instant ? value : 0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const start = from.current;
    from.current = value;
    el.textContent = String(start);
    if (instant || start === value) {
      el.textContent = String(value);
      return;
    }
    const dur = Math.min(600, 300 + Math.abs(value - start) * 30);
    const t0 = performance.now();
    let raf = 0;
    const tick = (t: number) => {
      const k = Math.min(1, (t - t0) / dur);
      const e = 1 - Math.pow(1 - k, 4); // ease-out
      el.textContent = String(Math.round(start + (value - start) * e));
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, instant]);
  // Chữ số do effect ghi; React không giữ nội dung con nên không ghi đè giữa chừng
  return <span ref={ref} />;
}

export { m };
