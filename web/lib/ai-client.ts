// Trình duyệt: bật / tắt các nút AI, chuẩn bị ảnh / file, gọi các route /api/ai/*.
import { sb } from "./supabase/client";

let flag: Promise<boolean> | null = null;
/** Máy chủ đã có khoá Gemini chưa (nhớ trong phiên). */
export function aiEnabled(): Promise<boolean> {
  flag ??= fetch("/api/ai/config", { cache: "no-store" })
    .then((r) => (r.ok ? r.json() : { enabled: false }))
    .then((j: { enabled?: boolean }) => j.enabled === true)
    .catch(() => {
      flag = null;
      return false;
    });
  return flag;
}

export type AiFile = { mime: string; base64: string; name: string };
const MAX = 3 * 1024 * 1024;

function toBase64(buf: ArrayBuffer) {
  const bytes = new Uint8Array(buf);
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

/** Ảnh: thu nhỏ còn cạnh dài ≤ 1800 px, JPEG (đủ để AI đọc chữ, nhẹ để gửi). PDF: gửi nguyên. */
export async function prepareFile(f: File): Promise<AiFile> {
  if (f.type === "application/pdf" || /\.pdf$/i.test(f.name)) {
    if (f.size > MAX) throw new Error("File PDF lớn hơn 3 MB. Hãy tách bớt trang rồi thử lại.");
    return { mime: "application/pdf", base64: toBase64(await f.arrayBuffer()), name: f.name };
  }
  if (!f.type.startsWith("image/")) throw new Error("Chỉ nhận ảnh hoặc PDF.");
  try {
    const bmp = await createImageBitmap(f);
    const k = Math.min(1, 1800 / Math.max(bmp.width, bmp.height));
    const c = document.createElement("canvas");
    c.width = Math.round(bmp.width * k);
    c.height = Math.round(bmp.height * k);
    c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
    const blob = await new Promise<Blob>((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error("canvas"))), "image/jpeg", 0.85));
    return { mime: "image/jpeg", base64: toBase64(await blob.arrayBuffer()), name: f.name || "anh.jpg" };
  } catch {
    if (f.size > MAX) throw new Error("Ảnh lớn hơn 3 MB và không thu nhỏ được. Hãy chụp lại màn hình rồi thử.");
    return { mime: f.type, base64: toBase64(await f.arrayBuffer()), name: f.name };
  }
}

/** POST tới route AI kèm phiên đăng nhập; lỗi thì ném câu tiếng Việt. */
export async function postAi<T>(path: string, body: unknown): Promise<T> {
  const token = (await sb().auth.getSession()).data.session?.access_token;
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
