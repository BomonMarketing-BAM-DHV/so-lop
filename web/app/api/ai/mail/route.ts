// POST /api/ai/mail { text?, file?, ics? } → { summary, items }: đọc email dán tay / ảnh chụp email / file .ics
// thành việc + hạn + lịch để xem trước (chưa lưu). File .ics đọc thẳng, không gửi AI.
import { extractMail } from "@/lib/ai";
import { aiFail, aiRequest, todayVNText } from "@/lib/ai-route";
import { draftToItems, icsToItems } from "@/lib/mail";
import { json, userClient } from "@/lib/r2";

export const maxDuration = 120;

export async function POST(req: Request) {
  if (Number(req.headers.get("content-length") ?? 0) > 6_000_000) return json({ error: "File quá lớn." }, 413);
  const probe = req.clone();
  const peek = (await probe.json().catch(() => null)) as { ics?: unknown } | null;
  if (peek && typeof peek.ics === "string") {
    const sb = userClient(req);
    if (!sb) return json({ error: "Chưa đăng nhập." }, 401);
    const { data: u } = await sb.auth.getUser();
    if (!u.user) return json({ error: "Chưa đăng nhập." }, 401);
    const items = icsToItems([peek.ics.slice(0, 2_000_000)]);
    if (!items.length) return json({ error: "File lịch không có sự kiện nào từ hôm nay trở đi." }, 422);
    return json({ summary: "Lịch từ file .ics", items });
  }
  const r = await aiRequest(req);
  if (r instanceof Response) return r;
  try {
    const d = await extractMail(r.parts, todayVNText());
    return json({ summary: d.summary, items: draftToItems({ ...d, relevant: true }) });
  } catch (e) {
    return aiFail(e, "ai/mail");
  }
}
