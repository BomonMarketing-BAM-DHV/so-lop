// POST /api/files/delete  { keys: string[] }  + Authorization: Bearer <phiên đăng nhập>
// Xoá file trên R2 sau khi kiểm quyền từng file (giảng viên của lớp; người tải lên / trưởng bộ môn).
import { check, deleteKeys, json, r2Configured } from "@/lib/r2";

export async function POST(req: Request) {
  if (!r2Configured()) return json({ error: "Chưa cấu hình Cloudflare R2." }, 503);
  const b = (await req.json().catch(() => null)) as { keys?: unknown } | null;
  const keys = Array.isArray(b?.keys) ? b.keys.filter((k): k is string => typeof k === "string") : [];
  if (!keys.length || keys.length > 100) return json({ error: "Danh sách file không hợp lệ." }, 400);
  for (const k of keys) {
    const denied = await check(req, "delete", k);
    if (denied) return json({ error: denied }, 403);
  }
  await deleteKeys(keys);
  return json({ ok: true });
}
