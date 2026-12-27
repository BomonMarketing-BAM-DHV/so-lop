import { strFromU8, unzipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { reportDocumentXml, reportDocx, reportFileName } from "@/lib/report-docx";
import { reminderDue, reminderTitle } from "@/lib/report-reminder";
import {
  applyEdits, buildLines, classify, currentReportMonth, emptyEdits, fmtDays, orgHeading, reportPeriod, reportText, semesterLabel,
  type ReportSources, type SrcSession,
} from "@/lib/work-report";

const HV = "Trường Đại học Hùng Vương TP.HCM";
const ss = (class_id: string, section_code: string, course: string, dates: string[], o: Partial<SrcSession> = {}): SrcSession[] =>
  dates.map((date, i) => ({ date, no: i + 1, note: null, room: null, class_id, section_code, label: null, school: HV, course, semester: "2026-2027 HK2", term: "HK2", ...o }));

const src: ReportSources = {
  sessions: [
    ...ss("crm", "2621510102_HL", "Quản trị quan hệ khách hàng số", ["2026-12-15", "2026-12-17", "2026-12-19", "2026-12-24", "2026-12-26"], { room: "Trực tuyến (LMS003)" }),
    ...ss("ttnd1", "2621701901", "Tiếp thị nội dung", ["2026-12-22", "2026-12-29"], { label: "2405MK" }),
    ...ss("ttnd2", "2621701902", "Tiếp thị nội dung", ["2026-12-24", "2026-12-31"], { label: "2405MK" }),
    ...ss("kpp", "2621702202", "Quản trị hệ thống kênh phân phối", ["2026-12-25", "2027-01-01"]),
    ...ss("kngt", "2620604203_NT3", "Kỹ năng giao tiếp", ["2027-01-26"]),
    ...ss("vh", "VH01", "Marketing căn bản", ["2026-12-02", "2026-12-09"], { school: "Trường Đại học Văn Hiến", semester: "2026-2027 HK1", term: "HK1" }),
  ],
  events: [
    { id: "e1", title: "Họp đánh giá kiểm điểm tập thể, cá nhân năm 2026", day: "2026-12-01", location: "Hội trường lầu 7", feed: "Lịch Outlook trường" },
    { id: "e2", title: "📚 Quản trị quan hệ khách hàng số (Tối T3) - Buổi 1", day: "2026-12-15", location: "Trực tuyến", feed: "Lịch Outlook trường" },
    { id: "e3", title: "Buổi 1", day: "2026-12-15", location: "Microsoft Teams Meeting", feed: null },
    { id: "e4", title: "Cập nhật minh chứng điểm rèn luyện học kỳ 1", day: "2026-12-11", location: null, feed: null },
    { id: "e5", title: "Coi thi ca 2 Văn Hiến", day: "2026-12-05", location: null, feed: null },
  ],
  items: [
    { id: "i1", kind: "task", title: "Gửi phiếu kê khai bài báo TikTok fashion advertising", status: "done", day: null, done_day: "2026-12-12", created_day: "2026-12-01", in_report: false, type: "Bài báo", source: "manual" },
    { id: "i2", kind: "task", title: "Ôn tập học phần NCS", status: "done", day: null, done_day: "2026-12-10", created_day: "2026-12-01", in_report: false, type: "Học cá nhân", source: "manual" },
    { id: "i3", kind: "task", title: "Hồ sơ tự đánh giá cơ sở giáo dục", status: "doing", day: null, done_day: null, created_day: "2026-11-20", in_report: false, type: null, source: "manual" },
    { id: "i4", kind: "task", title: "Nộp báo cáo công tác tháng 12/2026", status: "done", day: "2026-12-25", done_day: "2026-12-20", created_day: "2026-12-01", in_report: false, type: "Báo cáo", source: "manual" },
  ],
  deptTasks: [{ id: "d1", title: "Ra đề tiểu luận Quản trị quan hệ khách hàng số", status: "done", due_day: null, done_day: "2026-12-24", category: null, department: "Bộ môn Marketing" }],
  deptEvents: [],
  evidence: [{ id: "m1", title: "Giấy chứng nhận tập huấn VECOM", day: "2026-11-27", category: "chung_nhan" }],
};

describe("báo cáo công tác tháng", () => {
  it("kỳ 25 tháng trước → 24 tháng này, ký ngày 25", () => {
    expect(reportPeriod("2026-12")).toMatchObject({ from: "2026-11-25", to: "2026-12-24", sign: "2026-12-25", next: { from: "2026-12-25", to: "2027-01-24" } });
    expect(reportPeriod("2027-01").from).toBe("2026-12-25");
    expect(currentReportMonth(new Date("2026-12-25T10:00:00+07:00"))).toBe("2026-12");
    expect(currentReportMonth(new Date("2026-12-26T10:00:00+07:00"))).toBe("2027-01");
  });

  it("viết ngày gọn như văn bản", () => {
    expect(fmtDays(["2026-12-24", "2026-12-15", "2026-12-17", "2026-12-19"])).toBe("15, 17, 19 và 24/12/2026");
    expect(fmtDays(["2026-11-28", "2026-12-02"])).toBe("28/11 và 02/12/2026");
    expect(fmtDays(["2026-12-30", "2027-01-02"])).toBe("30/12/2026 và 02/01/2027");
    expect(semesterLabel("2026-2027 HK2", "HK2")).toBe("học kỳ II năm học 2026-2027");
    expect(orgHeading(HV)).toBe("TRƯỜNG ĐẠI HỌC HÙNG VƯƠNG THÀNH PHỐ HỒ CHÍ MINH");
  });

  it("phân mục theo loại việc rồi từ khoá", () => {
    expect(classify("Tham gia coi thi kết thúc học phần")).toBe("III");
    expect(classify("Chấm lại bảng điểm Phương pháp nghiên cứu khoa học")).toBe("III");
    expect(classify("Cập nhật minh chứng điểm rèn luyện")).toBe("IV");
    expect(classify("Gửi lại 02 bài Diễn đàn UFM 2026")).toBe("II");
    expect(classify("Biên soạn slide học phần AI và ứng dụng")).toBe("I");
    expect(classify("Tham dự tập huấn VECOM")).toBe("V");
    expect(classify("Việc bất kỳ", "Coi thi")).toBe("III");
  });

  it("dựng đủ mục, chỉ Hùng Vương, giống mẫu tháng 12", () => {
    const { lines, skippedSessions } = buildLines(src, { month: "2026-12", school: "Hùng Vương", today: "2026-12-26" });
    const t = (s: string) => lines.filter((l) => l.section === s).map((l) => l.text);
    expect(skippedSessions).toBe(2);
    expect(t("I")[0]).toBe(
      "Bắt đầu giảng dạy học kỳ II năm học 2026-2027 (từ 15/12/2026) theo thời khóa biểu: Quản trị quan hệ khách hàng số (lớp 2621510102_HL, trực tuyến) 04 buổi ngày 15, 17, 19 và 24/12/2026; Tiếp thị nội dung (02 lớp 2621701901, 2621701902 – 2405MK) buổi 1 ngày 22 và 24/12/2026.",
    );
    expect(t("I")[1]).toBe("Nhận phân công và chuẩn bị các lớp học kỳ II năm học 2026-2027 chưa đến lịch dạy: Quản trị hệ thống kênh phân phối (lớp 2621702202), Kỹ năng giao tiếp (lớp 2620604203_NT3).");
    expect(t("II")).toContain("Gửi phiếu kê khai bài báo TikTok fashion advertising (hoàn thành 12/12/2026).");
    expect(t("III")).toContain("Hồ sơ tự đánh giá cơ sở giáo dục (đang thực hiện).");
    expect(t("III")).toContain("Ra đề tiểu luận Quản trị quan hệ khách hàng số (hoàn thành 24/12/2026).");
    expect(t("IV")).toEqual(["Cập nhật minh chứng điểm rèn luyện học kỳ 1 (11/12/2026)."]);
    expect(t("V")).toContain("Họp đánh giá kiểm điểm tập thể, cá nhân năm 2026 (01/12/2026, Hội trường lầu 7).");
    expect(t("V")).toContain("Giấy chứng nhận tập huấn VECOM (27/11/2026).");
    // buổi dạy đã có trong Outlook không lặp lại; việc nhắc nộp báo cáo không vào báo cáo
    expect(lines.some((l) => l.text.includes("📚") || l.text.startsWith("Buổi 1") || l.text.includes("Nộp báo cáo công tác"))).toBe(false);
    // việc của nơi khác: có nhưng bỏ tick
    const ncs = lines.find((l) => l.text.startsWith("Ôn tập học phần NCS"))!;
    const vh = lines.find((l) => l.text.startsWith("Coi thi ca 2 Văn Hiến"))!;
    expect([ncs.on, vh.on, !!ncs.hint]).toEqual([false, false, true]);
    // phương hướng
    expect(t("VI")[0]).toMatch(/^Tiếp tục giảng dạy các lớp học kỳ II năm học 2026-2027 theo thời khóa biểu/);
    expect(t("VI")).toContain("Bắt đầu giảng dạy: Quản trị hệ thống kênh phân phối (lớp 2621702202) từ 25/12/2026.");
    expect(t("VI")).toContain("Hoàn tất hồ sơ tự đánh giá cơ sở giáo dục.");
  });

  it("giữ bản sửa tay, dòng tự thêm và thứ tự", () => {
    const { lines } = buildLines(src, { month: "2026-12", school: "Hùng Vương", today: "2026-12-26" });
    const first = lines.find((l) => l.section === "V")!;
    const e = emptyEdits();
    e.edits[first.key] = { text: "Đã sửa", section: "II" };
    e.manual.push({ key: "tay:1", section: "IV", text: "Duyệt sinh viên đăng ký, rút học phần.", on: true, source: "tay" });
    const out = applyEdits(lines, e);
    expect(out.find((l) => l.key === first.key)).toMatchObject({ text: "Đã sửa", section: "II" });
    expect(out.filter((l) => l.section === "IV").map((l) => l.text)).toContain("Duyệt sinh viên đăng ký, rút học phần.");
    const txt = reportText("2026-12", out, { org: "X", unit: "Y", place: "TP. Hồ Chí Minh", signer: "ThS. A" });
    expect(txt).toContain("BÁO CÁO CÔNG TÁC THÁNG 12 NĂM 2026\n(Từ ngày 25/11/2026 đến ngày 24/12/2026)");
    expect(txt).toContain("VI. PHƯƠNG HƯỚNG CÔNG TÁC THÁNG 01/2027");
  });

  it("file Word là .docx hợp lệ theo mẫu", () => {
    const { lines } = buildLines(src, { month: "2026-12", school: "Hùng Vương", today: "2026-12-26" });
    const h = { org: "TRƯỜNG ĐẠI HỌC HÙNG VƯƠNG THÀNH PHỐ HỒ CHÍ MINH", unit: "BỘ MÔN MARKETING", place: "TP. Hồ Chí Minh", signer: "ThS. Lê Nguyễn Trung Kiên" };
    const files = unzipSync(reportDocx("2026-12", lines, h));
    expect(Object.keys(files).sort()).toEqual(["[Content_Types].xml", "_rels/.rels", "word/_rels/document.xml.rels", "word/document.xml", "word/styles.xml"]);
    const xml = strFromU8(files["word/document.xml"]);
    expect(xml).toBe(reportDocumentXml("2026-12", lines, h));
    for (const s of ["TP. Hồ Chí Minh, ngày 25 tháng 12 năm 2026", "BÁO CÁO CÔNG TÁC THÁNG 12 NĂM 2026", "(Từ ngày 25/11/2026 đến ngày 24/12/2026)",
      "I. CÔNG TÁC TỔ CHỨC GIẢNG DẠY, ĐÀO TẠO", "V. CÁC HOẠT ĐỘNG ĐÃ TỔ CHỨC/THAM GIA KHÁC", "NGƯỜI BÁO CÁO", "ThS. Lê Nguyễn Trung Kiên", 'w:firstLine="720"', 'w:line="360"', 'w:w="11906"']) {
      expect(xml).toContain(s);
    }
    expect(xml).not.toContain("Ôn tập học phần NCS"); // dòng bỏ tick không xuất
    expect(xml).not.toMatch(/<w:t[^>]*>[^<]*[<>&"][^<]*<\/w:t>/);
    expect(reportFileName("2026-12", "ThS. Lê Nguyễn Trung Kiên")).toBe("Báo cáo công tác - Kiên (Tháng 12.2026).docx");
    expect(reportFileName("2027-01", "Lê Nguyễn Trung Kiên")).toBe("Báo cáo công tác - Kiên (Tháng 1.2027).docx");
    expect(reportFileName("2027-01", "")).toBe("Báo cáo công tác (Tháng 1.2027).docx");
    expect(reportFileName("2027-01", " ", "hai.txh@dhv.edu.vn")).toBe("Báo cáo công tác - hai.txh (Tháng 1.2027).docx");
    expect(reportFileName("2027-02", "TS. Trần Xuân Hoàng Hải")).toBe("Báo cáo công tác - Hải (Tháng 2.2027).docx");
  });

  it("việc nhắc nộp: hạn 17:00 ngày 25 giờ VN", () => {
    expect(reminderTitle("2027-01")).toBe("Nộp báo cáo công tác tháng 1/2027");
    expect(reminderDue("2027-01")).toBe("2027-01-25T10:00:00.000Z");
  });
});
