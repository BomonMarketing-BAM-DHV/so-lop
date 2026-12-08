// Gộp các migration thành supabase/setup_all.sql để dán một lần vào Supabase SQL Editor.
// Chạy: npm run setup-sql (trong web/). Kiểm thử tests/setup-sql.test.ts bảo đảm file luôn khớp.
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const dir = new URL("../../supabase/migrations/", import.meta.url).pathname;
export function buildSetupSql() {
  const files = readdirSync(dir).filter((f) => /^\d+_.*\.sql$/.test(f)).sort();
  const parts = files.map((f) => `-- >>>>> ${f}\n${readFileSync(join(dir, f), "utf8").trimEnd()}\n`);
  return [
    "-- =====================================================================",
    "-- Sổ lớp · setup_all.sql — TỰ SINH từ supabase/migrations/, đừng sửa tay.",
    "-- Cách dùng (chỉ chạy MỘT LẦN trên project mới): Supabase → SQL Editor → New query",
    "-- → dán toàn bộ file này → Run.",
    "-- =====================================================================",
    "",
    ...parts,
  ].join("\n");
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split("/").pop())) {
  writeFileSync(new URL("../../supabase/setup_all.sql", import.meta.url), buildSetupSql());
  console.log("Đã ghi supabase/setup_all.sql");
}
