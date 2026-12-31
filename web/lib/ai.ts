// Phía MÁY CHỦ: gọi Gemini (Google AI Studio) để đọc file / ảnh / tin nhắn thành dữ liệu có cấu trúc.
// Khoá GEMINI_API_KEY chỉ nằm ở biến môi trường Vercel (không có tiền tố NEXT_PUBLIC_), không vào repo.
// Không có khoá thì mọi nút AI tự ẩn (GET /api/ai/config → { enabled: false }).
// Không bao giờ gửi họ tên / MSSV sinh viên lên AI: các route chỉ gửi file người dùng chọn + mã lớp, tên môn, lịch.
import "server-only";
import { z } from "zod";

export const aiConfigured = () => !!process.env.GEMINI_API_KEY;
export const AI_MAX_BYTES = 4 * 1024 * 1024; // giới hạn thân yêu cầu của Vercel ~4,5 MB
// GEMINI_API_BASE chỉ dùng khi kiểm thử (máy chủ Gemini giả trong web/e2e/); bỏ trống khi chạy thật.
const API = process.env.GEMINI_API_BASE || "https://generativelanguage.googleapis.com/v1beta/models";
const FALLBACK_MODEL = "gemini-2.5-flash";
const model = () => process.env.GEMINI_MODEL || "gemini-flash-latest";
/** Model đã từ chối thinkingConfig (400) trong lần chạy này: lần sau gửi không có, đỡ tốn một lượt. */
const noThinking = new Set<string>();

export class AiError extends Error {
  /** Lỗi hết lượt của Google (429): "day" = hết lượt trong ngày, "minute" = hết lượt trong phút. */
  quota?: "day" | "minute";
}

export type AiPart = { kind: "file"; mime: string; base64: string } | { kind: "text"; text: string };

type GeminiResponse = {
  candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] }; finishReason?: string }[];
  promptFeedback?: { blockReason?: string };
  error?: {
    code?: number; message?: string; status?: string;
    details?: { "@type"?: string; retryDelay?: string; violations?: { quotaMetric?: string; quotaId?: string; quotaDimensions?: Record<string, string> }[] }[];
  };
};

/** Đọc chi tiết lỗi 429 của Google: hết lượt theo ngày hay theo phút, gói miễn phí hay trả phí, model nào. */
export function quotaInfo(j: GeminiResponse) {
  const v = (j.error?.details ?? []).flatMap((d) => d.violations ?? []);
  const ids = v.map((x) => `${x.quotaId ?? ""} ${x.quotaMetric ?? ""}`).join(" ");
  return {
    known: v.length > 0,
    perDay: /PerDay/i.test(ids),
    freeTier: /free_?tier/i.test(ids),
    model: v.map((x) => x.quotaDimensions?.model).find(Boolean) ?? null,
    quotaIds: [...new Set(v.map((x) => x.quotaId).filter(Boolean))],
    retryDelay: (j.error?.details ?? []).map((d) => d.retryDelay).find(Boolean) ?? null,
  };
}

function jsonSchema(schema: z.ZodType) {
  const s = z.toJSONSchema(schema, { io: "input", unrepresentable: "any" }) as Record<string, unknown>;
  delete s.$schema;
  return s;
}

async function call(m: string, body: unknown, timeoutMs = 240_000): Promise<{ status: number; j: GeminiResponse }> {
  let res: Response;
  try {
    res = await fetch(`${API}/${encodeURIComponent(m)}:generateContent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": process.env.GEMINI_API_KEY ?? "" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch {
    throw new AiError("Không kết nối được Gemini (quá thời gian hoặc mất mạng). Thử lại sau ít phút.");
  }
  return { status: res.status, j: (await res.json().catch(() => ({}))) as GeminiResponse };
}

// Lỗi tạm thời của Google: quá tải (503), hết lượt trong phút (429), lỗi máy chủ (500 / 502 / 504).
const TRANSIENT = new Set([429, 500, 502, 503, 504]);
const retryMs = () => Number(process.env.GEMINI_RETRY_MS ?? 2000);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function explain(status: number, j: GeminiResponse): never {
  const msg = j.error?.message ?? "";
  if (status === 429) {
    const q = quotaInfo(j);
    // Ghi log để biết khoá đang ở gói nào và hết lượt loại gì (không ghi khoá)
    console.warn("gemini 429", JSON.stringify({ model: q.model, freeTier: q.freeTier, perDay: q.perDay, quotaIds: q.quotaIds, retryDelay: q.retryDelay }));
    const tier = q.freeTier ? " của gói miễn phí" : "";
    const e = !q.known
      ? new AiError("Đã hết lượt dùng AI miễn phí trong lúc này (giới hạn của Google). Đợi vài phút rồi thử lại.")
      : q.perDay
        ? new AiError(`Đã hết lượt AI trong ngày${tier} (giới hạn của Google). Lượt mới có lại khoảng 15 giờ chiều (giờ Việt Nam); sổ lớp tự đọc lại sau.`)
        : new AiError(`Đã hết lượt AI trong phút này${tier} (giới hạn của Google). Đợi khoảng 1 phút rồi thử lại.`);
    e.quota = q.known && q.perDay ? "day" : "minute";
    throw e;
  }
  if (status === 400 && /api key/i.test(msg)) throw new AiError("Khoá Gemini không hợp lệ. Kiểm tra lại biến GEMINI_API_KEY trên Vercel.");
  if (status === 403) throw new AiError("Khoá Gemini chưa được phép dùng Gemini API. Tạo lại khoá ở aistudio.google.com/apikey.");
  console.error("gemini", status, msg);
  if (TRANSIENT.has(status)) throw new AiError("Gemini đang quá tải. Thử lại sau ít phút.");
  throw new AiError("Gemini báo lỗi. Thử lại sau ít phút.");
}

export type AiOptions = {
  /** Thời gian chờ mỗi lần gọi (mặc định 240 giây). */
  timeoutMs?: number;
  /** Số lần thử lại cùng model khi Google quá tải (mặc định 1), rồi mới chuyển sang model dự phòng. */
  retries?: number;
  /** Bớt "suy nghĩ" của model để trả lời nhanh hơn (việc đơn giản như đọc email). */
  fast?: boolean;
};

/** Gửi lời dặn + các phần (file / ảnh / chữ), nhận JSON đúng `schema` (đã kiểm bằng zod). */
export async function aiJson<T>(schema: z.ZodType<T>, prompt: string, parts: AiPart[], opts: AiOptions = {}): Promise<T> {
  const contents = [{
    role: "user",
    parts: [
      ...parts.map((p) => (p.kind === "file" ? { inlineData: { mimeType: p.mime, data: p.base64 } } : { text: p.text })),
      { text: prompt },
    ],
  }];
  // Việc đơn giản (đọc email): tắt "suy nghĩ" để tiết kiệm token
  let m = model();
  let thinking: { thinkingConfig?: { thinkingBudget: number } } = opts.fast && !noThinking.has(m) ? { thinkingConfig: { thinkingBudget: 0 } } : {};
  let withSchema: Record<string, unknown> = {
    contents,
    generationConfig: { temperature: 0, responseMimeType: "application/json", responseJsonSchema: jsonSchema(schema), ...thinking },
  };
  const send = (m: string, body: unknown) => call(m, body, opts.timeoutMs);
  // Quá tải / hết lượt trong phút: đợi rồi thử lại cùng model (giãn cách tăng dần)
  const sendRetry = async (m: string, body: unknown) => {
    let r = await send(m, body);
    // Hết lượt trong NGÀY thì thử lại cùng model vô ích (chỉ tốn lượt): bỏ qua, chuyển sang model dự phòng
    for (let i = 0; i < (opts.retries ?? 1) && TRANSIENT.has(r.status) && !(r.status === 429 && quotaInfo(r.j).perDay); i++) {
      await sleep(retryMs() * (i + 1));
      r = await send(m, body);
    }
    return r;
  };
  let { status, j } = await sendRetry(m, withSchema);
  const bad = () => status === 400 && !/api key/i.test(j.error?.message ?? "");
  if (bad() && thinking.thinkingConfig) {
    // Model không nhận thinkingConfig (Google có khi chỉ báo "invalid argument", không nói rõ): gửi lại không có
    console.warn("gemini 400 với thinkingConfig, gửi lại không có", JSON.stringify({ model: m, message: j.error?.message }));
    noThinking.add(m);
    thinking = {};
    withSchema = { contents, generationConfig: { temperature: 0, responseMimeType: "application/json", responseJsonSchema: jsonSchema(schema) } };
    ({ status, j } = await sendRetry(m, withSchema));
  }
  if (status === 404) ({ status, j } = await sendRetry((m = FALLBACK_MODEL), withSchema)); // tên model cũ / bị đổi
  else if (TRANSIENT.has(status) && m !== FALLBACK_MODEL) {
    // Model chính vẫn quá tải: thử model dự phòng (thường ít người dùng hơn); model dự phòng cũng lỗi thì báo lỗi của model chính
    const fb = await send(FALLBACK_MODEL, withSchema);
    if (fb.status === 200) {
      ({ status, j } = fb);
      m = FALLBACK_MODEL;
    }
  }
  if (status === 400 && /responseJsonSchema|response_json_schema|schema/i.test(j.error?.message ?? "")) {
    // Model không nhận lược đồ JSON: dặn bằng lời, vẫn kiểm kết quả bằng zod
    ({ status, j } = await sendRetry(m, {
      contents: [{ role: "user", parts: [...contents[0].parts, { text: `Trả về đúng một đối tượng JSON theo JSON Schema sau:\n${JSON.stringify(jsonSchema(schema))}` }] }],
      generationConfig: { temperature: 0, responseMimeType: "application/json", ...thinking },
    }));
  }
  if (bad() && m !== FALLBACK_MODEL) {
    // Model chính vẫn từ chối yêu cầu (400): thử model dự phòng trước khi báo lỗi
    console.warn("gemini 400, thử model dự phòng", JSON.stringify({ model: m, message: j.error?.message }));
    const fb = await send(FALLBACK_MODEL, withSchema);
    if (fb.status === 200) ({ status, j } = fb);
  }
  if (status !== 200) explain(status, j);
  if (j.promptFeedback?.blockReason) throw new AiError("Gemini từ chối đọc nội dung này. Hãy nhập tay.");
  const c = j.candidates?.[0];
  if (c?.finishReason === "MAX_TOKENS") throw new AiError("Nội dung quá dài, AI chưa đọc hết. Hãy tách nhỏ rồi thử lại.");
  if (c?.finishReason && !["STOP", "FINISH_REASON_UNSPECIFIED"].includes(c.finishReason)) throw new AiError("Gemini không trả lời được nội dung này. Hãy nhập tay.");
  const text = (c?.content?.parts ?? []).filter((p) => !p.thought).map((p) => p.text ?? "").join("").trim();
  try {
    return schema.parse(JSON.parse(text.replace(/^```(?:json)?\s*|\s*```$/g, "")));
  } catch {
    throw new AiError("AI trả kết quả không đúng dạng. Thử lại, hoặc nhập tay.");
  }
}

// ===================== Đọc CTĐT =====================
const n = z.number().nullish().transform((v) => v ?? null);
const s = z.string().nullish().transform((v) => (v?.trim() ? v.trim() : null));
const ProgramResult = z.object({
  courses: z.array(z.object({
    course_code: s.describe("Mã học phần, vd MAR421; null nếu không ghi"),
    course_name: z.string().describe("Tên học phần, giữ nguyên tiếng Việt có dấu"),
    credits: n.describe("Số tín chỉ"),
    semester_no: z.number().int().nullish().transform((v) => v ?? null).describe("Học kỳ dự kiến (1, 2, 3…)"),
    kind: z.enum(["required", "elective"]).nullish().transform((v) => v ?? null).describe("required = bắt buộc, elective = tự chọn"),
    theory_hours: n.describe("Số tiết lý thuyết"),
    practice_hours: n.describe("Số tiết thực hành"),
    block: s.describe("Khối kiến thức chứa môn"),
    note: s.describe("Ghi chú ngắn nếu có"),
  })),
});
export type ProgramRowAi = z.infer<typeof ProgramResult>["courses"][number];

export async function extractProgram(file: AiPart): Promise<ProgramRowAi[]> {
  const r = await aiJson(ProgramResult, `Đây là văn bản Chương trình đào tạo (CTĐT) của một trường đại học Việt Nam.
Liệt kê MỌI học phần trong khung chương trình / kế hoạch đào tạo, mỗi học phần một lần, theo thứ tự trong văn bản.
- Lấy mã học phần, tên, số tín chỉ, học kỳ, bắt buộc / tự chọn, số tiết lý thuyết / thực hành, khối kiến thức nếu có.
- Một môn có ở nhiều bảng: gộp thành một dòng, lấy học kỳ từ kế hoạch theo học kỳ.
- Không bịa: thông tin không có thì để null. Bỏ dòng tổng cộng và tiêu đề nhóm.`, [file]);
  return r.courses
    .filter((c) => c.course_name.trim())
    .map((c) => ({ ...c, course_code: c.course_code?.replace(/\s+/g, "").toUpperCase() || null, course_name: c.course_name.trim() }));
}

// ===================== Báo nghỉ / dạy bù / đổi phòng =====================
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullish().catch(null).transform((v) => v ?? null);
const time = z.string().regex(/^\d{1,2}:\d{2}$/).nullish().catch(null).transform((v) => (v ? v.padStart(5, "0") : null));
const period = z.number().int().min(1).max(20).nullish().catch(null).transform((v) => v ?? null);
export const ScheduleResult = z.object({
  changes: z.array(z.object({
    section_code: z.string().describe("Mã lớp học phần, lấy đúng như trong danh sách lớp được cung cấp"),
    action: z.enum(["doi_ngay", "nghi", "bu", "doi_phong", "doi_gio"])
      .describe("doi_ngay: nghỉ 1 buổi và đã có ngày bù; nghi: nghỉ, chưa có ngày bù; bu: dạy bù cho buổi đã nghỉ trước đó; doi_phong: chỉ đổi phòng; doi_gio: đổi giờ / tiết trong cùng ngày"),
    date: date.describe("Ngày của buổi bị ảnh hưởng (ngày nghỉ, ngày đổi phòng / đổi giờ), YYYY-MM-DD"),
    new_date: date.describe("Ngày dạy bù, YYYY-MM-DD (với doi_ngay, bu)"),
    session_no: period.describe("Số thứ tự buổi nếu thông báo có ghi"),
    start_time: time.describe("Giờ bắt đầu mới HH:MM nếu có"),
    end_time: time.describe("Giờ kết thúc mới HH:MM nếu có"),
    period_from: period.describe("Tiết bắt đầu mới nếu có"),
    period_to: period.describe("Tiết kết thúc mới nếu có"),
    room: s.describe("Phòng mới nếu có"),
    note: s.describe("Ghi chú ngắn: lý do, trích dẫn thông báo"),
  })),
});
export type ScheduleChange = z.infer<typeof ScheduleResult>["changes"][number];

export async function extractSchedule(input: AiPart[], context: string, today: string): Promise<ScheduleChange[]> {
  const r = await aiJson(ScheduleResult, `Bạn giúp giảng viên đại học cập nhật lịch dạy. Hôm nay là ${today} (giờ Việt Nam).
Đọc thông báo ở trên (tin nhắn, email hoặc ảnh chụp) và liệt kê mọi thay đổi lịch dạy: nghỉ, dạy bù, đổi phòng, đổi giờ.
Chỉ dùng mã lớp có trong danh sách lớp dưới đây; thông báo ghi tên môn thì đối chiếu tên môn để chọn mã lớp.
Ngày tương đối ("thứ 5 tuần sau") tính từ hôm nay. Năm không ghi thì lấy ngày gần nhất sắp tới.
"Nghỉ ngày A, bù ngày B" là MỘT thay đổi doi_ngay (date = A, new_date = B).
Không đoán: không chắc thì để null. Không có thay đổi nào thì trả danh sách rỗng.

Danh sách lớp của giảng viên (mã lớp · môn · lịch cố định · các buổi):
${context}`, input);
  return r.changes;
}

// ===================== Việc được giao (ảnh chụp tin nhắn / email) =====================
export const TaskResult = z.object({
  title: z.string().describe("Tên công việc ngắn gọn, bắt đầu bằng động từ, vd 'Nộp đề thi cuối kỳ MAR421'"),
  giver: s.describe("Người / đơn vị giao việc nếu thấy (vd 'Phòng Đào tạo', 'Thầy Hải')"),
  due_date: date.describe("Hạn chót YYYY-MM-DD nếu có"),
  due_time: time.describe("Giờ hạn chót HH:MM nếu có"),
  priority: z.enum(["normal", "high", "urgent"]).nullish().catch(null).transform((v) => v ?? "normal").describe("urgent nếu ghi gấp / hỏa tốc"),
  description: s.describe("Tóm tắt yêu cầu, giữ các chi tiết quan trọng (số lượng, mẫu biểu, nơi nộp)"),
  checklist: z.array(z.string()).nullish().catch(null).transform((v) => (v ?? []).map((x) => x.trim()).filter(Boolean).slice(0, 20)).describe("Các bước / hồ sơ cần nộp nếu thông báo liệt kê"),
});
export type TaskDraft = z.infer<typeof TaskResult>;

export async function extractTask(input: AiPart[], today: string): Promise<TaskDraft> {
  return aiJson(TaskResult, `Bạn giúp giảng viên đại học ghi lại việc được giao. Hôm nay là ${today} (giờ Việt Nam).
Đọc nội dung ở trên (ảnh chụp tin nhắn Zalo / email / thông báo) và ghi thành MỘT công việc: tên việc, người giao, hạn chót, mức ưu tiên, mô tả, các bước.
Ngày tương đối tính từ hôm nay; năm không ghi thì lấy ngày gần nhất sắp tới. Không bịa: không thấy thì để null.`, input);
}

// ===================== Phân công giảng dạy (file của khoa) =====================
const thu = z.number().int().min(2).max(8).nullish().catch(null).transform((v) => v ?? null);
export const AssignmentResult = z.object({
  rows: z.array(z.object({
    course_code: s.describe("Mã học phần, vd MAR101; null nếu không ghi"),
    course_name: z.string().describe("Tên học phần, giữ nguyên tiếng Việt có dấu"),
    credits: n.describe("Số tín chỉ"),
    section_code: z.string().describe("Mã lớp học phần / nhóm lớp, vd DH24MK01 hoặc MAR10101"),
    lecturer_name: s.describe("Họ tên giảng viên dạy lớp, giữ học vị nếu có (ThS., TS.)"),
    students: z.number().int().min(0).max(9999).nullish().catch(null).transform((v) => v ?? null).describe("Sĩ số dự kiến"),
    slots: z.array(z.object({
      thu: thu.describe("Thứ trong tuần: 2 = Thứ Hai … 7 = Thứ Bảy, 8 = Chủ nhật"),
      period_from: period.describe("Tiết bắt đầu"),
      period_to: period.describe("Tiết kết thúc"),
      start_time: time.describe("Giờ bắt đầu HH:MM nếu ghi giờ"),
      end_time: time.describe("Giờ kết thúc HH:MM nếu ghi giờ"),
      room: s.describe("Phòng học"),
    })).nullish().catch(null).transform((v) => v ?? []).describe("Các ca học cố định mỗi tuần"),
    start_date: date.describe("Ngày bắt đầu học YYYY-MM-DD nếu có"),
    end_date: date.describe("Ngày kết thúc học YYYY-MM-DD nếu có"),
    exam_date: date.describe("Ngày thi YYYY-MM-DD nếu có"),
    exam_form: z.enum(["tap_trung", "tieu_luan", "van_dap", "thuc_hanh", "khac"]).nullish().catch(null).transform((v) => v ?? null)
      .describe("Hình thức thi: tap_trung = thi viết / trắc nghiệm tập trung, tieu_luan = tiểu luận / báo cáo / đồ án, van_dap, thuc_hanh, khac"),
    note: s.describe("Ghi chú ngắn nếu có (vd 'thỉnh giảng', 'lớp ghép')"),
  })),
});
export type AssignmentRowAi = Omit<z.infer<typeof AssignmentResult>["rows"][number], "slots"> & {
  slots: { weekday: number; period_from: number | null; period_to: number | null; start_time: string | null; end_time: string | null; room: string | null }[];
};

export async function extractAssignment(input: AiPart[], context: string, today: string): Promise<AssignmentRowAi[]> {
  const r = await aiJson(AssignmentResult, `Bạn giúp bộ môn của một trường đại học Việt Nam nhập bảng phân công giảng dạy. Hôm nay là ${today}.
Đọc văn bản / ảnh / bảng tính ở trên và liệt kê MỌI lớp học phần, mỗi lớp một dòng: mã môn, tên môn, tín chỉ, mã lớp, giảng viên, sĩ số, lịch học (thứ, tiết / giờ, phòng), ngày bắt đầu – kết thúc, ngày thi, hình thức thi.
- Một lớp học nhiều buổi trong tuần: ghi nhiều ca trong slots.
- Bảng chỉ ghi "Thứ 2, tiết 1-4" thì start_time / end_time để null.
- Ngày không ghi năm: lấy theo năm học của học kỳ. Không bịa: thông tin không có thì để null.
- Bỏ dòng tiêu đề, dòng tổng cộng, chữ ký.
${context}`, input);
  return r.rows
    .filter((x) => x.section_code.trim() && (x.course_name.trim() || x.course_code))
    .map((x) => ({
      ...x,
      course_code: x.course_code?.replace(/\s+/g, "").toUpperCase() || null,
      course_name: x.course_name.trim(),
      section_code: x.section_code.replace(/\s+/g, "").toUpperCase(),
      slots: x.slots.filter((t) => t.thu != null).slice(0, 7).map((t) => ({
        weekday: t.thu === 8 ? 0 : (t.thu as number) - 1, period_from: t.period_from, period_to: t.period_to ?? t.period_from,
        start_time: t.start_time, end_time: t.end_time, room: t.room,
      })),
    }));
}

// ===================== Đề cương học phần =====================
export const SyllabusResult = z.object({
  course_name: s.describe("Tên học phần trong đề cương"),
  sessions: z.array(z.object({
    no: z.number().int().min(1).max(30).describe("Số thứ tự buổi học của lớp (1..số buổi)"),
    topic: z.string().describe("Nội dung buổi học, ngắn gọn (≤ 150 ký tự): chương / bài, hoạt động chính"),
  })),
  assignments: z.array(z.object({
    title: z.string().describe("Tên bài tập / bài kiểm tra / tiểu luận"),
    description: s.describe("Yêu cầu chính, tiêu chí, hình thức nộp"),
    kind: z.enum(["individual", "group_mid", "group_final"]).nullish().catch(null).transform((v) => v ?? "individual")
      .describe("individual = cá nhân; group_mid = bài nhóm giữa kỳ / quá trình; group_final = tiểu luận / đồ án nhóm cuối kỳ"),
    mode: z.enum(["file", "offline"]).nullish().catch(null).transform((v) => v ?? "file").describe("file = nộp file qua app; offline = làm / thuyết trình trên lớp"),
    due_session_no: z.number().int().min(1).max(30).nullish().catch(null).transform((v) => v ?? null).describe("Nộp / làm ở buổi số mấy"),
    due_date: date.describe("Hạn nộp YYYY-MM-DD nếu đề cương ghi ngày cụ thể"),
    is_graded: z.boolean().nullish().catch(null).transform((v) => v ?? true).describe("Có tính điểm không"),
  })),
});
export type SyllabusDraft = z.infer<typeof SyllabusResult>;

export async function extractSyllabus(input: AiPart[], context: string): Promise<SyllabusDraft> {
  const r = await aiJson(SyllabusResult, `Đây là đề cương chi tiết học phần của một trường đại học Việt Nam. Giảng viên muốn điền nội dung từng buổi vào lịch dạy của lớp dưới đây và tạo sẵn các bài tập.
1) Lập nội dung cho từng buổi 1..N của lớp (N = số buổi của lớp). Đề cương chia theo tuần / chương / số tiết: quy đổi sang buổi của lớp theo thứ tự, gộp hoặc chia đều cho vừa N buổi. Buổi kiểm tra / thuyết trình / ôn tập ghi rõ.
2) Liệt kê bài tập, bài kiểm tra, tiểu luận, thuyết trình (KHÔNG gồm thi cuối kỳ tập trung): buổi nộp / làm, hình thức.
Không bịa nội dung không có trong đề cương.

Lớp:
${context}`, input);
  return {
    course_name: r.course_name,
    sessions: r.sessions.map((x) => ({ no: x.no, topic: x.topic.trim().slice(0, 300) })).filter((x) => x.topic),
    assignments: r.assignments.filter((a) => a.title.trim()).slice(0, 20).map((a) => ({ ...a, title: a.title.trim().slice(0, 200) })),
  };
}

// ===================== Soạn thông báo cho lớp =====================
const NoticeResult = z.object({ message: z.string().describe("Nội dung thông báo hoàn chỉnh, chữ thường, không dùng markdown") });

export async function writeNotice(input: AiPart[], context: string, today: string, xungHo?: "thay" | "co" | null): Promise<string> {
  // Xưng hô theo giảng viên đang soạn (31/12/2026, Cài đặt → Xưng hô); chưa chọn thì để "Thầy/Cô" cho giảng viên tự sửa
  const self = xungHo === "thay" ? `xưng "Thầy"` : xungHo === "co" ? `xưng "Cô"` : `xưng "Thầy/Cô" (để nguyên cụm này)`;
  const r = await aiJson(NoticeResult, `Bạn soạn thông báo của giảng viên đại học gửi nhóm Zalo / Messenger của lớp học phần. Hôm nay là ${today}.
Yêu cầu của giảng viên ở trên (có thể rất ngắn, vd "dời buổi 15 sang thứ 6"). Viết MỘT thông báo hoàn chỉnh bằng tiếng Việt:
- Mở đầu "Thông báo lớp <mã lớp> – <tên môn>", ${self}, gọi sinh viên là "các em".
- Ghi rõ thứ, ngày/tháng/năm, giờ hoặc tiết, phòng, theo đúng lịch của lớp dưới đây; ngày tương đối tính từ hôm nay.
- Nếu là đổi / nghỉ / bù: nói rõ buổi cũ và buổi mới. Nêu việc sinh viên cần chuẩn bị nếu có.
- Ngắn gọn (dưới 120 chữ), lịch sự, không dùng markdown (*, #), có thể dùng 1–2 biểu tượng cảm xúc. Không ký tên.
- Không bịa thông tin; thiếu gì quan trọng thì để trong ngoặc vuông [cần bổ sung …].

Lớp:
${context}`, input);
  return r.message.trim();
}

// ===================== Danh sách sinh viên từ ảnh chụp / PDF (thầy duyệt 11/12: được gửi tên + MSSV) =====================
export const RosterResult = z.object({
  students: z.array(z.object({
    student_code: z.string().describe("MSSV / mã sinh viên, chép đúng từng ký tự"),
    full_name: z.string().describe("Họ và tên đầy đủ, giữ nguyên tiếng Việt có dấu"),
    phone: s.describe("Số điện thoại nếu bảng có cột này"),
  })).max(400),
});
export type RosterRowAi = z.infer<typeof RosterResult>["students"][number];

export async function extractRosterAi(input: AiPart[]): Promise<RosterRowAi[]> {
  const r = await aiJson(RosterResult, `Bạn giúp giảng viên đại học nhập danh sách lớp. Đọc ảnh chụp / file danh sách sinh viên ở trên
và chép lại MỌI sinh viên theo đúng thứ tự: MSSV, họ và tên, số điện thoại (nếu có cột này).
Chép chính xác từng ký tự, không đoán, không tự thêm người. Bỏ dòng tiêu đề, dòng tổng cộng, chữ ký.
Họ lót và tên ở 2 cột thì ghép lại thành họ và tên đầy đủ. KHÔNG lấy email, ngày sinh hay thông tin khác.`, input);
  return r.students.map((x) => ({ student_code: x.student_code.trim(), full_name: x.full_name.replace(/\s+/g, " ").trim(), phone: x.phone?.trim() || null }))
    .filter((x) => x.student_code && x.full_name);
}

// ===================== Email → việc + hạn chót + lịch (0019) =====================
// Nội dung email do chính giảng viên chọn chuyển sang (script Gmail / dán tay). Khoá Gemini miễn phí:
// Google có thể dùng dữ liệu để cải tiến → giao diện nhắc chỉ chuyển email công việc.
export const MailResult = z.object({
  relevant: z.boolean().describe("true nếu email có việc người nhận phải làm, hạn chót, hoặc lịch họp / sự kiện cần dự"),
  summary: s.describe("Tóm tắt 1 câu (dưới 40 chữ) nội dung chính của email"),
  items: z.array(z.object({
    kind: z.enum(["task", "event"]).describe("task = việc phải làm / nộp (có thể có hạn); event = cuộc họp, hội thảo, lễ, tập huấn, coi thi… diễn ra vào giờ cụ thể"),
    title: z.string().describe("Ngắn gọn; việc bắt đầu bằng động từ (vd 'Nộp đề thi cuối kỳ MAR421'), sự kiện ghi tên sự kiện"),
    date: date.describe("Việc: ngày hạn chót; sự kiện: ngày diễn ra. YYYY-MM-DD"),
    time: time.describe("Việc: giờ hạn chót; sự kiện: giờ bắt đầu. HH:MM 24 giờ"),
    end_time: time.describe("Sự kiện: giờ kết thúc nếu có"),
    location: s.describe("Địa điểm / phòng / link họp trực tuyến nếu có"),
    notes: s.describe("Chi tiết quan trọng: nộp cho ai, ở đâu, mẫu biểu, số lượng, người gửi"),
    priority: z.enum(["normal", "high", "urgent"]).nullish().catch(null).transform((v) => v ?? "normal").describe("urgent nếu ghi gấp / hỏa tốc; high nếu hạn trong 3 ngày"),
  })).max(10).nullish().catch(null).transform((v) => v ?? []),
});
export type MailDraft = z.infer<typeof MailResult>;

export async function extractMail(input: AiPart[], today: string, sentAt?: string | null, opts: AiOptions = { fast: true }): Promise<MailDraft> {
  return aiJson(MailResult, `Bạn là trợ lý của một giảng viên đại học ở Việt Nam. Hôm nay là ${today} (giờ Việt Nam).${sentAt ? ` Email được gửi lúc ${sentAt}.` : ""}
Đọc email ở trên và liệt kê những việc GIẢNG VIÊN NÀY phải làm (nộp, gửi, cập nhật, đăng ký, chuẩn bị, phản hồi…) kèm hạn chót,
và các lịch họp / sự kiện / tập huấn / coi thi mà giảng viên được mời hoặc phải dự (ngày, giờ, địa điểm).
- Ngày tương đối ("thứ 6 tuần này", "trước 17h ngày mai") tính từ ngày gửi email; năm không ghi thì lấy ngày gần nhất sắp tới.
- Email quảng cáo, bản tin, mã OTP, thông báo hệ thống, thư chỉ để biết, hoặc việc của người khác → relevant = false, items rỗng.
- Gộp các ý trùng nhau; tối đa 10 mục. Không bịa: không thấy ngày / giờ / địa điểm thì để null.
- Viết tiếng Việt có dấu.`, input, opts);
}

// ===================== Minh chứng (ảnh chụp / PDF quyết định, bìa kỷ yếu, giấy chứng nhận…) =====================
// Không giữ số dài (CCCD, số tài khoản, số điện thoại): dãy từ 9 chữ số trở lên (kể cả có dấu cách / chấm / gạch) bị thay bằng "[số đã ẩn]", trừ ISBN / ISSN.
const LONG_NUMBER = /\d(?:[ .\-]?\d){8,}/g;
// Giữ ISBN / ISSN (cần cho kê khai xuất bản).
export const redactNumbers = (v: string) =>
  v.replace(LONG_NUMBER, (m, at: number) => (/IS[BS]N(-1[03])?\s*[:：]?\s*$/i.test(v.slice(Math.max(0, at - 12), at)) ? m : "[số đã ẩn]"));
const clean = z.string().nullish().transform((v) => (v?.trim() ? redactNumbers(v.trim()) : null));
export const EVIDENCE_CATEGORIES = ["anh", "quyet_dinh", "giay_moi", "xuat_ban", "toan_van", "chung_nhan", "bien_ban", "khac"] as const;
export const EvidenceResult = z.object({
  title: z.string().nullish().transform((v) => redactNumbers(v?.trim() || "Minh chứng").slice(0, 200))
    .describe("Tên minh chứng ngắn, đủ để tìm lại, vd 'Quyết định 721/QĐ-ĐHHV phân công coi thi HK1', 'Bìa kỷ yếu Hội thảo Marketing số 2026'"),
  category: z.enum(EVIDENCE_CATEGORIES).nullish().catch(null).transform((v) => v ?? "khac")
    .describe("anh = ảnh hoạt động; quyet_dinh = quyết định, phân công; giay_moi = giấy mời, thông báo, kế hoạch; xuat_ban = bìa, trang thông tin xuất bản, mục lục; toan_van = toàn văn bài, báo cáo; chung_nhan = giấy chứng nhận, xác nhận; bien_ban = biên bản, danh sách ký tên; khac = khác"),
  happened_on: date.describe("Ngày diễn ra hoạt động / ngày ký YYYY-MM-DD nếu thấy"),
  note: clean.describe("Thông tin để kê khai sau này nếu thấy: số và ngày quyết định, tên hội thảo / tạp chí / kỷ yếu, nhà xuất bản, ISBN / ISSN, số trang, đơn vị tổ chức. Một hai dòng, không bịa"),
  people: z.array(z.string()).nullish().catch(null)
    .transform((v) => [...new Set((v ?? []).map((x) => redactNumbers(x.trim())).filter((x) => x && x.length <= 80))].slice(0, 30))
    .describe("Họ tên các tác giả / người tham gia / người được phân công ghi trên giấy, đúng như in (có thể kèm học hàm học vị)"),
});
export type EvidenceDraft = z.infer<typeof EvidenceResult>;

export async function extractEvidence(input: AiPart[], today: string): Promise<EvidenceDraft> {
  return aiJson(EvidenceResult, `Bạn giúp giảng viên đại học lưu minh chứng để kê khai cuối năm. Hôm nay là ${today} (giờ Việt Nam).
Đọc ảnh / file ở trên (quyết định, giấy mời, bìa kỷ yếu, trang thông tin xuất bản, mục lục, giấy chứng nhận, ảnh hoạt động…) và ghi:
tên minh chứng, loại, ngày diễn ra, thông tin để kê khai (số quyết định, tên hội thảo / tạp chí, nhà xuất bản, ISBN / ISSN, trang), họ tên những người có tên trên giấy.
Không chép số CCCD / CMND, số tài khoản ngân hàng, số điện thoại, mã số sinh viên. Không bịa: không thấy thì để null.`, input, { fast: true });
}
