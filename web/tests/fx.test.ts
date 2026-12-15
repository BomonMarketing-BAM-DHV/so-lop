import { describe, expect, it } from "vitest";
import { FX_BOOT, FX_KEY, isFx } from "@/lib/fx";

describe("mức hiệu ứng", () => {
  it("chỉ nhận 3 mức", () => {
    expect(["full", "lite", "off"].every(isFx)).toBe(true);
    expect(isFx("max")).toBe(false);
  });
  it("script đầu trang chỉ đặt lite / off, lỗi localStorage thì bỏ qua", () => {
    const el = { dataset: {} as Record<string, string> };
    const run = (stored: string | null, throws = false) => {
      el.dataset = {};
      const ls = { getItem: (k: string) => { if (throws) throw new Error("x"); return k === FX_KEY ? stored : null; } };
      new Function("localStorage", "document", FX_BOOT)(ls, { documentElement: el });
      return el.dataset.fx;
    };
    expect(run("off")).toBe("off");
    expect(run("lite")).toBe("lite");
    expect(run("<script>")).toBeUndefined();
    expect(run(null)).toBeUndefined();
    expect(run("off", true)).toBeUndefined();
  });
});
