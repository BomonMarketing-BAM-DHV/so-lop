// Cổng sinh viên: thông báo của sinh viên (0040) + cài Cổng lên màn hình chính như một app.
// Thông báo: tin mới ở Bảng tin (post), bài tập vừa công bố (assignment), bài tập còn dưới 24 giờ tới hạn (due).
// Link trong thông báo: /sv?lop=<class_id>&muc=tin|bt (mở đúng lớp, đúng mục).
import { sb } from "./supabase/client";

export type SvKind = "post" | "assignment" | "due";
export const SV_KINDS: SvKind[] = ["post", "assignment", "due"];
export type SvNotif = { id: string; kind: SvKind; title: string; body: string | null; link: string | null; created_at: string; read_at: string | null };

export async function fetchSvNotifications(limit = 40): Promise<SvNotif[]> {
  const { data, error } = await sb()
    .from("notifications")
    .select("id, kind, title, body, link, created_at, read_at")
    .in("kind", SV_KINDS)
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) throw error;
  return (data ?? []) as SvNotif[];
}

/** Tạo ngay nhắc "sắp hết hạn" của chính mình (chưa chạy file SQL 0040 thì bỏ qua). */
export async function refreshSvReminders(): Promise<void> {
  await sb().rpc("refresh_my_student_reminders").then(() => {}, () => {});
}

export async function markSvRead(ids: string[] | "all"): Promise<void> {
  let q = sb().from("notifications").update({ read_at: new Date().toISOString() }).is("read_at", null).in("kind", SV_KINDS);
  if (ids !== "all") q = q.in("id", ids);
  const { error } = await q;
  if (error) throw error;
}

export type SvTarget = { lop: string | null; muc: string | null };

/** Đọc lớp + mục cần mở từ link thông báo (/sv?lop=…&muc=…). */
export function parseSvLink(link: string | null | undefined, base = "https://x"): SvTarget {
  try {
    const u = new URL(link ?? "", base);
    if (u.pathname !== "/sv") return { lop: null, muc: null };
    const lop = u.searchParams.get("lop");
    const muc = u.searchParams.get("muc");
    return { lop: lop && /^[0-9a-f-]{36}$/i.test(lop) ? lop : null, muc: muc && /^[a-z]{1,8}$/.test(muc) ? muc : null };
  } catch {
    return { lop: null, muc: null };
  }
}

/** Sự kiện trong trang: chuông bảo Cổng mở lớp / mục (không tải lại trang). */
export const SV_OPEN_EVENT = "solop:sv-open";

// ===== Cài lên màn hình chính =====
export type InstallKind = "installed" | "android" | "android-inapp" | "ios-safari" | "ios-other" | "other";

type BeforeInstallPrompt = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };
let deferred: BeforeInstallPrompt | null = null;
const listeners = new Set<() => void>();
if (typeof window !== "undefined") {
  // Chrome / Edge trên Android (và máy tính): giữ lời mời cài để nút "Cài app" gọi lại
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferred = e as BeforeInstallPrompt;
    listeners.forEach((f) => f());
  });
  window.addEventListener("appinstalled", () => {
    deferred = null;
    listeners.forEach((f) => f());
  });
}
export function onInstallChange(f: () => void) {
  listeners.add(f);
  return () => void listeners.delete(f);
}
export const canPromptInstall = () => deferred !== null;
export async function promptInstall(): Promise<boolean> {
  if (!deferred) return false;
  const d = deferred;
  deferred = null;
  await d.prompt();
  const r = await d.userChoice.catch(() => ({ outcome: "dismissed" as const }));
  listeners.forEach((f) => f());
  return r.outcome === "accepted";
}

export function installKind(ua: string, standalone: boolean, touchMac = false): InstallKind {
  if (standalone) return "installed";
  const ios = /iPad|iPhone|iPod/.test(ua) || touchMac;
  // Trình duyệt bên trong Zalo / Facebook / Messenger… không cài được app, không nhận thông báo
  const inApp = /Zalo|FBAN|FBAV|FB_IAB|Messenger|Instagram|Line\/|; wv\)/i.test(ua);
  if (ios) return inApp || /CriOS|FxiOS|EdgiOS|OPiOS/i.test(ua) ? "ios-other" : "ios-safari";
  if (/Android/i.test(ua)) return inApp ? "android-inapp" : "android";
  return "other";
}

export function currentInstallKind(): InstallKind {
  if (typeof window === "undefined") return "other";
  const standalone = window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
  return installKind(navigator.userAgent, standalone, navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}
