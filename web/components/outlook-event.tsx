"use client";
// Sự kiện từ lịch Outlook (.ics) trên Thời khoá biểu / Lịch bộ môn: chip màu theo lịch + hộp xem chi tiết.
import { CalendarRange, MapPin } from "lucide-react";
import { vnTime } from "@/lib/agenda";
import { CAT_COLORS, type CatColor } from "@/lib/dept";
import type { OutlookEvent } from "@/lib/outlook";
import { Dialog, cx } from "./ui";

const vnDM = (ts: string) => new Date(ts).toLocaleString("sv-SE", { timeZone: "Asia/Ho_Chi_Minh" }).slice(0, 10).split("-").reverse().slice(0, 2).join("/");

export function outlookWhen(ev: OutlookEvent): string {
  if (ev.all_day) {
    const last = new Date(new Date(ev.ends_at).getTime() - 1).toISOString();
    const a = vnDM(ev.starts_at);
    const b = ev.ends_at > ev.starts_at ? vnDM(last) : a;
    return a === b ? `Cả ngày ${a}` : `Cả ngày ${a} – ${b}`;
  }
  const sameDay = vnDM(ev.starts_at) === vnDM(ev.ends_at);
  return sameDay
    ? `${vnTime(ev.starts_at)}–${vnTime(ev.ends_at)} ${vnDM(ev.starts_at)}`
    : `${vnTime(ev.starts_at)} ${vnDM(ev.starts_at)} – ${vnTime(ev.ends_at)} ${vnDM(ev.ends_at)}`;
}

export function OutlookChip({ ev, color = "sky", compact, onOpen }: { ev: OutlookEvent; color?: CatColor; compact?: boolean; onOpen: (ev: OutlookEvent) => void }) {
  const c = CAT_COLORS[color] ?? CAT_COLORS.sky;
  return (
    <button
      type="button"
      onClick={() => onOpen(ev)}
      title={`Outlook: ${ev.title} · ${outlookWhen(ev)}${ev.location ? ` · ${ev.location}` : ""}`}
      className={cx("block w-full rounded-lg border border-dashed px-2 py-1 text-left text-xs ring-1 ring-inset hover:brightness-125", c.cls, "border-white/20 shadow-none")}
    >
      <div className="flex items-center gap-1">
        <CalendarRange size={11} aria-hidden className="shrink-0" />
        <span className="truncate font-medium">{ev.title}</span>
      </div>
      {!compact && (
        <div className="truncate text-slate-300 tabular-nums">
          {ev.all_day ? "Cả ngày" : `${vnTime(ev.starts_at)}–${vnTime(ev.ends_at)}`}
          {ev.location ? ` · ${ev.location}` : ""}
        </div>
      )}
    </button>
  );
}

export function OutlookDialog({ ev, feedName, onClose }: { ev: OutlookEvent | null; feedName?: string; onClose: () => void }) {
  return (
    <Dialog open={ev != null} onClose={onClose} title={ev?.title ?? ""}>
      {ev && (
        <div className="space-y-2 text-sm">
          <p className="tabular-nums text-slate-200">{outlookWhen(ev)}</p>
          {ev.location && (
            <p className="flex items-start gap-1.5 text-slate-300">
              <MapPin size={14} className="mt-0.5 shrink-0" aria-hidden /> {ev.location}
            </p>
          )}
          {ev.description && <p className="whitespace-pre-line rounded-xl bg-white/[0.04] p-3 text-slate-300">{ev.description}</p>}
          <p className="text-xs text-slate-400">
            Từ lịch {feedName ? `"${feedName}"` : "Outlook"} (chỉ xem). Sửa / huỷ cuộc họp trong Outlook, rồi bấm “Đồng bộ ngay”.
          </p>
        </div>
      )}
    </Dialog>
  );
}
