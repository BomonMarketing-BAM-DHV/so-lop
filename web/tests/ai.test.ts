// Lớp gọi Gemini (lib/ai.ts): kiểm cách gửi yêu cầu và đọc kết quả bằng fetch giả (không cần khoá thật).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { AiError, extractEvidence, extractMail, extractProgram, extractSchedule, extractTask, redactNumbers } from "@/lib/ai";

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

beforeEach(() => {
  vi.stubEnv("GEMINI_API_KEY", "khoa-gia");
  vi.stubEnv("GEMINI_RETRY_MS", "0");
});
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

  it("Google quá tải (503) thì đợi rồi thử lại cùng model", async () => {
    reply({ status: 503, body: { error: { message: "The model is overloaded" } } },
      ok({ title: "Nộp điểm", due_date: "2026-12-20" }));
    const t = await extractTask([{ kind: "text", text: "x" }], "");
    expect(calls.map((c) => c.url.split("/models/")[1])).toEqual(["gemini-flash-latest:generateContent", "gemini-flash-latest:generateContent"]);
    expect(t.title).toBe("Nộp điểm");
  });

  it("vẫn quá tải sau khi thử lại thì chuyển sang model dự phòng; dự phòng cũng lỗi thì báo quá tải", async () => {
    const busy = { status: 503, body: { error: { message: "high demand" } } };
    reply(busy, busy, ok({ title: "Họp khoa" }));
    const t = await extractTask([{ kind: "text", text: "x" }], "");
    expect(calls.map((c) => c.url.split("/models/")[1])).toEqual(["gemini-flash-latest:generateContent", "gemini-flash-latest:generateContent", "gemini-2.5-flash:generateContent"]);
    expect(t.title).toBe("Họp khoa");
    reply(busy, busy, busy);
    await expect(extractTask([{ kind: "text", text: "x" }], "")).rejects.toThrow(/quá tải/);
  });

  it("đọc email: bớt suy nghĩ cho nhanh; model không nhận thì gửi lại không có", async () => {
    reply({ status: 400, body: { error: { message: "thinking_config is not supported" } } }, ok({ relevant: true, summary: "Mời họp", items: [] }));
    const d = await extractMail([{ kind: "text", text: "Thư mời họp" }], "2026-12-14 (Thứ 2)");
    expect(JSON.parse(calls[0].init.body as string).generationConfig.thinkingConfig).toEqual({ thinkingBudget: 0 });
    expect(JSON.parse(calls[1].init.body as string).generationConfig.thinkingConfig).toBeUndefined();
    expect(d.summary).toBe("Mời họp");
  });

  it("Google chỉ báo 400 invalid argument khi có thinkingConfig: gửi lại không có, lần sau bỏ luôn", async () => {
    vi.stubEnv("GEMINI_MODEL", "gemini-thu-400");
    const bad = { status: 400, body: { error: { code: 400, message: "Request contains an invalid argument.", status: "INVALID_ARGUMENT" } } };
    reply(bad, ok({ relevant: true, summary: "Lịch thi", items: [] }));
    const d = await extractMail([{ kind: "text", text: "Lịch thi" }], "2026-12-15 (Thứ 3)");
    expect(d.summary).toBe("Lịch thi");
    expect(JSON.parse(calls[0].init.body as string).generationConfig.thinkingConfig).toEqual({ thinkingBudget: 0 });
    expect(JSON.parse(calls[1].init.body as string).generationConfig.thinkingConfig).toBeUndefined();
    // Lần sau cùng model: không gửi thinkingConfig nữa, chỉ 1 lượt
    reply(ok({ relevant: false, summary: "", items: [] }));
    await extractMail([{ kind: "text", text: "Quảng cáo" }], "2026-12-15 (Thứ 3)");
    expect(calls).toHaveLength(1);
    expect(JSON.parse(calls[0].init.body as string).generationConfig.thinkingConfig).toBeUndefined();
  });

  it("model chính vẫn báo 400 thì thử model dự phòng; khoá sai thì không", async () => {
    vi.stubEnv("GEMINI_MODEL", "gemini-thu-400b");
    const bad = { status: 400, body: { error: { message: "Request contains an invalid argument." } } };
    reply(bad, ok({ title: "Nộp điểm", due_date: null }));
    await extractTask([{ kind: "text", text: "Nộp điểm" }], "");
    expect(calls.map((c) => c.url.split("/models/")[1])).toEqual(["gemini-thu-400b:generateContent", "gemini-2.5-flash:generateContent"]);
    reply({ status: 400, body: { error: { message: "API key not valid." } } });
    await expect(extractTask([{ kind: "text", text: "x" }], "")).rejects.toThrow(/Khoá Gemini không hợp lệ/);
    expect(calls).toHaveLength(1);
  });

  it("báo lỗi dễ hiểu: hết lượt miễn phí, bị chặn, kết quả hỏng", async () => {
    reply({ status: 429, body: { error: { message: "quota" } } }, { status: 429, body: { error: { message: "quota" } } }, { status: 429, body: { error: { message: "quota" } } }); // thử, thử lại, model dự phòng
    await expect(extractTask([{ kind: "text", text: "x" }], "")).rejects.toThrow(/hết lượt dùng AI miễn phí/);
    // Google ghi rõ hết lượt trong ngày của gói miễn phí: không thử lại cùng model, chuyển ngay model dự phòng
    const day = { status: 429, body: { error: { code: 429, message: "quota", details: [{ "@type": "type.googleapis.com/google.rpc.QuotaFailure", violations: [{ quotaMetric: "generativelanguage.googleapis.com/generate_content_free_tier_requests", quotaId: "GenerateRequestsPerDayPerProjectPerModel-FreeTier", quotaDimensions: { model: "gemini-2.5-flash" } }] }] } } };
    reply(day, day);
    const err = await extractTask([{ kind: "text", text: "x" }], "").catch((x) => x);
    expect(calls.map((c) => c.url.split("/models/")[1])).toEqual(["gemini-flash-latest:generateContent", "gemini-2.5-flash:generateContent"]);
    expect(err).toBeInstanceOf(AiError);
    expect(err.quota).toBe("day");
    expect(err.message).toMatch(/hết lượt AI trong ngày của gói miễn phí/);
    reply({ body: { promptFeedback: { blockReason: "SAFETY" } } });
    await expect(extractTask([{ kind: "text", text: "x" }], "")).rejects.toBeInstanceOf(AiError);
    reply({ body: { candidates: [{ content: { parts: [{ text: "không phải JSON" }] }, finishReason: "STOP" }] } });
    await expect(extractTask([{ kind: "text", text: "x" }], "")).rejects.toThrow(/không đúng dạng/);
    reply(ok({ courses: [] }, "MAX_TOKENS"));
    await expect(extractProgram({ kind: "text", text: "x" })).rejects.toThrow(/quá dài/);
  });
});

describe("Minh chứng (AI)", () => {
  it("ẩn số dài (CCCD, số tài khoản, số điện thoại), giữ số quyết định và năm", () => {
    expect(redactNumbers("CCCD 079 088 001 234, STK 0071000123456")).toBe("CCCD [số đã ẩn], STK [số đã ẩn]");
    expect(redactNumbers("ĐT 0903.123.456")).toBe("ĐT [số đã ẩn]");
    expect(redactNumbers("QĐ 721/QĐ-ĐHHV ngày 12/3/2026, ISBN 978-604-12-3456-7")).toBe("QĐ 721/QĐ-ĐHHV ngày 12/3/2026, ISBN 978-604-12-3456-7");
    expect(redactNumbers("ISBN: 9786041234567; số TK 9786041234567")).toBe("ISBN: 9786041234567; số TK [số đã ẩn]");
  });
  it("đọc gợi ý minh chứng: loại sai thì về Khác, tên người bỏ trùng, số dài bị ẩn", async () => {
    reply(ok({ title: "Quyết định 721 phân công coi thi", category: "giay_lung_tung", happened_on: "2026-12-05",
      note: "Số 721/QĐ-ĐHHV; STK 0071000123456", people: ["ThS. Lê Văn A", "ThS. Lê Văn A", " Trần Thị B ", "079088001234"] }));
    const r = await extractEvidence([{ kind: "file", mime: "image/jpeg", base64: "AAAA" }], "2026-12-17 (Thứ 5)");
    expect(r).toEqual({ title: "Quyết định 721 phân công coi thi", category: "khac", happened_on: "2026-12-05",
      note: "Số 721/QĐ-ĐHHV; STK [số đã ẩn]", people: ["ThS. Lê Văn A", "Trần Thị B", "[số đã ẩn]"] });
    const body = JSON.parse(calls[0].init.body as string);
    expect(body.generationConfig.responseJsonSchema.properties.category.anyOf ?? body.generationConfig.responseJsonSchema.properties.category.enum).toBeTruthy();
  });
  it("AI không trả tên thì dùng tên mặc định", async () => {
    reply(ok({ title: null, category: "anh" }));
    const r = await extractEvidence([{ kind: "text", text: "x" }], "");
    expect(r.title).toBe("Minh chứng");
    expect(r.people).toEqual([]);
    expect(r.happened_on).toBeNull();
  });
});
