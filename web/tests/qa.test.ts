import { describe, expect, it } from "vitest";
import { filterFaqs, fold, knowledgeText, rankFaqs, scrubPersonal } from "@/lib/qa";

const FAQ = [
  { id: "a", question: "Bao nhiêu tín chỉ thì được xét tốt nghiệp?", answer: "122 tín chỉ.", topic: "Tốt nghiệp" },
  { id: "b", question: "Đăng ký học phần ở đâu?", answer: "Trên cổng đào tạo.", topic: "Đăng ký môn" },
  { id: "c", question: "Học phí đóng khi nào?", answer: "Theo thông báo của phòng tài chính.", topic: "Học phí" },
];

describe("hỏi đáp tự động (0021): hàm thuần", () => {
  it("bỏ dấu tiếng Việt, chữ thường", () => {
    expect(fold("  Đăng KÝ Học-Phần! ")).toBe("dang ky hoc phan");
  });

  it("gợi ý câu hỏi thường gặp gần nhất, gõ không dấu vẫn ra; câu không liên quan thì không gợi ý", () => {
    expect(rankFaqs("Em cần bao nhiêu tín chỉ để tốt nghiệp ạ?", FAQ).map((f) => f.id)[0]).toBe("a");
    expect(rankFaqs("dang ky hoc phan the nao", FAQ).map((f) => f.id)[0]).toBe("b");
    expect(rankFaqs("thời tiết hôm nay", FAQ)).toEqual([]);
    expect(rankFaqs("em ạ", FAQ)).toEqual([]);
  });

  it("ô tìm lọc theo mọi từ, không dấu", () => {
    expect(filterFaqs("hoc phi", FAQ).map((f) => f.id)).toEqual(["c"]);
    expect(filterFaqs("", FAQ)).toHaveLength(3);
  });

  it("che MSSV, email, số điện thoại trước khi gửi AI; giữ số bình thường", () => {
    expect(scrubPersonal("Em là 2512345678, mail sv@st.dhv.edu.vn, sđt 0912 345 678, cần 122 tín chỉ năm 2025"))
      .toBe("Em là [mã số], mail [email], sđt [số điện thoại], cần 122 tín chỉ năm 2025");
    expect(scrubPersonal("MSSV K25MAR0123456")).toBe("MSSV [mã số]");
  });

  it("tài liệu cho AI: có mã FAQ, tên tài liệu, cắt theo giới hạn", () => {
    const t = knowledgeText(FAQ, [{ title: "Quy chế", content: "Điều 1. …" }]);
    expect(t).toContain("[FAQ a] (Tốt nghiệp)");
    expect(t).toContain("--- Quy chế ---");
    const cut = knowledgeText(FAQ, [{ title: "Dài", content: "x".repeat(1000) }], 300);
    expect(cut.length).toBeLessThanOrEqual(310);
    expect(cut).not.toContain("x".repeat(1000));
  });
});
