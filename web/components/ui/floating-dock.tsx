"use client";
// Thanh công cụ nổi ở đáy màn hình, hiện khi có lựa chọn (vd. chọn nhiều sinh viên).
import { AnimatePresence, m as motion } from "framer-motion";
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
          className="fixed inset-x-0 bottom-[calc(5rem+env(safe-area-inset-bottom))] md:bottom-5 z-40 mx-auto flex w-fit max-w-[calc(100vw-1.5rem)] flex-wrap items-center justify-center gap-x-4 gap-y-1 rounded-2xl border border-white/15 border-t-white/30 border-l-white/25 bg-galaxy-900/95 px-4 py-2 shadow-tilt backdrop-blur-xl"
        >
          <span className="text-sm whitespace-nowrap text-slate-100">{label}</span>
          <span className="hidden h-6 w-px bg-white/15 sm:block" aria-hidden />
          {children}
        </motion.div>
      )}
    </AnimatePresence>
  );
}
