// POST /api/files/download  { key, name?, download? }  + Authorization: Bearer <phiên đăng nhập>
// → { url }: link xem (inline) hoặc tải về (attachment) ký sẵn, hiệu lực 1 giờ.
import { check, json, presignDownload, r2Configured } from "@/lib/r2";

export async function POST(req: Request) {
  if (!r2Configured()) return json({ error: "Chưa cấu hình Cloudflare R2." }, 503);
  const b = (await req.json().catch(() => null)) as { key?: unknown; name?: unknown; download?: unknown } | null;
  const key = typeof b?.key === "string" ? b.key : "";
  const name = typeof b?.name === "string" ? b.name.slice(0, 200) : null;
  const denied = await check(req, "read", key);
  if (denied) return json({ error: denied }, 403);
  return json({ url: await presignDownload(key, name, b?.download === true) });
}
