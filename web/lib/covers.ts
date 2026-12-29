// Ảnh bìa cho thẻ lớp và thẻ môn (đợt làm đẹp 2, 25/12/2026, thầy Kiên: "wow như vision board").
// Ảnh bìa vẽ hoàn toàn bằng CSS (gradient + hoa văn + biểu tượng lucide theo tên môn): không tải ảnh, không bản quyền, 0 byte mạng.
// Mặc định sinh theo mã môn (hoặc tên môn) nên mọi lớp của cùng một môn và thư mục học liệu của môn đó cùng một tông.
// Giảng viên đổi được tông màu / hoa văn cho từng lớp, từng thư mục: lưu ở user_prefs.layout.covers (cột có sẵn từ 0026,
// không cần SQL mới) và một bản trong máy để hiện ngay. Khoá = id lớp hoặc id thư mục; giá trị = "<tông>.<hoa văn>".
import { useSyncExternalStore, type CSSProperties } from "react";
import { readLayout } from "./class-layout";
import { sb } from "./supabase/client";

export type Palette = { key: string; name: string; a: string; b: string; c: string };

/** Tông màu (a = đậm, đủ tương phản với chữ trắng; b = giữa; c = sáng). */
export const PALETTES: Palette[] = [
  { key: "ngoc", name: "Ngọc", a: "#0f766e", b: "#14b8a6", c: "#a7f3d0" },
  { key: "bien", name: "Biển", a: "#1d4ed8", b: "#0ea5e9", c: "#a5f3fc" },
  { key: "hoang-hon", name: "Hoàng hôn", a: "#c2410c", b: "#f43f5e", c: "#fde68a" },
  { key: "oai-huong", name: "Oải hương", a: "#6d28d9", b: "#a855f7", c: "#fbcfe8" },
  { key: "rung", name: "Rừng", a: "#166534", b: "#22c55e", c: "#d9f99d" },
  { key: "dao", name: "Đào", a: "#be123c", b: "#fb7185", c: "#fed7aa" },
  { key: "dem", name: "Đêm", a: "#1e1b4b", b: "#4f46e5", c: "#67e8f9" },
  { key: "cam", name: "Cam", a: "#b45309", b: "#f59e0b", c: "#fef08a" },
  { key: "hong", name: "Hồng", a: "#9d174d", b: "#ec4899", c: "#ddd6fe" },
  { key: "bac-ha", name: "Bạc hà", a: "#047857", b: "#10b981", c: "#bae6fd" },
  { key: "san-ho", name: "San hô", a: "#9a3412", b: "#fb923c", c: "#fecdd3" },
  { key: "khoi", name: "Khói", a: "#1f2937", b: "#64748b", c: "#e2e8f0" },
];

/** Tông tự gán cho lớp / môn chưa chọn tông (cùng họ xanh ngọc của app). */
const DEFAULT_PALETTES = PALETTES.filter((p) => ["ngoc", "bien", "bac-ha", "rung"].includes(p.key));

export const PATTERNS = [
  { key: "mesh", name: "Loang" },
  { key: "song", name: "Sóng" },
  { key: "cham", name: "Chấm bi" },
  { key: "tia", name: "Tia nắng" },
] as const;
export type PatternKey = (typeof PATTERNS)[number]["key"];

/** Băm chuỗi ổn định (FNV-1a 32 bit). */
export function hash(s: string) {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** Bỏ dấu, viết thường: để dò từ khoá trong tên môn. */
export const plain = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d").replace(/Đ/g, "d").toLowerCase();

/** Chủ đề minh hoạ theo tên môn (biểu tượng chọn ở components/ui/cover.tsx). */
const TOPICS: [RegExp, string][] = [
  [/\bai\b|tri tue nhan tao|chatgpt|tao sinh/, "ai"],
  [/khach hang|\bcrm\b/, "crm"],
  [/thuong hieu|brand/, "brand"],
  [/phan phoi|kenh/, "kenh"],
  [/dau tu|tai chinh/, "dau-tu"],
  [/du an/, "du-an"],
  [/noi dung|content|viet/, "noi-dung"],
  [/\bseo\b|tim kiem/, "seo"],
  [/dich vu/, "dich-vu"],
  [/ban hang|ban le|sales/, "ban-hang"],
  [/nghien cuu|phuong phap/, "nghien-cuu"],
  [/truyen thong|\bimc\b|quang cao/, "truyen-thong"],
  [/ky thuat so|\bso\b|digital|dien tu|online/, "so"],
  [/quoc te|toan cau/, "quoc-te"],
  [/doanh nghiep|quan tri|chien luoc/, "doanh-nghiep"],
  [/marketing|nguyen ly/, "marketing"],
];

export function topicOf(name: string) {
  const p = plain(name);
  return TOPICS.find(([re]) => re.test(p))?.[1] ?? "khac";
}

export type Cover = { palette: Palette; pattern: PatternKey; topic: string; style: CSSProperties; custom: boolean };

const isPattern = (k: string): k is PatternKey => PATTERNS.some((p) => p.key === k);

/** Ảnh bìa: seed = mã môn (hoặc tên môn), name = tên môn (để chọn biểu tượng), pick = lựa chọn đã lưu "<tông>.<hoa văn>". */
export function coverFor(seed: string, name: string, pick?: string | null): Cover {
  const h = hash(plain(seed || name || "?"));
  const [pk, pt] = (pick ?? "").split(".");
  const chosen = PALETTES.find((p) => p.key === pk);
  // Chưa chọn tông: chỉ lấy các tông xanh hợp màu chủ đạo của app (26/12/2026, thẻ lớp đồng màu); tự chọn thì vẫn đủ 12 tông
  const palette = chosen ?? DEFAULT_PALETTES[h % DEFAULT_PALETTES.length];
  const pattern: PatternKey = pt && isPattern(pt) ? pt : PATTERNS[(h >>> 8) % PATTERNS.length].key;
  return { palette, pattern, topic: topicOf(name), style: coverStyle(palette, pattern, h), custom: !!chosen };
}

/** Nền CSS nhiều lớp. Vị trí quầng sáng lệch theo seed để hai môn cùng tông vẫn khác nhau. */
export function coverStyle(p: Palette, pattern: PatternKey, h = 0): CSSProperties {
  const x1 = 10 + (h % 30), y1 = 10 + ((h >>> 5) % 30), x2 = 60 + ((h >>> 10) % 35), y2 = 55 + ((h >>> 15) % 40);
  const base = `linear-gradient(135deg, ${p.a} 0%, ${p.b} 62%, ${p.c} 130%)`;
  const glow = `radial-gradient(circle at ${x1}% ${y1}%, ${p.c}cc 0, transparent 42%), radial-gradient(circle at ${x2}% ${y2}%, ${p.b} 0, transparent 50%)`;
  const layer =
    pattern === "song"
      ? `repeating-radial-gradient(circle at 110% 120%, rgba(255,255,255,0.16) 0 2px, transparent 2px 16px)`
      : pattern === "cham"
        ? `radial-gradient(rgba(255,255,255,0.28) 1.2px, transparent 1.6px)`
        : pattern === "tia"
          ? `repeating-conic-gradient(from ${h % 40}deg at ${x2}% 125%, rgba(255,255,255,0.13) 0 7deg, transparent 7deg 15deg)`
          : `radial-gradient(circle at ${100 - x1}% ${100 - y1}%, ${p.a}aa 0, transparent 45%)`;
  return {
    backgroundColor: p.a,
    backgroundImage: `${layer}, ${glow}, ${base}`,
    backgroundSize: pattern === "cham" ? "14px 14px, auto, auto, auto" : undefined,
  };
}

/* ------------------------------------------------------------ Lựa chọn đã lưu */

const KEY = "so-lop:covers";
const EVENT = "so-lop:covers";
const MAX = 150; // user_prefs.layout giới hạn 8000 ký tự (0026)
type Picks = Record<string, string>;

const VALID = /^[a-z-]+\.[a-z]+$/;
function clean(v: unknown): Picks {
  const out: Picks = {};
  if (!v || typeof v !== "object" || Array.isArray(v)) return out;
  for (const [k, x] of Object.entries(v as Record<string, unknown>).slice(-MAX)) {
    if (/^[0-9a-f-]{36}$/.test(k) && typeof x === "string" && VALID.test(x)) out[k] = x;
  }
  return out;
}

let picks: Picks | null = null;
let synced = false;

function read(): Picks {
  if (picks) return picks;
  try {
    picks = clean(JSON.parse(localStorage.getItem(KEY) ?? "{}"));
  } catch {
    picks = {};
  }
  return picks;
}

function write(p: Picks) {
  picks = p;
  try {
    localStorage.setItem(KEY, JSON.stringify(p));
  } catch {
    /* chế độ riêng tư */
  }
  window.dispatchEvent(new Event(EVENT));
}

const EMPTY: Picks = {};
function subscribe(cb: () => void) {
  window.addEventListener(EVENT, cb);
  if (!synced) {
    synced = true;
    // Lấy bản trên database một lần mỗi lần mở app (máy khác có thể đã đổi)
    readLayout().then(
      (l) => l && write(clean(l.covers)),
      () => {},
    );
  }
  return () => window.removeEventListener(EVENT, cb);
}

/** Các lựa chọn ảnh bìa của người đang đăng nhập (bản trong máy hiện ngay, bản database cập nhật sau). */
export function useCoverPicks(): Picks {
  return useSyncExternalStore(subscribe, read, () => EMPTY);
}

/** Đổi (pick = null: về mặc định theo mã môn). Đổi trên màn hình ngay; lỗi mạng thì vẫn giữ trong máy. */
export async function saveCover(id: string, pick: string | null) {
  const next = { ...read() };
  delete next[id];
  if (pick) next[id] = pick;
  const trimmed = clean(next);
  write(trimmed);
  const { data } = await sb().auth.getUser();
  if (!data.user) return;
  const l = await readLayout();
  if (!l) return;
  const { error } = await sb().from("user_prefs").upsert({ user_id: data.user.id, layout: { ...l, covers: trimmed }, updated_at: new Date().toISOString() });
  if (error) throw error;
}

/* ------------------------------------------------------------ Gợi ý ảnh bìa khi vừa bấm thẻ lớp */
// Bấm thẻ lớp: nhớ ảnh bìa để trang lớp vẽ ngay dải ảnh bìa trong lúc tải dữ liệu, nhờ vậy chuyển cảnh
// "ảnh bìa bay lên" khớp được với thẻ vừa bấm (cả khung chờ Suspense lẫn lúc ClassView đang tải).
type Hint = { id: string; seed: string; name: string; label: string; at: number };
const hints = new Map<string, Hint>();
let last: Hint | null = null;

export function hintCover(id: string, seed: string, name: string, label: string) {
  last = { id, seed, name, label, at: Date.now() };
  hints.set(id, last);
}

/** id có: gợi ý của lớp đó. Không có id: lớp vừa bấm trong 2 giây qua (khung chờ chưa biết id). */
export function coverHint(id?: string): Hint | null {
  if (id) return hints.get(id) ?? null;
  return last && Date.now() - last.at < 2000 ? last : null;
}
