"use client";
// Bài thuyết trình nhóm (0056, 29/12/2026, thầy Kiên: "tạo chỗ cho sinh viên nộp bài thuyết trình của nhóm lên luôn,
// bài thuyết trình này có thể cho các nhóm khác xem để theo dõi, yêu cầu nộp trước 3 ngày trước khi tới ngày thuyết trình").
// Mỗi nhóm TT 1 bài nộp: file (pptx, ppt, pdf, key, odp; ≤ 5 file, 50 MB/file) và / hoặc 1 link (Canva, Google Slides…).
// Hạn = 23:59 giờ VN của (ngày buổi thuyết trình − 3 ngày), database tính (class_decks). Nộp lần đầu sau hạn = "Nộp trễ".
import { fileUrl, openStored, removeStored, storeFile, type Store } from "./files";
import { sb, viError } from "./supabase/client";
import { safeFileName } from "./upload";

export type DeckFile = { path: string; name: string; size: number; type?: string; store?: Store };
export type Deck = {
  group_id: string;
  group_name: string;
  topic: string | null;
  present_session: number | null;
  present_date: string | null;
  due_at: string | null;
  files: DeckFile[];
  url: string | null;
  first_at: string | null;
  submitted_at: string | null;
  submitted_by_name: string | null;
  late: boolean;
  mine: boolean;
};

export const DECK_EXTS = ["pptx", "ppt", "pdf", "key", "odp"];
export const DECK_ACCEPT = DECK_EXTS.map((e) => `.${e}`).join(",");
export const DECK_MAX_FILES = 5;
export const DECK_MAX_MB = 50;
export const DECK_BUCKET = "presentations" as const;

/** tt/<lớp>/<nhóm>/<ngẫu nhiên>_<tên file> (luật quyền ở deck_file_can_write / read). */
export function deckFilePath(classId: string, groupId: string, fileName: string, rand = Math.random().toString(36).slice(2, 10)) {
  return `tt/${classId}/${groupId}/${rand}_${safeFileName(fileName)}`;
}

/** Lỗi đọc trước khi tải lên: sai đuôi, quá lớn, quá số file. null = được. */
export function checkDeckFile(f: { name: string; size: number }, count: number): string | null {
  const ext = f.name.toLowerCase().match(/\.([a-z0-9]+)$/)?.[1] ?? "";
  if (!DECK_EXTS.includes(ext)) return `“${f.name}”: chỉ nhận file ${DECK_EXTS.join(", ")}.`;
  if (f.size <= 0) return `“${f.name}” rỗng.`;
  if (f.size > DECK_MAX_MB * 1048576) return `“${f.name}” lớn hơn ${DECK_MAX_MB} MB.`;
  if (count >= DECK_MAX_FILES) return `Mỗi nhóm nộp tối đa ${DECK_MAX_FILES} file.`;
  return null;
}

/** Link hợp lệ: http(s), không khoảng trắng. "" = không có link. */
export function normalizeDeckUrl(v: string): string | "bad" {
  const s = v.trim();
  if (!s) return "";
  const withProto = /^https?:\/\//i.test(s) ? s : /^[\w-]+(\.[\w-]+)+(\/|$)/.test(s) ? `https://${s}` : s;
  return /^https?:\/\/\S+$/i.test(withProto) && withProto.length <= 1000 ? withProto : "bad";
}

const WD = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"];
const p2 = (n: number) => String(n).padStart(2, "0");
/** "T2 05/01 23:59" theo giờ VN (UTC+7, không đổi giờ mùa hè; không dùng Intl vì mỗi máy định dạng một kiểu). */
export function fmtDue(iso: string): string {
  const d = new Date(new Date(iso).getTime() + 7 * 3600000);
  return `${WD[d.getUTCDay()]} ${p2(d.getUTCDate())}/${p2(d.getUTCMonth() + 1)} ${p2(d.getUTCHours())}:${p2(d.getUTCMinutes())}`;
}

export type DeckState = { tone: "green" | "amber" | "rose" | "slate" | "cyan"; label: string };
/** Trạng thái để hiện nhãn: đã nộp / nộp trễ / chưa nộp còn n ngày / quá hạn chưa nộp / chưa có hạn. */
export function deckState(d: Pick<Deck, "due_at" | "first_at" | "late" | "files" | "url">, now = Date.now()): DeckState {
  const has = d.files.length > 0 || !!d.url;
  if (has) return d.late ? { tone: "amber", label: "Nộp trễ" } : { tone: "green", label: "Đã nộp" };
  if (!d.due_at) return { tone: "slate", label: "Chưa nộp · chưa có hạn" };
  const left = new Date(d.due_at).getTime() - now;
  if (left < 0) return { tone: "rose", label: "Quá hạn, chưa nộp" };
  const days = Math.floor(left / 86400000);
  if (days >= 1) return { tone: days <= 2 ? "amber" : "cyan", label: `Chưa nộp · còn ${days} ngày` };
  const hours = Math.max(1, Math.floor(left / 3600000));
  return { tone: "amber", label: `Chưa nộp · còn ${hours} giờ` };
}

export function isPdf(name: string) {
  return /\.pdf$/i.test(name);
}

export async function fetchDecks(classId: string): Promise<{ decks: Deck[] | null; missing: boolean; error: string }> {
  const { data, error } = await sb().rpc("class_decks", { p_class: classId });
  if (error) {
    if (/class_decks|schema cache|does not exist/i.test(error.message)) return { decks: null, missing: true, error: "" };
    return { decks: null, missing: false, error: viError(error) };
  }
  return { decks: (data ?? []) as Deck[], missing: false, error: "" };
}

/** Tải file mới lên rồi ghi bài nộp (file cũ giữ lại + file mới; bỏ file nào thì xoá khỏi kho). */
export async function saveDeck(opts: {
  classId: string;
  groupId: string;
  keep: DeckFile[];
  removed: DeckFile[];
  add: File[];
  url: string;
  onProgress?: (pct: number) => void;
}): Promise<string | null> {
  const uploaded: DeckFile[] = [];
  try {
    for (let i = 0; i < opts.add.length; i++) {
      const f = opts.add[i];
      const path = deckFilePath(opts.classId, opts.groupId, f.name);
      const store = await storeFile(DECK_BUCKET, path, f, (p) => opts.onProgress?.(Math.round(((i + p / 100) / opts.add.length) * 100)));
      uploaded.push({ path, name: f.name, size: f.size, type: f.type || undefined, store });
    }
  } catch (e) {
    await removeStored(DECK_BUCKET, uploaded.map((u) => ({ key: u.path, store: u.store }))).catch(() => {});
    return e instanceof Error ? e.message : "Tải file lên không thành công.";
  }
  const { error } = await sb().rpc("save_group_deck", { p_group: opts.groupId, p_files: [...opts.keep, ...uploaded], p_url: opts.url || null });
  if (error) {
    await removeStored(DECK_BUCKET, uploaded.map((u) => ({ key: u.path, store: u.store }))).catch(() => {});
    return viError(error);
  }
  if (opts.removed.length) await removeStored(DECK_BUCKET, opts.removed.map((r) => ({ key: r.path, store: r.store }))).catch(() => {});
  return null;
}

export function openDeckFile(f: DeckFile, download = false) {
  return openStored(DECK_BUCKET, f.path, f.store, f.name, download);
}

export function deckFileUrl(f: DeckFile) {
  return fileUrl(DECK_BUCKET, f.path, f.store, f.name, false);
}
