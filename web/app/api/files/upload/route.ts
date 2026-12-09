// POST /api/files/upload  { key, size, type }  + Authorization: Bearer <phiên đăng nhập>
// → { url, headers }: link PUT ký sẵn (15 phút) để trình duyệt tải file thẳng lên R2.
// Quyền + giới hạn dung lượng / đuôi file do hàm r2_check trong database quyết định.
import { check, json, presignUpload, r2Configured } from "@/lib/r2";

export async function POST(req: Request) {
  if (!r2Configured()) return json({ error: "Chưa cấu hình Cloudflare R2." }, 503);
  const b = (await req.json().catch(() => null)) as { key?: unknown; size?: unknown; type?: unknown } | null;
  const key = typeof b?.key === "string" ? b.key : "";
  const size = typeof b?.size === "number" && Number.isSafeInteger(b.size) ? b.size : 0;
  const type = typeof b?.type === "string" && /^[\w.+-]+\/[\w.+-]+$/.test(b.type) ? b.type : "application/octet-stream";
  const denied = await check(req, "write", key, size);
  if (denied) return json({ error: denied }, 403);
  const url = await presignUpload(key, size, type);
  return json({ url, headers: { "Content-Type": type } });
}
