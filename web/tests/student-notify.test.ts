// Cổng sinh viên: link trong thông báo mở đúng lớp / mục; nhận ra máy nào cài được app, máy nào phải mở bằng trình duyệt khác.
import { describe, expect, it } from "vitest";
import { installKind, parseSvLink } from "@/lib/student-notify";

const C = "0d9f3b1e-8a8c-4f57-9b8e-2f9c7f1d2a10";

describe("link thông báo của sinh viên", () => {
  it("đọc lớp + mục; bỏ qua link lạ", () => {
    expect(parseSvLink(`/sv?lop=${C}&muc=bt`)).toEqual({ lop: C, muc: "bt" });
    expect(parseSvLink(`/sv?lop=${C}`)).toEqual({ lop: C, muc: null });
    expect(parseSvLink("/sv?lop=abc&muc=<x>")).toEqual({ lop: null, muc: null });
    expect(parseSvLink(`/bo-mon?lop=${C}&muc=bt`)).toEqual({ lop: null, muc: null });
    expect(parseSvLink(null)).toEqual({ lop: null, muc: null });
  });
});

describe("cài Cổng lên màn hình chính", () => {
  const ios = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1";
  const android = "Mozilla/5.0 (Linux; Android 14; SM-A546E) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36";
  it("nhận đúng loại máy / trình duyệt", () => {
    expect(installKind(ios, false)).toBe("ios-safari");
    expect(installKind(ios, true)).toBe("installed");
    expect(installKind(ios.replace("Version/17.5", "CriOS/131.0"), false)).toBe("ios-other");
    expect(installKind(ios + " Zalo iOS/604", false)).toBe("ios-other");
    expect(installKind(android, false)).toBe("android");
    expect(installKind(android.replace("SM-A546E)", "SM-A546E; wv)") + " Zalo android/12", false)).toBe("android-inapp");
    expect(installKind("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/17.5 Safari/605.1.15", false, true)).toBe("ios-safari");
    expect(installKind("Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0.0.0 Safari/537.36", false)).toBe("other");
  });
});
