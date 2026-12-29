import { THEME_BOOT } from "./theme";
// Mức hiệu ứng nền và chuyển trang, lưu riêng từng máy (iPhone có thể để Nhẹ, máy tính để Đầy đủ).
// Đặt ở <html data-fx>; app/layout.tsx đọc trước khi vẽ trang để không nhấp nháy.
export type FxLevel = "full" | "lite" | "off";
export const FX_KEY = "so-lop:fx";
export const FX_OPTIONS: { v: FxLevel; label: string; hint: string }[] = [
  { v: "full", label: "Đầy đủ", hint: "Hành tinh trôi chậm, sao băng, trang hiện lên có chiều sâu" },
  { v: "lite", label: "Nhẹ", hint: "Hành tinh đứng yên, trang chỉ mờ dần lên. Hợp máy yếu hoặc khi pin yếu" },
  { v: "off", label: "Tắt", hint: "Chỉ nền sao, không hành tinh, không chuyển cảnh" },
];

export const isFx = (v: unknown): v is FxLevel => v === "full" || v === "lite" || v === "off";

/** Đoạn script chạy trước khi vẽ trang (nhúng thẳng vào <head>). */
/** Kèm lớp "vt" khi trình duyệt có View Transitions: chuyển trang do View Transitions lo, .page-enter thôi trượt cả khung (globals.css). */
export const FX_BOOT = THEME_BOOT + `try{var f=localStorage.getItem("${FX_KEY}");if(f==="lite"||f==="off")document.documentElement.dataset.fx=f}catch(e){}try{if(document.startViewTransition)document.documentElement.classList.add("vt")}catch(e){}`;

export function getFx(): FxLevel {
  if (typeof document === "undefined") return "full";
  const v = document.documentElement.dataset.fx;
  return isFx(v) ? v : "full";
}

export function setFx(v: FxLevel) {
  if (v === "full") delete document.documentElement.dataset.fx;
  else document.documentElement.dataset.fx = v;
  try {
    if (v === "full") localStorage.removeItem(FX_KEY);
    else localStorage.setItem(FX_KEY, v);
  } catch {
    /* chế độ riêng tư: chỉ áp cho lần mở này */
  }
}
