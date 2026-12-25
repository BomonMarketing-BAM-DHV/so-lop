"use client";
// Ảnh nền khung chào Tổng quan (components/welcome-hero.tsx): ảnh thật từ Unsplash (lib/hero-scene.ts).
// - Máy tính: ảnh ngang theo bề rộng màn hình. Điện thoại: ảnh dọc cắt sẵn quanh điểm chính của cảnh (nhẹ hơn trên 4G).
// - Trong lúc tải: ảnh rất nhỏ (~1 KB) làm mờ phủ nền, rồi ảnh thật hiện mờ dần. Tải sau khi trang hiện (fetchPriority thấp).
// - Ảnh phóng + trôi rất chậm (Ken Burns, CSS). Lệch theo con trỏ / cuộn / nghiêng máy do lớp bọc ngoài lo (.hero-depth-1).
import { useState } from "react";
import { photoUrl, photoUrlPortrait, type Scene } from "@/lib/hero-scene";

export function HeroScene({ scene }: { scene: Scene }) {
  const [loaded, setLoaded] = useState<string | null>(null);
  const pos = `${scene.fx * 100}% ${scene.fy * 100}%`;
  return (
    <div aria-hidden className="absolute inset-0" style={{ background: `radial-gradient(120% 90% at 70% 30%, ${scene.tint}, #0b1026)` }}>
      {/* eslint-disable-next-line @next/next/no-img-element -- ảnh xem trước rất nhỏ (CDN Unsplash), làm mờ */}
      <img key={`${scene.photo}-lq`} src={photoUrl(scene.photo, 48)} alt="" className="scene-lqip" style={{ objectPosition: pos }} />
      <picture key={scene.photo}>
        <source media="(max-width: 767px)" srcSet={[540, 828, 1170].map((w) => `${photoUrlPortrait(scene, w)} ${w}w`).join(", ")} sizes="100vw" />
        <img
          src={photoUrl(scene.photo, 1920)}
          srcSet={[1280, 1920, 2560, 3200].map((w) => `${photoUrl(scene.photo, w)} ${w}w`).join(", ")}
          sizes="100vw"
          alt=""
          decoding="async"
          fetchPriority="low"
          onLoad={() => setLoaded(scene.photo)}
          className={`scene-photo ${loaded === scene.photo ? "is-ready" : ""}`}
          style={{ objectPosition: pos }}
        />
      </picture>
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
