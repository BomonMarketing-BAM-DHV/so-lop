// Giao diện Sáng / Tối / Theo máy (26/12/2026), lưu riêng từng máy. Đặt ở <html data-theme="dark">;
// FX_BOOT (lib/fx.ts) đọc trước khi vẽ trang để không nhấp nháy. Mặc định: Sáng.
export type ThemeMode = "light" | "dark" | "system";
export const THEME_KEY = "so-lop:theme";
export const THEME_OPTIONS: { v: ThemeMode; label: string; hint: string }[] = [
  { v: "light", label: "Sáng", hint: "Nền sáng, dễ đọc ban ngày" },
  { v: "dark", label: "Tối", hint: "Nền tối, đỡ chói khi dạy buổi tối hoặc chiếu lên màn hình" },
  { v: "system", label: "Theo máy", hint: "Tự đổi theo cài đặt sáng / tối của máy" },
];

export const isTheme = (v: unknown): v is ThemeMode => v === "light" || v === "dark" || v === "system";

/** Đoạn script chạy trước khi vẽ trang (ghép vào FX_BOOT). */
export const THEME_BOOT = `try{var t=localStorage.getItem("${THEME_KEY}");if(t==="dark"||(t==="system"&&matchMedia("(prefers-color-scheme: dark)").matches))document.documentElement.dataset.theme="dark"}catch(e){}`;

export function getTheme(): ThemeMode {
  try {
    const v = localStorage.getItem(THEME_KEY);
    return isTheme(v) ? v : "light";
  } catch {
    return "light";
  }
}

let mq: MediaQueryList | null = null;
const onSystem = () => apply("system");

function apply(mode: ThemeMode) {
  const dark = mode === "dark" || (mode === "system" && matchMedia("(prefers-color-scheme: dark)").matches);
  const root = document.documentElement;
  if (dark) root.dataset.theme = "dark";
  else delete root.dataset.theme;
  // Thanh trạng thái trên điện thoại theo màu nền
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", dark ? "#0e1012" : "#f7f7f5");
}

export function setTheme(mode: ThemeMode) {
  try {
    if (mode === "light") localStorage.removeItem(THEME_KEY);
    else localStorage.setItem(THEME_KEY, mode);
  } catch {
    /* chế độ riêng tư: chỉ áp cho lần mở này */
  }
  mq?.removeEventListener("change", onSystem);
  mq = null;
  if (mode === "system") {
    mq = matchMedia("(prefers-color-scheme: dark)");
    mq.addEventListener("change", onSystem);
  }
  apply(mode);
}

/** Gọi một lần khi app mở: theo dõi máy đổi sáng / tối nếu đang chọn "Theo máy". */
export function watchSystemTheme() {
  if (typeof window === "undefined") return;
  if (getTheme() === "system") setTheme("system");
}
