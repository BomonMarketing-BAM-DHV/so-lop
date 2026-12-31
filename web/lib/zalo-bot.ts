// Phía MÁY CHỦ: gọi Zalo Bot Platform (0058). Khoá bot ZALO_BOT_TOKEN chỉ ở biến môi trường Vercel, không vào repo.
// API: https://bot-api.zaloplatforms.com/bot<TOKEN>/<hàm>, trả { ok, result, description, error_code }.
import "server-only";
import { createClient } from "@supabase/supabase-js";
import { extractMail, type AiPart } from "./ai";
import { todayVNText } from "./ai-route";
import { compactMailText, draftToItems, type ItemDraft } from "./mail";
import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from "./supabase/public-config";
import { splitText, zaloPrompt, type ZaloUpdate } from "./zalo-bot-text";

const API = "https://bot-api.zaloplatforms.com";
export const zaloConfigured = () => !!process.env.ZALO_BOT_TOKEN?.trim();

export class ZaloError extends Error {}

async function call<T>(method: string, body: Record<string, unknown> = {}): Promise<T> {
  const token = process.env.ZALO_BOT_TOKEN?.trim();
  if (!token) throw new ZaloError("Chưa có ZALO_BOT_TOKEN trên máy chủ.");
  const res = await fetch(`${API}/bot${token}/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(15_000),
  });
  const j = (await res.json().catch(() => null)) as { ok?: boolean; result?: T; description?: string } | null;
  if (!j?.ok) throw new ZaloError(j?.description || `Zalo trả lỗi ${res.status}`);
  return j.result as T;
}

export type ZaloMe = { id?: string; account_name?: string; account_type?: string; can_join_groups?: boolean };
export const getMe = () => call<ZaloMe>("getMe");
export const setWebhook = (url: string, secret: string) => call<unknown>("setWebhook", { url, secret_token: secret });
export const getWebhookInfo = () => call<{ url?: string; updated_at?: number | string }>("getWebhookInfo");

/** Gửi tin (tự cắt thành nhiều tin ≤ 1900 ký tự). Lỗi gửi thì ghi log, không làm hỏng luồng chính. */
export async function sendText(chatId: string, text: string) {
  for (const part of splitText(text)) {
    try {
      await call("sendMessage", { chat_id: chatId, text: part });
    } catch (e) {
      console.error("zalo sendMessage", e instanceof Error ? e.message : e);
      return false;
    }
  }
  return true;
}

export const typing = (chatId: string) => call("sendChatAction", { chat_id: chatId, action: "typing" }).catch(() => null);

/** Client Supabase không đăng nhập: mọi hàm zalo_* tự kiểm mã bí mật. */
export const anonClient = () => createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });

const IMAGE = /^image\/(png|jpeg|webp|heic|heif)$/;
/** Tải ảnh Zalo gửi kèm (≤ 4 MB) để Gemini đọc. Không được thì bỏ qua ảnh. */
export async function fetchPhoto(url: string): Promise<AiPart | null> {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(15_000) });
    if (!res.ok) return null;
    const mime = (res.headers.get("content-type") ?? "image/jpeg").split(";")[0].trim().toLowerCase();
    if (!IMAGE.test(mime)) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > 4 * 1024 * 1024) return null;
    return { kind: "file", mime, base64: buf.toString("base64") };
  } catch {
    return null;
  }
}

/** Gemini đọc 1 tin Zalo (chữ và / hoặc ảnh) → tóm tắt + các mục cho Việc của tôi (cùng luật với email). */
export async function readZalo(u: Pick<ZaloUpdate, "name" | "text" | "date">, photo: AiPart | null): Promise<{ summary: string | null; items: ItemDraft[] }> {
  const text = zaloPrompt({ ...u, text: compactMailText(u.text) }, !!photo);
  const sent = u.date ? new Date(new Date(u.date).getTime() + 7 * 3600e3).toISOString().slice(0, 16).replace("T", " ") : null;
  const d = await extractMail(photo ? [photo, { kind: "text", text }] : [{ kind: "text", text }], todayVNText(), sent, { fast: !photo, timeoutMs: 90_000 });
  return { summary: d.summary, items: draftToItems(d) };
}
