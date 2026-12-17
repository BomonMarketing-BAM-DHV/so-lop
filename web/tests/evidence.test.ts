import { describe, expect, it } from "vitest";
import { categoryLabel, evidencePath, filterEvidence, guessCategory, foldName, matchPeople, roleLabel, tagSummary, titleFromFile, type Evidence } from "@/lib/evidence";

describe("lib/evidence", () => {
  it("ghép tên trên giấy với đồng nghiệp: bỏ dấu, bỏ học vị, bỏ chính mình", () => {
    expect(foldName("PGS.TS. Nguyễn Văn Đức")).toBe("nguyen van duc");
    expect(foldName("ThS Lê  Thị Hoa.")).toBe("le thi hoa");
    const cs = [
      { user_id: "a", full_name: "Nguyễn Văn Đức", email: "a@x" },
      { user_id: "b", full_name: "Lê Thị Hoa", email: "b@x" },
      { user_id: "c", full_name: null, email: "c@x" },
    ];
    const r = matchPeople(["PGS.TS. Nguyễn Văn Đức", "ThS. Lê Thị Hoa", "nguyen van duc", "Trần Minh", "ThS. Tôi Đây"], cs, ["Tôi Đây"]);
    expect(r.matched.map((c) => c.user_id)).toEqual(["a", "b"]);
    expect(r.others).toEqual(["Trần Minh"]);
  });
  it("tóm tắt thẻ người cùng làm và tên vai trò", () => {
    expect(tagSummary(undefined)).toBe("");
    expect(tagSummary([])).toBe("");
    expect(tagSummary([{ status: "xac_nhan" }, { status: "cho" }, { status: null }])).toBe("Cùng làm: 3 người · 1 chờ xác nhận");
    expect(tagSummary([{ status: "xac_nhan" }])).toBe("Cùng làm: 1 người");
    expect(roleLabel("chu_tri")).toBe("Chủ trì");
    expect(roleLabel(null)).toBe("");
  });
  it("đường dẫn file mang id người tải lên, tên bỏ dấu", () => {
    expect(evidencePath("u-1", "Bìa kỷ yếu Hội thảo.jpg", "ab12cd34")).toBe("mc/u-1/ab12cd34_Bia_ky_yeu_Hoi_thao.jpg");
  });
  it("đoán loại: ảnh → Ảnh hoạt động, còn lại giữ loại đã chọn", () => {
    expect(guessCategory({ type: "image/jpeg", name: "a.jpg" })).toBe("anh");
    expect(guessCategory({ type: "", name: "IMG_1.HEIC" })).toBe("anh");
    expect(guessCategory({ type: "application/pdf", name: "qd.pdf" }, "quyet_dinh")).toBe("quyet_dinh");
    expect(categoryLabel("xuat_ban")).toBe("Bìa, trang xuất bản, mục lục");
    expect(categoryLabel("la")).toBe("Khác");
  });
  it("tên mặc định bỏ đuôi file", () => {
    expect(titleFromFile("Quyết định 721.pdf")).toBe("Quyết định 721");
    expect(titleFromFile("README")).toBe("README");
  });
  it("lọc theo loại và chữ không dấu (cả tên việc)", () => {
    const e = (id: string, o: Partial<Evidence>) => ({ id, category: "khac", title: "", note: null, ...o }) as Evidence;
    const list = [
      e("1", { category: "anh", title: "Ảnh hội thảo", dept_tasks: { title: "Hội thảo khoa", department_id: "d" } }),
      e("2", { category: "quyet_dinh", title: "QĐ coi thi", note: "Số 12" }),
      e("3", { category: "anh", title: "Ảnh doanh nghiệp", my_items: { title: "Đi doanh nghiệp Vinamilk" } }),
    ];
    expect(filterEvidence(list, "anh", "").map((x) => x.id)).toEqual(["1", "3"]);
    expect(filterEvidence(list, "", "hoi thao").map((x) => x.id)).toEqual(["1"]);
    expect(filterEvidence(list, "", "vinamilk").map((x) => x.id)).toEqual(["3"]);
    expect(filterEvidence(list, "", "so 12").map((x) => x.id)).toEqual(["2"]);
  });
});

describe("của tôi và theo kỳ", () => {
  it("chỉ tính của mình khi tự tải lên hoặc đã xác nhận thẻ", async () => {
    const { isMine, inPeriod } = await import("@/lib/evidence");
    expect(isMine({ owner_id: "me" }, "me")).toBe(true);
    expect(isMine({ owner_id: "x", evidence_tags: [{ id: "1", status: "xac_nhan", user_id: "me" }] }, "me")).toBe(true);
    expect(isMine({ owner_id: "x", evidence_tags: [{ id: "1", status: "cho", user_id: "me" }] }, "me")).toBe(false);
    expect(isMine({ owner_id: "x" }, "me")).toBe(false);
    // không có ngày diễn ra: lấy ngày tải lên theo giờ Việt Nam
    expect(inPeriod({ happened_on: null, created_at: "2026-12-31T18:00:00Z" }, "2027-01-01", "2027-12-31")).toBe(true);
    expect(inPeriod({ happened_on: null, created_at: "2026-06-01T00:00:00Z" }, "2027-01-01", "2027-12-31")).toBe(false);
  });
});
