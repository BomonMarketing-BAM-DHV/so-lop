import { describe, expect, it } from "vitest";
import { groupPickText, portalInviteText, portalUrl } from "@/lib/portal-invite";

describe("tin mời vào Cổng sinh viên", () => {
  it("ghép đúng link /sv", () => {
    expect(portalUrl("https://so-lop-two.vercel.app/")).toBe("https://so-lop-two.vercel.app/sv");
  });
  it("có tên lớp, link và hai bước", () => {
    const t = portalInviteText("https://x.app", "KNPB – 01");
    expect(t).toContain("lớp KNPB – 01");
    expect(t).toContain("https://x.app/sv");
    expect(t).toContain("Kích hoạt lần đầu");
    expect(t).toContain("Đăng nhập");
  });
  it("tài khoản tạo sẵn: mật khẩu ban đầu là MSSV, không nhắc kích hoạt", () => {
    const t = portalInviteText("https://x.app", null, true);
    expect(t).toContain("mật khẩu ban đầu cũng là MSSV");
    expect(t).not.toContain("Kích hoạt lần đầu");
  });
  it("không có tên lớp vẫn đọc được", () => {
    expect(portalInviteText("https://x.app").split("\n")[0]).toBe("Các bạn vào Cổng sinh viên tại: https://x.app/sv");
  });
});

describe("tin gửi lớp khi mở tự chọn nhóm", () => {
  it("có link, giới hạn, danh sách nhóm trưởng (bỏ nhóm chưa có nhóm trưởng)", () => {
    const t = groupPickText("https://x.app", { className: "IMC – 01", kindLabel: "nhóm thuyết trình", max: 6, groups: [{ name: "Nhóm 1", leader: "Trần An" }, { name: "Nhóm 2", leader: null }] });
    expect(t).toContain("lớp IMC – 01");
    expect(t).toContain("https://x.app/sv");
    expect(t).toContain("tối đa 6 bạn");
    expect(t).toContain("Nhóm 1: Trần An");
    expect(t).not.toContain("Nhóm 2:");
  });
  it("không giới hạn, chưa có nhóm trưởng thì chỉ có lời mời", () => {
    const t = groupPickText("https://x.app", { kindLabel: "nhóm cuối kỳ", max: null, groups: [] });
    expect(t.split("\n")).toHaveLength(1);
    expect(t).not.toContain("tối đa");
  });
});
