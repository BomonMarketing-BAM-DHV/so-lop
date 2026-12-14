import { describe, expect, it } from "vitest";
import { isMissingObject, SQL_STEPS } from "@/lib/system-status";

describe("Tình trạng hệ thống: nhận ra file SQL chưa chạy", () => {
  it("bảng / cột / hàm chưa có = chưa chạy; lỗi khác thì không kết luận", () => {
    expect(isMissingObject({ code: "PGRST205", message: "Could not find the table 'public.qa_channels' in the schema cache" })).toBe(true);
    expect(isMissingObject({ code: "42703", message: "column mail_items.attempts does not exist" })).toBe(true);
    expect(isMissingObject({ code: "PGRST202", message: "Could not find the function public.app_schema_version" })).toBe(true);
    expect(isMissingObject({ code: "42501", message: "permission denied for table grade_rules" })).toBe(false);
    expect(isMissingObject({ message: "Failed to fetch" })).toBe(false);
    expect(isMissingObject(null)).toBe(false);
  });

  it("mỗi bước trỏ đúng file có trong supabase/nang-cap, theo thứ tự", async () => {
    const { existsSync } = await import("node:fs");
    const { join } = await import("node:path");
    for (const s of SQL_STEPS) expect(existsSync(join(__dirname, "..", "..", "supabase", "nang-cap", s.file)), s.file).toBe(true);
    expect(SQL_STEPS.map((s) => s.v)).toEqual([...SQL_STEPS.map((s) => s.v)].sort((a, b) => a - b));
  });
});
