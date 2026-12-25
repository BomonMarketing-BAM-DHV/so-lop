// Bố cục riêng trang lớp của từng giảng viên (0026, cột user_prefs.layout.classTabs):
// đổi tên, thứ tự và ẩn các thẻ (Bảng điểm, Sinh viên, Điểm danh…). Áp cho mọi lớp của thầy/cô.
// Lưu thêm một bản trong máy để trang hiện đúng ngay, rồi đồng bộ với database.
import { useEffect, useState } from "react";
import { sb } from "./supabase/client";
import { isMissingObject } from "./system-status";

export type TabPrefs = { order?: string[]; hidden?: string[]; labels?: Record<string, string> };
export type TabDef = { key: string; label: string };

/** Thẻ luôn hiện (để không lỡ tay ẩn hết): Bảng điểm, và trang Hôm nay mở mặc định (24/12/2026). */
export const TAB_LOCKED = "diem";
export const TABS_LOCKED: ReadonlySet<string> = new Set([TAB_LOCKED, "hom-nay"]);
export const isLockedTab = (k: string) => TABS_LOCKED.has(k);
export const LABEL_MAX = 30;
const KEY = "so-lop:class-tabs";
const EVENT = "so-lop:class-tabs";
const KEY_RE = /^[a-z][a-z-]{0,29}$/;

/** Chỉ giữ khoá thẻ hợp lệ, nhãn ngắn, không ẩn thẻ khoá. */
export function cleanTabs(p: unknown): TabPrefs {
  const o = (p && typeof p === "object" ? p : {}) as Record<string, unknown>;
  const keys = (v: unknown) => (Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === "string" && KEY_RE.test(x)))].slice(0, 30) : []);
  const out: TabPrefs = {};
  const order = keys(o.order);
  const hidden = keys(o.hidden).filter((k) => !isLockedTab(k));
  if (order.length) out.order = order;
  if (hidden.length) out.hidden = hidden;
  if (o.labels && typeof o.labels === "object" && !Array.isArray(o.labels)) {
    const labels: Record<string, string> = {};
    for (const [k, v] of Object.entries(o.labels as Record<string, unknown>).slice(0, 30)) {
      const t = typeof v === "string" ? v.trim().slice(0, LABEL_MAX) : "";
      if (KEY_RE.test(k) && t) labels[k] = t;
    }
    if (Object.keys(labels).length) out.labels = labels;
  }
  return out;
}

/** Áp tuỳ chọn lên danh sách thẻ gốc: thứ tự đã lưu (thẻ mới thêm giữ chỗ gốc, sau cùng), tên riêng, bỏ thẻ ẩn
 * (trừ thẻ khoá và thẻ đang mở). */
export function applyTabs(tabs: readonly TabDef[], p: TabPrefs, opts: { includeHidden?: boolean; keep?: string } = {}): (TabDef & { hidden: boolean; base: string })[] {
  const rank = new Map((p.order ?? []).map((k, i) => [k, i]));
  const hidden = new Set(p.hidden ?? []);
  return tabs
    .map((t, i) => ({ t, i, r: rank.get(t.key) }))
    .sort((a, b) => (a.r ?? 1000 + a.i) - (b.r ?? 1000 + b.i))
    .map(({ t }) => ({ key: t.key, base: t.label, label: p.labels?.[t.key] ?? t.label, hidden: !isLockedTab(t.key) && hidden.has(t.key) }))
    .filter((t) => opts.includeHidden || !t.hidden || t.key === opts.keep);
}

export function cachedTabs(): TabPrefs {
  if (typeof window === "undefined") return {};
  try {
    return cleanTabs(JSON.parse(localStorage.getItem(KEY) ?? "{}"));
  } catch {
    return {};
  }
}

function cache(p: TabPrefs) {
  try {
    localStorage.setItem(KEY, JSON.stringify(p));
  } catch {
    /* chế độ riêng tư: bỏ qua */
  }
}

/** Đọc cả cột layout (null = database chưa có cột này, tức chưa chạy 0026). */
export async function readLayout(): Promise<Record<string, unknown> | null> {
  const { data, error } = await sb().from("user_prefs").select("layout").maybeSingle();
  if (error) {
    if (isMissingObject(error) || /layout/.test(error.message)) return null;
    throw error;
  }
  const l = data?.layout;
  return l && typeof l === "object" && !Array.isArray(l) ? (l as Record<string, unknown>) : {};
}

export async function fetchTabs(): Promise<TabPrefs | null> {
  const l = await readLayout();
  if (!l) return null;
  const p = cleanTabs(l.classTabs);
  cache(p);
  return p;
}

/** Lưu (giữ nguyên các tuỳ chọn bố cục khác). Trả về false nếu chỉ lưu được trong máy này. */
export async function saveTabs(p: TabPrefs): Promise<boolean> {
  const tabs = cleanTabs(p);
  cache(tabs);
  window.dispatchEvent(new Event(EVENT)); // trang đổi ngay, kể cả khi lưu lên database lỗi
  const { data } = await sb().auth.getUser();
  if (!data.user) return false;
  const l = await readLayout();
  if (!l) return false;
  const { error } = await sb().from("user_prefs").upsert({ user_id: data.user.id, layout: { ...l, classTabs: tabs }, updated_at: new Date().toISOString() });
  if (error) throw error;
  return true;
}

let fetched = false;

/** Tuỳ chọn thẻ của người đang đăng nhập: bản trong máy hiện ngay, bản trên database cập nhật sau. */
export function useTabPrefs(): TabPrefs {
  const [p, setP] = useState<TabPrefs>(cachedTabs);
  useEffect(() => {
    const on = () => setP(cachedTabs());
    window.addEventListener(EVENT, on);
    if (!fetched) {
      fetched = true;
      fetchTabs().then((x) => x && setP(x)).catch(() => { fetched = false; });
    }
    return () => window.removeEventListener(EVENT, on);
  }, []);
  return p;
}
