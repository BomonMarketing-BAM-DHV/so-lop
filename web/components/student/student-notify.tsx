"use client";
// Cổng sinh viên: chuông thông báo (tin mới, bài tập mới, sắp hết hạn; 0040) + bật nhận thông báo trên máy
// + thẻ "Cài Cổng sinh viên lên màn hình chính" (Android: nút Cài app; iPhone: hướng dẫn Safari → Thêm vào MH chính).
import { AnimatePresence, motion } from "framer-motion";
import { Bell, BellOff, CheckCheck, ClipboardList, Clock, Download, Megaphone, Smartphone, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { timeAgo } from "@/lib/notifications";
import { disablePush, enablePush, pushState, type PushState } from "@/lib/push-client";
import {
  canPromptInstall, currentInstallKind, fetchSvNotifications, markSvRead, onInstallChange, parseSvLink, promptInstall,
  refreshSvReminders, SV_OPEN_EVENT, type InstallKind, type SvKind, type SvNotif,
} from "@/lib/student-notify";
import { sb, viError } from "@/lib/supabase/client";
import { Button, Card, cx, ErrorText } from "../ui";

const ICON: Record<SvKind, { icon: typeof Bell; cls: string }> = {
  post: { icon: Megaphone, cls: "text-violet-300 bg-violet-400/10" },
  assignment: { icon: ClipboardList, cls: "text-cyan-300 bg-cyan-400/10" },
  due: { icon: Clock, cls: "text-amber-300 bg-amber-400/10" },
};

export function StudentBell() {
  const [items, setItems] = useState<SvNotif[] | null>(null);
  const [open, setOpen] = useState(false);
  const [err, setErr] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const lastRemind = useRef(0);

  const load = useCallback(async () => {
    if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
    try {
      const { data } = await sb().auth.getSession();
      if (!data.session) return;
      if (Date.now() - lastRemind.current > 5 * 60e3) {
        lastRemind.current = Date.now();
        await refreshSvReminders();
      }
      setItems(await fetchSvNotifications());
      setErr(false);
    } catch {
      setErr(true); // chưa chạy file SQL 0040 hoặc mất mạng: chuông im lặng
    }
  }, []);

  useEffect(() => {
    Promise.resolve().then(load);
    // Thông báo mới về ngay qua Realtime; dự phòng hỏi lại mỗi 2 phút và khi quay lại app.
    let channel: ReturnType<ReturnType<typeof sb>["channel"]> | null = null;
    let stopped = false;
    sb().auth.getSession().then(({ data }) => {
      const uid = data.session?.user.id;
      if (!uid || stopped) return;
      channel = sb()
        .channel(`sv-notif-${uid}`)
        .on("postgres_changes", { event: "INSERT", schema: "public", table: "notifications", filter: `user_id=eq.${uid}` }, () => load())
        .subscribe();
    });
    const t = setInterval(load, 120e3);
    const onFocus = () => document.visibilityState === "visible" && load();
    document.addEventListener("visibilitychange", onFocus);
    window.addEventListener("focus", onFocus);
    return () => {
      stopped = true;
      if (channel) sb().removeChannel(channel);
      clearInterval(t);
      document.removeEventListener("visibilitychange", onFocus);
      window.removeEventListener("focus", onFocus);
    };
  }, [load]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => box.current && !box.current.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  function openItem(n: SvNotif) {
    if (!n.read_at) {
      setItems((xs) => xs?.map((x) => (x.id === n.id ? { ...x, read_at: new Date().toISOString() } : x)) ?? null);
      markSvRead([n.id]).catch(() => {});
    }
    setOpen(false);
    const t = parseSvLink(n.link);
    if (t.lop) window.dispatchEvent(new CustomEvent(SV_OPEN_EVENT, { detail: t }));
  }
  function readAll() {
    const now = new Date().toISOString();
    setItems((xs) => xs?.map((x) => ({ ...x, read_at: x.read_at ?? now })) ?? null);
    markSvRead("all").catch(load);
  }

  if (err && !items) return null;
  const n = items?.filter((x) => !x.read_at).length ?? 0;
  return (
    <div ref={box} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-label={n ? `Thông báo: ${n} chưa đọc` : "Thông báo"}
        aria-expanded={open}
        data-testid="sv-bell"
        className={cx(
          "relative grid h-11 w-11 place-items-center rounded-xl transition-colors md:h-9 md:w-9",
          n ? "text-cyan-100 hover:bg-white/[0.07]" : "text-slate-300 hover:bg-white/[0.07] hover:text-white",
        )}
      >
        <Bell size={18} aria-hidden />
        {n > 0 && (
          <span className="absolute -top-1 -right-1 min-w-[1.15rem] rounded-full bg-rose-500 px-1 text-center text-[10px] leading-[1.15rem] font-bold text-white tabular-nums shadow-[0_0_10px_rgba(244,63,94,0.7)]">
            {n > 9 ? "9+" : n}
          </span>
        )}
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ scale: 0.96, opacity: 0, y: -4 }}
            animate={{ scale: 1, opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            role="dialog"
            aria-label="Thông báo"
            className="mirror-dense bg-galaxy-panel! fixed inset-x-2 top-[calc(3.75rem+env(safe-area-inset-top))] z-50 flex max-h-[calc(100dvh-8.5rem-env(safe-area-inset-top)-env(safe-area-inset-bottom))] flex-col rounded-2xl sm:absolute sm:inset-x-auto sm:top-11 sm:right-0 sm:max-h-[75dvh] sm:w-96"
          >
            <div className="flex items-center justify-between border-b border-white/10 px-4 py-2.5">
              <h2 className="font-semibold">Thông báo</h2>
              {n > 0 && (
                <button onClick={readAll} className="flex items-center gap-1 text-xs text-cyan-300 hover:underline">
                  <CheckCheck size={14} aria-hidden /> Đánh dấu đã đọc hết
                </button>
              )}
            </div>
            <ul className="flex-1 overflow-y-auto">
              {items === null && <li className="p-4 text-sm text-slate-400">Đang tải…</li>}
              {items && items.length === 0 && (
                <li className="p-6 text-center text-sm text-slate-400">Chưa có thông báo nào. Khi giảng viên đăng tin hoặc bài tập sắp tới hạn, thông báo sẽ hiện ở đây.</li>
              )}
              {items?.map((x) => {
                const I = ICON[x.kind] ?? ICON.post;
                return (
                  <li key={x.id}>
                    <button onClick={() => openItem(x)} className={cx("flex w-full gap-3 px-4 py-2.5 text-left hover:bg-white/[0.05]", !x.read_at && "bg-cyan-400/[0.04]")}>
                      <span className={cx("mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-lg", I.cls)}>
                        <I.icon size={15} aria-hidden />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className={cx("block text-sm", x.read_at ? "text-slate-300" : "font-medium text-slate-50")}>{x.title}</span>
                        {x.body && <span className="line-clamp-2 block text-xs text-slate-400">{x.body}</span>}
                        <span className="block text-[11px] text-slate-500">{timeAgo(x.created_at)}</span>
                      </span>
                      {!x.read_at && <span className="mt-2 h-2 w-2 shrink-0 rounded-full bg-cyan-400 shadow-[0_0_8px_rgba(34,211,238,0.9)]" aria-label="Chưa đọc" />}
                    </button>
                  </li>
                );
              })}
            </ul>
            <div className="border-t border-white/10 p-3">
              <PushToggle />
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/** Bật / tắt thông báo khi đã đóng Cổng (Web Push) trên máy đang dùng. */
function PushToggle() {
  const [st, setSt] = useState<PushState | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const read = useCallback(() => {
    pushState().then(setSt, () => setSt("unsupported"));
  }, []);
  useEffect(() => {
    Promise.resolve().then(read);
  }, [read]);
  async function run(f: () => Promise<void>) {
    setBusy(true);
    setErr("");
    try {
      await f();
    } catch (e) {
      setErr(viError(e));
    } finally {
      setBusy(false);
      read();
    }
  }
  return (
    <div className="space-y-1.5 text-xs">
      <p className="font-medium text-slate-200">Nhận thông báo trên máy này</p>
      {st === null && <p className="text-slate-400">Đang kiểm tra…</p>}
      {st === "on" && (
        <div className="flex items-center justify-between gap-2">
          <span className="text-emerald-300">✓ Đang bật: báo tin mới, bài tập mới và nhắc trước hạn 24 giờ.</span>
          <Button variant="ghost" disabled={busy} onClick={() => run(disablePush)}><BellOff size={14} aria-hidden /> Tắt</Button>
        </div>
      )}
      {st === "off" && (
        <Button disabled={busy} onClick={() => run(enablePush)}><Bell size={14} aria-hidden /> {busy ? "Đang bật…" : "Bật thông báo"}</Button>
      )}
      {st === "ios-install" && (
        <p className="text-amber-200">
          iPhone / iPad chỉ nhận thông báo khi đã cài Cổng ra màn hình chính (iOS 16.4 trở lên): mở bằng Safari → nút Chia sẻ → “Thêm vào MH chính”, rồi mở Cổng từ biểu tượng đó và bấm bật ở đây.
        </p>
      )}
      {st === "no-server" && <p className="text-slate-400">Máy chủ chưa bật gửi thông báo. Thông báo vẫn hiện ở chuông này khi bạn mở Cổng.</p>}
      {st === "denied" && <p className="text-amber-200">Máy đang chặn thông báo của Sổ lớp. Vào Cài đặt của máy → Thông báo → cho phép, rồi mở lại Cổng.</p>}
      {st === "unsupported" && <p className="text-slate-400">Trình duyệt này không nhận được thông báo. Mở Cổng bằng Chrome (Android) hoặc cài ra màn hình chính bằng Safari (iPhone).</p>}
      <ErrorText>{err}</ErrorText>
    </div>
  );
}

const HIDE_KEY = "solop.sv.installHidden";
const subscribe = (f: () => void) => onInstallChange(f);

/** Thẻ gợi ý cài Cổng sinh viên ra màn hình chính. Đã cài (mở từ biểu tượng) hoặc đã bấm Ẩn thì không hiện. */
export function InstallCard() {
  const [kind, setKind] = useState<InstallKind | null>(null);
  const [hidden, setHidden] = useState(true);
  const canPrompt = useSyncExternalStore(subscribe, canPromptInstall, () => false);
  useEffect(() => {
    Promise.resolve().then(() => {
      setKind(currentInstallKind());
      setHidden(localStorage.getItem(HIDE_KEY) === "1");
    });
  }, []);
  if (!kind || kind === "installed" || hidden || (kind === "other" && !canPrompt)) return null;

  const hide = () => {
    localStorage.setItem(HIDE_KEY, "1");
    setHidden(true);
  };
  return (
    <Card className="relative space-y-2 p-4 text-sm">
      <button onClick={hide} aria-label="Ẩn gợi ý cài app" className="absolute top-2 right-2 grid h-9 w-9 place-items-center rounded-lg text-slate-400 hover:bg-white/[0.07] hover:text-white">
        <X size={16} aria-hidden />
      </button>
      <p className="flex items-center gap-2 pr-8 font-semibold">
        <Smartphone size={16} className="text-cyan-300" aria-hidden /> Cài Cổng sinh viên lên điện thoại
      </p>
      <p className="text-slate-300">Mở nhanh như một app và nhận thông báo khi có tin mới, bài tập mới hoặc bài sắp hết hạn.</p>
      {kind === "android" &&
        (canPrompt ? (
          <Button onClick={() => promptInstall().then((ok) => ok && hide())}><Download size={15} aria-hidden /> Cài app</Button>
        ) : (
          <p className="text-slate-300">Trong Chrome: bấm <b>⋮</b> (góc trên bên phải) → <b>Thêm vào màn hình chính</b> (hoặc <b>Cài đặt ứng dụng</b>) → <b>Cài đặt</b>.</p>
        ))}
      {kind === "android-inapp" && (
        <p className="text-amber-200">Bạn đang mở trong Zalo / Facebook nên chưa cài được. Bấm <b>⋮</b> → <b>Mở bằng trình duyệt</b> (Chrome), rồi cài từ đó.</p>
      )}
      {kind === "ios-safari" && (
        <ol className="list-decimal space-y-0.5 pl-5 text-slate-300">
          <li>Bấm nút <b>Chia sẻ</b> (ô vuông có mũi tên lên) ở thanh dưới của Safari.</li>
          <li>Chọn <b>Thêm vào MH chính</b> → <b>Thêm</b>.</li>
          <li>Mở Cổng từ biểu tượng mới, bấm chuông → <b>Bật thông báo</b> (cần iOS 16.4 trở lên).</li>
        </ol>
      )}
      {kind === "ios-other" && (
        <p className="text-amber-200">Trên iPhone hãy mở trang này bằng <b>Safari</b> (chép link, dán vào Safari), rồi bấm Chia sẻ → <b>Thêm vào MH chính</b>.</p>
      )}
      {kind === "other" && canPrompt && <Button onClick={() => promptInstall().then((ok) => ok && hide())}><Download size={15} aria-hidden /> Cài app</Button>}
    </Card>
  );
}
