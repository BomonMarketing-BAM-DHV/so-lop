"use client";
// Thẻ trắng phẳng. tilt: nghiêng 3D nhẹ theo con trỏ (tối đa ±4°, chỉ khi có chuột, tắt khi giảm chuyển động) +
// nổi lên khi rê chuột. Vẽ bằng biến CSS --rx / --ry (transform do card đồ hoạ lo), không cần thư viện chuyển động.
// sheen: vệt sáng lướt khi hover. dense: khung cho bảng dày đặc.
import type { HTMLAttributes, PointerEvent, ReactNode } from "react";
import { cx } from "./cx";

type Props = HTMLAttributes<HTMLDivElement> & { tilt?: boolean; sheen?: boolean; dense?: boolean; children: ReactNode };

function tiltMove(e: PointerEvent<HTMLDivElement>) {
  if (e.pointerType !== "mouse") return;
  const el = e.currentTarget;
  const r = el.getBoundingClientRect();
  const px = (e.clientX - r.left) / r.width - 0.5;
  const py = (e.clientY - r.top) / r.height - 0.5;
  el.style.setProperty("--ry", `${(px * 8).toFixed(2)}deg`);
  el.style.setProperty("--rx", `${(-py * 8).toFixed(2)}deg`);
}
function tiltLeave(e: PointerEvent<HTMLDivElement>) {
  e.currentTarget.style.removeProperty("--rx");
  e.currentTarget.style.removeProperty("--ry");
}

export function MirrorCard({ tilt, sheen, dense, className, children, onPointerMove, onPointerLeave, ...rest }: Props) {
  const base = cx("rounded-2xl", dense ? "mirror-dense" : "mirror", sheen && "sheen", tilt && "tilt h-full", className);
  return (
    <div
      {...rest}
      className={base}
      onPointerMove={tilt ? (e) => (tiltMove(e), onPointerMove?.(e)) : onPointerMove}
      onPointerLeave={tilt ? (e) => (tiltLeave(e), onPointerLeave?.(e)) : onPointerLeave}
    >
      {children}
    </div>
  );
}
