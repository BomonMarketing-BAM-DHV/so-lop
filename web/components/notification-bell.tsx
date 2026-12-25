"use client";
// Chuông thông báo ở thanh tiêu đề: huy hiệu số chưa đọc phát sáng, danh sách theo nhóm
// (Công việc · Lịch họp · Giảng dạy · Hỏi đáp). Nhận thông báo mới ngay qua Realtime (dự phòng: hỏi mỗi phút) và khi quay lại tab; tạo nhắc 24 giờ tới mỗi 5 phút.
import { AnimatePresence, m as motion } from "framer-motion";
import { ArrowRightLeft, Bell, BookOpen, CalendarRange, CheckCheck, ClipboardList, Clock, ListTodo, MessageCircle, ShieldCheck, Users } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  fetchNotifications, markRead, NOTIF_GROUPS, popNew, refreshReminders, timeAgo,
  type Notif, type NotifGroup, type NotifKind,
} from "@/lib/notifications";
import { sb } from "@/lib/supabase/client";
import { cx } from "./ui";

const ICON: Record<NotifKind, { icon: typeof Bell; cls: string }> = {
  task: { icon: ListTodo, cls: "text-fuchsia-300 bg-fuchsia-400/10" },
  task_due: { icon: Clock, cls: "text-amber-300 bg-amber-400/10" },
  event: { icon: Users, cls: "text-violet-300 bg-violet-400/10" },
  outlook: { icon: CalendarRange, cls: "text-sky-300 bg-sky-400/10" },
  teaching: { icon: BookOpen, cls: "text-cyan-300 bg-cyan-400/10" },
  deadline: { icon: ClipboardList, cls: "text-amber-300 bg-amber-400/10" },
  qa: { icon: MessageCircle, cls: "text-emerald-300 bg-emerald-400/10" },
  evidence: { icon: ShieldCheck, cls: "text-emerald-300 bg-emerald-400/10" },
  class: { icon: ArrowRightLeft, cls: "text-cyan-300 bg-cyan-400/10" },
};

export function NotificationBell() {
  const router = useRouter();
  const [items, setItems] = useState<Notif[] | null>(null);
  const [open, setOpen] = useState(false);
  const [group, setGroup] = useState<NotifGroup>("all");
  const [err, setErr] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const lastRemind = useRef(0);

  const go = useCallback((link: string) => router.push(link), [router]);

  const load = useCallback(async () => {
    // Tab đang ẩn thì không hỏi máy chủ; mở lại thì chờ phiên đăng nhập làm mới xong (tránh lỗi 401 khi phiên vừa hết hạn).
    if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
    try {
      const { data } = await sb().auth.getSession();
      if (!data.session) return;
      if (Date.now() - lastRemind.current > 5 * 60e3) {
        lastRemind.current = Date.now();
        await refreshReminders();
      }
      const list = await fetchNotifications();
      setItems(list);
      setErr(false);
      popNew(list, go);
    } catch {
      setErr(true); // chưa chạy nâng cấp SQL 0011 hoặc mất mạng: chuông im lặng
    }
  }, [go]);

  useEffect(() => {
    Promise.resolve().then(load);
    // Thông báo mới được đẩy về ngay (Supabase Realtime, 0016). Đang nhận đẩy thì chỉ hỏi máy chủ mỗi 5 phút
    // (để tạo nhắc hạn); chưa bật Realtime / mất kết nối thì quay về hỏi mỗi phút như cũ.
    let live = false;
    let lastLoad = Date.now();
    let channel: ReturnType<ReturnType<typeof sb>["channel"]> | null = null;
    let stopped = false;
    sb().auth.getSession().then(({ data }) => {
      const uid = data.session?.user.id;
      if (!uid || stopped) return;
      channel = sb()
        .channel(`notif-${uid}`)
        .on("postgres_changes", { event: "INSERT", schema: "public", table: "notifications", filter: `user_id=eq.${uid}` }, () => {
          lastLoad = Date.now();
          load();
        })
        .subscribe((status) => {
          live = status === "SUBSCRIBED";
        });
    });
    const t = setInterval(() => {
      if (live && Date.now() - lastLoad < 5 * 60e3) return;
      lastLoad = Date.now();
      load();
    }, 60e3);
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

  const unread = items?.filter((n) => !n.read_at) ?? [];
  const kinds = NOTIF_GROUPS.find((g) => g.k === group)!.kinds;
  const shown = (items ?? []).filter((n) => kinds.includes(n.kind));

  async function openItem(n: Notif) {
    if (!n.read_at) {
      setItems((xs) => xs?.map((x) => (x.id === n.id ? { ...x, read_at: new Date().toISOString() } : x)) ?? null);
      markRead([n.id]).catch(() => {});
    }
    setOpen(false);
    if (n.link) go(n.link);
  }
  async function readAll() {
    const now = new Date().toISOString();
    setItems((xs) => xs?.map((x) => ({ ...x, read_at: x.read_at ?? now })) ?? null);
    markRead("all").catch(load);
  }

  if (err && !items) return null;
  const n = unread.length;
  return (
    <div ref={box} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-label={n ? `Thông báo: ${n} chưa đọc` : "Thông báo"}
        aria-expanded={open}
        data-testid="bell"
        className={cx(
          "relative grid h-11 w-11 place-items-center rounded-xl transition-colors md:h-9 md:w-9",
          n ? "text-cyan-100 hover:bg-white/[0.07]" : "text-slate-300 hover:bg-white/[0.07] hover:text-white",
        )}
      >
        <Bell size={18} aria-hidden />
        {n > 0 && (
          <span className="absolute top-0.5 right-0.5 min-w-[1.1rem] rounded-full bg-[#e11d48] px-1 text-center text-[10px] leading-[1.1rem] font-bold text-[#fff] tabular-nums ring-2 ring-[#fff] md:-top-1 md:-right-1">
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
            <div className="flex gap-1 overflow-x-auto border-b border-white/10 px-2 py-1.5" role="tablist">
              {NOTIF_GROUPS.map((g) => {
                const c = unread.filter((x) => g.kinds.includes(x.kind)).length;
                return (
                  <button
                    key={g.k}
                    role="tab"
                    aria-selected={group === g.k}
                    onClick={() => setGroup(g.k)}
                    className={cx("flex items-center gap-1 whitespace-nowrap rounded-lg px-2.5 py-1 text-xs", group === g.k ? "bg-violet-500/30 text-violet-50" : "text-slate-300 hover:text-white")}
                  >
                    {g.label}
                    {c > 0 && <span className="rounded-full bg-[#e11d48] px-1.5 text-[10px] text-[#fff] tabular-nums">{c}</span>}
                  </button>
                );
              })}
            </div>
            <ul className="flex-1 overflow-y-auto">
              {items === null && <li className="p-4 text-sm text-slate-400">Đang tải…</li>}
              {items && shown.length === 0 && <li className="p-6 text-center text-sm text-slate-400">Chưa có thông báo nào.</li>}
              {shown.map((x) => {
                const I = ICON[x.kind] ?? ICON.task;
                return (
                  <li key={x.id}>
                    <button onClick={() => openItem(x)} className={cx("flex w-full gap-3 px-4 py-2.5 text-left hover:bg-white/[0.05]", !x.read_at && "bg-cyan-400/[0.04]")}>
                      <span className={cx("mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-lg", I.cls)}>
                        <I.icon size={15} aria-hidden />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className={cx("block text-sm", x.read_at ? "text-slate-300" : "font-medium text-slate-50")}>{x.title}</span>
                        {x.body && <span className="block truncate text-xs text-slate-400">{x.body}</span>}
                        <span className="block text-[11px] text-slate-500">{timeAgo(x.created_at)}</span>
                      </span>
                      {!x.read_at && <span className="mt-2 h-2 w-2 shrink-0 rounded-full bg-cyan-400 shadow-[0_0_8px_rgba(34,211,238,0.9)]" aria-label="Chưa đọc" />}
                    </button>
                  </li>
                );
              })}
            </ul>
            <div className="border-t border-white/10 px-4 py-2 text-center">
              <button onClick={() => { setOpen(false); go("/cai-dat"); }} className="text-xs text-slate-400 hover:text-cyan-300">Cài đặt thông báo & lịch Outlook</button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
