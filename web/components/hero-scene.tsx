"use client";
// Ảnh nền khung chào Tổng quan (components/welcome-hero.tsx): ảnh thật từ Unsplash (lib/hero-scene.ts), tải sau khi trang hiện
// (fetchPriority thấp), hiện mờ dần, trong lúc chờ là nền cùng tông màu. Ảnh phóng + trôi rất chậm (Ken Burns, CSS).
// Lệch theo con trỏ / cuộn do lớp bọc ngoài lo (.hero-depth-1).
import { useState } from "react";
import { photoUrl, type Scene } from "@/lib/hero-scene";

export function HeroScene({ scene }: { scene: Scene }) {
  const [loaded, setLoaded] = useState<string | null>(null);
  return (
    <div aria-hidden className="absolute inset-0" style={{ background: `radial-gradient(120% 90% at 70% 30%, ${scene.tint}, #0b1026)` }}>
      {/* eslint-disable-next-line @next/next/no-img-element -- ảnh ngoài (CDN Unsplash), không qua bộ tối ưu ảnh của Vercel */}
      <img
        key={scene.photo}
        src={photoUrl(scene.photo, 1920)}
        srcSet={[960, 1600, 2400, 3200].map((w) => `${photoUrl(scene.photo, w)} ${w}w`).join(", ")}
        sizes="100vw"
        alt=""
        decoding="async"
        fetchPriority="low"
        onLoad={() => setLoaded(scene.photo)}
        className={`scene-photo ${loaded === scene.photo ? "is-ready" : ""}`}
      />
    </div>
  );
}

export function PhotoCredit({ scene }: { scene: Scene }) {
  return (
    <span className="pointer-events-none absolute bottom-3 left-6 z-[1] hidden text-[11px] text-[#fff]/55 sm:block sm:left-12 lg:left-20">
      Ảnh: {scene.by} / Unsplash
    </span>
  );
}
