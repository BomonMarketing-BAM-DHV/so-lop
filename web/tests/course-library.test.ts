import { describe, expect, it } from "vitest";
import { attachmentBucket, courseFilePath, defaultDueAt, planSlideUploads, sessionFromName, titleFromName } from "@/lib/course-library";

describe("thư viện học phần", () => {
  it("nhận buổi từ tên file", () => {
    expect(sessionFromName("Buổi 01 - Tổng quan về kênh phân phối.pptx")).toBe(1);
    expect(sessionFromName("Buổi 10 - Kế hoạch phân phối và Ôn tập cuối kỳ.pptx")).toBe(10);
    expect(sessionFromName("buoi_3_slide.pdf")).toBe(3);
    expect(sessionFromName("B4 - Hành vi kênh.pptx")).toBe(4);
    expect(sessionFromName("Bài tập 3.docx")).toBeNull();
    expect(sessionFromName("De cuong.docx")).toBeNull();
  });

  it("đường dẫn file, bucket, tên hiển thị", () => {
    expect(courseFilePath("c1", "Buổi 01 - Tổng quan.pptx", "abc")).toBe("hp/c1/abc_Buoi_01_-_Tong_quan.pptx");
    expect(attachmentBucket("hp/c1/abc_x.pdf")).toBe("course-library");
    expect(attachmentBucket("de/c/a/x_y.pdf")).toBe("assignment-files");
    expect(titleFromName("Buổi 02 - Phát triển chiến lược.pptx")).toBe("Buổi 02 - Phát triển chiến lược");
  });

  it("hạn mặc định: đầu buổi, giờ riêng của buổi hoặc lịch cố định cùng thứ, giờ VN", () => {
    const ss = [{ no: 2, date: "2027-01-08", start_time: null }, { no: 3, date: "2027-01-15", start_time: "13:30:00" }, { no: 4, date: null }];
    const sch = [{ weekday: 5, start_time: "07:30:00" }]; // thứ Sáu
    expect(defaultDueAt(2, ss, sch)).toBe("2027-01-08T00:30:00.000Z");
    expect(defaultDueAt(3, ss, sch)).toBe("2027-01-15T06:30:00.000Z");
    expect(defaultDueAt(4, ss, sch)).toBeNull();
    expect(defaultDueAt(null, ss, sch)).toBeNull();
    expect(defaultDueAt(2, ss, [])).toBe("2027-01-08T00:00:00.000Z");
  });

  it("thả nhiều slide: gắn vào buổi đã có dòng trống, còn lại tạo dòng mới", () => {
    const existing = [
      { id: "m1", kind: "slide" as const, session_no: 1, files: [] },
      { id: "m2", kind: "slide" as const, session_no: 2, files: [{ path: "x", name: "x", size: 1 }] },
    ];
    const p = planSlideUploads([{ name: "Buổi 01 - A.pptx" }, { name: "Buổi 02 - B.pptx" }, { name: "Đề cương.docx" }], existing);
    expect(p.map((x) => [x.session_no, x.material_id])).toEqual([[1, "m1"], [2, null], [null, null]]);
  });
});
