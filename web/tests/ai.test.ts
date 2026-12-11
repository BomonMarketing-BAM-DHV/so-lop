// Lớp gọi Gemini (lib/ai.ts): kiểm cách gửi yêu cầu và đọc kết quả bằng fetch giả (không cần khoá thật).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { AiError, extractProgram, extractSchedule, extractTask } from "@/lib/ai";

type Call = { url: string; init: RequestInit };
let calls: Call[] = [];
function reply(...rs: { status?: number; body: unknown }[]) {
  calls = [];
  const queue = [...rs];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    const r = queue.shift()!;
    return new Response(JSON.stringify(r.body), { status: r.status ?? 200 });
  }));
}
const ok = (obj: unknown, finishReason = "STOP") => ({ body: { candidates: [{ content: { parts: [{ text: JSON.stringify(obj) }] }, finishReason }] } });

beforeEach(() => vi.stubEnv("GEMINI_API_KEY", "khoa-gia"));
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("Gemini", () => {
  it("gửi khoá ở header, kèm lược đồ JSON; đọc kết quả lịch nghỉ / bù, bỏ trường sai dạng", async () => {
    reply(ok({ changes: [{ section_code: "MAR42106", action: "doi_ngay", date: "2026-12-17", new_date: "2026-12-26", start_time: "7:30", room: "P.301", period_from: "x" }] }));
    const r = await extractSchedule([{ kind: "text", text: "Lớp MAR42106 nghỉ thứ 5 17/12, bù thứ 7 26/12 lúc 7:30 phòng P.301" }], "- MAR42106 · Marketing", "2026-12-11 (Thứ 6)");
    expect(calls[0].url).toMatch(/generativelanguage\.googleapis\.com\/v1beta\/models\/.+:generateContent$/);
    expect((calls[0].init.headers as Record<string, string>)["x-goog-api-key"]).toBe("khoa-gia");
    const body = JSON.parse(calls[0].init.body as string);
    expect(body.generationConfig.responseMimeType).toBe("application/json");
    expect(body.generationConfig.responseJsonSchema.properties.changes.type).toBe("array");
    expect(body.generationConfig.responseJsonSchema.$schema).toBeUndefined();
    expect(JSON.stringify(body)).not.toContain("khoa-gia");
    expect(r).toEqual([{ section_code: "MAR42106", action: "doi_ngay", date: "2026-12-17", new_date: "2026-12-26", session_no: null,
      start_time: "07:30", end_time: null, period_from: null, period_to: null, room: "P.301", note: null }]);
  });

  it("ảnh giao việc → 1 việc; gửi ảnh dạng inlineData; thiếu trường thì mặc định", async () => {
    reply(ok({ title: "Nộp đề thi cuối kỳ", due_date: "2026-12-20", due_time: "17:00" }));
    const t = await extractTask([{ kind: "file", mime: "image/jpeg", base64: "AAAA" }], "2026-12-11 (Thứ 6)");
    expect(JSON.parse(calls[0].init.body as string).contents[0].parts[0]).toEqual({ inlineData: { mimeType: "image/jpeg", data: "AAAA" } });
    expect(t).toEqual({ title: "Nộp đề thi cuối kỳ", giver: null, due_date: "2026-12-20", due_time: "17:00", priority: "normal", description: null, checklist: [] });
  });

  it("model không có (404) thì thử model dự phòng; không nhận lược đồ thì dặn bằng lời", async () => {
    reply({ status: 404, body: { error: { message: "not found" } } },
      { status: 400, body: { error: { message: "Invalid JSON payload: Unknown name \"responseJsonSchema\"" } } },
      ok({ courses: [{ course_code: "mar 421", course_name: " Truyền thông marketing ", credits: 3 }] }));
    const rows = await extractProgram({ kind: "file", mime: "application/pdf", base64: "AAAA" });
    expect(calls.map((c) => c.url.split("/models/")[1])).toEqual(["gemini-flash-latest:generateContent", "gemini-2.5-flash:generateContent", "gemini-2.5-flash:generateContent"]);
    expect(JSON.parse(calls[2].init.body as string).generationConfig.responseJsonSchema).toBeUndefined();
    expect(rows).toEqual([{ course_code: "MAR421", course_name: "Truyền thông marketing", credits: 3, semester_no: null, kind: null, theory_hours: null, practice_hours: null, block: null, note: null }]);
  });

  it("báo lỗi dễ hiểu: hết lượt miễn phí, bị chặn, kết quả hỏng", async () => {
    reply({ status: 429, body: { error: { message: "quota" } } });
    await expect(extractTask([{ kind: "text", text: "x" }], "")).rejects.toThrow(/hết lượt dùng AI miễn phí/);
    reply({ body: { promptFeedback: { blockReason: "SAFETY" } } });
    await expect(extractTask([{ kind: "text", text: "x" }], "")).rejects.toBeInstanceOf(AiError);
    reply({ body: { candidates: [{ content: { parts: [{ text: "không phải JSON" }] }, finishReason: "STOP" }] } });
    await expect(extractTask([{ kind: "text", text: "x" }], "")).rejects.toThrow(/không đúng dạng/);
    reply(ok({ courses: [] }, "MAX_TOKENS"));
    await expect(extractProgram({ kind: "text", text: "x" })).rejects.toThrow(/quá dài/);
  });
});
