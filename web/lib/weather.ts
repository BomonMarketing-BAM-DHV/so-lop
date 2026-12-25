// Thời tiết chung cho khung chào Tổng quan: Open-Meteo (miễn phí, không cần khoá, không gửi gì của người dùng ngoài toạ độ
// cố định TP.HCM). Lưu tạm 30 phút trong sessionStorage để không gọi lại mỗi lần mở trang.
export type Sky = "nang" | "may" | "u-am" | "suong" | "mua" | "dong";
export type Weather = { temp: number; sky: Sky; label: string; isDay: boolean; at: number };

const URL_ = "https://api.open-meteo.com/v1/forecast?latitude=10.82&longitude=106.63&current=temperature_2m,weather_code,is_day&timezone=Asia%2FHo_Chi_Minh";
const KEY = "so-lop:weather";

/** Mã thời tiết WMO → loại hiệu ứng + chữ tiếng Việt. */
export function skyOfCode(code: number): { sky: Sky; label: string } {
  if (code === 0) return { sky: "nang", label: "Trời quang" };
  if (code <= 2) return { sky: "may", label: "Có mây" };
  if (code === 3) return { sky: "u-am", label: "Nhiều mây" };
  if (code === 45 || code === 48) return { sky: "suong", label: "Sương mù" };
  if (code >= 95) return { sky: "dong", label: "Có dông" };
  if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82)) return { sky: "mua", label: code >= 61 ? "Có mưa" : "Mưa phùn" };
  return { sky: "may", label: "Có mây" };
}

export async function fetchWeather(): Promise<Weather | null> {
  try {
    const c = JSON.parse(sessionStorage.getItem(KEY) ?? "null") as Weather | null;
    if (c && Date.now() - c.at < 30 * 60_000) return c;
  } catch {
    /* bỏ qua */
  }
  try {
    const r = await fetch(URL_, { cache: "no-store" });
    if (!r.ok) return null;
    const j = (await r.json()) as { current?: { temperature_2m?: number; weather_code?: number; is_day?: number } };
    const cur = j.current;
    if (!cur || typeof cur.temperature_2m !== "number" || typeof cur.weather_code !== "number") return null;
    const w: Weather = { temp: Math.round(cur.temperature_2m), ...skyOfCode(cur.weather_code), isDay: cur.is_day !== 0, at: Date.now() };
    try {
      sessionStorage.setItem(KEY, JSON.stringify(w));
    } catch {
      /* bỏ qua */
    }
    return w;
  } catch {
    return null;
  }
}
