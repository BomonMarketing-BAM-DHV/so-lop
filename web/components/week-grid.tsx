"use client";
// Thời khoá biểu tuần trên màn hình rộng (24/12/2026): cột giờ bên trái, 3 khung Sáng / Chiều / Tối có nền khác nhau,
// vạch mỗi giờ; buổi dạy, lịch họp, hạn chót đặt đúng giờ bắt đầu – kết thúc (trùng giờ thì xếp cạnh nhau).
// Mục cả ngày / không rõ giờ nằm ở hàng "Cả ngày" trên cùng.
import { Plus } from "lucide-react";
import { BANDS, hourRange, layoutDay, MIN_SPAN } from "@/lib/week-grid";
import { Card, cx } from "./ui";

export type GridEntry = { key: string; start?: number; end?: number };

const H = 56; // px mỗi giờ
const DOW = ["Thứ 2", "Thứ 3", "Thứ 4", "Thứ 5", "Thứ 6", "Thứ 7", "Chủ nhật"];
const dm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
const hh = (h: number) => `${String(h).padStart(2, "0")}:00`;
const BAND_BG: Record<string, string> = { sang: "", chieu: "bg-white/[0.025]", toi: "bg-white/[0.05]" };

export function WeekGrid<E extends GridEntry>({ days, today, byDay, render, onAdd }: {
  days: string[];
  today: string;
  byDay: Map<string, E[]>;
  render: (e: E, compact: boolean) => React.ReactNode;
  onAdd: (d: string) => void;
}) {
  const timed = days.flatMap((d) => (byDay.get(d) ?? []).filter((e) => e.start != null).map((e) => ({ start: e.start!, end: e.end ?? e.start! })));
  const [lo, hi] = hourRange(timed);
  const top = (m: number) => ((m - lo * 60) / 60) * H;
  const height = (hi - lo) * H;
  const allDay = days.map((d) => (byDay.get(d) ?? []).filter((e) => e.start == null));
  const hasAllDay = allDay.some((l) => l.length);
  const bands = BANDS.map((b) => ({ ...b, a: Math.max(b.from, lo * 60), z: Math.min(b.to, hi * 60) })).filter((b) => b.z > b.a);

  return (
    <Card dense className="overflow-hidden">
      <div className="grid grid-cols-[3.75rem_repeat(7,minmax(0,1fr))]">
        {/* Hàng tiêu đề ngày */}
        <div className="border-b border-white/10" />
        {days.map((d, i) => {
          const isToday = d === today;
          return (
            <div key={d} className={cx("flex items-center gap-1 border-b border-l border-white/10 px-2 py-1.5 text-xs", isToday && "bg-violet-500/[0.10]")}>
              <span className="text-slate-300">{DOW[i]}</span>
              <span className={cx("tabular-nums", isToday ? "rounded-full bg-violet-500/40 px-1.5 font-semibold text-white" : "text-slate-400")}>{dm(d)}</span>
              {isToday && <span className="sr-only">(hôm nay)</span>}
              <button type="button" onClick={() => onAdd(d)} aria-label={`Thêm sự kiện ngày ${dm(d)}`} title="Thêm sự kiện ngày này"
                className="ml-auto grid h-6 w-6 place-items-center rounded-md text-slate-400 hover:bg-white/10 hover:text-violet-100">
                <Plus size={13} aria-hidden />
              </button>
            </div>
          );
        })}

        {/* Hàng cả ngày */}
        {hasAllDay && (
          <>
            <div className="border-b border-white/10 px-1.5 py-1.5 text-right text-[11px] font-medium text-slate-400">Cả ngày</div>
            {days.map((d, i) => (
              <div key={d} className={cx("space-y-1 border-b border-l border-white/10 p-1", d === today && "bg-violet-500/[0.10]")}>
                {allDay[i].map((e) => <div key={e.key}>{render(e, true)}</div>)}
              </div>
            ))}
          </>
        )}

        {/* Cột giờ */}
        <div className="relative" style={{ height }}>
          {/* Tên khung dựng dọc ở mép trái, không chiếm chỗ của nhãn giờ. */}
          {bands.map((b) => (
            <div key={b.key} className={cx("absolute inset-x-0 border-t border-white/20", BAND_BG[b.key])} style={{ top: top(b.a), height: top(b.z) - top(b.a) }}>
              <div className="absolute inset-y-0 left-0 flex w-5 items-center justify-center border-r border-white/10">
                <span className="rotate-180 text-[11px] font-semibold uppercase tracking-wider text-slate-300 [writing-mode:vertical-rl]">{b.label}</span>
              </div>
            </div>
          ))}
          {/* Mỗi giờ một nhãn, nằm ngay dưới vạch của giờ đó: khoảng cách đều nhau. */}
          {Array.from({ length: hi - lo }, (_, k) => lo + k).map((h) => (
            <div key={h} className="absolute right-1.5 text-[10px] leading-none tabular-nums text-slate-400" style={{ top: top(h * 60) + 3 }}>{hh(h)}</div>
          ))}
        </div>

        {/* Cột ngày */}
        {days.map((d) => {
          const list = (byDay.get(d) ?? []).filter((e) => e.start != null).map((e) => ({ e, key: e.key, start: e.start!, end: e.end ?? e.start! }));
          const lay = layoutDay(list);
          return (
            <div key={d} className={cx("relative border-l border-white/10", d === today && "bg-violet-500/[0.06]")} style={{ height }}>
              {bands.map((b) => (
                <div key={b.key} className={cx("absolute inset-x-0 border-t border-white/20", BAND_BG[b.key])} style={{ top: top(b.a), height: top(b.z) - top(b.a) }} aria-hidden />
              ))}
              {Array.from({ length: hi - lo }, (_, k) => lo + k).filter((h) => !BANDS.some((b) => b.from === h * 60)).map((h) => (
                <div key={h} className="absolute inset-x-0 border-t border-white/[0.06]" style={{ top: top(h * 60) }} aria-hidden />
              ))}
              {list.map(({ e, start, end }) => {
                const { lane, lanes } = lay.get(e.key) ?? { lane: 0, lanes: 1 };
                const span = Math.max(end - start, MIN_SPAN);
                const y = Math.min(top(start), height - (MIN_SPAN / 60) * H);
                return (
                  <div key={e.key} className="absolute overflow-hidden p-px [&>*]:flex [&>*]:h-full [&>*]:flex-col [&>*]:justify-start"
                    style={{ top: y, height: Math.min((span / 60) * H, height - y), left: `${(lane / lanes) * 100}%`, width: `${100 / lanes}%` }}>
                    {render(e as E, end - start < 50 || lanes > 2)}
                  </div>
                );
              })}
            </div>
          );
        })}
      </div>
    </Card>
  );
}
