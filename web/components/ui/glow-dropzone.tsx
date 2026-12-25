"use client";
// Vùng kéo-thả kính phát sáng; nảy nhẹ 3D khi thả file.
import { m as motion, useAnimationControls } from "framer-motion";
import { UploadCloud } from "lucide-react";
import { useState, type ReactNode } from "react";
import { cx } from "./cx";

export function GlowDropzone({ onFiles, accept, multiple, title, hint }: {
  onFiles: (files: File[]) => void;
  accept?: string;
  multiple?: boolean;
  title: ReactNode;
  hint?: ReactNode;
}) {
  const [over, setOver] = useState(false);
  const controls = useAnimationControls();
  function take(list: FileList | null) {
    const files = Array.from(list ?? []);
    if (!files.length) return;
    controls.start({ scale: [1, 0.97, 1.02, 1], rotateX: [0, 6, -2, 0], transition: { duration: 0.45 } });
    onFiles(multiple ? files : files.slice(0, 1));
  }
  return (
    <div style={{ perspective: 800 }}>
      <motion.label
        animate={controls}
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          take(e.dataTransfer.files);
        }}
        className={cx(
          "flex cursor-pointer flex-col items-center justify-center gap-1 rounded-2xl border-2 border-dashed px-4 py-7 text-center text-sm transition-all",
          over ? "border-cyan-300 bg-cyan-400/10 shadow-glow-cyan" : "border-white/20 bg-white/[0.03] hover:border-cyan-300/60 hover:bg-white/[0.06]",
        )}
      >
        <UploadCloud className={cx("mb-1", over ? "text-cyan-200" : "text-slate-400")} size={28} />
        <span className="font-medium text-slate-100">{title}</span>
        {hint && <span className="text-xs text-slate-400">{hint}</span>}
        <input type="file" accept={accept} multiple={multiple} className="sr-only" onChange={(e) => take(e.target.files)} />
      </motion.label>
    </div>
  );
}
