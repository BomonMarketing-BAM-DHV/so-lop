import { describe, expect, it } from "vitest";
import type { AgendaItem } from "@/lib/agenda";
import { dedupeOutlook } from "@/lib/outlook-dedupe";
import { mergeMoves, moveStatus, type SessionMove } from "@/lib/session-moves";

const move = (p: Partial<SessionMove>): SessionMove => ({
  id: "m1", session_id: "s1", class_id: "c1", section_code: "2621703401_NT1", course_name: "Truyền thông Marketing tích hợp", session_no: 1,
  kind: "nghi", reason: null, source: "ai", created_at: "", updated_at: "",
  orig_date: "2026-12-22", orig_start_time: "07:30:00", orig_end_time: "11:05:00", orig_period_from: null, orig_period_to: null, orig_room: "Cơ sở Nguyễn Trãi - Phòng 502",
  new_date: null, new_start_time: "07:30:00", new_end_time: "11:05:00", new_period_from: null, new_period_to: null, new_room: "Cơ sở Nguyễn Trãi - Phòng 502",
  note: null, attendance_n: 0, ...p,
});
const sess = (p: Partial<AgendaItem>): AgendaItem => ({
  kind: "session", at_date: "2027-01-09", start_time: "07:30:00", end_time: "11:05:00", period_from: null, period_to: null, room: null,
  class_id: "c1", section_code: "2621703401_NT1", course_name: "Truyền thông Marketing tích hợp", session_no: 1,
  assignment_id: null, title: null, due_at: null, submitted: null, total: null, ...p,
});

describe("lịch nghỉ / bù", () => {
  it("trạng thái", () => {
    expect(moveStatus(move({}))).toBe("cho_bu");
    expect(moveStatus(move({ new_date: "2027-01-09" }))).toBe("da_bu");
    expect(moveStatus(move({ kind: "doi_phong", new_date: "2026-12-22" }))).toBe("doi_phong");
    expect(moveStatus(move({ kind: "doi_gio", new_date: "2026-12-22" }))).toBe("doi_gio");
  });

  it("buổi nghỉ hiện ở ngày gốc, buổi bù được đánh dấu", () => {
    const out = mergeMoves([sess({}), sess({ session_no: 2, at_date: "2026-12-29" })], [move({ new_date: "2027-01-09" })], "2026-12-21", "2027-01-31");
    expect(out.find((x) => x.kind === "cancel")).toMatchObject({ at_date: "2026-12-22", makeup_date: "2027-01-09", assignment_id: "m1", start_time: "07:30:00" });
    expect(out.find((x) => x.session_no === 1 && x.kind === "session")?.makeup_of).toBe("2026-12-22");
    expect(out.find((x) => x.session_no === 2)?.makeup_of).toBeUndefined();
    // ngoài khoảng ngày: không vẽ ô nghỉ
    expect(mergeMoves([], [move({})], "2027-01-01", "2027-01-07")).toHaveLength(0);
    // đổi phòng cùng ngày: không phải buổi nghỉ
    expect(mergeMoves([], [move({ kind: "doi_phong", new_date: "2026-12-22" })], "2026-12-21", "2026-12-27")).toHaveLength(0);
  });

  it("buổi nghỉ ẩn sự kiện lịch trường cùng giờ", () => {
    const cancel = mergeMoves([], [move({})], "2026-12-21", "2026-12-27");
    const ev = {
      starts_at: "2026-12-22T00:30:00Z", ends_at: "2026-12-22T04:05:00Z", all_day: false,
      title: "📚 Truyền thông Marketing tích hợp (Sáng T3) - Buổi 1", location: "Cơ sở Nguyễn Trãi - Phòng 502", description: null,
    };
    expect(dedupeOutlook([ev], cancel)).toEqual({ shown: [], hidden: [ev] });
    expect(dedupeOutlook([ev], [])).toEqual({ shown: [ev], hidden: [] });
  });
});
