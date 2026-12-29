"use client";
// Hộp thoại kính dùng <dialog> gốc; mở bằng hiệu ứng phóng chiều sâu 0.96 → 1 trong 200 ms.
import { m as motion } from "framer-motion";
import { X } from "lucide-react";
import { useEffect, useRef, type ReactNode } from "react";
import { cx } from "./cx";
import { DUR, EASE } from "./motion";

export function MirrorDialog({ open, onClose, title, children, wide }: { open: boolean; onClose: () => void; title: string; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog ref={ref} onClose={onClose} className={cx(
      // Điện thoại: hộp thoại bám mép trên (chừa tai thỏ) để bàn phím bật lên không che ô đang gõ; máy tính: giữa màn hình
      "mx-auto mt-[calc(env(safe-area-inset-top)+0.75rem)] mb-auto w-[calc(100%-1.5rem)] overflow-visible bg-transparent p-0 text-slate-50 sm:my-auto",
      wide ? "max-w-4xl" : "max-w-lg",
    )}>
      {open && (
        <motion.div
          initial={{ scale: 0.97, y: 8, opacity: 0 }}
          animate={{ scale: 1, y: 0, opacity: 1 }}
          transition={{ duration: DUR.base, ease: EASE }}
          className="mirror-dense shadow-[var(--shadow-3)]! flex max-h-[calc(100dvh-env(safe-area-inset-top)-env(safe-area-inset-bottom)-1.5rem)] flex-col rounded-2xl sm:max-h-[90dvh]"
        >
          <div className="flex items-center justify-between gap-2 border-b border-white/10 py-1.5 pr-2 pl-4 sm:py-3 sm:pr-3 sm:pl-5">
            <h2 className="line-clamp-2 min-w-0 text-base font-semibold">{title}</h2>
            <button onClick={onClose} className="grid h-11 w-11 shrink-0 place-items-center rounded-lg text-slate-400 hover:bg-white/10 hover:text-white sm:h-8 sm:w-8" aria-label="Đóng">
              <X size={18} />
            </button>
          </div>
          <div className="overflow-y-auto overscroll-contain px-4 py-4 sm:px-5">{children}</div>
        </motion.div>
      )}
    </dialog>
  );
}
