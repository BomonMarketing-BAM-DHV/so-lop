import type { InputHTMLAttributes, Ref, ReactNode, SelectHTMLAttributes, TextareaHTMLAttributes } from "react";
import { cx } from "./cx";

// Khung ô nhập / ô chọn đậm hơn, rê chuột viền xanh ngọc (24/12/2026, thầy Kiên: chỗ tương tác phải có khung rõ).
// Điện thoại: globals.css nâng chữ trong ô nhập lên 16px để Safari không tự phóng to khi chạm vào ô.
const FIELD =
  "w-full rounded-xl border border-white/25 bg-white/[0.05] px-3 py-2 text-sm text-slate-50 placeholder:text-slate-500 outline-none transition-[color,background-color,border-color,box-shadow] duration-[var(--dur-2)] hover:border-[#0f766e]/55 focus:border-cyan-400/70 focus:bg-white/[0.08] focus:ring-2 focus:ring-cyan-400/25";

// Ô chữ thường (không khai autoComplete) không phải ô đăng nhập: tắt tự điền của trình duyệt và
// trình quản lý mật khẩu (iCloud Keychain, Chrome, 1Password, LastPass, Bitwarden), kẻo chúng nhận nhầm
// "Mã ngành", "Khoá"… là ô tên đăng nhập / mật khẩu và chặn gõ. Ô đăng nhập thật tự khai autoComplete.
const NOT_LOGIN = { autoComplete: "off", "data-1p-ignore": "true", "data-lpignore": "true", "data-bwignore": "true", "data-form-type": "other" } as const;

export function MirrorInput({ className, ...p }: InputHTMLAttributes<HTMLInputElement> & { ref?: Ref<HTMLInputElement> }) {
  const plain = p.autoComplete == null && p.type !== "password" && p.type !== "email";
  // Ô số: bàn phím số trên điện thoại (bước 1 / 0,5 → có dấu thập phân)
  const mode = p.type === "number" ? (p.step != null && !Number.isInteger(Number(p.step)) ? "decimal" : "numeric") : undefined;
  return <input type="text" inputMode={mode} {...(plain ? NOT_LOGIN : null)} {...p} className={cx(FIELD, className)} />;
}
export function MirrorTextarea({ className, ...p }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea {...p} className={cx(FIELD, "min-h-20", className)} />;
}
export function MirrorSelect({ className, ...p }: SelectHTMLAttributes<HTMLSelectElement>) {
  return <select {...p} className={cx(FIELD, "[&>option]:bg-galaxy-panel", className)} />;
}
export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block space-y-1">
      <span className="text-sm font-medium text-slate-200">{label}</span>
      {children}
      {hint && <span className="block text-xs text-slate-400">{hint}</span>}
    </label>
  );
}
