import { describe, expect, it } from "vitest";
import { blankEvent, formFromItem, rowFromForm } from "@/lib/my-events";

describe("sự kiện riêng trên Thời khoá biểu", () => {
  it("lưu giờ theo giờ Việt Nam", () => {
    const r = rowFromForm({ ...blankEvent("2026-12-22"), title: " Họp khoa ", start: "14:00", end: "15:30", location: "P.302" });
    expect(r).toEqual({ title: "Họp khoa", starts_at: "2026-12-22T07:00:00.000Z", ends_at: "2026-12-22T08:30:00.000Z", all_day: false, location: "P.302", notes: null });
  });

  it("cả ngày: bắt đầu lúc 0 giờ, không có giờ kết thúc", () => {
    const r = rowFromForm({ ...blankEvent("2027-01-01"), title: "Nghỉ Tết dương lịch", allDay: true });
    expect(r).toMatchObject({ starts_at: "2026-12-31T17:00:00.000Z", ends_at: null, all_day: true });
  });

  it("báo lỗi khi thiếu tên, thiếu ngày hoặc giờ kết thúc trước giờ bắt đầu", () => {
    expect(rowFromForm(blankEvent("2026-12-22"))).toBe("Nhập tên sự kiện.");
    expect(rowFromForm({ ...blankEvent(""), title: "A" })).toBe("Chọn ngày cho sự kiện.");
    expect(rowFromForm({ ...blankEvent("2026-12-22"), title: "A", start: "10:00", end: "09:00" })).toBe("Giờ kết thúc phải sau giờ bắt đầu.");
  });

  it("không có giờ kết thúc vẫn lưu được", () => {
    expect(rowFromForm({ ...blankEvent("2026-12-22"), title: "A", end: "" })).toMatchObject({ ends_at: null });
  });

  it("mở lại để sửa ra đúng ngày giờ", () => {
    const f = formFromItem({ title: "Họp", starts_at: "2026-12-22T07:00:00Z", ends_at: "2026-12-22T08:30:00Z", all_day: false, location: null, notes: "x" });
    expect(f).toMatchObject({ date: "2026-12-22", start: "14:00", end: "15:30", allDay: false, notes: "x", location: "" });
  });
});
