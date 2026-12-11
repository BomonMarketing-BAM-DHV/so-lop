// POST /api/ai/roster { text?, file? } → { students }: AI đọc ảnh chụp / PDF danh sách lớp thành MSSV + họ tên (chưa lưu).
// Ngoại lệ thầy duyệt 11/12/2026: route này gửi tên + MSSV lên Gemini; màn hình ghi rõ điều đó trước khi gửi.
import { extractRosterAi } from "@/lib/ai";
import { aiFail, aiRequest } from "@/lib/ai-route";
import { json } from "@/lib/r2";

export const maxDuration = 300;

export async function POST(req: Request) {
  const r = await aiRequest(req);
  if (r instanceof Response) return r;
  try {
    return json({ students: await extractRosterAi(r.parts) });
  } catch (e) {
    return aiFail(e, "ai/roster");
  }
}
