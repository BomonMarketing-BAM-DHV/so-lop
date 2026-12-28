import { describe, expect, it } from "vitest";
import { groupKeyOf, groupProgress } from "@/lib/group-progress";

const m = (id: string, tt: string | null, ck: string | null = null) => ({ id, tt_group_id: tt, ck_group_id: ck });

describe("Bài nhóm đếm theo nhóm", () => {
  it("bài cá nhân không đếm theo nhóm", () => {
    expect(groupKeyOf("individual")).toBeNull();
    expect(groupProgress("individual", [m("a", "g1")], new Set())).toBeNull();
  });
  it("một bạn nộp là nhóm đó đã nộp; đếm bạn chưa có nhóm", () => {
    const list = [m("a", "g1"), m("b", "g1"), m("c", "g2"), m("d", "g3"), m("e", null)];
    expect(groupProgress("group_mid", list, new Set(["a", "b"]))).toEqual({ done: 1, total: 3, noGroup: 1 });
    expect(groupProgress("group_mid", list, new Set(["a", "c", "d"]))).toEqual({ done: 3, total: 3, noGroup: 1 });
  });
  it("bài cuối kỳ dùng nhóm cuối kỳ", () => {
    const list = [m("a", "g1", "k1"), m("b", "g1", "k2")];
    expect(groupProgress("group_final", list, new Set(["b"]))).toEqual({ done: 1, total: 2, noGroup: 0 });
  });
});
