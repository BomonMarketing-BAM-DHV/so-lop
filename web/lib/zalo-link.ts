// Trình duyệt: liên kết Zalo Bot với tài khoản Sổ lớp (0054), quản trị kết nối webhook.
import { postAi } from "./ai-client";
import { sb } from "./supabase/client";

export type ZaloLink = {
  zalo_user_id: string | null;
  display_name: string | null;
  link_code: string | null;
  code_expires_at: string | null;
  linked_at: string | null;
  digest: boolean;
  last_message_at: string | null;
  messages: number;
};

/** null = chưa có dòng; "missing" = chưa chạy file SQL 0054. */
export async function fetchZaloLink(): Promise<ZaloLink | null | "missing"> {
  const { data, error } = await sb().from("zalo_links")
    .select("zalo_user_id, display_name, link_code, code_expires_at, linked_at, digest, last_message_at, messages").maybeSingle();
  if (error) {
    if (/zalo_links|schema cache|does not exist/i.test(error.message)) return "missing";
    throw error;
  }
  return (data as ZaloLink | null) ?? null;
}

export async function startZaloLink(): Promise<string> {
  const { data, error } = await sb().rpc("zalo_link_start");
  if (error) throw error;
  return data as string;
}

export async function unlinkZalo() {
  const { error } = await sb().rpc("zalo_unlink");
  if (error) throw error;
}

export async function setZaloDigest(on: boolean) {
  const { error } = await sb().rpc("zalo_set_digest", { p_on: on });
  if (error) throw error;
}

export type ZaloSetupStatus = {
  configured: boolean;
  webhook: string;
  bot?: string | null;
  current?: string | null;
  error?: string;
  status: { bot_name: string | null; webhook_url: string | null; connected_at: string | null; last_event_at: string | null; events: number; linked: number };
};

export async function fetchZaloSetup(): Promise<ZaloSetupStatus> {
  const token = (await sb().auth.getSession()).data.session?.access_token;
  if (!token) throw new Error("Phiên đăng nhập đã hết. Hãy đăng nhập lại.");
  const res = await fetch("/api/zalo/setup", { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" });
  const j = (await res.json().catch(() => ({}))) as ZaloSetupStatus & { error?: string };
  if (!res.ok) throw new Error(j.error || `Máy chủ báo lỗi ${res.status}.`);
  return j;
}

export const connectZaloWebhook = () => postAi<{ ok: boolean; bot: string | null; webhook: string }>("/api/zalo/setup", {});

export async function fetchZaloBot(): Promise<{ bot_name: string | null; connected: boolean } | null> {
  const { data, error } = await sb().rpc("zalo_bot_info");
  if (error) return null;
  return ((data as { bot_name: string | null; connected: boolean }[] | null) ?? [])[0] ?? null;
}
