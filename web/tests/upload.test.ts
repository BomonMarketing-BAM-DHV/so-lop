import { describe, expect, it } from "vitest";
import { appendPath, checkFile, safeFileName, submissionPath, contentDisposition } from "@/lib/upload";

describe("đường dẫn file nộp", () => {
  it("bỏ dấu, bỏ ký tự lạ, giữ đuôi", () => {
    expect(safeFileName("Bài tập 1 – Phân tích SWOT (bản cuối).PDF")).toBe("Bai_tap_1_Phan_tich_SWOT_ban_cuoi.pdf");
    expect(safeFileName("Đề cương.docx")).toBe("De_cuong.docx");
    expect(safeFileName("../../etc/passwd")).not.toMatch(/\/|\.\./);
    expect(safeFileName("ảnh")).toBe("anh");
    expect(safeFileName("....pdf")).toBe("file.pdf");
  });
  it("đúng mẫu semester/class/assignment/MSSV_tên", () => {
    expect(submissionPath("s", "c", "a", "2001234", "Báo cáo.pdf")).toBe("s/c/a/2001234_Bao_cao.pdf");
    expect(submissionPath("s", "c", "a", "X", "a/b.pdf").split("/")).toHaveLength(4);
    expect(appendPath("s", "c", "a", "2001234", "Báo cáo.pdf", "abc123")).toBe("s/c/a/2001234_bsabc123_Bao_cao.pdf");
    expect(appendPath("s", "c", "a", "X", "b.pdf")).not.toBe(appendPath("s", "c", "a", "X", "b.pdf"));
  });
  it("kiểm loại file và dung lượng", () => {
    expect(checkFile({ name: "a.PDF", size: 10 }, ["pdf"], 20)).toBe("");
    expect(checkFile({ name: "a.docx", size: 10 }, ["pdf"], 20)).toMatch(/chỉ nhận/);
    expect(checkFile({ name: "a.pdf", size: 21 * 1048576 }, null, 20)).toMatch(/vượt/);
  });
});

describe("contentDisposition (link tải file R2)", () => {
  it("giữ tên tiếng Việt và có tên ASCII dự phòng", () => {
    expect(contentDisposition("Tiểu luận nhóm 3 (bản cuối).pdf", true)).toBe(
      `attachment; filename="Tieu luan nhom 3 (ban cuoi).pdf"; filename*=UTF-8''Ti%E1%BB%83u%20lu%E1%BA%ADn%20nh%C3%B3m%203%20%28b%E1%BA%A3n%20cu%E1%BB%91i%29.pdf`,
    );
    expect(contentDisposition('a"b.pdf', false)).toMatch(/^inline; filename="a_b.pdf";/);
  });
});
