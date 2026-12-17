import { describe, expect, it } from "vitest";
import { exportRows, safeName, sortForExport, zipName } from "@/lib/evidence-export";
import type { Evidence } from "@/lib/evidence";

const e = (id: string, o: Partial<Evidence>) =>
  ({ id, owner_id: "me", kind: "file", category: "khac", title: id, note: null, happened_on: null, storage_path: `mc/me/x_${id}.pdf`, url: null, ...o }) as Evidence;

describe("lib/evidence-export", () => {
  it("tên an toàn cho ZIP: bỏ ký tự cấm, giữ tiếng Việt", () => {
    expect(safeName('QĐ 721/QĐ-ĐHHV: "phân công"?')).toBe("QĐ 721 QĐ-ĐHHV phân công");
    expect(safeName("   ")).toBe("minh-chung");
  });
  it("sắp theo ngày, chưa có ngày để cuối; tên file có số thứ tự và đuôi", () => {
    const l = sortForExport([e("b", { happened_on: null }), e("a", { happened_on: "2026-12-01" }), e("c", { happened_on: "2026-11-30" })]);
    expect(l.map((x) => x.id)).toEqual(["c", "a", "b"]);
    expect(zipName(e("Quyết định 721.pdf", { storage_path: "mc/me/ab_QD.PDF" }), 2)).toBe("003_Quyết định 721.pdf");
  });
  it("bảng kê: vai trò, người tải lên, cột file khớp ZIP, link giữ nguyên", () => {
    const rows = exportRows([
      e("Bìa kỷ yếu", { happened_on: "2026-12-05", category: "xuat_ban", owner_role: "tac_gia_chinh", owner_share: 60, note: "ISBN 978-604" }),
      e("Bài báo", { kind: "link", url: "https://doi.org/x", storage_path: null, owner_id: "other", happened_on: "2026-12-06", evidence_tags: [{ id: "t", status: "xac_nhan", user_id: "me" }] }),
    ], "me", (id) => (id === "other" ? "Trần B" : undefined));
    expect(rows[0]).toMatchObject({ STT: 1, "Ngày diễn ra": "05/12/2026", "Loại": "Bìa, trang xuất bản, mục lục", "Vai trò của tôi": "Tác giả chính", "% đóng góp": 60, "Người tải lên": "Tôi", "File trong ZIP / link": "001_Bìa kỷ yếu.pdf" });
    expect(rows[1]).toMatchObject({ STT: 2, "Vai trò của tôi": "Được gắn thẻ", "Người tải lên": "Trần B", "File trong ZIP / link": "https://doi.org/x" });
    expect(Object.keys(rows[0]).join(" ")).not.toMatch(/CCCD|tài khoản/i);
  });
});
