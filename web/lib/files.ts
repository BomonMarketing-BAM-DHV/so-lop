"use client";
// Lưu / mở / xoá file đính kèm (bài nộp của sinh viên, file đề của bài tập, tài liệu bộ môn).
// Có Cloudflare R2 (biến môi trường trên Vercel) → tải thẳng lên R2 bằng link ký sẵn;
// chưa có → dùng Supabase Storage như trước. File cũ trên Supabase vẫn mở được (store khác "r2").
import { sb } from "@/lib/supabase/client";

export type Bucket = "submissions" | "department" | "evidence" | "assignment-files" | "course-library" | "presentations";
export type Store = "r2" | "supabase";

let r2Flag: Promise<boolean> | null = null;
/** App có đang dùng Cloudflare R2 không (hỏi máy chủ 1 lần mỗi lần mở app). */
export function r2Enabled(): Promise<boolean> {
  r2Flag ??= fetch("/api/files/config", { cache: "no-store" })
    .then((r) => (r.ok ? r.json() : { r2: false }))
    .then((j: { r2?: boolean }) => j.r2 === true)
    .catch(() => {
      r2Flag = null;
      return false;
    });
  return r2Flag;
}

async function api<T>(path: string, body: unknown): Promise<T> {
  const { data } = await sb().auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error("Phiên đăng nhập đã hết. Hãy đăng nhập lại.");
  let res: Response;
  try {
    res = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` }, body: JSON.stringify(body) });
  } catch {
    throw new Error("Không kết nối được máy chủ. Kiểm tra mạng rồi thử lại.");
  }
  const j = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(j.error || `Máy chủ báo lỗi ${res.status}.`);
  return j;
}

/** Trình duyệt không gửi được tới R2 (mất mạng, hoặc R2 chặn CORS: lỗi này trông y như mất mạng). */
class NetworkError extends Error {}

/** PUT bằng XHR để có % tiến trình (fetch chưa báo tiến trình tải lên). */
function putWithProgress(url: string, file: File, headers: Record<string, string>, onProgress?: (pct: number) => void) {
  return new Promise<void>((resolve, reject) => {
    const x = new XMLHttpRequest();
    x.open("PUT", url);
    for (const [k, v] of Object.entries(headers)) x.setRequestHeader(k, v);
    x.upload.onprogress = (e) => e.lengthComputable && onProgress?.(Math.round((e.loaded / e.total) * 100));
    x.onload = () => (x.status >= 200 && x.status < 300 ? resolve() : reject(new Error(`Tải file lên không thành công (mã ${x.status}). Thử lại.`)));
    x.onerror = () => reject(new NetworkError("Mất kết nối khi tải file lên. Kiểm tra mạng rồi thử lại."));
    x.send(file);
  });
}

/** Tải file lên; trả về nơi lưu để ghi vào database. */
export async function storeFile(bucket: Bucket, key: string, file: File, onProgress?: (pct: number) => void): Promise<Store> {
  if (await r2Enabled()) {
    const t = await api<{ url: string; headers: Record<string, string> }>("/api/files/upload", { key, size: file.size, type: file.type || "application/octet-stream" });
    try {
      await putWithProgress(t.url, file, t.headers, onProgress);
      return "r2";
    } catch (e) {
      // 22/12/2026: sinh viên nộp ảnh bị "Mất kết nối" dù mạng tốt (R2 không nhận từ trình duyệt). Không để kẹt:
      // lưu sang Supabase Storage (cùng đường dẫn, cùng luật quyền), và các file sau trong phiên này đi thẳng Supabase.
      if (!(e instanceof NetworkError)) throw e;
      r2Flag = Promise.resolve(false);
      onProgress?.(0);
    }
  }
  const { error } = await sb().storage.from(bucket).upload(key, file, { upsert: bucket === "submissions", contentType: file.type || undefined });
  if (error) throw error;
  onProgress?.(100);
  return "supabase";
}

/** Link xem / tải file (R2: hiệu lực 1 giờ; Supabase: 5 phút). */
export async function fileUrl(bucket: Bucket, key: string, store: Store | null | undefined, name?: string, download = false): Promise<string> {
  if (store === "r2") return (await api<{ url: string }>("/api/files/download", { key, name, download })).url;
  const { data, error } = await sb().storage.from(bucket).createSignedUrl(key, 300, download ? { download: name || true } : undefined);
  if (error) throw error;
  return data.signedUrl;
}

/** File trình duyệt (cả điện thoại) tự hiện được trong tab: PDF, ảnh, chữ, âm thanh / video thường gặp. */
export function opensInline(name: string | null | undefined): boolean {
  return /\.(pdf|png|jpe?g|gif|webp|txt|mp3|m4a|mp4)$/i.test((name ?? "").trim());
}

/**
 * Mở / tải file.
 * - PDF, ảnh… (xem được ngay) và không bắt tải: mở tab mới. Mở tab ngay trong lúc bấm (Safari chặn cửa sổ mở sau khi chờ mạng), rồi mới gán link.
 * - Word, Excel, PowerPoint, ZIP… hoặc bắt tải: tải thẳng ở trang đang mở. 24/12/2026: sinh viên bấm file đề (.docx) trên điện thoại
 *   thì tab mới mở ra trắng trơn (máy tải file về nhưng tab trống vẫn đứng đó, nhất là Chrome Android và app cài ra màn hình chính).
 *   Link luôn kèm "tải về" (Content-Disposition: attachment) nên trang đang mở không bị thay.
 */
export async function openStored(bucket: Bucket, key: string, store: Store | null | undefined, name?: string, download = false) {
  if (download || !opensInline(name || key)) {
    window.location.assign(await fileUrl(bucket, key, store, name, true));
    return;
  }
  const w = window.open("", "_blank");
  try {
    const url = await fileUrl(bucket, key, store, name, false);
    if (w) w.location.href = url;
    else window.location.href = url;
  } catch (e) {
    w?.close();
    throw e;
  }
}

/** Xoá file (bỏ qua danh sách rỗng). */
export async function removeStored(bucket: Bucket, items: { key: string; store?: Store | null }[]) {
  const r2 = items.filter((i) => i.store === "r2").map((i) => i.key);
  const old = items.filter((i) => i.store !== "r2").map((i) => i.key);
  if (r2.length) await api("/api/files/delete", { keys: r2 });
  if (old.length) {
    const { error } = await sb().storage.from(bucket).remove(old);
    if (error) throw error;
  }
}
