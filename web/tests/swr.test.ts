import { describe, expect, it, vi } from "vitest";
import { fetchShared, invalidateAll, isWrite, memoGen, peek, remember, swr } from "@/lib/swr";

const base = "https://x.supabase.co/rest/v1";

describe("isWrite", () => {
  it("đọc không xoá bộ nhớ", () => {
    expect(isWrite(`${base}/classes?select=*`, "GET")).toBe(false);
    expect(isWrite(`${base}/rpc/my_today`, "POST")).toBe(false);
    expect(isWrite(`${base}/rpc/refresh_my_reminders`, "POST")).toBe(false);
    expect(isWrite("https://x.supabase.co/auth/v1/token", "POST")).toBe(false);
  });
  it("ghi thì xoá bộ nhớ", () => {
    expect(isWrite(`${base}/grades`, "POST")).toBe(true);
    expect(isWrite(`${base}/enrollments?id=eq.1`, "PATCH")).toBe(true);
    expect(isWrite(`${base}/sessions?id=eq.1`, "DELETE")).toBe(true);
    expect(isWrite(`${base}/rpc/create_class`, "POST")).toBe(true);
  });
});

describe("swr", () => {
  it("lần đầu tải, lần sau hiện ngay bản nhớ rồi thay bằng bản mới khi khác", async () => {
    invalidateAll();
    const seen: number[] = [];
    let n = 1;
    const load = () => Promise.resolve(n);
    swr("k", load, (v) => seen.push(v));
    await Promise.resolve();
    await Promise.resolve();
    expect(seen).toEqual([1]);
    expect(peek("k")).toBe(1);
    n = 2;
    swr("k", load, (v) => seen.push(v));
    expect(seen).toEqual([1, 1]); // bản nhớ hiện ngay, đồng bộ
    await new Promise((r) => setTimeout(r, 0));
    expect(seen).toEqual([1, 1, 2]);
  });

  it("bản mới giống bản nhớ thì không gọi lại", async () => {
    invalidateAll();
    remember("a", { x: 1 });
    const cb = vi.fn();
    swr("a", () => Promise.resolve({ x: 1 }), cb);
    await new Promise((r) => setTimeout(r, 0));
    expect(cb).toHaveBeenCalledTimes(1);
  });

  it("gộp các yêu cầu trùng khoá", async () => {
    invalidateAll();
    const load = vi.fn(() => Promise.resolve(5));
    await Promise.all([fetchShared("d", load), fetchShared("d", load)]);
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("dữ liệu tải trước lúc xoá bộ nhớ thì không được nhớ", async () => {
    invalidateAll();
    const g = memoGen();
    invalidateAll();
    remember("old", 1, g);
    expect(peek("old")).toBeUndefined();
    let resolve!: (v: number) => void;
    const p = fetchShared("slow", () => new Promise<number>((r) => (resolve = r)));
    invalidateAll();
    resolve(3);
    await p;
    expect(peek("slow")).toBeUndefined();
  });

  it("lỗi chỉ báo khi chưa có bản nhớ", async () => {
    invalidateAll();
    const onErr = vi.fn();
    swr("e", () => Promise.reject(new Error("x")), () => {}, onErr);
    await new Promise((r) => setTimeout(r, 0));
    expect(onErr).toHaveBeenCalledTimes(1);
    remember("e2", 1);
    const onErr2 = vi.fn();
    swr("e2", () => Promise.reject(new Error("x")), () => {}, onErr2);
    await new Promise((r) => setTimeout(r, 0));
    expect(onErr2).not.toHaveBeenCalled();
  });
});
