// POST /api/ai/evidence { text?, file? } → { evidence }: AI đọc ảnh chụp / PDF minh chứng thành gợi ý (chưa lưu).
// Người dùng xem lại và sửa trước khi lưu. Không trả về số dài (CCCD, số tài khoản).
import { extractEvidence } from "@/lib/ai";
import { aiFail, aiRequest, todayVNText } from "@/lib/ai-route";
import { json } from "@/lib/r2";

export const maxDuration = 120;

export async function POST(req: Request) {
  const r = await aiRequest(req);
  if (r instanceof Response) return r;
  try {
    return json({ evidence: await extractEvidence(r.parts, todayVNText()) });
  } catch (e) {
    return aiFail(e, "ai/evidence");
  }
}
