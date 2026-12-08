"use client";
// Thẻ kính phản chiếu. tilt: nghiêng 3D theo con trỏ (tối đa ±5°, chỉ khi có chuột,
// tắt khi prefers-reduced-motion). sheen: vệt sáng lướt khi hover. dense: kính tối đặc cho bảng.
import { motion, useMotionValue, useReducedMotion, useSpring } from "framer-motion";
import type { HTMLAttributes, ReactNode } from "react";
import { cx } from "./cx";

type Props = HTMLAttributes<HTMLDivElement> & { tilt?: boolean; sheen?: boolean; dense?: boolean; children: ReactNode };

export function MirrorCard({ tilt, sheen, dense, className, children, ...rest }: Props) {
  const reduce = useReducedMotion();
  const rx = useSpring(useMotionValue(0), { stiffness: 220, damping: 20 });
  const ry = useSpring(useMotionValue(0), { stiffness: 220, damping: 20 });
  const base = cx("rounded-2xl", dense ? "mirror-dense" : "mirror", sheen && "sheen", className);

  if (!tilt || reduce) {
    return (
      <div {...rest} className={base}>
        {children}
      </div>
    );
  }
  return (
    <div style={{ perspective: 1000 }} className="h-full">
      <motion.div
        {...(rest as object)}
        className={cx(base, "h-full transition-shadow duration-300 hover:shadow-tilt will-change-transform")}
        style={{ rotateX: rx, rotateY: ry, transformStyle: "preserve-3d" }}
        onPointerMove={(e) => {
          if (e.pointerType !== "mouse") return;
          const r = e.currentTarget.getBoundingClientRect();
          const px = (e.clientX - r.left) / r.width - 0.5;
          const py = (e.clientY - r.top) / r.height - 0.5;
          ry.set(px * 10); // ±5°
          rx.set(-py * 10);
        }}
        onPointerLeave={() => {
          rx.set(0);
          ry.set(0);
        }}
      >
        {children}
      </motion.div>
    </div>
  );
}
