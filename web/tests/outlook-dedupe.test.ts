import { describe, expect, it } from "vitest";
import { dedupeOutlook, isDuplicateOf } from "@/lib/outlook-dedupe";

// Buổi dạy 18:00–20:15 ngày 15/12/2026 (giờ VN) = 11:00–13:15 UTC.
const session = {
  kind: "session" as const,
  at_date: "2026-12-15",
  start_time: "18:00:00",
  end_time: "20:15:00",
  section_code: "2621510102_HL",
  course_name: "Quản trị quan hệ khách hàng số",
  room: "Trực tuyến (LMS003)",
};
const ev = (title: string, start: string, end: string, extra: Partial<{ location: string; description: string; all_day: boolean }> = {}) => ({
  title,
  starts_at: start,
  ends_at: end,
  all_day: extra.all_day ?? false,
  location: extra.location ?? null,
  description: extra.description ?? null,
});

describe("Ẩn lịch ngoài trùng buổi dạy", () => {
  it("ẩn sự kiện lịch trường cùng tên môn", () => {
    expect(isDuplicateOf(ev("📚 Quản trị quan hệ khách hàng số (Tối)", "2026-12-15T11:00:00Z", "2026-12-15T13:15:00Z"), session)).toBe(true);
  });
  it("ẩn cuộc họp Teams 'Buổi 1' dài hơn buổi học một chút", () => {
    expect(isDuplicateOf(ev("Buổi 1", "2026-12-15T11:00:00Z", "2026-12-15T13:30:00Z", { location: "Microsoft Teams Meeting" }), session)).toBe(true);
  });
  it("không ẩn khi khác ngày hoặc giờ chồng ít", () => {
    expect(isDuplicateOf(ev("Buổi 1", "2026-12-16T11:00:00Z", "2026-12-16T13:15:00Z"), session)).toBe(false);
    expect(isDuplicateOf(ev("Buổi 1", "2026-12-15T13:00:00Z", "2026-12-15T15:00:00Z"), session)).toBe(false);
  });
  it("không ẩn lịch họp khác trùng giờ nhưng không liên quan lớp học", () => {
    expect(isDuplicateOf(ev("Họp gia đình", "2026-12-15T11:00:00Z", "2026-12-15T13:00:00Z", { location: "Nhà" }), session)).toBe(false);
  });
  it("không ẩn sự kiện cả ngày", () => {
    expect(isDuplicateOf(ev("Quản trị quan hệ khách hàng số", "2026-12-14T17:00:00Z", "2026-12-15T17:00:00Z", { all_day: true }), session)).toBe(false);
  });
  it("dedupeOutlook tách đúng phần hiện / ẩn", () => {
    const list = [
      ev("Buổi 1", "2026-12-15T11:00:00Z", "2026-12-15T13:30:00Z", { location: "Microsoft Teams Meeting" }),
      ev("Quản trị quan hệ khách hàng số (Tối)", "2026-12-15T11:00:00Z", "2026-12-15T13:15:00Z", { location: "Trực tuyến (LMS003)" }),
      ev("Họp khoa", "2026-12-15T02:00:00Z", "2026-12-15T04:00:00Z"),
    ];
    const r = dedupeOutlook(list, [session]);
    expect(r.shown.map((e) => e.title)).toEqual(["Họp khoa"]);
    expect(r.hidden).toHaveLength(2);
  });
});
