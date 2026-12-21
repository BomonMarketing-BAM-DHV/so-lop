import { describe, expect, it } from "vitest";
import { orderAfterMove, renumberSteps } from "@/lib/assignment-order";

describe("số thứ tự bài tập", () => {
  it("xoá bài 1 thì bài 2 thành bài 1", () => {
    const list = [{ id: "b", no: 2 }, { id: "c", no: 3 }];
    const steps = renumberSteps(list, orderAfterMove(list));
    expect(steps).toEqual([
      [{ id: "b", no: -1 }, { id: "c", no: -2 }],
      [{ id: "b", no: 1 }, { id: "c", no: 2 }],
    ]);
  });
  it("đã liền nhau thì không đổi gì", () => {
    const list = [{ id: "a", no: 1 }, { id: "b", no: 2 }];
    expect(renumberSteps(list, orderAfterMove(list))).toEqual([]);
  });
  it("đổi bài 3 thành bài 1 thì các bài khác lùi xuống", () => {
    const list = [{ id: "a", no: 1 }, { id: "b", no: 2 }, { id: "c", no: 3 }];
    expect(orderAfterMove(list, "c", 1)).toEqual(["c", "a", "b"]);
    expect(renumberSteps(list, orderAfterMove(list, "c", 1)).at(-1)).toEqual([
      { id: "c", no: 1 }, { id: "a", no: 2 }, { id: "b", no: 3 },
    ]);
  });
  it("số quá lớn thì đưa về cuối", () => {
    const list = [{ id: "a", no: 1 }, { id: "b", no: 2 }];
    expect(orderAfterMove(list, "a", 9)).toEqual(["b", "a"]);
  });
});
