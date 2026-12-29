"use client";
// Lời chào đầu Trung tâm lớp học, cùng phong cách trang mở đầu (mẫu MotionSites, 24/12/2026): chữ gõ dần.
// Chỉ gõ lần đầu mở trong phiên; quay lại trang chủ thì hiện ngay để không làm chậm việc.
import { m as motion, useReducedMotion } from "framer-motion";
import { useEffect, useState } from "react";
import { todayVN } from "@/lib/schedule";
import { useAuth } from "./auth";
import { useTypewriter } from "@/lib/typewriter";

const SEEN_KEY = "solop.greeted";
const THU = ["Chủ nhật", "Thứ Hai", "Thứ Ba", "Thứ Tư", "Thứ Năm", "Thứ Sáu", "Thứ Bảy"];

function dayLine() {
  const iso = todayVN();
  const [y, m, d] = iso.split("-").map(Number);
  const wd = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return `${THU[wd]}, ${String(d).padStart(2, "0")}/${String(m).padStart(2, "0")}/${y}`;
}

export function HubGreeting() {
  const name = useAuth().profile?.full_name?.trim().split(/\s+/).pop() ?? "";
  const reduce = useReducedMotion() ?? false;
  // Đã chào trong phiên này thì hiện ngay (đọc sessionStorage sau khi vẽ để không lệch với máy chủ)
  const [seen, setSeen] = useState<boolean | null>(null);
  useEffect(() => {
    const t = setTimeout(() => {
      let v = false;
      try {
        v = sessionStorage.getItem(SEEN_KEY) === "1";
        sessionStorage.setItem(SEEN_KEY, "1");
      } catch {
        /* chế độ riêng tư */
      }
      setSeen(v);
    }, 0);
    return () => clearTimeout(t);
  }, []);
  const text = name ? `Chào ${name},` : "Chào thầy cô,";
  const instant = reduce || seen === true;
  const { displayed, done } = useTypewriter(text, 55, 250, instant || seen === null);
  const shown = seen === null ? "" : displayed;

  return (
    <div className="min-h-[4.25rem] select-none">
      <p className="text-3xl leading-tight font-semibold tracking-[-0.035em] text-[var(--ink)] md:text-[40px]" aria-label={text}>
        <span aria-hidden>
          {shown}
          {seen !== null && !done && <span className="animate-blink ml-[2px] inline-block h-[1em] w-[2px] bg-[var(--ink)] align-middle" />}
        </span>
      </p>
      <motion.p
        className="mt-0.5 text-sm text-[var(--ink-3)]"
        initial={instant ? false : { opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5, delay: 0.6 }}
      >
        {dayLine()}
      </motion.p>
    </div>
  );
}
