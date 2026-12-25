"use client";
// Cảnh nền khung chào Tổng quan (25/12/2026, thầy Kiên muốn ảnh thật chất lượng cao kiểu mẫu Mossline thay cho cảnh vẽ bằng code).
// - Ảnh thật từ Unsplash (lib/hero-scene.ts), tải sau khi trang hiện (fetchPriority thấp), hiện mờ dần; trong lúc chờ là nền
//   cùng tông màu với ảnh. Không làm nặng JS: ảnh do trình duyệt tải trực tiếp từ CDN, cỡ theo màn hình.
// - Chuyển động: ảnh trôi + phóng rất chậm (Ken Burns), lệch nhẹ theo con trỏ (parallax, chỉ khi có chuột), lớp sương mây
//   trôi ngang ở các cảnh ban ngày. Chỉ transform / opacity; đứng yên khi Giảm chuyển động hoặc mức hiệu ứng Nhẹ / Tắt.
import { useEffect, useRef, useState } from "react";
import { photoUrl, type Scene } from "@/lib/hero-scene";

export function HeroScene({ scene }: { scene: Scene }) {
  const ref = useRef<HTMLDivElement>(null);
  const [loaded, setLoaded] = useState<string | null>(null);

  // Parallax theo con trỏ: ghi biến CSS --px / --py trên khung (mỗi khung hình tối đa một lần), không render lại React
  useEffect(() => {
    const el = ref.current?.parentElement;
    if (!el || !matchMedia("(hover: hover) and (pointer: fine)").matches) return;
    let raf = 0;
    const move = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width - 0.5;
      const y = (e.clientY - r.top) / r.height - 0.5;
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        el.style.setProperty("--px", x.toFixed(3));
        el.style.setProperty("--py", y.toFixed(3));
      });
    };
    const leave = () => {
      el.style.setProperty("--px", "0");
      el.style.setProperty("--py", "0");
    };
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerleave", leave);
    return () => {
      cancelAnimationFrame(raf);
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerleave", leave);
    };
  }, []);

  const ready = loaded === scene.photo;
  return (
    <div ref={ref} aria-hidden className="scene" style={{ background: `radial-gradient(120% 90% at 70% 30%, ${scene.tint}cc, #0b1026)` }}>
      <div className="scene-photo-wrap">
        {/* eslint-disable-next-line @next/next/no-img-element -- ảnh ngoài (CDN Unsplash), không qua bộ tối ưu ảnh của Vercel */}
        <img
          key={scene.photo}
          src={photoUrl(scene.photo, 1600)}
          srcSet={[960, 1600, 2400].map((w) => `${photoUrl(scene.photo, w)} ${w}w`).join(", ")}
          sizes="(max-width: 1400px) 100vw, 1400px"
          alt=""
          decoding="async"
          fetchPriority="low"
          onLoad={() => setLoaded(scene.photo)}
          className={`scene-photo ${ready ? "is-ready" : ""}`}
        />
      </div>
      {scene.mist && (
        <>
          <i className="scene-mist" />
          <i className="scene-mist scene-mist-b" />
        </>
      )}
      {/* Màn tối bên trái và đáy để chữ chào, câu trích dẫn luôn đọc rõ */}
      <i className="absolute inset-0 bg-[linear-gradient(90deg,rgba(2,6,23,0.66)_0%,rgba(2,6,23,0.32)_48%,rgba(2,6,23,0)_78%),linear-gradient(0deg,rgba(2,6,23,0.55)_0%,rgba(2,6,23,0)_45%)]" />
    </div>
  );
}

export function PhotoCredit({ scene }: { scene: Scene }) {
  return (
    <span className="pointer-events-none absolute bottom-2 left-5 z-[1] text-[10px] text-[#fff]/55 sm:left-7">
      Ảnh: {scene.by} / Unsplash
    </span>
  );
}
