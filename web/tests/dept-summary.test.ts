import { describe, expect, it } from "vitest";
import { categoryText, personName, summaryRows, type SummaryRow } from "@/lib/dept-summary";

const r = (o: Partial<SummaryRow>): SummaryRow => ({
  user_id: "u", full_name: null, email: "a@x.vn", role: "member", evidence_count: 0, by_category: {}, tags_confirmed: 0, tags_pending: 0,
  declaration_title: null, declaration_updated: null, h_giang_day: 0, h_nckh: 0, h_huong_dan: 0, h_hanh_chinh: 0, h_tong: 0, ...o,
});

describe("lib/dept-summary", () => {
  it("tên hiển thị, loại minh chứng nhiều nhất trước, chưa lập kê khai", () => {
    expect(personName(r({ full_name: "  " }))).toBe("a@x.vn");
    expect(categoryText({ khac: 1, xuat_ban: 3 })).toMatch(/^.+ 3, .+ 1$/);
    const [row] = summaryRows([r({ full_name: "Người A", h_tong: 354 })]);
    expect(row).toMatchObject({ STT: 1, "Họ tên": "Người A", "Đợt kê khai": "Chưa lập", "Tổng giờ chuẩn": 354 });
  });
});
