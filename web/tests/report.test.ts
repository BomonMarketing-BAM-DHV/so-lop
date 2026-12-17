import { describe, expect, it } from "vitest";
import { buildReport, groupSessions, monthRange, type ReportData } from "@/lib/report";

const d: ReportData = {
  sessions: [
    { date: "2026-12-02", no: 6, class_id: "a", section_code: "2611701101", school: "ĐH Hùng Vương", course_name: "Marketing dịch vụ", period_from: 1, period_to: 4, topic: "Chương 5", note: null },
    { date: "2026-12-09", no: 7, class_id: "a", section_code: "2611701101", school: "ĐH Hùng Vương", course_name: "Marketing dịch vụ", period_from: null, period_to: null, topic: "Chương 6", note: null },
    { date: "2026-12-05", no: 3, class_id: "b", section_code: "2610604902", school: null, course_name: "PPNCKH", period_from: 7, period_to: 9, topic: null, note: null },
  ],
  dept_tasks: [{ id: "t", title: "Rà đề cương", status: "done", due_at: null, completed_at: "2026-12-10T03:00:00Z", department: "BM Marketing", category: null }],
  items: [
    { id: "1", kind: "task", title: "Đọc tài liệu NCS", notes: null, status: "doing", starts_at: null, done_at: null, type: "Học cá nhân" },
    { id: "2", kind: "event", title: "Hội thảo khoa", notes: null, status: "todo", starts_at: "2026-12-12T01:00:00Z", done_at: null, type: null },
  ],
};

describe("báo cáo tháng", () => {
  it("monthRange tính đúng ngày cuối tháng", () => {
    expect(monthRange("2026-02")).toEqual({ from: "2026-02-01", to: "2026-02-28" });
    expect(monthRange("2028-02").to).toBe("2028-02-29");
    expect(monthRange("2026-12").to).toBe("2026-12-31");
  });

  it("gom buổi theo lớp, cộng tiết, ghi rõ buổi chưa có tiết", () => {
    const g = groupSessions(d.sessions);
    expect(g[0]).toMatchObject({ days: ["02/12", "09/12"], periods: 4, unknownPeriods: 1, topics: ["Chương 5", "Chương 6"] });
    expect(g[1]).toMatchObject({ periods: 3 });
  });

  it("bản nháp có đủ 4 phần, việc đang làm chuyển sang tháng sau", () => {
    const t = buildReport("2026-12", d, "Lê Kiên");
    expect(t).toContain("BÁO CÁO CÔNG VIỆC THÁNG 12/2026");
    expect(t).toContain("Giảng viên: Lê Kiên");
    expect(t).toContain("- Marketing dịch vụ (2611701101), ĐH Hùng Vương: 2 buổi, 4 tiết (1 buổi chưa ghi tiết) (02/12, 09/12).");
    expect(t).toContain("Tổng: 3 buổi, 7 tiết.");
    expect(t).toContain("- Rà đề cương (BM Marketing): đã xong 10/12.");
    expect(t).toContain("Học cá nhân:\n- Đọc tài liệu NCS: đang làm.");
    expect(t).toContain("- Hội thảo khoa (12/12).");
    expect(t).toMatch(/4\. Việc chuyển sang tháng sau\n- Đọc tài liệu NCS\./);
  });

  it("tháng trống vẫn ra bản nháp đọc được", () => {
    const t = buildReport("2026-11", { sessions: [], dept_tasks: [], items: [] });
    expect(t).toContain("Không có buổi dạy nào");
    expect(t).toContain("4. Việc chuyển sang tháng sau\n- Không có.");
  });
  it("có minh chứng trong tháng thì liệt kê trước mục việc chuyển tháng sau", () => {
    const t = buildReport("2026-12", { ...d, evidence: [{ title: "Bìa kỷ yếu hội thảo", category: "xuat_ban", happened_on: "2026-12-12", owner_id: "u" }] });
    expect(t).toContain("Minh chứng trong tháng (đã lưu trong Kho minh chứng):\n- 12/12: Bìa kỷ yếu hội thảo.");
    expect(t.indexOf("Minh chứng trong tháng")).toBeLessThan(t.indexOf("4. Việc chuyển sang tháng sau"));
    expect(buildReport("2026-12", d)).not.toContain("Minh chứng trong tháng");
  });
});
