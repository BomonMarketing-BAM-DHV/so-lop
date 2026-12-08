// Địa chỉ project Supabase và khoá "publishable" (anon). Khoá này được thiết kế để công khai:
// nó nằm sẵn trong mã JavaScript gửi tới mọi trình duyệt, và dữ liệu được bảo vệ bằng
// Row Level Security (supabase/migrations/0002_rls.sql). KHÔNG bao giờ đặt khoá
// service_role / secret ở đây. Biến môi trường (nếu có) sẽ ghi đè các giá trị này.
export const SUPABASE_URL =
  process.env.NEXT_PUBLIC_SUPABASE_URL || "https://fiqoiqiutvyserdfyvmp.supabase.co";
export const SUPABASE_PUBLISHABLE_KEY =
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
  "sb_publishable_NpZwyPb553y5n7ORd3zhHQ_rBJIwUrD";
