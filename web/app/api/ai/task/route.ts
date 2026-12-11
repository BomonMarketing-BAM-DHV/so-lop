// POST /api/ai/task { text?, file? } → { task }: AI đọc ảnh chụp / tin nhắn giao việc thành 1 việc (chưa lưu).
import { extractTask } from "@/lib/ai";
import { aiFail, aiRequest, todayVNText } from "@/lib/ai-route";
import { json } from "@/lib/r2";

export const maxDuration = 120;

export async function POST(req: Request) {
  const r = await aiRequest(req);
  if (r instanceof Response) return r;
  try {
    return json({ task: await extractTask(r.parts, todayVNText()) });
  } catch (e) {
    return aiFail(e, "ai/task");
  }
}
