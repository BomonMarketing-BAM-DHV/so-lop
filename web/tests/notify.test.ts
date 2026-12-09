import { describe, expect, it } from "vitest";
import type { DeptEvent, Task } from "@/lib/dept";
import { timeAgo } from "@/lib/notifications";
import { outlookDays } from "@/lib/outlook";
import { eventZaloText, taskZaloText, weekDigestText } from "@/lib/zalo";

const names = (id: string) => ({ a: "Trung Kiên", b: "Thu Hà" })[id] ?? "?";
const task: Task = {
  id: "t1", department_id: "d", title: "Nộp đề thi IMC", description: "Theo mẫu mới", status: "doing", priority: "urgent",
  category_id: null, due_at: "2026-12-10T10:00:00Z", checklist: [{ id: "1", text: "Đề chính", done: true }, { id: "2", text: "Đáp án", done: false }],
  created_by: "a", created_at: "", updated_at: "", completed_at: null, assignees: ["a", "b"],
};
const ev: DeptEvent = {
  id: "e1", department_id: "d", title: "Họp bộ môn", kind: "meeting", starts_at: "2026-12-11T01:30:00Z", ends_at: "2026-12-11T03:00:00Z",
  all_day: false, location: "P.301", description: null, participants: null, created_by: "a",
};

describe("tin nhắn Zalo", () => {
  it("công việc", () => {
    expect(taskZaloText(task, "BM Marketing", names, "https://x/bo-mon?task=t1")).toBe(
      "📌 [KHẨN] Nộp đề thi IMC\n👤 Phụ trách: Trung Kiên, Thu Hà\n⏰ Hạn: 17:00 T5 10/12\n📊 Trạng thái: Đang thực hiện · Ưu tiên: Khẩn cấp\n📝 Theo mẫu mới\n☑ Đề chính\n☐ Đáp án\n— BM Marketing · https://x/bo-mon?task=t1",
    );
  });
  it("lịch họp", () => {
    expect(eventZaloText(ev, "BM Marketing", names)).toBe("📅 HỌP: Họp bộ môn\n🕘 08:30–10:00 T6 11/12\n📍 P.301\n👥 Thành phần: Cả bộ môn\n— BM Marketing");
  });
  it("tóm tắt tuần: đánh dấu quá hạn, bỏ việc đã xong", () => {
    const late = { ...task, id: "t2", title: "Báo cáo cũ", due_at: "2026-12-08T10:00:00Z", priority: "normal" as const, assignees: [] };
    const done = { ...task, id: "t3", status: "done" as const };
    const txt = weekDigestText("BM Marketing", [task, late, done], [ev], names, new Date("2026-12-09T00:00:00Z"));
    expect(txt).toContain("• T6 11/12 08:30: Họp bộ môn @ P.301");
    expect(txt).toContain("• ⚠️ QUÁ HẠN T3 08/12 17:00: Báo cáo cũ");
    expect(txt).toContain("• T5 10/12 17:00: Nộp đề thi IMC (Trung Kiên, Thu Hà)");
    expect(txt.match(/Nộp đề thi IMC/g)).toHaveLength(1);
  });
});

describe("tiện ích thông báo / lịch Outlook", () => {
  it("timeAgo", () => {
    const now = Date.parse("2026-12-09T10:00:00Z");
    expect(timeAgo("2026-12-09T09:59:30Z", now)).toBe("Vừa xong");
    expect(timeAgo("2026-12-09T09:45:00Z", now)).toBe("15 phút trước");
    expect(timeAgo("2026-12-09T07:00:00Z", now)).toBe("3 giờ trước");
    expect(timeAgo("2026-12-08T07:00:00Z", now)).toBe("Hôm qua");
  });
  it("outlookDays: theo giờ VN, cả ngày kết thúc là mốc mở", () => {
    expect(outlookDays({ starts_at: "2026-12-24T17:00:00Z", ends_at: "2026-12-25T17:00:00Z", all_day: true })).toEqual(["2026-12-25"]);
    expect(outlookDays({ starts_at: "2026-12-24T17:00:00Z", ends_at: "2026-12-27T17:00:00Z", all_day: true })).toEqual(["2026-12-25", "2026-12-26", "2026-12-27"]);
    expect(outlookDays({ starts_at: "2026-12-10T16:30:00Z", ends_at: "2026-12-10T18:00:00Z", all_day: false })).toEqual(["2026-12-10", "2026-12-11"]);
  });
});
