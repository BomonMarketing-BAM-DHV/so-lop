import { describe, expect, it } from "vitest";
import { attachmentBucket, courseFilePath, defaultDueAt, planSlideUploads, sessionFromName, titleFromName, pairFiles } from "@/lib/course-library";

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

describe("pairFiles", () => {
  const f = (name: string, size = 1) => ({ path: `hp/x/${name}`, name, size });
  it("ghép PDF cùng tên làm bản xem nhanh, ẩn dòng PDF", () => {
    const r = pairFiles([f("Buổi 01 - A.pptx", 3), f("Buổi 01 - A.pdf", 2)]);
    expect(r).toHaveLength(1);
    expect(r[0].file.name).toBe("Buổi 01 - A.pptx");
    expect(r[0].preview?.name).toBe("Buổi 01 - A.pdf");
  });
  it("nhận cả tên có (xem nhanh), không phân biệt hoa thường", () => {
    const r = pairFiles([f("Buổi 1.PPTX"), f("buổi 1 (xem nhanh).pdf")]);
    expect(r).toHaveLength(1);
    expect(r[0].preview).not.toBeNull();
  });
  it("PDF lẻ và file khác tên giữ nguyên", () => {
    const r = pairFiles([f("Đề cương.pdf"), f("Bài tập.docx")]);
    expect(r.map((e) => [e.file.name, e.preview])).toEqual([["Đề cương.pdf", null], ["Bài tập.docx", null]]);
  });
});

describe("planSlideUploads với PDF xem nhanh", () => {
  it("PDF cùng tên gắn thêm vào mục đã có file gốc", () => {
    const ex = [{ id: "a", kind: "slide" as const, session_no: 1, files: [{ path: "p", name: "Buổi 01 - A.pptx", size: 1 }] }];
    const [p] = planSlideUploads([{ name: "Buổi 01 - A.pdf" }], ex);
    expect(p).toMatchObject({ material_id: "a", append: true, session_no: 1 });
  });
  it("PDF không khớp tên đi như file thường", () => {
    const [p] = planSlideUploads([{ name: "Chương 2 - B.pdf" }], []);
    expect(p).toMatchObject({ material_id: null, append: false, session_no: null, title: "Chương 2 - B" });
  });
});
