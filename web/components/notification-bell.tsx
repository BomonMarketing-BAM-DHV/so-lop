"use client";
// Chuông thông báo ở thanh tiêu đề: huy hiệu số chưa đọc phát sáng, danh sách theo nhóm
// (Công việc · Lịch họp · Giảng dạy · Hỏi đáp). Nhận thông báo mới ngay qua Realtime (dự phòng: hỏi mỗi phút) và khi quay lại tab; tạo nhắc 24 giờ tới mỗi 5 phút.
import { AnimatePresence } from "framer-motion";
import { Bell } from "lucide-react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  fetchNotifications, markRead, NOTIF_GROUPS, popNew, refreshReminders,
  type Notif, type NotifGroup,
} from "@/lib/notifications";
import { sb } from "@/lib/supabase/client";
import { cx } from "./ui";


// Danh sách thông báo chỉ tải khi bấm chuông lần đầu (chuông + số chưa đọc vẫn có ngay trên mọi trang)
const NotificationPanel = dynamic(() => import("./notification-panel").then((m) => m.NotificationPanel));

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
          <NotificationPanel
            items={items}
            shown={shown}
            unread={unread}
            group={group}
            setGroup={setGroup}
            onReadAll={readAll}
            onOpen={openItem}
            onSettings={() => {
              setOpen(false);
              go("/cai-dat");
            }}
          />
        )}
      </AnimatePresence>
    </div>
  );
}
