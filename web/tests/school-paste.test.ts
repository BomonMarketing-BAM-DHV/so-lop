import { describe, expect, it } from "vitest";
import { formatScore, matchPasted, outputText, summary, type ClassScore, type OutOpts } from "@/lib/school-paste";

const S = (mssv: string, name: string, gk: number | null, ck: number | null, banned = false): ClassScore => ({
  mssv,
  name,
  scores: { tx: 10, tt: 8, bt: 7.25, gk, ck },
  banned,
});
const list = [S("2205MK0001", "An", 8.5, 9), S("2205MK0002", "Bình", 7, null), S("2205MK0003", "Chi", 6.25, 5, true), S("2205MK0004", "Dũng", 9, 9)];
const O: OutOpts = { cols: ["gk"], digits: 1, sep: ",", banned: "keep" };

describe("đưa điểm sang cổng trường", () => {
  it("giữ đúng thứ tự dán, bỏ tiêu đề, dòng lạ để trống", () => {
    const text = "STT\tMSSV\tHọ và tên\n1\t2205MK0003\tNguyễn Chi\n2\t2205mk0001\tTrần An\n3\t2299XX9999\tNgười lạ\n\n4\t2205MK0002\tBình\n";
    const m = matchPasted(text, list);
    expect(m.skippedHeader).toBe(1);
    expect(m.rows.map((r) => r.kind)).toEqual(["ok", "ok", "unknown", "blank", "ok"]);
    expect(outputText(m, O)).toBe("6,3\n8,5\n\n\n7");
    expect(m.missing.map((s) => s.mssv)).toEqual(["2205MK0004"]);
    expect(summary(m)).toMatchObject({ ok: 3, unknown: 1, blank: 1, missing: 1 });
  });

  it("nhiều cột, dấu chấm, kèm MSSV, cấm thi để trống", () => {
    const m = matchPasted("2205MK0003\n2205MK0002", list);
    const o: OutOpts = { cols: ["gk", "ck"], digits: 2, sep: ".", banned: "empty" };
    expect(outputText(m, o, true)).toBe("MSSV\tQT\tCK\n2205MK0003\t6.25\t\n2205MK0002\t7\t");
    expect(outputText(m, { ...o, banned: "zero" })).toBe("6.25\t0\n7\t");
  });

  it("nhận MSSV có khoảng trắng / dấu chấm và đánh dấu trùng", () => {
    const m = matchPasted("2205 MK0001, An\n2205MK0001", list);
    expect(m.rows.map((r) => r.kind === "ok" && r.dup)).toEqual([false, true]);
  });

  it("làm tròn nửa lên, bỏ số 0 thừa", () => {
    expect(formatScore(8.25, { digits: 1, sep: "," })).toBe("8,3");
    expect(formatScore(9, { digits: 2, sep: "," })).toBe("9");
    expect(formatScore(10, { digits: 1, sep: "." })).toBe("10");
    expect(formatScore(null, { digits: 1, sep: "," })).toBe("");
    expect(formatScore(7.125, { digits: null, sep: "," })).toBe("7,13");
  });
});
