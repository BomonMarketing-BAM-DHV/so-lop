import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import * as XLSX from "xlsx";
import { readSheetRows } from "@/lib/import/parse-xlsx";
import { draftToItems } from "@/lib/mail";

describe("readSheetRows", () => {
  it("giữ đủ chữ số MSSV dài lưu dạng số", async () => {
    const ws = XLSX.utils.aoa_to_sheet([["MSSV", "Họ tên"], [2273212345678, "Nguyễn Văn A"]]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "DS");
    const buf = XLSX.write(wb, { type: "array", bookType: "xlsx" }) as ArrayBuffer;
    const file = { arrayBuffer: async () => buf } as unknown as File;
    const [s] = await readSheetRows(file);
    expect(s.rows[1][0]).toBe("2273212345678");
  });
});

describe("draftToItems", () => {
  it("bỏ giờ sai thay vì lỗi cả thư", () => {
    const items = draftToItems({
      relevant: true, summary: "",
      items: [{ kind: "task", title: "Nộp đề", date: "2026-12-20", time: "25:00", end_time: null, notes: null, location: null, priority: "normal" }],
    } as never);
    expect(items[0].starts_at).toBe(new Date("2026-12-20T17:00:00+07:00").toISOString());
  });
  it("ngày sai thì thành việc không hạn", () => {
    const items = draftToItems({
      relevant: true, summary: "",
      items: [{ kind: "event", title: "Họp", date: "2026-13-40", time: null, end_time: null, notes: null, location: null, priority: "normal" }],
    } as never);
    expect(items[0]).toMatchObject({ kind: "task", starts_at: null });
  });
});
