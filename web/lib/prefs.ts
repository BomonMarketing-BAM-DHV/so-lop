// Tuỳ chọn riêng của từng giảng viên (0025, bảng user_prefs): thứ tự và các mục ẩn trên menu.
// Lưu thêm một bản trong máy (localStorage) để menu hiện đúng ngay khi mở app, rồi đồng bộ với database.
import { useEffect, useState } from "react";
import { sb } from "./supabase/client";
import { isMissingObject } from "./system-status";

export type NavPrefs = { order?: string[]; hidden?: string[] };

const KEY = "so-lop:nav";
/** Mục luôn hiện (trang đầu của app). */
export const NAV_LOCKED = "/";

export function cachedNav(): NavPrefs {
  if (typeof window === "undefined") return {};
  try {
    return clean(JSON.parse(localStorage.getItem(KEY) ?? "{}"));
  } catch {
    return {};
  }
}

function cache(p: NavPrefs) {
  try {
    localStorage.setItem(KEY, JSON.stringify(p));
  } catch {
    /* chế độ riêng tư: bỏ qua */
  }
}

/** Chỉ giữ chuỗi đường dẫn hợp lệ, tối đa 20 mục. */
export function clean(p: unknown): NavPrefs {
  const o = (p && typeof p === "object" ? p : {}) as Record<string, unknown>;
  const list = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && x.startsWith("/")).slice(0, 20) : undefined);
  const out: NavPrefs = {};
  const order = list(o.order);
  const hidden = list(o.hidden)?.filter((h) => h !== NAV_LOCKED);
  if (order?.length) out.order = order;
  if (hidden?.length) out.hidden = hidden;
  return out;
}

/** Đọc từ database (null = database chưa chạy 0025 hoặc lỗi mạng: giữ bản trong máy). */
export async function fetchNav(): Promise<NavPrefs | null> {
  const { data, error } = await sb().from("user_prefs").select("nav").maybeSingle();
  if (error) {
    if (isMissingObject(error)) return null;
    throw error;
  }
  const p = clean(data?.nav);
  cache(p);
  return p;
}

export async function saveNav(p: NavPrefs) {
  const nav = clean(p);
  cache(nav);
  window.dispatchEvent(new Event("so-lop:nav")); // menu đổi ngay, kể cả khi lưu lên database lỗi
  const { data } = await sb().auth.getUser();
  if (!data.user) return;
  const { error } = await sb().from("user_prefs").upsert({ user_id: data.user.id, nav, updated_at: new Date().toISOString() });
  if (error) throw error;
}

/** Áp tuỳ chọn lên danh sách menu gốc: sắp theo thứ tự đã lưu (mục mới thêm sau cùng giữ chỗ gốc), bỏ mục ẩn. */
export function applyNav<T extends { href: string }>(items: readonly T[], p: NavPrefs, includeHidden = false): T[] {
  const rank = new Map((p.order ?? []).map((h, i) => [h, i]));
  const sorted = items
    .map((it, i) => ({ it, i, r: rank.get(it.href) }))
    .sort((a, b) => (a.r ?? 1000 + a.i) - (b.r ?? 1000 + b.i))
    .map((x) => x.it);
  if (includeHidden) return sorted;
  const hidden = new Set(p.hidden ?? []);
  return sorted.filter((it) => it.href === NAV_LOCKED || !hidden.has(it.href));
}

let fetched = false;

/** Menu theo tuỳ chọn của người đang đăng nhập: bản trong máy hiện ngay, bản trên database cập nhật sau. */
export function useNavPrefs(signedIn: boolean): NavPrefs {
  const [p, setP] = useState<NavPrefs>(cachedNav);
  useEffect(() => {
    const on = () => setP(cachedNav());
    window.addEventListener("so-lop:nav", on);
    if (signedIn && !fetched) {
      fetched = true; // mỗi lần mở app đọc database một lần, các trang sau dùng bản trong máy
      fetchNav().then((x) => x && setP(x)).catch(() => { fetched = false; });
    }
    return () => window.removeEventListener("so-lop:nav", on);
  }, [signedIn]);
  return p;
}
