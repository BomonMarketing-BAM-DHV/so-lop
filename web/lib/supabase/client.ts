"use client";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { invalidateAll, isWrite } from "@/lib/swr";
import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from "./public-config";

export const supabaseConfigured = SUPABASE_PUBLISHABLE_KEY !== "";

let client: SupabaseClient | null = null;

/** Mỗi lần ghi dữ liệu thì xoá bộ nhớ trang đã xem (lib/swr.ts), để quay lại trang nào cũng thấy số mới. */
const trackedFetch: typeof fetch = (input, init) => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  const method = init?.method ?? (input instanceof Request ? input.method : "GET");
  if (isWrite(url, method)) invalidateAll();
  return fetch(input, init);
};

/** Supabase client dùng trong trình duyệt (phiên đăng nhập lưu trên thiết bị). */
export function sb(): SupabaseClient {
  if (!supabaseConfigured) throw new Error("Chưa cấu hình khoá Supabase");
  client ??= createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
    global: { fetch: trackedFetch },
  });
  return client;
}

/** Đổi lỗi Supabase/Postgres sang câu tiếng Việt dễ hiểu. */
export function viError(e: unknown): string {
  const m = e && typeof e === "object" && "message" in e ? String((e as { message: unknown }).message) : String(e);
  if (/Invalid login credentials/i.test(m)) return "Email hoặc mật khẩu không đúng.";
  if (/Email not confirmed/i.test(m)) return "Email chưa được xác nhận. Kiểm tra hộp thư, hoặc tắt \"Confirm email\" trong Supabase.";
  if (/User already registered/i.test(m)) return "Email này đã có tài khoản. Hãy đăng nhập.";
  if (/Password should be at least/i.test(m)) return "Mật khẩu cần ít nhất 6 ký tự.";
  if (/requests_no_dup/.test(m)) return "Đơn này bị trùng (cùng loại, cùng ngày).";
  if (/classes_semester_id_section_code_key/.test(m)) return "Học kỳ này đã có lớp mang mã đó.";
  // Chưa chạy file SQL nâng cấp: thiếu hàm / bảng / cột mới
  if (/Could not find the (function|table)|schema cache|(column|relation) .* does not exist|function .* does not exist/i.test(m))
    return "Tính năng này cần chạy file SQL nâng cấp mới nhất trên Supabase (thầy quản trị làm 1 lần, xem hướng dẫn trong PR). Chạy xong tải lại trang.";
  if (/Failed to fetch|NetworkError|Load failed/i.test(m)) return "Không kết nối được máy chủ. Kiểm tra mạng rồi thử lại.";
  if (/JWT expired|invalid JWT|refresh token/i.test(m)) return "Phiên đăng nhập đã hết hạn. Tải lại trang để đăng nhập lại.";
  if (/timeout|timed out|AbortError|statement_timeout|canceling statement/i.test(m)) return "Máy chủ phản hồi chậm. Đợi một chút rồi thử lại.";
  if (/rate limit|too many requests/i.test(m)) return "Thao tác quá nhanh. Đợi vài giây rồi thử lại.";
  if (/permission denied|row-level security/i.test(m)) return "Tài khoản này không có quyền làm việc này.";
  return m;
}
