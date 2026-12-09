import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { FeedError, isPrivateIp, normalizeFeedUrl } from "@/lib/feed-url";
import { parseIcs } from "@/lib/ics";

const body = readFileSync(join(__dirname, "fixtures", "outlook.ics"), "utf8");

describe("đọc lịch Outlook .ics", () => {
  const ev = parseIcs(body, new Date("2026-12-09T00:00:00Z"));
  it("đổi múi giờ Windows, mở rộng lịch lặp (bỏ EXDATE, áp bản dời), bỏ sự kiện huỷ / quá xa", () => {
    expect(ev.map((e) => [e.title, e.starts_at, e.all_day])).toEqual([
      ["Giao ban tuần", "2026-12-07T01:00:00.000Z", false],
      ["Họp khoa Kinh tế", "2026-12-10T07:00:00.000Z", false],
      ["Giao ban tuần (dời sang 10h)", "2026-12-21T03:00:00.000Z", false],
      ["Nghỉ lễ Giáng sinh", "2026-12-24T17:00:00.000Z", true],
      ["Giao ban tuần", "2026-12-28T01:00:00.000Z", false],
    ]);
    expect(ev[1]).toMatchObject({ location: "Phòng 301, cơ sở 2", description: "Nội dung: tổng kết HK1", ends_at: "2026-12-10T09:00:00.000Z" });
    expect(ev[3].ends_at).toBe("2026-12-25T17:00:00.000Z");
  });
  it("báo lỗi dễ hiểu khi link không phải lịch", () => {
    expect(() => parseIcs("<html>Đăng nhập</html>")).toThrow(FeedError);
  });
});

describe("kiểm tra link lịch", () => {
  it("webcal → https; chặn http, localhost, IP, cổng lạ", () => {
    expect(normalizeFeedUrl(" webcal://outlook.office365.com/owa/calendar/a/b/calendar.ics ")).toBe("https://outlook.office365.com/owa/calendar/a/b/calendar.ics");
    for (const bad of ["http://x.example/a.ics", "https://localhost/a.ics", "https://127.0.0.1/a.ics", "https://[::1]/a.ics", "https://x.example:8443/a", "https://u:p@x.example/a", "khong-phai-link", "https://intranet/a.ics", "https://2130706433/a"]) {
      expect(() => normalizeFeedUrl(bad), bad).toThrow(FeedError);
    }
  });
  it("nhận diện IP nội bộ", () => {
    for (const ip of ["10.1.2.3", "172.20.0.1", "192.168.1.1", "169.254.169.254", "127.0.0.1", "100.64.0.1", "::1", "fd00::1", "fe80::1", "::ffff:10.0.0.1", "0.0.0.0"]) expect(isPrivateIp(ip), ip).toBe(true);
    for (const ip of ["52.96.1.1", "8.8.8.8", "2603:1036::1"]) expect(isPrivateIp(ip), ip).toBe(false);
  });
});
