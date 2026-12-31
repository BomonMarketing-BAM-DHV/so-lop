// Xưng hô của giảng viên đang đăng nhập (31/12/2026, thầy Kiên: "cô Thy, cô Linh, thầy Hải, thầy Kiên, chọn xưng hô cho đúng
// và tuỳ chỉnh lại các thông báo, tin nhắn cho phù hợp"). Mỗi người tự chọn ở Cài đặt → Xưng hô: "thầy" hoặc "cô" + tên gọi
// (vd "Linh"). Lưu ở user_prefs.layout.xungHo / layout.tenGoi (không cần SQL mới), kèm một bản trong máy theo từng tài khoản
// để lời chào hiện đúng ngay khi mở app. Chưa chọn thì app viết "thầy/cô" như trước (không đoán theo tên).
import { useSyncExternalStore } from "react";
import { readLayout } from "./class-layout";
import { sb } from "./supabase/client";

export type XungHo = "thay" | "co";
export type XungHoPrefs = { xh: XungHo | null; ten: string };

export const XUNG_HO_OPTIONS: { v: XungHo; label: string }[] = [
  { v: "thay", label: "Thầy" },
  { v: "co", label: "Cô" },
];

const EVENT = "so-lop:xung-ho";
const EMPTY: XungHoPrefs = { xh: null, ten: "" };
let uid: string | null = null;
let cur: XungHoPrefs = EMPTY;

const key = (id: string) => `so-lop:xung-ho:${id}`;
export const isXungHo = (v: unknown): v is XungHo => v === "thay" || v === "co";
export const cleanTen = (v: unknown) => (typeof v === "string" ? v.trim().replace(/\s+/g, " ").slice(0, 30) : "");

/** Chữ xưng hô viết thường: "thầy" / "cô" / "thầy/cô" (chưa chọn). */
export function xhWord(x: XungHo | null | undefined = cur.xh) {
  return x === "thay" ? "thầy" : x === "co" ? "cô" : "thầy/cô";
}
/** Như xhWord nhưng viết hoa chữ đầu: "Thầy" / "Cô" / "Thầy/cô". */
export const XhWord = (x: XungHo | null | undefined = cur.xh) => cap(xhWord(x));
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Cách gọi đầy đủ: "thầy Kiên", "cô Linh"; chưa chọn xưng hô thì chỉ tên ("Kiên") hoặc "thầy/cô". */
export function xhCall(p: XungHoPrefs = cur, capFirst = false) {
  const s = p.xh ? (p.ten ? `${xhWord(p.xh)} ${p.ten}` : xhWord(p.xh)) : p.ten || "thầy/cô";
  return capFirst ? cap(s) : s;
}

/**
 * Đổi các chữ "thầy/cô", "Thầy/cô", "thầy / cô", "thầy cô" (gọi người đang dùng app) trong một câu theo xưng hô đã chọn.
 * Dùng cho câu do database / máy chủ viết sẵn (chuông thông báo, lỗi). "các thầy cô" (nói về nhiều người) giữ nguyên.
 */
export function xh(text: string, x: XungHo | null | undefined = cur.xh): string {
  if (!x || !text) return text;
  const w = xhWord(x);
  return text.replace(/(các\s+)?(T|t)hầy\s*\/\s*(c|C)ô|(các\s+)?(T|t)hầy cô/g, (m, a1, t1, _c, a2, t2) => {
    if (a1 || a2) return m;
    return (t1 ?? t2) === "T" ? cap(w) : w;
  });
}

function read(): XungHoPrefs {
  return cur;
}
function write(p: XungHoPrefs) {
  cur = p;
  try {
    if (uid) localStorage.setItem(key(uid), JSON.stringify(p));
  } catch {
    /* chế độ riêng tư */
  }
  window.dispatchEvent(new Event(EVENT));
}
function parse(v: unknown): XungHoPrefs {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  return { xh: isXungHo(o.xh) ? o.xh : null, ten: cleanTen(o.ten) };
}

/**
 * Gọi khi biết người đang đăng nhập (khung app): đọc bản trong máy của đúng tài khoản đó, rồi bản trên database.
 * Đổi tài khoản trên cùng máy thì không lẫn xưng hô của người trước.
 */
export function initXungHo(id: string | null) {
  if (typeof window === "undefined" || id === uid) return;
  uid = id;
  if (!id) return write(EMPTY);
  let local = EMPTY;
  try {
    local = parse(JSON.parse(localStorage.getItem(key(id)) ?? "{}"));
  } catch {
    /* bỏ qua */
  }
  write(local);
  readLayout().then(
    (l) => {
      if (!l || uid !== id) return;
      const p = { xh: isXungHo(l.xungHo) ? l.xungHo : null, ten: cleanTen(l.tenGoi) };
      if (p.xh !== cur.xh || p.ten !== cur.ten) write(p);
    },
    () => {},
  );
}

function subscribe(cb: () => void) {
  window.addEventListener(EVENT, cb);
  return () => window.removeEventListener(EVENT, cb);
}

/** Xưng hô của người đang đăng nhập; đổi ở Cài đặt thì mọi chỗ dùng hook này vẽ lại ngay. */
export function useXungHo(): XungHoPrefs {
  return useSyncExternalStore(subscribe, read, () => EMPTY);
}

/** Lưu (giữ nguyên các tuỳ chọn bố cục khác). Trả về false nếu chỉ lưu được trong máy này. */
export async function saveXungHo(p: XungHoPrefs): Promise<boolean> {
  const next = { xh: isXungHo(p.xh) ? p.xh : null, ten: cleanTen(p.ten) };
  write(next);
  const { data } = await sb().auth.getUser();
  if (!data.user) return false;
  const l = await readLayout();
  if (!l) return false;
  const layout: Record<string, unknown> = { ...l, xungHo: next.xh, tenGoi: next.ten };
  if (!next.xh) delete layout.xungHo;
  if (!next.ten) delete layout.tenGoi;
  const { error } = await sb().from("user_prefs").upsert({ user_id: data.user.id, layout, updated_at: new Date().toISOString() });
  if (error) throw error;
  return true;
}

/** Tên gọi mặc định khi chưa đặt: chữ cuối của họ tên (cách cũ của lời chào). */
export const defaultTen = (fullName: string | null | undefined) => fullName?.trim().split(/\s+/).pop() ?? "";
