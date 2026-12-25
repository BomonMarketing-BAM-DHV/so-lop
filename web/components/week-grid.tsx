"use client";
// Thời khoá biểu tuần trên màn hình rộng (24/12/2026): cột giờ bên trái, 3 khung Sáng / Chiều / Tối có nền khác nhau,
// vạch mỗi giờ; buổi dạy, lịch họp, hạn chót đặt đúng giờ bắt đầu – kết thúc. Buổi dạy / cuộc họp giữ đủ bề ngang;
// việc, hạn chót trùng giờ nổi ở mép phải (25/12/2026); hai buổi thật sự trùng thì chia cột và viền cam "Trùng giờ".
// Mục cả ngày / không rõ giờ nằm ở hàng "Cả ngày" trên cùng.
import { Plus, AlertTriangle } from "lucide-react";
import { Fragment, useState } from "react";
import { BANDS, FLOAT_MIN, hourRange, MIN_SPAN, placeDay } from "@/lib/week-grid";
import { Card, cx } from "./ui";

/** block: true = khối giữ bề ngang (buổi dạy, cuộc họp); false = chip nhỏ nổi ở mép khi trùng giờ; bỏ trống = theo thời lượng. */
export type GridEntry = { key: string; start?: number; end?: number; block?: boolean };

/** Nhóm chip nổi quá mức này thì gom phần còn lại thành "+N". */
const FLOAT_SHOW = 3;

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
  const [openGroup, setOpenGroup] = useState<string | null>(null);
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
          const list = (byDay.get(d) ?? []).filter((e) => e.start != null).map((e) => ({ e, key: e.key, start: e.start!, end: e.end ?? e.start!, block: e.block }));
          const place = placeDay(list);
          const fy = (m: number) => Math.min(top(m), height - (FLOAT_MIN / 60) * H);
          const blockKeys = list.filter((x) => place.get(x.key)?.mode === "block");
          const floatGroups = new Map<number, typeof list>();
          for (const x of list) {
            const p = place.get(x.key);
            if (p?.mode === "float") floatGroups.set(p.group, [...(floatGroups.get(p.group) ?? []), x]);
          }
          return (
            <div key={d} className={cx("relative border-l border-white/10", d === today && "bg-violet-500/[0.06]")} style={{ height }}>
              {bands.map((b) => (
                <div key={b.key} className={cx("absolute inset-x-0 border-t border-white/20", BAND_BG[b.key])} style={{ top: top(b.a), height: top(b.z) - top(b.a) }} aria-hidden />
              ))}
              {Array.from({ length: hi - lo }, (_, k) => lo + k).filter((h) => !BANDS.some((b) => b.from === h * 60)).map((h) => (
                <div key={h} className="absolute inset-x-0 border-t border-white/[0.06]" style={{ top: top(h * 60) }} aria-hidden />
              ))}
              {blockKeys.map(({ e, start, end }) => {
                const p = place.get(e.key);
                const { lane, lanes, clash } = p?.mode === "block" ? p : { lane: 0, lanes: 1, clash: false };
                const span = Math.max(end - start, MIN_SPAN);
                const y = Math.min(top(start), height - (MIN_SPAN / 60) * H);
                return (
                  <div key={e.key} className="absolute overflow-hidden p-px [&>*:first-child]:flex [&>*:first-child]:h-full [&>*:first-child]:flex-col [&>*:first-child]:justify-start"
                    title={clash ? "Trùng giờ với một lịch khác cùng ngày" : undefined}
                    style={{ top: y, height: Math.min((span / 60) * H, height - y), left: `${(lane / lanes) * 100}%`, width: `${100 / lanes}%` }}>
                    {render(e as E, end - start < 50 || lanes > 2)}
                    {clash && (
                      <>
                        <span className="pointer-events-none absolute inset-px rounded-lg ring-2 ring-inset ring-amber-400/70" aria-hidden />
                        <span className="pointer-events-none absolute bottom-1 right-1 inline-flex items-center gap-0.5 rounded-md bg-amber-400/20 px-1 text-[10px] font-semibold text-amber-200">
                          <AlertTriangle size={10} aria-hidden /> Trùng giờ
                        </span>
                      </>
                    )}
                  </div>
                );
              })}
              {[...floatGroups].map(([g, members]) => {
                const gid = `${d}:${g}`;
                const many = members.length > FLOAT_SHOW;
                const shown = many ? members.slice(0, FLOAT_SHOW - 1) : members;
                const rest = many ? members.slice(FLOAT_SHOW - 1) : [];
                const restTop = many ? (place.get(rest[0].key) as { top: number }).top : 0;
                return (
                  <Fragment key={gid}>
                    {shown.map(({ e }) => {
                      const p = place.get(e.key) as { top: number };
                      return (
                        <div key={e.key} className="absolute right-1 z-10 w-[62%] min-w-0 rounded-lg bg-slate-950 shadow-md shadow-black/20 [&>*]:truncate"
                          style={{ top: fy(p.top) + 2 }}>
                          {render(e as E, true)}
                        </div>
                      );
                    })}
                    {many && (
                      <div className="absolute right-1 z-20 w-[62%]" style={{ top: fy(restTop) + 2 }}>
                        <button type="button" onClick={() => setOpenGroup(openGroup === gid ? null : gid)} aria-expanded={openGroup === gid}
                          className="w-full rounded-lg border border-white/15 bg-slate-950 px-2 py-1 text-left text-xs font-medium text-slate-200 shadow-md shadow-black/20 hover:bg-slate-900">
                          +{rest.length} mục khác
                        </button>
                        {openGroup === gid && (
                          <div className="mt-1 max-h-60 space-y-1 overflow-y-auto rounded-lg border border-white/15 bg-slate-950 p-1 shadow-lg shadow-black/25">
                            {rest.map(({ e }) => <div key={e.key}>{render(e as E, false)}</div>)}
                          </div>
                        )}
                      </div>
                    )}
                  </Fragment>
                );
              })}
            </div>
          );
        })}
      </div>
    </Card>
  );
}
