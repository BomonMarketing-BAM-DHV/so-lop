import { describe, expect, it } from "vitest";
import { dayLabel, moveToDay, parseHint, parseQuick, quickWhen, vnDay, vnHm, vnIso } from "../lib/quick-todo";

// 2026-12-20 là Chủ nhật.
const TODAY = "2026-12-20";

describe("parseQuick", () => {
  it("chỉ có tên việc", () => {
    const p = parseQuick("Chấm bài giữa kỳ lớp CRM", TODAY);
    expect(p).toMatchObject({ title: "Chấm bài giữa kỳ lớp CRM", date: null, time: null, priority: "normal" });
  });

  it("mai, mốt, hôm nay", () => {
    expect(parseQuick("Gửi đề cương mai", TODAY)).toMatchObject({ title: "Gửi đề cương", date: "2026-12-21" });
    expect(parseQuick("Mai họp khoa", TODAY)).toMatchObject({ title: "họp khoa", date: "2026-12-21" });
    expect(parseQuick("in đề thi mốt", TODAY).date).toBe("2026-12-22");
    expect(parseQuick("nộp báo cáo hôm nay", TODAY).date).toBe(TODAY);
  });

  it("tên người Mai không bị hiểu thành ngày mai", () => {
    expect(parseQuick("Gọi cô Mai về lịch thi", TODAY)).toMatchObject({ title: "Gọi cô Mai về lịch thi", date: null });
  });

  it("thứ trong tuần: lần tới gần nhất (cả hôm nay), tuần sau", () => {
    expect(parseQuick("Họp bộ môn t6", TODAY).date).toBe("2026-12-25");
    expect(parseQuick("Họp bộ môn thứ 2", TODAY).date).toBe("2026-12-21");
    expect(parseQuick("dọn email cn", TODAY).date).toBe(TODAY);
    // Chủ nhật là cuối tuần: "tuần sau" bắt đầu từ thứ Hai ngày mai
    expect(parseQuick("Nộp điểm t2 tuần sau", TODAY).date).toBe("2026-12-21");
    expect(parseQuick("Nộp điểm t2 tuần sau", "2026-12-23").date).toBe("2026-12-28");
    expect(parseQuick("Nộp điểm t6 tuần sau", "2026-12-23").date).toBe("2027-01-01");
    expect(parseQuick("Viết bài tuần sau", TODAY).date).toBe("2026-12-21");
  });

  it("ngày dd/mm, năm sau khi đã qua", () => {
    expect(parseQuick("Thi CRM 15/1", TODAY).date).toBe("2027-01-15");
    expect(parseQuick("Nộp minh chứng 31/12", TODAY).date).toBe("2026-12-31");
    expect(parseQuick("Hạn 5/3/2027", TODAY).date).toBe("2027-03-05");
    expect(parseQuick("Phòng 2.03 hỏng máy chiếu", TODAY)).toMatchObject({ date: null, title: "Phòng 2.03 hỏng máy chiếu" });
    expect(parseQuick("ngày 31/2", TODAY).date).toBeNull();
  });

  it("giờ và buổi", () => {
    expect(parseQuick("Họp 9h t6", TODAY)).toMatchObject({ title: "Họp", date: "2026-12-25", time: "09:00" });
    expect(parseQuick("Gặp SV 14:30 mai", TODAY)).toMatchObject({ time: "14:30", date: "2026-12-21" });
    expect(parseQuick("Gọi điện 3h chiều", TODAY).time).toBe("15:00");
    expect(parseQuick("Seminar 8h30 sáng mai", TODAY)).toMatchObject({ title: "Seminar", time: "08:30", date: "2026-12-21" });
  });

  it("dấu ! là ưu tiên", () => {
    expect(parseQuick("Nộp điểm ! ", TODAY)).toMatchObject({ title: "Nộp điểm", priority: "high" });
    expect(parseQuick("Nộp điểm !!", TODAY).priority).toBe("urgent");
  });

  it("gõ toàn ngày thì giữ nguyên làm tên", () => {
    expect(parseQuick("mai", TODAY).title).toBe("mai");
  });
});

describe("quickWhen", () => {
  it("chỉ ngày → cả ngày, hạn 23:59", () => {
    const w = quickWhen(parseQuick("x mai", TODAY), null, TODAY);
    expect(w.all_day).toBe(true);
    expect(vnDay(w.starts_at!)).toBe("2026-12-21");
    expect(vnHm(w.starts_at!)).toBe("23:59");
  });
  it("không ngày: dùng ngày mặc định của nơi gõ", () => {
    expect(quickWhen(parseQuick("x", TODAY), null, TODAY).starts_at).toBeNull();
    expect(vnDay(quickWhen(parseQuick("x", TODAY), TODAY, TODAY).starts_at!)).toBe(TODAY);
  });
  it("chỉ có giờ → hôm nay giờ đó", () => {
    const w = quickWhen(parseQuick("x 16h", TODAY), null, TODAY);
    expect(w).toEqual({ starts_at: vnIso(TODAY, "16:00"), all_day: false });
  });
  it("gợi ý hiển thị", () => {
    expect(parseHint(parseQuick("x t6 9h !", TODAY), null, TODAY)).toBe("T6 25/12 · 09:00 · Quan trọng");
    expect(parseHint(parseQuick("x", TODAY), null, TODAY)).toBe("Chưa có hạn");
    expect(parseHint(parseQuick("x", TODAY), TODAY, TODAY)).toBe("Hôm nay");
  });
});

describe("moveToDay", () => {
  it("giữ giờ trong ngày và độ dài", () => {
    const it0 = { starts_at: vnIso("2026-12-20", "09:00"), ends_at: vnIso("2026-12-20", "11:00"), all_day: false };
    const m = moveToDay(it0, "2026-12-24");
    expect(vnDay(m.starts_at!)).toBe("2026-12-24");
    expect(vnHm(m.starts_at!)).toBe("09:00");
    expect(vnHm(m.ends_at!)).toBe("11:00");
  });
  it("việc chưa có hạn → cả ngày", () => {
    const m = moveToDay({ starts_at: null, ends_at: null, all_day: false }, "2026-12-22");
    expect(m.all_day).toBe(true);
    expect(vnDay(m.starts_at!)).toBe("2026-12-22");
  });
  it("bỏ ngày", () => {
    expect(moveToDay({ starts_at: vnIso(TODAY), ends_at: null, all_day: true }, null)).toEqual({ starts_at: null, ends_at: null, all_day: false });
  });
  it("giờ khuya VN không lệch ngày", () => {
    const m = moveToDay({ starts_at: vnIso("2026-12-20", "23:59"), ends_at: null, all_day: true }, "2027-01-01");
    expect(vnDay(m.starts_at!)).toBe("2027-01-01");
  });
});

it("dayLabel", () => {
  expect(dayLabel(TODAY, TODAY)).toBe("Hôm nay");
  expect(dayLabel("2026-12-21", TODAY)).toBe("Ngày mai");
  expect(dayLabel("2026-12-25", TODAY)).toBe("T6 25/12");
});
