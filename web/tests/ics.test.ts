import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { FeedError, isPrivateIp, normalizeFeedUrl } from "@/lib/feed-url";
import { parseIcs } from "@/lib/ics";
import { buildIcs, foldLine, icsText, subscribeLinks } from "@/lib/ics-export";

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


describe("xuất lịch .ics", () => {
  const items = [
    { uid: "session-1", kind: "session" as const, title: "Dạy MAR42106 · Truyền thông marketing tích hợp (buổi 3)", starts_at: "2026-12-14T00:00:00Z", ends_at: "2026-12-14T02:30:00Z", all_day: false, on_date: "2026-12-14", location: "A.301", description: "Tiết 1–3, lớp MAR42106" },
    { uid: "session-2", kind: "session" as const, title: "Dạy DEMO01", starts_at: null, ends_at: null, all_day: true, on_date: "2026-12-31", location: null, description: null },
    { uid: "task-3", kind: "task" as const, title: "Việc: Nộp đề thi; đáp án", starts_at: "2026-12-11T10:00:00Z", ends_at: "2026-12-11T10:00:00Z", all_day: false, on_date: "2026-12-11", location: null, description: "Bộ môn Marketing" },
  ];
  const ics = buildIcs(items, { name: "Sổ lớp", host: "so-lop.test", now: new Date("2026-12-10T01:02:03Z") });

  it("đúng cấu trúc, giờ UTC, sự kiện cả ngày, nhắc trước", () => {
    expect(ics.startsWith("BEGIN:VCALENDAR\r\nVERSION:2.0\r\n")).toBe(true);
    expect(ics).toContain("DTSTART:20261214T000000Z\r\nDTEND:20261214T023000Z");
    expect(ics).toContain("DTSTART;VALUE=DATE:20261231\r\nDTEND;VALUE=DATE:20270101");
    expect(ics).toContain("UID:session-1@so-lop.test");
    expect(ics).toContain("DTSTAMP:20261210T010203Z");
    expect(ics).toContain("SUMMARY:Việc: Nộp đề thi\\; đáp án");
    expect(ics).toContain("TRIGGER:-P1D");
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(3);
    expect(ics.endsWith("END:VCALENDAR\r\n")).toBe(true);
  });

  it("hạn chót cả ngày nhắc 9 giờ sáng hôm trước; sự kiện cả ngày không nhắc", () => {
    const x = buildIcs([
      { uid: "gradedue-1", kind: "deadline", title: "Hạn nộp điểm: MAR42107", starts_at: null, ends_at: null, all_day: true, on_date: "2027-01-10", location: null, description: null },
      { uid: "exam-1", kind: "event", title: "Thi MAR42107", starts_at: null, ends_at: null, all_day: true, on_date: "2027-01-03", location: null, description: null },
    ], { name: "Sổ lớp", host: "so-lop.test" });
    expect(x.match(/TRIGGER:/g)).toEqual(["TRIGGER:"]);
    expect(x).toContain("TRIGGER:-PT15H");
    const done = buildIcs([{ uid: "item-1", kind: "task", title: "✓ Việc: Nộp BM01", starts_at: null, ends_at: null, all_day: true, on_date: "2027-01-10", location: null, description: null }], { name: "x", host: "h" });
    expect(done).not.toContain("VALARM");
  });

  it("đọc lại được bằng parser .ics của app (khứ hồi)", () => {
    const evs = parseIcs(ics, new Date("2026-12-10T00:00:00Z"));
    expect(evs.map((e) => e.title).sort()).toEqual(["Dạy DEMO01", "Dạy MAR42106 · Truyền thông marketing tích hợp (buổi 3)", "Việc: Nộp đề thi; đáp án"]);
  });

  it("gập dòng dài theo byte, không cắt đôi chữ tiếng Việt; thoát ký tự", () => {
    const line = "SUMMARY:" + "Truyền thông marketing tích hợp ".repeat(5);
    const folded = foldLine(line);
    for (const l of folded.split("\r\n")) expect(new TextEncoder().encode(l).length).toBeLessThanOrEqual(75);
    expect(folded.split("\r\n").map((l, i) => (i ? l.slice(1) : l)).join("")).toBe(line);
    expect(icsText("a,b;c\\d\ne")).toBe("a\\,b\\;c\\\\d\\ne");
  });

  it("link đăng ký cho Google / iPhone / Outlook", () => {
    const l = subscribeLinks("https://so-lop-two.vercel.app/api/calendar/export/abc.ics", "Sổ lớp");
    expect(l.webcal).toBe("webcal://so-lop-two.vercel.app/api/calendar/export/abc.ics");
    expect(l.google).toBe("https://calendar.google.com/calendar/r?cid=webcal%3A%2F%2Fso-lop-two.vercel.app%2Fapi%2Fcalendar%2Fexport%2Fabc.ics");
    expect(l.outlookWork).toContain("outlook.office.com/calendar/0/addfromweb?url=https%3A%2F%2F");
  });
});
