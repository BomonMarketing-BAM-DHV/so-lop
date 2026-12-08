"use client";
// Thanh công cụ nổi ở đáy màn hình, hiện khi có lựa chọn (vd. chọn nhiều sinh viên).
import { AnimatePresence, motion } from "framer-motion";
import type { ReactNode } from "react";

export function FloatingDock({ show, label, children }: { show: boolean; label: ReactNode; children: ReactNode }) {
  return (
    <AnimatePresence>
      {show && (
        <motion.div
          role="toolbar"
          aria-label="Thao tác với mục đã chọn"
          initial={{ y: 40, opacity: 0, scale: 0.96 }}
          animate={{ y: 0, opacity: 1, scale: 1 }}
          exit={{ y: 40, opacity: 0, scale: 0.96 }}
          transition={{ duration: 0.2, ease: "easeOut" }}
          className="mirror fixed bottom-5 left-1/2 z-40 flex -translate-x-1/2 items-center gap-2 rounded-2xl px-3 py-2 shadow-tilt"
        >
          <span className="px-2 text-sm text-slate-200">{label}</span>
          <span className="h-6 w-px bg-white/15" />
          {children}
        </motion.div>
      )}
    </AnimatePresence>
  );
}
