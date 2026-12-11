// Phía MÁY CHỦ: đọc file CTĐT (PDF / Word) bằng Claude API → danh sách môn (ProgramRow).
// Khoá ANTHROPIC_API_KEY chỉ nằm ở biến môi trường Vercel (không có tiền tố NEXT_PUBLIC_), không vào repo.
// Không có khoá thì tính năng tự ẩn (GET /api/ai/config → { enabled: false }).
import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import type { ProgramRow } from "@/lib/import/program";

export const aiConfigured = () => !!process.env.ANTHROPIC_API_KEY;
export const AI_MAX_BYTES = 4 * 1024 * 1024; // giới hạn thân yêu cầu của Vercel ~4,5 MB
const MODEL = process.env.ANTHROPIC_MODEL || "claude-opus-5-5";

const Course = z.object({
  course_code: z.string().nullable().describe("Mã học phần, vd MAR421; null nếu file không ghi"),
  course_name: z.string().describe("Tên học phần, giữ nguyên tiếng Việt có dấu"),
  credits: z.number().nullable().describe("Số tín chỉ"),
  semester_no: z.number().int().nullable().describe("Học kỳ dự kiến (1, 2, 3…) nếu file có"),
  kind: z.enum(["required", "elective"]).nullable().describe("required = bắt buộc, elective = tự chọn"),
  theory_hours: z.number().nullable().describe("Số tiết / giờ lý thuyết"),
  practice_hours: z.number().nullable().describe("Số tiết / giờ thực hành"),
  block: z.string().nullable().describe("Khối kiến thức chứa môn, vd 'Kiến thức giáo dục đại cương'"),
  note: z.string().nullable().describe("Ghi chú ngắn nếu có (môn tiên quyết, điều kiện…)"),
});
const Result = z.object({ courses: z.array(Course) });

const PROMPT = `Đây là văn bản Chương trình đào tạo (CTĐT) của một trường đại học Việt Nam.
Hãy liệt kê MỌI học phần trong khung chương trình / kế hoạch đào tạo, mỗi học phần một lần, theo đúng thứ tự trong văn bản.
- Lấy mã học phần, tên, số tín chỉ, học kỳ, bắt buộc / tự chọn, số tiết lý thuyết / thực hành, khối kiến thức nếu văn bản có.
- Một môn xuất hiện ở nhiều bảng (vd vừa trong khung chương trình vừa trong kế hoạch theo học kỳ): gộp thành một dòng, lấy học kỳ từ kế hoạch.
- Không bịa: thông tin nào văn bản không ghi thì để null. Không đưa dòng tổng cộng, tiêu đề nhóm hay môn điều kiện không tính tín chỉ trừ khi có mã học phần.`;

export class AiError extends Error {}

/** file: PDF (base64) hoặc văn bản (Word đã đổi sang chữ ở trình duyệt). */
export async function extractProgram(file: { kind: "pdf"; base64: string } | { kind: "text"; text: string }): Promise<ProgramRow[]> {
  const client = new Anthropic();
  const doc: Anthropic.ContentBlockParam =
    file.kind === "pdf"
      ? { type: "document", source: { type: "base64", media_type: "application/pdf", data: file.base64 } }
      : { type: "document", source: { type: "text", media_type: "text/plain", data: file.text } };
  // Danh sách môn có thể dài → dùng stream để không bị ngắt giữa chừng; lấy toàn bộ bằng finalMessage().
  const stream = client.messages.stream({
    model: MODEL,
    max_tokens: 32000,
    output_config: { effort: "low", format: zodOutputFormat(Result) },
    messages: [{ role: "user", content: [doc, { type: "text", text: PROMPT }] }],
  });
  const msg = await stream.finalMessage();
  if (msg.stop_reason === "refusal") throw new AiError("AI từ chối đọc file này. Hãy nhập bằng Excel.");
  if (msg.stop_reason === "max_tokens") throw new AiError("File quá dài, AI chưa đọc hết. Hãy tách file (chỉ trang khung chương trình) rồi thử lại.");
  const text = msg.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("");
  let parsed: z.infer<typeof Result>;
  try {
    parsed = Result.parse(JSON.parse(text));
  } catch {
    throw new AiError("AI trả kết quả không đúng dạng. Thử lại, hoặc nhập bằng Excel.");
  }
  return parsed.courses
    .filter((c) => c.course_name.trim())
    .map((c) => ({
      ...c,
      course_code: c.course_code?.replace(/\s+/g, "").toUpperCase() || null,
      course_name: c.course_name.trim(),
      block: c.block?.trim() || null,
      note: c.note?.trim() || null,
    }));
}
