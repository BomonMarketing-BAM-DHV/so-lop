import { describe, expect, it } from "vitest";
import { ackText, digestText, parseCommand, parseUpdate, splitText, vnDayLabel, vnHour } from "@/lib/zalo-bot-text";

describe("Zalo Bot: đọc sự kiện webhook (0054)", () => {
  it("bọc { ok, result } hoặc gửi thẳng; bỏ tin của bot; ngày giây / mili giây", () => {
    const msg = { from: { id: "u1", display_name: "Kiên", is_bot: false }, chat: { id: "c1", chat_type: "PRIVATE" }, text: "Nộp đề", message_id: "m1", date: 1767000000 };
    const a = parseUpdate({ ok: true, result: { event_name: "message.text.received", message: msg } });
    expect(a).toMatchObject({ event: "message.text.received", userId: "u1", chatId: "c1", name: "Kiên", text: "Nộp đề", messageId: "m1", photo: null });
    expect(a?.date).toBe(new Date(1767000000 * 1000).toISOString());
    expect(parseUpdate({ event_name: "x", message: { ...msg, date: 1767000000000 } })?.date).toBe(new Date(1767000000000).toISOString());
    expect(parseUpdate({ result: { message: { ...msg, from: { id: "b", is_bot: true } } } })).toBeNull();
    expect(parseUpdate({ result: { message: { text: "thiếu người gửi" } } })).toBeNull();
    expect(parseUpdate(null)).toBeNull();
  });

  it("ảnh: chỉ nhận link https", () => {
    const base = { from: { id: "u1" }, chat: { id: "c1" }, message_id: "m2" };
    expect(parseUpdate({ message: { ...base, photo_url: "https://zalo.example/a.jpg", caption: "Thông báo" } })).toMatchObject({ photo: "https://zalo.example/a.jpg", text: "Thông báo" });
    expect(parseUpdate({ message: { ...base, photo: "http://x/a.jpg" } })?.photo).toBeNull();
  });
});

describe("Zalo Bot: lệnh", () => {
  it("nhận lệnh có / không dấu, mã liên kết lấy chữ số", () => {
    expect(parseCommand("/lienket 123 456")).toEqual({ cmd: "lienket", code: "123456" });
    expect(parseCommand("/LIÊNKẾT 654321")).toEqual({ cmd: "lienket", code: "654321" });
    expect(parseCommand("/việc")).toEqual({ cmd: "viec" });
    expect(parseCommand(" /tat ")).toEqual({ cmd: "tat" });
    expect(parseCommand("/start")).toEqual({ cmd: "giup" });
    expect(parseCommand("Nộp đề thi trước thứ 6")).toBeNull();
    expect(parseCommand("/khonglenh")).toBeNull();
  });
});

describe("Zalo Bot: soạn tin", () => {
  it("cắt tin dài ở xuống dòng, mỗi phần ≤ max", () => {
    const parts = splitText(Array.from({ length: 50 }, (_, i) => `Dòng ${i} ${"x".repeat(60)}`).join("\n"), 500);
    expect(parts.length).toBeGreaterThan(1);
    expect(parts.every((p) => p.length <= 500)).toBe(true);
    expect(parts.join("\n")).toContain("Dòng 49");
  });

  it("giờ Việt Nam", () => {
    expect(vnHour("2027-01-01T10:00:00Z")).toBe("17:00");
    expect(vnDayLabel("2027-01-01T10:00:00Z")).toBe("T6 01/01");
  });

  it("tóm tắt 8:00: chỉ hiện mục có việc; trống thì báo không có việc", () => {
    const now = new Date("2026-12-30T01:00:00Z");
    const t = digestText({ full_name: "Lê Kiên", overdue: [{ title: "Nộp minh chứng", at: "2026-12-28T10:00:00Z", priority: "urgent" }], today: [], events: [{ title: "Họp khoa", at: "2026-12-30T07:00:00Z", location: "P.201" }], upcoming: [], dept: [], pending: 2 }, now, "https://x/viec");
    expect(t).toContain("Việc của Lê Kiên, T4 30/12");
    expect(t).toContain("⚠️ Quá hạn (1):\n• Nộp minh chứng, hạn 17:00 T2 28/12 (gấp)");
    expect(t).toContain("• 14:00 Họp khoa (P.201)");
    expect(t).toContain("2 tin / email");
    expect(t).not.toContain("Hạn hôm nay");
    expect(digestText({ full_name: null, overdue: [], today: [], events: [], upcoming: [], dept: [], pending: 0 }, now, "https://x/viec")).toContain("không có việc nào");
  });

  it("trả lời sau khi đọc: đã ghi / chờ duyệt / không có việc", () => {
    const items = [{ kind: "task" as const, title: "Nộp đề thi", starts_at: "2027-01-01T10:00:00Z", priority: "high" }];
    expect(ackText(items, true, "L")).toContain("Đã ghi 1 mục");
    expect(ackText(items, true, "L")).toContain("• Nộp đề thi, hạn 17:00 T6 01/01 (quan trọng)");
    expect(ackText(items, false, "L")).toContain("chờ thầy/cô duyệt");
    expect(ackText([], true, "L")).toContain("không thấy việc");
  });
});
