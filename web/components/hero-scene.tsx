"use client";
// Cảnh nền chuyển động cho khung chào Tổng quan: vũ trụ & trái đất, bình minh trên núi, biển hoàng hôn, cực quang.
// Vẽ bằng SVG + CSS (không ảnh, không canvas / WebGL theo CLAUDE.md §2). Chỉ động bằng transform / opacity, vòng lặp chậm;
// máy bật "Giảm chuyển động" hoặc mức hiệu ứng Nhẹ / Tắt thì cảnh đứng yên (CSS .scene trong globals.css).
import type { SceneKey } from "@/lib/hero-scene";

/** Sao: một lớp box-shadow sinh sẵn (vị trí giả ngẫu nhiên cố định), vẽ một lần, chỉ nhấp nháy bằng opacity. */
function stars(n: number, seed: number) {
  let s = seed;
  const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  return Array.from({ length: n }, () => `${Math.round(r() * 1400)}px ${Math.round(r() * 420)}px 0 ${r() < 0.15 ? 1 : 0}px rgba(255,255,255,${(0.45 + r() * 0.55).toFixed(2)})`).join(",");
}
const STARS_A = stars(70, 7);
const STARS_B = stars(45, 99);

function StarField() {
  return (
    <>
      <i className="scene-stars" style={{ boxShadow: STARS_A }} />
      <i className="scene-stars scene-stars-b" style={{ boxShadow: STARS_B }} />
    </>
  );
}

/** Lục địa cách điệu trên một dải rộng gấp đôi quả cầu, trượt ngang = trái đất tự quay. */
function Earth() {
  const land = (dx: number) => (
    <g fill="#22c55e" fillOpacity="0.9" transform={`translate(${dx} 0)`}>
      <path d="M20 60c18-22 52-30 70-14 14 12 4 30 18 42 12 10 4 30-14 30-20 0-26 18-44 14-22-6-40-28-36-48 2-10 0-16 6-24z" />
      <path d="M140 40c20-8 46 0 54 18 6 14-8 22 0 36 8 16-6 34-26 30-16-4-20-20-34-26-14-6-18-22-12-34 4-10 8-20 18-24z" fill="#16a34a" />
      <path d="M120 150c14-6 30 2 32 16 2 12-10 26-24 22-14-4-22-30-8-38z" />
      <path d="M30 160c10-4 22 2 22 12s-12 16-20 12-12-20-2-24z" fill="#15803d" />
    </g>
  );
  return (
    <div className="scene-earth" aria-hidden>
      <svg viewBox="0 0 200 200" className="absolute inset-0 h-full w-full">
        <defs>
          <clipPath id="earth-clip">
            <circle cx="100" cy="100" r="100" />
          </clipPath>
        </defs>
        <g clipPath="url(#earth-clip)">
          <rect width="200" height="200" fill="#1d4ed8" />
          <g className="scene-earth-land">
            {land(0)}
            {land(200)}
          </g>
          <g className="scene-clouds-earth" fill="#fff" fillOpacity="0.35">
            <ellipse cx="60" cy="40" rx="30" ry="6" />
            <ellipse cx="150" cy="120" rx="36" ry="7" />
            <ellipse cx="260" cy="40" rx="30" ry="6" />
            <ellipse cx="350" cy="120" rx="36" ry="7" />
          </g>
        </g>
        <circle cx="100" cy="100" r="100" fill="url(#earth-shade)" />
        <defs>
          <radialGradient id="earth-shade" cx="0.32" cy="0.3" r="0.85">
            <stop offset="0" stopColor="#fff" stopOpacity="0.25" />
            <stop offset="0.5" stopColor="#000" stopOpacity="0" />
            <stop offset="1" stopColor="#020617" stopOpacity="0.75" />
          </radialGradient>
        </defs>
      </svg>
    </div>
  );
}

function Space() {
  return (
    <>
      <i className="absolute inset-0 bg-[radial-gradient(60%_80%_at_75%_30%,rgba(124,58,237,0.45),transparent_70%),radial-gradient(50%_70%_at_20%_90%,rgba(6,182,212,0.3),transparent_70%),linear-gradient(160deg,#050816_0%,#111338_55%,#1e1b4b_100%)]" />
      <StarField />
      <i className="scene-meteor" />
      <Earth />
    </>
  );
}

/** Lớp sóng / núi rộng gấp đôi khung, trượt ngang lặp vô tận. */
const Wave = ({ d, fill, cls }: { d: string; fill: string; cls: string }) => (
  <svg viewBox="0 0 2400 300" preserveAspectRatio="none" className={`scene-band ${cls}`} aria-hidden>
    <path d={d} fill={fill} />
    <path d={d} fill={fill} transform="translate(1200 0)" />
  </svg>
);

const WAVE = (y: number, a: number) =>
  `M0 ${y} C150 ${y - a} 300 ${y + a} 450 ${y} S750 ${y - a} 900 ${y} S1050 ${y + a} 1200 ${y} V300 H0 Z`;

function Mountains() {
  return (
    <>
      <i className="absolute inset-0 bg-[linear-gradient(180deg,#1e1b4b_0%,#6d28d9_38%,#f97316_78%,#fde68a_100%)]" />
      <i className="scene-sun" style={{ left: "62%", bottom: "18%", background: "radial-gradient(circle,#fff7ed 0 35%,#fdba74 60%,transparent 72%)" }} />
      <Wave cls="scene-cloud-1" fill="rgba(255,255,255,0.18)" d="M0 70c80-20 160 10 240 0s150-30 260-8 140 18 220 6 200-26 300-4 140 10 180 0V95H0Z" />
      <svg viewBox="0 0 1200 300" preserveAspectRatio="none" className="absolute inset-x-0 bottom-0 h-[70%] w-full" aria-hidden>
        <path d="M0 210 L140 120 L240 180 L380 90 L520 190 L640 110 L800 200 L940 100 L1080 170 L1200 120 V300 H0Z" fill="#4c1d95" fillOpacity="0.75" />
        <path d="M0 240 L120 170 L260 230 L420 150 L560 240 L700 160 L860 250 L1000 170 L1200 230 V300 H0Z" fill="#2e1065" fillOpacity="0.9" />
        <path d="M0 270 L180 220 L340 265 L520 215 L700 268 L880 225 L1040 262 L1200 230 V300 H0Z" fill="#1e1b4b" />
      </svg>
    </>
  );
}

function Sea() {
  return (
    <>
      <i className="absolute inset-0 bg-[linear-gradient(180deg,#1e3a8a_0%,#be185d_45%,#fb923c_68%,#fdba74_72%)]" />
      <i className="scene-sun" style={{ left: "58%", bottom: "26%", background: "radial-gradient(circle,#fffbeb 0 34%,#fcd34d 58%,transparent 72%)" }} />
      <i className="absolute inset-x-0 bottom-0 h-[30%] bg-[linear-gradient(180deg,#9f1239_0%,#312e81_100%)]" />
      <Wave cls="scene-wave-1" fill="rgba(253,186,116,0.35)" d={WAVE(225, 8)} />
      <Wave cls="scene-wave-2" fill="rgba(76,29,149,0.7)" d={WAVE(250, 10)} />
      <Wave cls="scene-wave-3" fill="#1e1b4b" d={WAVE(275, 9)} />
    </>
  );
}

function Aurora() {
  return (
    <>
      <i className="absolute inset-0 bg-[linear-gradient(180deg,#020617_0%,#0b1d3a_60%,#0f2a3f_100%)]" />
      <StarField />
      <i className="scene-ribbon" style={{ left: "5%", background: "linear-gradient(90deg,transparent,#34d399,#22d3ee,transparent)" }} />
      <i className="scene-ribbon scene-ribbon-b" style={{ left: "35%", background: "linear-gradient(90deg,transparent,#a78bfa,#34d399,transparent)" }} />
      <svg viewBox="0 0 1200 300" preserveAspectRatio="none" className="absolute inset-x-0 bottom-0 h-[42%] w-full" aria-hidden>
        <path
          fill="#020617"
          d="M0 300V230l30-40 30 40 20-60 25 60 25-35 25 35 30-70 30 70 20-45 25 45 30-55 30 55 25-35 25 35 30-80 30 80 25-50 25 50 30-40 30 40 20-65 25 65 30-45 30 45 25-30 25 30 30-75 30 75 25-50 25 50 30-35 30 35 20-60 25 60 30-40 30 40 25-55 25 55 30-30 30 30 25-70 25 70 30-45 30 45 20-35 25 35 30-60 30 60 V300Z"
        />
      </svg>
    </>
  );
}

export function HeroScene({ scene }: { scene: SceneKey }) {
  return (
    <div aria-hidden className="scene">
      {scene === "vu-tru" ? <Space /> : scene === "nui" ? <Mountains /> : scene === "bien" ? <Sea /> : <Aurora />}
      {/* Màn tối bên trái để chữ chào luôn đọc rõ */}
      <i className="absolute inset-0 bg-[linear-gradient(90deg,rgba(2,6,23,0.62)_0%,rgba(2,6,23,0.3)_50%,rgba(2,6,23,0.05)_100%)]" />
    </div>
  );
}
