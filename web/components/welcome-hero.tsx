"use client";
// Khung chào toàn màn hình của Tổng quan (25/12/2026, thầy Kiên: "toàn màn hình… chỉ là vision board chào mừng với hiệu ứng
// 3D chuyên nghiệp… thêm quotes, ngày âm, thời tiết chung, không cần những thông tin tổng hợp khác").
// - Tràn viền, cao bằng cửa sổ trừ thanh menu; số liệu tổng hợp nằm bên dưới (cuộn xuống, có nút gợi ý).
// - Chiều sâu 3D: ảnh, sương, hiệu ứng thời tiết, chữ là các lớp lệch khác nhau theo con trỏ (--px / --py) và theo cuộn (--sy);
//   khối chữ nghiêng nhẹ trong phối cảnh. Mọi chuyển động chỉ transform / opacity, ghi biến CSS trong requestAnimationFrame.
// - Thời tiết TP.HCM từ Open-Meteo (lib/weather.ts) → mưa rơi / nắng / mây / sương / chớp dông vẽ bằng CSS trên ảnh.
// - Máy bật Giảm chuyển động hoặc mức hiệu ứng Nhẹ / Tắt: mọi lớp đứng yên (globals.css .hero-*).
import { ChevronDown, Cloud, CloudFog, CloudLightning, CloudRain, CloudSun, Image as ImageIcon, Moon, Sun, Sunrise, Sunset, type LucideIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { dayIndex, QUOTES, saveScene, SCENES, useScenePick, type Scene, type ScenePick } from "@/lib/hero-scene";
import { lunarLine } from "@/lib/lunar";
import { fetchWeather, type Sky, type Weather } from "@/lib/weather";
import { useAuth } from "./auth";
import { HeroScene, PhotoCredit } from "./hero-scene";

const THU = ["Chủ nhật", "Thứ Hai", "Thứ Ba", "Thứ Tư", "Thứ Năm", "Thứ Sáu", "Thứ Bảy"];

function dayLine(iso: string) {
  const [y, m, d] = iso.split("-").map(Number);
  const wd = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return `${THU[wd]}, ${String(d).padStart(2, "0")}/${String(m).padStart(2, "0")}/${y}`;
}

function greetingWord(min: number) {
  if (min < 11 * 60) return "Chào buổi sáng";
  if (min < 13 * 60) return "Chào buổi trưa";
  if (min < 18 * 60) return "Chào buổi chiều";
  return "Chào buổi tối";
}

function TimeGlyph({ min }: { min: number }) {
  if (min < 5 * 60 || min >= 18 * 60) return <Moon size={16} aria-hidden />;
  if (min < 11 * 60) return <Sunrise size={16} aria-hidden />;
  if (min < 15 * 60) return <Sun size={16} aria-hidden />;
  return <Sunset size={16} aria-hidden />;
}

const SKY_ICON: Record<Sky, LucideIcon> = { nang: Sun, may: CloudSun, "u-am": Cloud, suong: CloudFog, mua: CloudRain, dong: CloudLightning };

export function WelcomeHero({ today, now }: { today: string; now: number }) {
  const ref = useRef<HTMLElement>(null);
  const name = useAuth().profile?.full_name?.trim().split(/\s+/).pop() ?? "";
  const pick = useScenePick();
  const scene: Scene = (pick === "auto" ? undefined : SCENES.find((x) => x.key === pick)) ?? SCENES[dayIndex(today) % SCENES.length];
  const [weather, setWeather] = useState<Weather | null>(null);
  const [lunar, setLunar] = useState("");

  useEffect(() => {
    let alive = true;
    fetchWeather().then((w) => alive && setWeather(w));
    const t = setTimeout(() => setLunar(lunarLine(today)), 0);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [today]);

  // Cao bằng cửa sổ trừ thanh menu trên (và thanh dưới trên điện thoại); chiều sâu theo con trỏ + theo cuộn
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const fit = () => {
      const top = (document.querySelector("header") as HTMLElement | null)?.offsetHeight ?? 64;
      const nav = document.querySelector('nav[aria-label="Điều hướng chính"]') as HTMLElement | null;
      // thanh dưới là position: fixed nên offsetParent luôn null: xem nó có đang hiện không
      const bottom = nav && getComputedStyle(nav).display !== "none" ? nav.offsetHeight : 0;
      el.style.setProperty("--hero-h", `calc(100dvh - ${top + bottom}px)`);
    };
    fit();
    let raf = 0;
    const set = (k: string, v: string) => el.style.setProperty(k, v);
    const onScroll = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => set("--sy", String(Math.min(window.scrollY, 900))));
    };
    const fine = matchMedia("(hover: hover) and (pointer: fine)").matches;
    const onMove = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        set("--px", ((e.clientX - r.left) / r.width - 0.5).toFixed(3));
        set("--py", ((e.clientY - r.top) / r.height - 0.5).toFixed(3));
      });
    };
    const onLeave = () => (set("--px", "0"), set("--py", "0"));
    // Điện thoại: nghiêng máy thay cho chuột (chỉ khi trình duyệt không bắt xin quyền, như Android; iOS bỏ qua)
    type DOE = typeof DeviceOrientationEvent & { requestPermission?: unknown };
    const tiltOk = !fine && typeof window.DeviceOrientationEvent !== "undefined" && typeof (window.DeviceOrientationEvent as DOE).requestPermission !== "function";
    const clamp = (v: number) => Math.max(-0.5, Math.min(0.5, v));
    const onTilt = (e: DeviceOrientationEvent) => {
      if (e.gamma == null || e.beta == null) return;
      const g = e.gamma, b = e.beta;
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        set("--px", clamp(g / 60).toFixed(3));
        set("--py", clamp((b - 45) / 60).toFixed(3));
      });
    };
    if (tiltOk) window.addEventListener("deviceorientation", onTilt);
    window.addEventListener("resize", fit);
    window.addEventListener("scroll", onScroll, { passive: true });
    if (fine) {
      el.addEventListener("pointermove", onMove);
      el.addEventListener("pointerleave", onLeave);
    }
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", fit);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("deviceorientation", onTilt);
      el.removeEventListener("pointermove", onMove);
      el.removeEventListener("pointerleave", onLeave);
    };
  }, []);

  const SkyIcon = weather ? SKY_ICON[weather.sky] : null;
  return (
    <section ref={ref} aria-label="Lời chào" className="hero-full isolate">
      <div className="hero-layer hero-depth-1">
        <HeroScene scene={scene} />
      </div>
      <WeatherFx sky={weather?.sky ?? null} mist={scene.mist} />
      {/* Màn tối để chữ luôn đọc rõ */}
      <i aria-hidden className="pointer-events-none absolute inset-0 bg-[radial-gradient(120%_90%_at_15%_85%,rgba(2,6,23,0.7)_0%,rgba(2,6,23,0.25)_55%,rgba(2,6,23,0)_80%),linear-gradient(0deg,rgba(2,6,23,0.55)_0%,rgba(2,6,23,0)_40%)]" />

      <SceneButton pick={pick} scene={scene} />

      <div className="hero-copy relative z-[1] flex h-full flex-col justify-end px-6 pb-20 sm:px-12 sm:pb-28 lg:px-20">
        <div className="hero-tilt max-w-4xl text-[#fff]">
          <p className="hero-rise flex flex-col gap-0.5 text-sm font-medium sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-3 text-[#fff]/85 [text-shadow:0_1px_8px_rgba(0,0,0,0.5)] sm:text-base" style={{ animationDelay: "0.05s" }}>
            <span className="inline-flex items-center gap-1.5"><TimeGlyph min={now} /> {dayLine(today)}</span>
            {lunar && <span className="text-[#fff]/70">Âm lịch: {lunar}</span>}
          </p>
          <h1 className="hero-rise mt-2 text-[clamp(2.25rem,9vw,5.75rem)] leading-[1.02] font-semibold tracking-[-0.04em] [text-shadow:0_4px_30px_rgba(0,0,0,0.45)] [text-wrap:balance]" style={{ animationDelay: "0.15s" }}>
            {greetingWord(now)}
            {name ? (
              <>
                , <span className="bg-[linear-gradient(90deg,#5eead4,#a7f3d0)] bg-clip-text text-transparent">{name}</span>
              </>
            ) : null}
          </h1>
          <Quote today={today} />
          {weather && SkyIcon && (
            <p className="hero-rise mt-4 inline-flex items-center gap-2.5 rounded-full border border-[#fff]/25 bg-[#fff]/10 px-4 py-1.5 text-sm sm:mt-5 sm:py-2 text-[#fff] backdrop-blur-md" style={{ animationDelay: "0.4s" }}>
              <SkyIcon size={18} aria-hidden />
              <span className="text-lg font-semibold tabular-nums">{weather.temp}°C</span>
              <span className="text-[#fff]/80">{weather.label} · TP.HCM</span>
            </p>
          )}
        </div>
      </div>

      <PhotoCredit scene={scene} />
      <a
        href="#tong-hop"
        onClick={(e) => {
          e.preventDefault();
          document.getElementById("tong-hop")?.scrollIntoView({ behavior: "smooth", block: "start" });
        }}
        className="hero-hint absolute bottom-3 left-1/2 sm:bottom-5 z-[2] flex -translate-x-1/2 flex-col items-center gap-0.5 text-xs font-medium text-[#fff]/80 hover:text-[#fff] focus-visible:rounded focus-visible:ring-2 focus-visible:ring-[#fff]/70 focus-visible:outline-none"
      >
        Xem lịch dạy và việc cần làm
        <ChevronDown size={20} aria-hidden className="hero-bounce" />
      </a>
    </section>
  );
}

/** Câu tục ngữ / lời danh nhân của ngày; bấm để xem câu khác. */
function Quote({ today }: { today: string }) {
  const [k, setK] = useState(0);
  const q = QUOTES[(dayIndex(today) + k) % QUOTES.length];
  return (
    <button
      type="button"
      key={k}
      onClick={() => setK((x) => x + 1)}
      title="Bấm để xem câu khác"
      className="hero-rise mt-3 block max-w-2xl text-left text-[15px] sm:mt-4 leading-snug text-[#fff]/90 italic [text-shadow:0_1px_10px_rgba(0,0,0,0.5)] hover:text-[#fff] focus-visible:rounded focus-visible:ring-2 focus-visible:ring-[#fff]/70 focus-visible:outline-none sm:text-xl"
      style={{ animationDelay: "0.28s" }}
    >
      “{q.text}” <span className="text-[0.85em] not-italic text-[#fff]/65">— {q.by}</span>
    </button>
  );
}

/** Nút đổi cảnh nền: bấm lần lượt qua các cảnh, cuối cùng về "Tự đổi mỗi ngày". */
function SceneButton({ pick, scene }: { pick: ScenePick; scene: Scene }) {
  const order: ScenePick[] = [...SCENES.map((x) => x.key), "auto"];
  const next = order[(order.indexOf(pick) + 1) % order.length];
  const label = pick === "auto" ? `Tự đổi mỗi ngày · ${scene.name}` : scene.name;
  return (
    <button
      type="button"
      onClick={() => saveScene(next).catch(() => {})}
      title="Đổi cảnh nền"
      aria-label={`Đổi cảnh nền (đang: ${label})`}
      className="absolute top-3 right-3 z-[2] inline-flex h-10 min-w-10 items-center justify-center gap-1.5 rounded-full border border-[#fff]/25 bg-[#000]/25 text-xs sm:h-9 sm:px-3 font-medium text-[#fff]/90 backdrop-blur-md transition-colors hover:bg-[#000]/40 focus-visible:ring-2 focus-visible:ring-[#fff]/70 focus-visible:outline-none sm:top-5 sm:right-6"
    >
      <ImageIcon size={16} aria-hidden /> <span className="hidden sm:inline">{label}</span>
    </button>
  );
}

/** Hạt mưa: vị trí / tốc độ giả ngẫu nhiên cố định (mỗi hạt chỉ chạy transform). */
const DROPS = (() => {
  let s = 11;
  const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  return Array.from({ length: 70 }, () => ({ left: `${(r() * 120).toFixed(1)}%`, opacity: +(0.35 + r() * 0.5).toFixed(2), animationDuration: `${(0.7 + r() * 0.6).toFixed(2)}s`, animationDelay: `${(-r() * 2).toFixed(2)}s` }));
})();

/** Hiệu ứng thời tiết trên ảnh (lớp gần, lệch theo con trỏ nhiều hơn ảnh). */
function WeatherFx({ sky, mist }: { sky: Sky | null; mist: boolean }) {
  const cloudy = sky === "may" || sky === "u-am" || sky === "suong" || sky === "mua" || sky === "dong";
  return (
    <div aria-hidden className="hero-layer hero-depth-2 pointer-events-none">
      {(mist || cloudy) && (
        <>
          <i className={`scene-mist ${sky === "suong" || sky === "u-am" ? "opacity-100" : ""}`} />
          <i className="scene-mist scene-mist-b" />
        </>
      )}
      {sky === "nang" && <i className="fx-sun" />}
      {(sky === "mua" || sky === "dong") && DROPS.map((d, i) => <i key={i} className="fx-drop" style={d} />)}
      {sky === "dong" && <i className="fx-flash" />}
    </div>
  );
}
