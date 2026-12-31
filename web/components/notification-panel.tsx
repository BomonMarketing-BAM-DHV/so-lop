"use client";
// Danh sách thông báo (mở khi bấm chuông, notification-bell.tsx): nhóm Công việc · Lịch họp · Giảng dạy · Hỏi đáp.
// Tách riêng để mọi trang không phải tải phần này cho tới khi bấm chuông (26/12/2026).
import { m as motion } from "framer-motion";
import { ArrowRightLeft, Bell, BookOpen, CalendarRange, CheckCheck, ClipboardList, Clock, ListTodo, MessageCircle, ShieldCheck, Users } from "lucide-react";
import { NOTIF_GROUPS, timeAgo, type Notif, type NotifGroup, type NotifKind } from "@/lib/notifications";
import { cx } from "./ui";
import { xh } from "@/lib/xung-ho";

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

export function NotificationPanel({ items, shown, unread, group, setGroup, onReadAll, onOpen, onSettings }: {
  items: Notif[] | null;
  shown: Notif[];
  unread: Notif[];
  group: NotifGroup;
  setGroup: (g: NotifGroup) => void;
  onReadAll: () => void;
  onOpen: (n: Notif) => void;
  onSettings: () => void;
}) {
  const n = unread.length;
  return (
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
          <button onClick={onReadAll} className="flex items-center gap-1 text-xs text-cyan-300 hover:underline">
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
              <button onClick={() => onOpen(x)} className={cx("flex w-full gap-3 px-4 py-2.5 text-left hover:bg-white/[0.05]", !x.read_at && "bg-cyan-400/[0.04]")}>
                <span className={cx("mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-lg", I.cls)}>
                  <I.icon size={15} aria-hidden />
                </span>
                <span className="min-w-0 flex-1">
                  <span className={cx("block text-sm", x.read_at ? "text-slate-300" : "font-medium text-slate-50")}>{xh(x.title)}</span>
                  {x.body && <span className="block truncate text-xs text-slate-400">{xh(x.body)}</span>}
                  <span className="block text-[11px] text-slate-500">{timeAgo(x.created_at)}</span>
                </span>
                {!x.read_at && <span className="mt-2 h-2 w-2 shrink-0 rounded-full bg-cyan-400 shadow-[0_0_8px_rgba(34,211,238,0.9)]" aria-label="Chưa đọc" />}
              </button>
            </li>
          );
        })}
      </ul>
      <div className="border-t border-white/10 px-4 py-2 text-center">
        <button onClick={onSettings} className="text-xs text-slate-400 hover:text-cyan-300">Cài đặt thông báo & lịch Outlook</button>
      </div>
    </motion.div>
  );
}
