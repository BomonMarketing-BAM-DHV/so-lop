"use client";
import { useEffect, useState } from "react";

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
