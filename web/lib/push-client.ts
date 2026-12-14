// Trình duyệt: bật / tắt "nhắc việc khi đã tắt app" (Web Push, 0018).
// iPhone / iPad: chỉ chạy khi app đã "Thêm vào Màn hình chính" (iOS 16.4 trở lên) và mở từ biểu tượng đó.
import { sb } from "./supabase/client";

export type PushState = "unsupported" | "ios-install" | "no-server" | "denied" | "off" | "on";

const isIos = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const standalone = () => window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;

let keyPromise: Promise<string | null> | null = null;
/** Tên biến VAPID còn thiếu trên Vercel (trang Quản trị). [] = đủ; null = không hỏi được máy chủ. */
export async function pushMissingVars(): Promise<string[] | null> {
  try {
    const r = await fetch("/api/push/config", { cache: "no-store" });
    if (!r.ok) return null;
    const j = (await r.json()) as { publicKey: string | null; missing?: string[] };
    return j.missing ?? (j.publicKey ? [] : ["VAPID_PUBLIC_KEY", "VAPID_PRIVATE_KEY"]);
  } catch {
    return null;
  }
}

export function pushPublicKey() {
  keyPromise ??= fetch("/api/push/config").then((r) => (r.ok ? r.json() : { publicKey: null })).then((j) => j.publicKey ?? null, () => null);
  return keyPromise;
}

function b64ToBytes(s: string) {
  const b = atob((s + "=".repeat((4 - (s.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(b, (c) => c.charCodeAt(0));
}

async function registration() {
  return (await navigator.serviceWorker.getRegistration("/")) ?? (await navigator.serviceWorker.register("/sw.js"));
}

export async function pushState(): Promise<PushState> {
  if (typeof window === "undefined") return "unsupported";
  if (isIos() && !standalone()) return "ios-install";
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) return "unsupported";
  if (!(await pushPublicKey())) return "no-server";
  if (Notification.permission === "denied") return "denied";
  const reg = await navigator.serviceWorker.getRegistration("/");
  const sub = await reg?.pushManager.getSubscription();
  return sub ? "on" : "off";
}

export async function enablePush(): Promise<void> {
  const key = await pushPublicKey();
  if (!key) throw new Error("Máy chủ chưa cấu hình nhắc việc (thiếu khoá VAPID trên Vercel).");
  if ((await Notification.requestPermission()) !== "granted") throw new Error("Thiết bị chưa cho phép thông báo. Vào Cài đặt của máy → Thông báo để bật cho Sổ lớp.");
  const reg = await registration();
  await navigator.serviceWorker.ready;
  const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(key) }));
  const j = sub.toJSON() as { endpoint: string; keys: { p256dh: string; auth: string } };
  const { error } = await sb().rpc("push_subscribe", { p_endpoint: j.endpoint, p_p256dh: j.keys.p256dh, p_auth: j.keys.auth, p_ua: navigator.userAgent.slice(0, 200) });
  if (error) {
    await sub.unsubscribe().catch(() => {});
    throw error;
  }
}

export async function disablePush(): Promise<void> {
  const reg = await navigator.serviceWorker.getRegistration("/");
  const sub = await reg?.pushManager.getSubscription();
  if (!sub) return;
  await sb().rpc("push_unsubscribe", { p_endpoint: sub.endpoint });
  await sub.unsubscribe();
}

/** Tạo cặp khoá VAPID ngay trên trình duyệt (trang Quản trị): khoá không đi qua máy chủ nào. */
export async function generateVapidKeys(): Promise<{ publicKey: string; privateKey: string }> {
  const kp = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
  const raw = new Uint8Array(await crypto.subtle.exportKey("raw", kp.publicKey));
  const jwk = await crypto.subtle.exportKey("jwk", kp.privateKey);
  const b64url = (u: Uint8Array) => btoa(String.fromCharCode(...u)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  return { publicKey: b64url(raw), privateKey: jwk.d! };
}
