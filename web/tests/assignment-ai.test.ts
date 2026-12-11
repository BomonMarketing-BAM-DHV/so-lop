import { describe, expect, it } from "vitest";
import { matchLecturer, normName, slotsLabel } from "@/lib/assignment-ai";

const members = [
  { user_id: "a", full_name: "Lê Nguyễn Trung Kiên" },
  { user_id: "b", full_name: "Trần Xuân Hoàng Hải" },
  { user_id: "c", full_name: "Nguyễn Thị Lan" },
  { user_id: "d", full_name: "Phạm Thị Lan" },
  { user_id: "e", full_name: null },
];

describe("ghép tên giảng viên", () => {
  it("bỏ dấu, học vị, danh xưng", () => {
    expect(normName("ThS. Lê Nguyễn Trung Kiên")).toBe("le nguyen trung kien");
    expect(normName("TS.Trần Xuân Hoàng Hải")).toBe("tran xuan hoang hai");
  });
  it("khớp đúng họ tên, hoặc tên rút gọn khớp duy nhất", () => {
    expect(matchLecturer("ThS. Lê Nguyễn Trung Kiên", members)).toBe("a");
    expect(matchLecturer("Hoàng Hải", members)).toBe("b");
    expect(matchLecturer("Thầy Hải", members)).toBe("b");
    expect(matchLecturer("Lan", members)).toBeNull(); // 2 người tên Lan
    expect(matchLecturer("Cô Nguyễn Thị Lan", members)).toBe("c");
    expect(matchLecturer("Võ Văn Minh", members)).toBeNull();
    expect(matchLecturer("", members)).toBeNull();
  });
  it("mô tả lịch", () => {
    expect(slotsLabel([{ weekday: 1, period_from: 1, period_to: 4, start_time: null, end_time: null, room: "P.301" },
      { weekday: 0, period_from: null, period_to: null, start_time: "18:00", end_time: "20:30", room: null }])).toBe("T2 tiết 1–4 P.301; CN 18:00–20:30");
  });
});
