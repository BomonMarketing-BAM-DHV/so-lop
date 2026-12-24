"use client";
// Trang mở đầu Cổng sinh viên (/sv, khi chưa đăng nhập). Phong cách thầy Kiên chọn ngày 24/12/2026 theo mẫu
// "hero" của MotionSites: chữ gõ dần, chọn việc bằng nút viên thuốc có hiệu ứng, nền chuyển động nhẹ, thanh trên trong suốt.
// Nền không dùng video: chỉ vài vệt màu bằng radial-gradient (không blur, không canvas), máy tính có chuột thì nhích
// theo con trỏ, điện thoại trôi chậm bằng CSS. Tắt chuyển động khi máy bật "Giảm chuyển động" hoặc mức hiệu ứng Tắt / Nhẹ.
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { ArrowRight, Check, GraduationCap } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { APP_NAME } from "@/lib/brand";
import { getFx } from "@/lib/fx";
import { cx } from "../ui";
import { MSSV_INPUT_ID, StudentLoginCard, type LoginMode } from "./student-login";

const HEADLINE = "Chào bạn,\nvào lớp thôi!";
const TASKS = ["Điểm danh", "Nộp bài", "Xem điểm", "Chọn nhóm", "Bảng tin"] as const;
const INK = "text-[#16181d]";

/** Gõ dần từng ký tự. Giảm chuyển động thì hiện ngay cả câu. */
export function useTypewriter(text: string, speed = 45, startDelay = 500, instant = false) {
  const [n, setN] = useState(0);
  useEffect(() => {
    if (instant) return;
    let timer: ReturnType<typeof setInterval> | undefined;
    const start = setTimeout(() => {
      timer = setInterval(() => {
        setN((v) => {
          if (v + 1 >= text.length && timer) clearInterval(timer);
          return Math.min(v + 1, text.length);
        });
      }, speed);
    }, startDelay);
    return () => {
      clearTimeout(start);
      if (timer) clearInterval(timer);
    };
  }, [text, speed, startDelay, instant]);
  const shown = instant ? text.length : n;
  return { displayed: text.slice(0, shown), done: shown >= text.length };
}

export function StudentLanding() {
  const reduce = useReducedMotion() ?? false;
  const [calm, setCalm] = useState(false);
  useEffect(() => {
    // Mức hiệu ứng riêng của máy (Cài đặt → Hiệu ứng): Nhẹ / Tắt thì nền đứng yên.
    const t = setTimeout(() => setCalm(getFx() !== "full"), 0);
    return () => clearTimeout(t);
  }, []);
  const still = reduce || calm;
  const { displayed, done } = useTypewriter(HEADLINE, 45, 500, reduce);
  const [menu, setMenu] = useState(false);
  const [mode, setMode] = useState<LoginMode>("login");
  const [picked, setPicked] = useState<string[]>([]);

  const toggle = (t: string) => setPicked((l) => (l.includes(t) ? l.filter((x) => x !== t) : TASKS.filter((x) => x === t || l.includes(x))));

  function goLogin(m: LoginMode = mode) {
    setMode(m);
    setMenu(false);
    const card = document.getElementById("dang-nhap");
    card?.scrollIntoView({ behavior: still ? "auto" : "smooth", block: "center" });
    // Đợi cuộn xong mới đưa con trỏ vào ô MSSV, kẻo điện thoại bật bàn phím giữa chừng
    setTimeout(() => document.getElementById(MSSV_INPUT_ID)?.focus({ preventScroll: true }), still ? 0 : 450);
  }

  const fade = (delay: number) =>
    still ? {} : { initial: { opacity: 0, y: 20 }, animate: { opacity: 1, y: 0 }, transition: { duration: 0.6, delay } };

  return (
    <div className={cx("relative min-h-dvh overflow-x-hidden bg-[#fbfbf9] antialiased selection:bg-[#ccebe7] selection:text-[#134e4a]", INK)}>
      <MotionBackdrop still={still} />

      {/* Thanh trên trong suốt */}
      <header className="fixed inset-x-0 top-0 z-20 flex items-center justify-between px-5 pt-[max(1rem,env(safe-area-inset-top))] pb-3 sm:px-8 sm:pb-4">
        <Link href="/sv" className="flex items-center gap-2.5 select-none" aria-label={`${APP_NAME} · Cổng sinh viên`}>
          <span className="grid h-9 w-9 place-items-center rounded-xl bg-[#0f766e] text-[#fff]">
            <GraduationCap size={18} />
          </span>
          <span className="text-[21px] font-semibold tracking-tight sm:text-[24px]">{APP_NAME}</span>
          <span className="mb-1 text-[20px] leading-none font-medium text-[#0f766e] sm:text-[22px]" aria-hidden>
            &#10033;
          </span>
        </Link>
        <nav className="hidden items-center text-[17px] md:flex" aria-label="Cổng sinh viên">
          <button type="button" className="transition-opacity hover:opacity-60" onClick={() => goLogin("login")}>Đăng nhập</button>
          <span className="opacity-40">,&nbsp;</span>
          <button type="button" className="transition-opacity hover:opacity-60" onClick={() => goLogin("activate")}>Kích hoạt lần đầu</button>
        </nav>
        <Link href="/" className="hidden text-[17px] underline underline-offset-4 transition-opacity hover:opacity-60 md:block">
          Trang giảng viên
        </Link>
        <button
          type="button"
          className="relative z-30 flex h-11 w-11 flex-col items-center justify-center gap-[5px] md:hidden"
          aria-label={menu ? "Đóng menu" : "Mở menu"}
          aria-expanded={menu}
          onClick={() => setMenu((v) => !v)}
        >
          <span className={cx("h-[2px] w-6 bg-[#16181d] transition-all duration-300", menu && "translate-y-[7px] rotate-45")} />
          <span className={cx("h-[2px] w-6 bg-[#16181d] transition-all duration-300", menu && "opacity-0")} />
          <span className={cx("h-[2px] w-6 bg-[#16181d] transition-all duration-300", menu && "-translate-y-[7px] -rotate-45")} />
        </button>
      </header>

      {/* Menu điện thoại phủ cả màn hình */}
      <div
        className={cx(
          "fixed inset-0 z-[15] flex flex-col justify-center gap-6 bg-[#fbfbf9]/95 px-8 text-[28px] font-medium tracking-tight backdrop-blur-sm transition-opacity duration-300 md:hidden",
          menu ? "pointer-events-auto opacity-100" : "pointer-events-none opacity-0",
        )}
        aria-hidden={!menu}
      >
        <button type="button" tabIndex={menu ? 0 : -1} className="text-left" onClick={() => goLogin("login")}>Đăng nhập</button>
        <button type="button" tabIndex={menu ? 0 : -1} className="text-left" onClick={() => goLogin("activate")}>Kích hoạt lần đầu</button>
        <Link href="/" tabIndex={menu ? 0 : -1} className="text-[20px] text-[#5b6168] underline underline-offset-4">Trang giảng viên</Link>
      </div>

      <main className="relative z-10 mx-auto grid w-full max-w-6xl items-center gap-10 px-6 pt-28 pb-[calc(2.5rem+env(safe-area-inset-bottom))] lg:min-h-dvh lg:grid-cols-[1.15fr_1fr] lg:gap-14 lg:py-24">
        <section>
          <motion.div {...fade(0)}>
            <h1 className="mb-6 min-h-[2.2em] text-[44px] leading-[1.08] font-normal tracking-tight whitespace-pre-wrap select-none sm:text-6xl lg:text-[72px]" aria-label={HEADLINE.replace("\n", " ")}>
              <span aria-hidden>
                {displayed}
                {!done && <span className="animate-blink ml-[2px] inline-block h-[1em] w-[2px] bg-[#16181d] align-middle" />}
              </span>
            </h1>
          </motion.div>

          <motion.div {...fade(0.1)}>
            <p className="mb-10 max-w-xl text-lg leading-relaxed text-[#5b6168] md:text-xl">
              Điểm danh, nộp bài, xem điểm và chọn nhóm cho mọi lớp học phần, ngay trên điện thoại.
              <br className="hidden sm:block" /> Đăng nhập bằng MSSV, không cần email.
            </p>
          </motion.div>

          <motion.div {...fade(0.2)}>
            <h2 className="mb-1 text-2xl font-medium tracking-tight">Hôm nay bạn cần làm gì?</h2>
            <p className="mb-5 text-[#6b7280]">Chọn một hoặc nhiều việc</p>
            <div className="flex flex-wrap gap-2.5">
              {TASKS.map((t) => {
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
                        ? "bg-[#134e4a] text-[#fff] shadow-md shadow-[#134e4a]/10"
                        : "border border-[#e4e4e0] bg-[#fff] text-[#134e4a] hover:bg-[#f1f3f1]",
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
                    className="pt-2 text-sm text-[#5b6168] italic"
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
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#e4e4e0] bg-[#fafbf9] px-4 py-3">
                      <p className="text-sm">
                        Đăng nhập để: <b className="font-semibold">{picked.join(", ")}</b>
                      </p>
                      <button
                        type="button"
                        onClick={() => goLogin()}
                        className="inline-flex min-h-11 items-center gap-1.5 rounded-xl px-2 text-xs font-semibold tracking-wide text-[#0f766e] uppercase hover:underline"
                      >
                        Vào lớp <ArrowRight size={14} />
                      </button>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </motion.div>
        </section>

        <motion.div id="dang-nhap" className="scroll-mt-24 lg:justify-self-end" {...fade(0.3)}>
          <StudentLoginCard className="w-full max-w-md shadow-[0_20px_50px_rgba(15,23,42,0.08)]" title="Vào Cổng sinh viên" mode={mode} onModeChange={setMode} />
        </motion.div>
      </main>
    </div>
  );
}

/** Nền: 3 vệt màu nhạt. Máy có chuột: rê chuột qua lại thì các vệt nhích theo (giống tua video trong mẫu). */
function MotionBackdrop({ still }: { still: boolean }) {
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
    <div ref={ref} aria-hidden className={cx("sv-backdrop pointer-events-none fixed inset-0 z-0 overflow-hidden", still && "sv-backdrop-still")}>
      <div className="sv-blob sv-blob-a" />
      <div className="sv-blob sv-blob-b" />
      <div className="sv-blob sv-blob-c" />
      <div className="sv-dots absolute inset-0" />
    </div>
  );
}
