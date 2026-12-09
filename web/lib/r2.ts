// Phía MÁY CHỦ (route /api/files/*): ký link tạm thời cho Cloudflare R2 (giao thức S3).
// Khoá R2 chỉ đọc từ biến môi trường Vercel, KHÔNG có tiền tố NEXT_PUBLIC_ nên không lọt ra trình duyệt.
//   R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET_NAME
//   R2_ENDPOINT (tuỳ chọn, chỉ để kiểm thử với kho S3 khác; mặc định https://<account>.r2.cloudflarestorage.com)
import "server-only";
import { DeleteObjectsCommand, GetObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { createClient } from "@supabase/supabase-js";
import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from "@/lib/supabase/public-config";
import { contentDisposition } from "@/lib/upload";

export const UPLOAD_TTL = 15 * 60; // link tải lên: 15 phút
export const DOWNLOAD_TTL = 60 * 60; // link xem / tải xuống: 1 giờ

export function r2Configured() {
  const e = process.env;
  return !!(e.R2_ACCESS_KEY_ID && e.R2_SECRET_ACCESS_KEY && e.R2_BUCKET_NAME && (e.R2_ACCOUNT_ID || e.R2_ENDPOINT));
}

let client: S3Client | null = null;
function s3() {
  if (!client) {
    const e = process.env;
    client = new S3Client({
      region: e.R2_ENDPOINT ? e.R2_REGION || "auto" : "auto",
      endpoint: e.R2_ENDPOINT || `https://${e.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
      forcePathStyle: !!e.R2_ENDPOINT,
      credentials: { accessKeyId: e.R2_ACCESS_KEY_ID!, secretAccessKey: e.R2_SECRET_ACCESS_KEY! },
      // Không gắn checksum vào link ký sẵn (R2 sẽ so checksum của thân rỗng và từ chối file).
      requestChecksumCalculation: "WHEN_REQUIRED",
      responseChecksumValidation: "WHEN_REQUIRED",
    });
  }
  return client;
}
const bucket = () => process.env.R2_BUCKET_NAME!;

/** Link PUT ký sẵn; dung lượng và loại file được ký vào link nên trình duyệt không gửi khác được. */
export function presignUpload(key: string, size: number, contentType: string) {
  return getSignedUrl(s3(), new PutObjectCommand({ Bucket: bucket(), Key: key, ContentLength: size, ContentType: contentType }), {
    expiresIn: UPLOAD_TTL,
    signableHeaders: new Set(["content-length", "content-type"]),
  });
}

export function presignDownload(key: string, name: string | null, download: boolean) {
  return getSignedUrl(
    s3(),
    new GetObjectCommand({ Bucket: bucket(), Key: key, ResponseContentDisposition: contentDisposition(name || key.split("/").pop()!, download) }),
    { expiresIn: DOWNLOAD_TTL },
  );
}

export async function deleteKeys(keys: string[]) {
  if (!keys.length) return;
  await s3().send(new DeleteObjectsCommand({ Bucket: bucket(), Delete: { Objects: keys.map((Key) => ({ Key })), Quiet: true } }));
}

export const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

/** Client Supabase mang phiên của người gọi → r2_check chạy đúng quyền người đó (RLS). */
export function userClient(req: Request) {
  const auth = req.headers.get("authorization") ?? "";
  if (!/^Bearer \S+$/.test(auth)) return null;
  return createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: auth } },
  });
}

export const KEY_RE = /^[A-Za-z0-9._/-]{3,400}$/;

/** Kiểm quyền bằng hàm r2_check trong database; trả về câu lỗi hoặc null. */
export async function check(req: Request, action: "write" | "read" | "delete", key: string, size?: number): Promise<string | null> {
  if (!KEY_RE.test(key)) return "Đường dẫn file không hợp lệ.";
  const sb = userClient(req);
  if (!sb) return "Chưa đăng nhập.";
  const { error } = await sb.rpc("r2_check", { p_action: action, p_key: key, p_size: size ?? null });
  return error ? error.message || "Không có quyền với file này." : null;
}
