"use client";
// Trang mở đầu khi chưa đăng nhập (Cổng sinh viên /sv và trang giảng viên). Phong cách thầy Kiên chọn ngày 24/12/2026
// theo mẫu "hero" của MotionSites: chọn việc bằng nút viên thuốc có hiệu ứng, nền chuyển động nhẹ, thanh trên trong suốt.
// 26/12/2026 (giao diện mới): tiêu đề hiện lên từng chữ, nền chỉ một tông xanh ngọc của Sổ lớp, lưới phối cảnh, dải tính năng chạy ngang,
// hai thẻ "xem trước app" trôi nhẹ cạnh khung đăng nhập.
// Nền không dùng video: chỉ vài vệt màu bằng radial-gradient (không blur, không canvas), máy tính có chuột thì nhích
// theo con trỏ, điện thoại trôi chậm bằng CSS. Tắt chuyển động khi máy bật "Giảm chuyển động" hoặc mức hiệu ứng Tắt / Nhẹ.
import { AnimatePresence, m as motion } from "framer-motion";
import { ArrowRight, Check, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { Fragment, useEffect, useRef, useState, type ReactNode } from "react";
import { APP_NAME } from "@/lib/brand";
import { cx } from "./ui";
import { useMotionLevel } from "./ui/motion";

export type LandingProps<M extends string> = {
  /** Tên trang ở góc trái, vd "Cổng sinh viên" */
  label: string;
  icon: LucideIcon;
  homeHref: string;
  /** Tiêu đề lớn, xuống dòng bằng \n (dòng thứ hai tô màu nhấn) */
  headline: string;
  description: ReactNode;
  question: string;
  tasks: readonly string[];
  /** Nút trong dải "Đăng nhập để: …" sau khi chọn việc */
  ctaLabel: string;
  /** Liên kết giữa thanh trên: mỗi mục chuyển thẻ đăng nhập sang chế độ tương ứng */
  nav: { label: string; mode: M }[];
  other: { label: string; href: string };
  initialMode: M;
  /** id của ô cần đưa con trỏ vào khi bấm "Đăng nhập" / nút trong dải */
  focusId: string;
  card: (mode: M, setMode: (m: M) => void) => ReactNode;
  /** Dòng nhỏ trên tiêu đề, vd "Dành cho giảng viên" */
  eyebrow?: string;
  /** Các tính năng chạy ngang cuối trang */
  features?: readonly string[];
  /** Hai thẻ xem trước trôi cạnh khung đăng nhập (máy tính) */
  previews?: readonly { icon: LucideIcon; title: string; value: string; pct?: number }[];
  /** Phần kể chuyện khi cuộn (26/12/2026): ảnh app thật nghiêng rồi phẳng dần + vài điểm nổi bật + nút vào lại khung đăng nhập */
  showcase?: {
    eyebrow: string;
    title: string;
    /** Ảnh chụp app (dữ liệu giả), 1440×900 và bản 720 cho điện thoại */
    image?: { src: string; small: string; alt: string };
    points: readonly { icon: LucideIcon; title: string; text: string }[];
    cta: string;
  };
};

/** Tiêu đề hiện lên từng chữ (trượt lên từ dưới mép, 0,06 giây một chữ). still: hiện ngay. */
function RevealHeadline({ text, still }: { text: string; still: boolean }) {
  let k = 0;
  return (
    <h1 className="mb-6 text-[44px] leading-[1.02] font-semibold tracking-[-0.035em] select-none [text-wrap:balance] sm:text-7xl lg:text-[64px] xl:text-[72px]" aria-label={text.replace("\n", " ")}>
      {text.split("\n").map((line, li) => (
        <span key={li} aria-hidden className={cx("block", li > 0 && "landing-grad")}>
          {line.split(" ").map((w, wi) => {
            const i = k++;
            return (
              <Fragment key={wi}>
                {wi > 0 && " "}
                <span className="inline-block overflow-hidden pb-[0.12em] align-bottom">
                  <motion.span
                    className="inline-block"
                    initial={still ? false : { y: "105%" }}
                    animate={{ y: 0 }}
                    transition={{ duration: 0.7, delay: 0.15 + i * 0.06, ease: [0.22, 1, 0.36, 1] }}
                  >
                    {w}
                  </motion.span>
                </span>
              </Fragment>
            );
          })}
        </span>
      ))}
    </h1>
  );
}

/** reduce: máy bật "Giảm chuyển động". still: thêm cả mức hiệu ứng Nhẹ / Tắt của máy (Cài đặt → Hiệu ứng) → nền đứng yên. */
export { useMotionLevel };

export function MotionLanding<M extends string>(p: LandingProps<M>) {
  const { headline, tasks } = p;
  const Icon = p.icon;
  const { still } = useMotionLevel();
  const [menu, setMenu] = useState(false);
  const [mode, setMode] = useState<M>(p.initialMode);
  const [picked, setPicked] = useState<string[]>([]);

  const toggle = (t: string) => setPicked((l) => (l.includes(t) ? l.filter((x) => x !== t) : tasks.filter((x) => x === t || l.includes(x))));

  function goLogin(m: M = mode) {
    setMode(m);
    setMenu(false);
    const card = document.getElementById("dang-nhap");
    card?.scrollIntoView({ behavior: still ? "auto" : "smooth", block: "center" });
    // Đợi cuộn xong mới đưa con trỏ vào ô đầu tiên, kẻo điện thoại bật bàn phím giữa chừng
    setTimeout(() => document.getElementById(p.focusId)?.focus({ preventScroll: true }), still ? 0 : 450);
  }

  const fade = (delay: number) =>
    still ? {} : { initial: { opacity: 0, y: 20 }, animate: { opacity: 1, y: 0 }, transition: { duration: 0.6, delay } };

  return (
    <div className={cx("relative min-h-dvh overflow-x-hidden bg-[#041615] antialiased selection:bg-[#5eead4]/40 selection:text-[#fff]", "text-[#f5f7f6]")}>
      <AuroraBackdrop still={still} />
      <div aria-hidden className="landing-grid pointer-events-none fixed inset-x-0 bottom-0 z-0 h-[45vh]" />

      {/* Thanh trên trong suốt */}
      <header className="landing-header fixed inset-x-0 top-0 z-20 flex items-center justify-between px-5 pt-[max(1rem,env(safe-area-inset-top))] pb-3 sm:px-8 sm:pb-4">
        <Link href={p.homeHref} className="flex items-center gap-2.5 select-none" aria-label={`${APP_NAME} · ${p.label}`}>
          <span className="grid h-9 w-9 place-items-center rounded-xl bg-[#0f766e] text-[#fff]">
            <Icon size={18} />
          </span>
          <span className="text-[21px] font-semibold tracking-tight sm:text-[24px]">{APP_NAME}</span>
          <span className="mb-1 text-[20px] leading-none font-medium text-[#5eead4] sm:text-[22px]" aria-hidden>
            &#10033;
          </span>
        </Link>
        <nav className="hidden items-center gap-1 rounded-full border border-[#fff]/12 bg-[#fff]/[0.06] p-1 text-[15px] backdrop-blur-md md:flex" aria-label={p.label}>
          {p.nav.map((n) => (
            <button key={n.mode} type="button" onClick={() => goLogin(n.mode)}
              className={cx("rounded-full px-4 py-1.5 transition-colors", mode === n.mode ? "bg-[#fff] text-[#042f2e]" : "text-[#fff]/80 hover:text-[#fff]")}>
              {n.label}
            </button>
          ))}
        </nav>
        <Link href={p.other.href} className="group hidden items-center gap-1.5 rounded-full border border-[#fff]/15 px-4 py-2 text-[15px] text-[#fff]/90 transition-colors hover:border-[#5eead4]/60 hover:text-[#fff] md:inline-flex">
          {p.other.label} <ArrowRight size={15} className="transition-transform group-hover:translate-x-0.5" />
        </Link>
        <button
          type="button"
          className="relative z-30 flex h-11 w-11 flex-col items-center justify-center gap-[5px] md:hidden"
          aria-label={menu ? "Đóng menu" : "Mở menu"}
          aria-expanded={menu}
          onClick={() => setMenu((v) => !v)}
        >
          <span className={cx("h-[2px] w-6 bg-[#fff] transition-all duration-300", menu && "translate-y-[7px] rotate-45")} />
          <span className={cx("h-[2px] w-6 bg-[#fff] transition-all duration-300", menu && "opacity-0")} />
          <span className={cx("h-[2px] w-6 bg-[#fff] transition-all duration-300", menu && "-translate-y-[7px] -rotate-45")} />
        </button>
      </header>

      {/* Menu điện thoại phủ cả màn hình */}
      <div
        className={cx(
          "fixed inset-0 z-[15] flex flex-col justify-center gap-6 bg-[#041615]/95 px-8 text-[28px] font-medium tracking-tight backdrop-blur-sm transition-opacity duration-300 md:hidden",
          menu ? "pointer-events-auto opacity-100" : "pointer-events-none opacity-0",
        )}
        aria-hidden={!menu}
      >
        {p.nav.map((n) => (
          <button key={n.mode} type="button" tabIndex={menu ? 0 : -1} className="text-left" onClick={() => goLogin(n.mode)}>{n.label}</button>
        ))}
        <Link href={p.other.href} tabIndex={menu ? 0 : -1} className="text-[20px] text-[#fff]/70 underline underline-offset-4">{p.other.label}</Link>
      </div>

      <main className="relative z-10 mx-auto grid w-full max-w-6xl items-center gap-10 px-6 pt-28 pb-[calc(2.5rem+env(safe-area-inset-bottom))] lg:min-h-[calc(100dvh-4.5rem)] lg:grid-cols-[1.15fr_1fr] lg:gap-14 lg:py-24">
        <section>
          {p.eyebrow && (
            <motion.p {...fade(0)} className="mb-6 inline-flex items-center gap-2 rounded-full border border-[#fff]/15 bg-[#fff]/[0.06] px-3.5 py-1.5 text-sm text-[#fff]/80 md:backdrop-blur-md">
              <span className="relative flex h-2 w-2">
                {!still && <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#5eead4] opacity-60" />}
                <span className="relative inline-flex h-2 w-2 rounded-full bg-[#5eead4]" />
              </span>
              {p.eyebrow}
            </motion.p>
          )}
          <RevealHeadline text={headline} still={still} />

          <motion.div {...fade(0.1)}>
            <p className="mb-10 max-w-xl text-lg leading-relaxed text-[#fff]/75 md:text-xl">{p.description}</p>
          </motion.div>

          <motion.div {...fade(0.2)}>
            <h2 className="mb-1 text-2xl font-medium tracking-tight">{p.question}</h2>
            <p className="mb-5 text-[#fff]/60">Chọn một hoặc nhiều việc</p>
            <div className="flex flex-wrap gap-2.5">
              {tasks.map((t) => {
                const on = picked.includes(t);
                return (
                  <motion.button
                    key={t}
                    type="button"
                    aria-pressed={on}
                    onClick={() => toggle(t)}
                    whileTap={still ? undefined : { scale: 0.96 }}
                    className={cx(
                      "inline-flex min-h-11 items-center gap-1.5 rounded-full px-5 py-2.5 text-[15px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0f766e]/50",
                      on
                        ? "bg-[#5eead4] text-[#042f2e] shadow-[0_0_30px_rgba(94,234,212,0.45)]"
                        : "border border-[#fff]/20 bg-[#fff]/[0.08] text-[#fff] hover:bg-[#fff]/15 md:backdrop-blur-md",
                    )}
                  >
                    <AnimatePresence initial={false}>
                      {on && (
                        <motion.span
                          key="ok"
                          initial={still ? false : { scale: 0, width: 0, opacity: 0 }}
                          animate={{ scale: 1, width: "auto", opacity: 1 }}
                          exit={still ? undefined : { scale: 0, width: 0, opacity: 0 }}
                          transition={{ type: "spring", stiffness: 300, damping: 20 }}
                          className="inline-flex"
                        >
                          <Check size={16} strokeWidth={2.5} />
                        </motion.span>
                      )}
                    </AnimatePresence>
                    {t}
                  </motion.button>
                );
              })}
            </div>

            <div className="mt-5 min-h-16" aria-live="polite">
              <AnimatePresence mode="wait" initial={false}>
                {picked.length === 0 ? (
                  <motion.p
                    key="trong"
                    initial={still ? false : { opacity: 0 }}
                    animate={{ opacity: 0.6 }}
                    exit={still ? undefined : { opacity: 0 }}
                    className="pt-2 text-sm text-[#fff]/80 italic"
                  >
                    Bấm vào các việc ở trên để chọn.
                  </motion.p>
                ) : (
                  <motion.div
                    key="da-chon"
                    initial={still ? false : { opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: "auto" }}
                    exit={still ? undefined : { opacity: 0, height: 0 }}
                    transition={{ type: "spring", stiffness: 260, damping: 26 }}
                    className="overflow-hidden"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#fff]/15 bg-[#fff]/10 px-4 py-3 md:backdrop-blur-md">
                      <p className="text-sm">
                        Đăng nhập để: <b className="font-semibold">{picked.join(", ")}</b>
                      </p>
                      <button
                        type="button"
                        onClick={() => goLogin()}
                        className="inline-flex min-h-11 items-center gap-1.5 rounded-xl px-2 text-xs font-semibold tracking-wide text-[#5eead4] uppercase hover:underline"
                      >
                        {p.ctaLabel} <ArrowRight size={14} />
                      </button>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </motion.div>
        </section>

        <motion.div id="dang-nhap" className="relative scroll-mt-24 lg:justify-self-end" {...fade(0.3)}>
          {p.previews?.map((pv, i) => {
            const PIcon = pv.icon;
            return (
              <div key={pv.title} aria-hidden
                className={cx("landing-float absolute z-0 hidden w-56 rounded-2xl border border-[#fff]/12 bg-[#0a2624]/70 p-3.5 text-[#fff] shadow-[0_20px_50px_rgba(0,0,0,0.45)] backdrop-blur-md xl:block",
                  i === 0 ? "-top-16 -left-44" : "-right-10 -bottom-20", still && "landing-still")}
                style={{ animationDelay: `${i * -3}s` }}>
                <div className="flex items-center gap-2 text-xs text-[#fff]/60"><PIcon size={14} className="text-[#5eead4]" /> {pv.title}</div>
                <div className="mt-1.5 text-lg font-semibold tracking-tight">{pv.value}</div>
                {pv.pct != null && (
                  <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-[#fff]/10">
                    <div className="h-full rounded-full bg-gradient-to-r from-[#14b8a6] to-[#5eead4]" style={{ width: `${pv.pct}%` }} />
                  </div>
                )}
              </div>
            );
          })}
          <div className="force-dark relative z-10">{p.card(mode, setMode)}</div>
        </motion.div>
      </main>

      {p.showcase && <Showcase s={p.showcase} onCta={() => goLogin()} />}

      {p.features && p.features.length > 0 && (
        <div aria-label="Tính năng" className="landing-marquee relative z-10 overflow-hidden border-t border-[#fff]/10 py-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))]">
          <div className={cx("landing-track flex w-max gap-10 pr-10 text-[15px] whitespace-nowrap text-[#fff]/55", still && "landing-still")}>
            {[0, 1].map((dup) => (
              <div key={dup} className="flex gap-10" aria-hidden={dup === 1}>
                {p.features!.map((f) => (
                  <span key={f} className="inline-flex items-center gap-10">
                    {f}
                    <span className="text-[#5eead4]/70" aria-hidden>&#10033;</span>
                  </span>
                ))}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/** Phần kể chuyện khi cuộn: ảnh app nghiêng trong phối cảnh rồi phẳng dần khi cuộn tới (CSS scroll-driven, không JS),
 *  ba điểm nổi bật hiện dần, nút đưa về khung đăng nhập. Trình duyệt chưa hỗ trợ / giảm chuyển động: hiện phẳng luôn. */
function Showcase({ s, onCta }: { s: NonNullable<LandingProps<string>["showcase"]>; onCta: () => void }) {
  return (
    <section aria-labelledby="sc-h" className="relative z-10 mx-auto w-full max-w-6xl px-6 pt-8 pb-20 sm:pt-16 sm:pb-28">
      <div className="reveal mx-auto mb-10 max-w-3xl text-center sm:mb-14">
        <p className="mb-3 text-xs font-semibold tracking-[0.18em] text-[#5eead4] uppercase">{s.eyebrow}</p>
        <h2 id="sc-h" className="text-[32px] leading-[1.08] font-semibold tracking-[-0.03em] [text-wrap:balance] sm:text-5xl">
          {s.title.split("\n").map((line, i) => (
            <span key={i} className={cx("block", i > 0 && "landing-grad")}>{line}</span>
          ))}
        </h2>
      </div>
      {s.image && (
        <div className="landing-shot-wrap">
          <figure className="landing-shot mx-auto max-w-5xl rounded-[1.4rem] border border-[#fff]/12 bg-[#fff]/[0.04] p-1.5 shadow-[0_50px_120px_-40px_rgba(20,184,166,0.55)] sm:rounded-[1.75rem] sm:p-2">
            <div aria-hidden className="flex items-center gap-1.5 px-3 py-2">
              <span className="h-2.5 w-2.5 rounded-full bg-[#fff]/20" />
              <span className="h-2.5 w-2.5 rounded-full bg-[#fff]/20" />
              <span className="h-2.5 w-2.5 rounded-full bg-[#fff]/20" />
            </div>
            {/* eslint-disable-next-line @next/next/no-img-element -- ảnh tĩnh nhỏ (webp ≤ 40 KB), không cần bộ tối ưu ảnh */}
            <img
              src={s.image.src}
              srcSet={`${s.image.small} 720w, ${s.image.src} 1440w`}
              sizes="(max-width: 768px) 92vw, 1024px"
              width={1440}
              height={900}
              loading="lazy"
              decoding="async"
              alt={s.image.alt}
              className="block h-auto w-full rounded-[1rem] sm:rounded-[1.3rem]"
            />
          </figure>
        </div>
      )}
      <ul className="reveal-stagger mt-12 grid gap-3 sm:mt-16 md:grid-cols-3 md:gap-4">
        {s.points.map((pt) => (
          <li key={pt.title} className="rounded-3xl border border-[#fff]/10 bg-[#fff]/[0.04] p-5 sm:p-6">
            <span className="grid h-10 w-10 place-items-center rounded-2xl bg-[#5eead4]/12 text-[#5eead4]">
              <pt.icon size={19} aria-hidden />
            </span>
            <h3 className="mt-4 text-lg font-semibold tracking-tight">{pt.title}</h3>
            <p className="mt-1.5 text-[15px] leading-relaxed text-[#fff]/65">{pt.text}</p>
          </li>
        ))}
      </ul>
      <div className="reveal mt-12 flex justify-center sm:mt-16">
        <button
          type="button"
          onClick={onCta}
          className="group inline-flex min-h-12 items-center gap-2 rounded-full bg-[#5eead4] px-6 text-[15px] font-semibold text-[#042f2e] shadow-[0_0_40px_rgba(94,234,212,0.35)] transition-transform duration-200 hover:-translate-y-0.5 focus-visible:ring-2 focus-visible:ring-[#fff] focus-visible:outline-none motion-reduce:hover:translate-y-0"
        >
          {s.cta} <ArrowRight size={16} className="transition-transform duration-200 group-hover:translate-x-0.5" aria-hidden />
        </button>
      </div>
    </section>
  );
}

/** Nền: 3 vệt màu nhạt. Máy có chuột: rê chuột qua lại thì các vệt nhích theo (giống tua video trong mẫu).
 *  contained: nằm trong một khung (absolute, vd khung chào ở trang Tổng quan) thay vì phủ cả màn hình. */
export function MotionBackdrop({ still, contained }: { still: boolean; contained?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || still || !window.matchMedia("(hover: hover) and (pointer: fine)").matches) return;
    let raf = 0;
    const onMove = (e: MouseEvent) => {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        el.style.setProperty("--mx", (e.clientX / window.innerWidth - 0.5).toFixed(3));
        el.style.setProperty("--my", (e.clientY / window.innerHeight - 0.5).toFixed(3));
      });
    };
    window.addEventListener("mousemove", onMove, { passive: true });
    return () => {
      window.removeEventListener("mousemove", onMove);
      cancelAnimationFrame(raf);
    };
  }, [still]);
  return (
    <div ref={ref} aria-hidden className={cx("sv-backdrop pointer-events-none inset-0 z-0 overflow-hidden", contained ? "absolute" : "fixed", still && "sv-backdrop-still")}>
      <div className="sv-blob sv-blob-a" />
      <div className="sv-blob sv-blob-b" />
      <div className="sv-blob sv-blob-c" />
      <div className="sv-dots absolute inset-0" />
    </div>
  );
}

/** Nền "điện ảnh" (24/12/2026, thầy Kiên muốn ấn tượng hơn): nền tối xanh ngọc, các quầng sáng màu (ngọc, tím, hổ phách, hồng)
 *  trôi và xoay chậm, một vệt sáng quét chéo, hạt nhiễu như phim. Chỉ CSS gradient + transform (không video, không canvas, không blur).
 *  Máy có chuột: các quầng nhích theo con trỏ. still: đứng yên. contained: nằm trong khung thay vì phủ cả màn hình. */
export function AuroraBackdrop({ still, contained }: { still: boolean; contained?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || still || !window.matchMedia("(hover: hover) and (pointer: fine)").matches) return;
    let raf = 0;
    const onMove = (e: MouseEvent) => {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        el.style.setProperty("--mx", (e.clientX / window.innerWidth - 0.5).toFixed(3));
        el.style.setProperty("--my", (e.clientY / window.innerHeight - 0.5).toFixed(3));
      });
    };
    window.addEventListener("mousemove", onMove, { passive: true });
    return () => {
      window.removeEventListener("mousemove", onMove);
      cancelAnimationFrame(raf);
    };
  }, [still]);
  return (
    <div ref={ref} aria-hidden className={cx("aurora pointer-events-none inset-0 z-0 overflow-hidden", contained ? "absolute" : "fixed", still && "aurora-still")}>
      <div className="aurora-blob aurora-a" />
      <div className="aurora-blob aurora-b" />
      <div className="aurora-blob aurora-c" />
      <div className="aurora-blob aurora-d" />
      <div className="aurora-beam" />
      <div className="aurora-grain" />
      <div className="aurora-vignette" />
    </div>
  );
}
