"use client";
// Kéo việc sang ngày khác, chạy cả chuột lẫn ngón tay (iPhone không hỗ trợ kéo-thả HTML5).
// Chuột: nhấn giữ rồi kéo quá 5px. Ngón tay: giữ yên khoảng 0,35 giây rồi kéo (vuốt ngay thì vẫn cuộn trang như thường).
// Ô nhận thả khai báo data-drop-day="yyyy-mm-dd", hoặc "none" để bỏ hạn.
import { useCallback, useEffect, useRef, useState } from "react";

export type DragState = { id: string; title: string; x: number; y: number; over: string | null };

const SKIP = "input,button,a,label,select,textarea";

function targetAt(x: number, y: number): string | null {
  const el = document.elementFromPoint(x, y)?.closest("[data-drop-day]");
  return el?.getAttribute("data-drop-day") ?? null;
}

function edgeScroll(y: number) {
  const edge = 70;
  if (y < edge) window.scrollBy(0, -14);
  else if (y > window.innerHeight - edge) window.scrollBy(0, 14);
}

export function useDayDrag(onDrop: (id: string, day: string | null) => void) {
  const [drag, setDrag] = useState<DragState | null>(null);
  const cur = useRef<DragState | null>(null);
  const dropRef = useRef(onDrop);
  useEffect(() => {
    dropRef.current = onDrop;
  }, [onDrop]);

  const set = (d: DragState | null) => {
    if (!!d !== !!cur.current) document.body.style.userSelect = d ? "none" : ""; // kéo bằng chuột không bôi đen chữ
    cur.current = d;
    setDrag(d);
  };
  const begin = (id: string, title: string, x: number, y: number) => set({ id, title, x, y, over: targetAt(x, y) });
  const move = (x: number, y: number) => {
    if (!cur.current) return;
    edgeScroll(y);
    set({ ...cur.current, x, y, over: targetAt(x, y) });
  };
  const end = () => {
    const d = cur.current;
    set(null);
    if (d?.over != null) dropRef.current(d.id, d.over === "none" ? null : d.over);
  };

  /** Gắn vào thẻ việc: {...bind(id, title)} */
  const bind = useCallback((id: string, title: string) => ({
    onPointerDown(e: React.PointerEvent) {
      if (e.pointerType === "touch" || e.button !== 0 || (e.target as HTMLElement).closest(SKIP)) return;
      const sx = e.clientX;
      const sy = e.clientY;
      let started = false;
      const mv = (ev: PointerEvent) => {
        if (!started && Math.hypot(ev.clientX - sx, ev.clientY - sy) > 5) {
          started = true;
          begin(id, title, ev.clientX, ev.clientY);
        }
        if (started) {
          ev.preventDefault();
          move(ev.clientX, ev.clientY);
        }
      };
      const up = () => {
        window.removeEventListener("pointermove", mv);
        window.removeEventListener("pointerup", up);
        window.removeEventListener("pointercancel", up);
        if (started) end();
      };
      window.addEventListener("pointermove", mv);
      window.addEventListener("pointerup", up);
      window.addEventListener("pointercancel", up);
    },
    onTouchStart(e: React.TouchEvent) {
      if (e.touches.length !== 1 || (e.target as HTMLElement).closest(SKIP)) return;
      const t = e.touches[0];
      const sx = t.clientX;
      const sy = t.clientY;
      let started = false;
      const timer = window.setTimeout(() => {
        started = true;
        begin(id, title, sx, sy);
      }, 350);
      const mv = (ev: TouchEvent) => {
        const p = ev.touches[0];
        if (!started) {
          if (Math.hypot(p.clientX - sx, p.clientY - sy) > 8) cleanup(); // đang cuộn trang
          return;
        }
        ev.preventDefault(); // đã cầm việc: không cuộn trang
        move(p.clientX, p.clientY);
      };
      const fin = (ev: TouchEvent) => {
        const was = started;
        cleanup();
        if (was) {
          ev.preventDefault(); // không bấm nhầm vào thứ nằm dưới ngón tay
          end();
        }
      };
      const cancel = () => {
        cleanup();
        set(null);
      };
      const cleanup = () => {
        window.clearTimeout(timer);
        document.removeEventListener("touchmove", mv);
        document.removeEventListener("touchend", fin);
        document.removeEventListener("touchcancel", cancel);
      };
      document.addEventListener("touchmove", mv, { passive: false });
      document.addEventListener("touchend", fin, { passive: false });
      document.addEventListener("touchcancel", cancel);
    },
    onContextMenu(e: React.MouseEvent) {
      if (cur.current) e.preventDefault(); // giữ lâu trên điện thoại không bật menu
    },
  }), []); // eslint-disable-line react-hooks/exhaustive-deps

  return { drag, bind };
}

/** Thẻ việc bay theo ngón tay / chuột khi đang kéo. */
export function DragGhost({ drag, label }: { drag: DragState | null; label: (over: string | null) => string }) {
  if (!drag) return null;
  return (
    <div
      className="pointer-events-none fixed z-[80] max-w-64 -translate-x-1/2 -translate-y-[130%] rounded-xl border border-cyan-400/60 bg-[var(--surface)] px-3 py-2 text-sm font-medium text-[var(--ink)] shadow-[0_12px_30px_rgba(15,23,42,0.25)]"
      style={{ left: drag.x, top: drag.y }}
      aria-hidden
    >
      <div className="truncate">{drag.title}</div>
      <div className="text-xs font-normal text-[#0F766E]">{label(drag.over)}</div>
    </div>
  );
}
