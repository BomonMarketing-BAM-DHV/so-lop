import { describe, expect, it } from "vitest";
import { buildTree, canMoveUnder, flatten, heightOf, indentTarget, moveWithin, outdentTarget, pathLabel, subtreeIds, treeOptions, type TreeNode } from "../lib/tree";

const n = (id: string, parent_id: string | null, sort_order = 0, name = id, hidden = false): TreeNode => ({ id, parent_id, name, sort_order, hidden });
// a ─ b ─ c ─ d ;  e ;  f(mồ côi)
const nodes = [n("a", null, 0), n("b", "a", 0), n("c", "b", 0), n("d", "c", 0), n("e", null, 1), n("x", "a", 1), n("f", "missing", 2)];

describe("cây đầu mục", () => {
  it("dựng cây theo thứ tự, mục mồ côi thành gốc, có cấp", () => {
    const rows = flatten(buildTree(nodes)).map((r) => `${r.node.id}${r.depth}`);
    expect(rows).toEqual(["a1", "b2", "c3", "d4", "x2", "e1", "f1"]);
  });
  it("vòng lặp không làm treo, vẫn hiện đủ", () => {
    const loop = [n("p", "q"), n("q", "p")];
    expect(flatten(buildTree(loop)).map((r) => r.node.id).sort()).toEqual(["p", "q"]);
  });
  it("tên đầy đủ, nhánh, chiều cao", () => {
    const byId = new Map(nodes.map((x) => [x.id, x]));
    expect(pathLabel("d", byId)).toBe("a › b › c › d");
    expect([...subtreeIds("b", nodes)].sort()).toEqual(["b", "c", "d"]);
    expect(heightOf("a", nodes)).toBe(4);
    expect(heightOf("e", nodes)).toBe(1);
  });
  it("chuyển: không vào nhánh của chính mình, không quá 5 cấp", () => {
    expect(canMoveUnder("b", "d", nodes)).toBe(false);
    expect(canMoveUnder("b", "e", nodes)).toBe(true); // 1 + 3 = 4
    expect(canMoveUnder("e", "d", nodes)).toBe(true); // 4 + 1 = 5
    expect(canMoveUnder("b", "x", nodes)).toBe(true); // 2 + 3 = 5
    expect(canMoveUnder("a", "e", nodes)).toBe(true); // 1 + 4 = 5
    const deep = [...nodes, n("y", "x")];
    expect(canMoveUnder("b", "y", deep)).toBe(false); // 3 + 3 = 6
  });
  it("lên / xuống, thụt vào, lùi ra", () => {
    expect(moveWithin(nodes[4], nodes, -1)).toEqual(["e", "a", "f"]);
    expect(moveWithin(nodes[0], nodes, -1)).toBeNull();
    expect(indentTarget(nodes[4], nodes)).toBe("a"); // e thành con của a
    expect(indentTarget(nodes[0], nodes)).toBeNull();
    expect(outdentTarget(nodes[2], nodes)).toEqual({ parent: "a" });
    expect(outdentTarget(nodes[1], nodes)).toEqual({ parent: null });
    expect(outdentTarget(nodes[0], nodes)).toBeUndefined();
  });
  it("ô chọn thụt theo cấp, bỏ mục ẩn trừ mục đang chọn", () => {
    const hidden = [n("a", null), n("b", "a", 0, "Bài báo", true), n("c", null, 1)];
    expect(treeOptions(hidden).map((o) => o.label)).toEqual(["a", "c"]);
    expect(treeOptions(hidden, "b").map((o) => o.label)).toEqual(["a", "— Bài báo", "c"]);
  });
});
