import { describe, expect, it } from "vitest";
import { fetchAllRows } from "@/lib/supabase/fetch-all";

describe("fetchAllRows", () => {
  const data = Array.from({ length: 2500 }, (_, i) => i);
  const make = () => ({ range: (a: number, b: number) => Promise.resolve({ data: data.slice(a, b + 1), error: null }) });

  it("đọc hết qua nhiều trang", async () => {
    const r = await fetchAllRows<number>(make);
    expect(r.error).toBeNull();
    expect(r.data).toHaveLength(2500);
    expect(r.data[2499]).toBe(2499);
  });

  it("dừng và trả lỗi khi một trang lỗi", async () => {
    let n = 0;
    const bad = () => ({ range: () => Promise.resolve(n++ ? { data: null, error: { message: "x" } } : { data: data.slice(0, 1000), error: null }) });
    const r = await fetchAllRows<number>(bad);
    expect(r.error).toEqual({ message: "x" });
    expect(r.data).toHaveLength(1000);
  });
});
