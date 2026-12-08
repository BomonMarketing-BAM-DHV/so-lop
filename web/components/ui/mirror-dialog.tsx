"use client";
// Hộp thoại kính dùng <dialog> gốc; mở bằng hiệu ứng phóng chiều sâu 0.96 → 1 trong 200 ms.
import { motion } from "framer-motion";
import { X } from "lucide-react";
import { useEffect, useRef, type ReactNode } from "react";
import { cx } from "./cx";

export function MirrorDialog({ open, onClose, title, children, wide }: { open: boolean; onClose: () => void; title: string; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog ref={ref} onClose={onClose} className={cx("m-auto w-[calc(100%-1.5rem)] overflow-visible bg-transparent p-0 text-slate-50", wide ? "max-w-4xl" : "max-w-lg")}>
      {open && (
        <motion.div
          initial={{ scale: 0.96, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ duration: 0.2, ease: "easeOut" }}
          className="mirror-dense flex max-h-[90dvh] flex-col rounded-2xl"
        >
          <div className="flex items-center justify-between border-b border-white/10 px-5 py-3">
            <h2 className="text-base font-semibold">{title}</h2>
            <button onClick={onClose} className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white" aria-label="Đóng">
              <X size={18} />
            </button>
          </div>
          <div className="overflow-y-auto px-5 py-4">{children}</div>
        </motion.div>
      )}
    </dialog>
  );
}
