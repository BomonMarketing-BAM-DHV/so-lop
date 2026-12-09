export const APP_NAME = "Sổ lớp";
/** Địa chỉ chính thức (bản production). Link mời / link xuất lịch luôn dùng địa chỉ này
 *  khi đang mở app ở bản xem trước của Vercel (…-xxxx.vercel.app). */
export const PRODUCTION_URL = "https://so-lop-two.vercel.app";
export function publicOrigin(): string {
  if (typeof window === "undefined") return PRODUCTION_URL;
  const { origin, hostname } = window.location;
  return hostname.endsWith(".vercel.app") ? PRODUCTION_URL : origin;
}
export const SCHOOLS = ["Trường Đại học Văn Hiến", "Trường Đại học Hùng Vương TP.HCM"];
