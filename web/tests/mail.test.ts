import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { draftToItems, icsToItems } from "@/lib/mail";

describe("email → Việc của tôi (0019)", () => {
  it("đổi ngày giờ VN sang ISO; việc chỉ có ngày → 17:00; sự kiện chỉ có ngày → cả ngày; sự kiện thiếu ngày → việc", () => {
    const items = draftToItems({
      relevant: true, summary: "x",
      items: [
        { kind: "task", title: " Nộp  đề thi ", date: "2026-12-20", time: null, end_time: null, location: null, notes: null, priority: "high" },
        { kind: "event", title: "Họp khoa", date: "2026-12-21", time: "14:00", end_time: "16:00", location: "A.201", notes: null, priority: "normal" },
        { kind: "event", title: "Lễ tốt nghiệp", date: "2026-12-22", time: null, end_time: null, location: null, notes: null, priority: "normal" },
        { kind: "event", title: "Hội thảo (chưa có ngày)", date: null, time: null, end_time: null, location: null, notes: null, priority: "normal" },
      ],
    });
    expect(items[0]).toMatchObject({ kind: "task", title: "Nộp đề thi", starts_at: "2026-12-20T10:00:00.000Z", priority: "high" });
    expect(items[1]).toMatchObject({ kind: "event", starts_at: "2026-12-21T07:00:00.000Z", ends_at: "2026-12-21T09:00:00.000Z", all_day: false, location: "A.201" });
    expect(items[2]).toMatchObject({ kind: "event", all_day: true, starts_at: "2026-12-21T17:00:00.000Z" });
    expect(items[3]).toMatchObject({ kind: "task", starts_at: null });
    expect(draftToItems({ relevant: false, summary: null, items: [items[0] as never] })).toEqual([]);
  });

  it("lời mời .ics: lấy sự kiện sắp tới, bỏ sự kiện cũ, file lỗi thì bỏ qua", () => {
    const d = (n: number) => new Date(Date.now() + n * 86400e3).toISOString().slice(0, 10).replace(/-/g, "");
    const ev = (uid: string, day: string) => `BEGIN:VEVENT\r\nUID:${uid}\r\nDTSTART:${day}T020000Z\r\nDTEND:${day}T030000Z\r\nSUMMARY:${uid}\r\nEND:VEVENT\r\n`;
    const ics = `BEGIN:VCALENDAR\r\nVERSION:2.0\r\n${ev("sap-toi", d(3))}${ev("da-qua", d(-10))}END:VCALENDAR\r\n`;
    const out = icsToItems([ics, "không phải lịch"]);
    expect(out.map((x) => x.title)).toEqual(["sap-toi"]);
    expect(out[0]).toMatchObject({ kind: "event", source: "ics" });
  });
});
