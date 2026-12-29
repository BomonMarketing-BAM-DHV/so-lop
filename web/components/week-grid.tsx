"use client";
// Thời khoá biểu tuần trên màn hình rộng (24/12/2026): cột giờ bên trái, 3 khung Sáng / Chiều / Tối có nền khác nhau,
// vạch mỗi giờ; buổi dạy, lịch họp, hạn chót đặt đúng giờ bắt đầu – kết thúc. Buổi dạy / cuộc họp giữ đủ bề ngang;
// việc, hạn chót trùng giờ nổi ở mép phải (25/12/2026); hai buổi thật sự trùng thì chia cột và viền cam "Trùng giờ".
// Mục cả ngày / không rõ giờ nằm ở hàng "Cả ngày" trên cùng.
import { AlertTriangle, Layers, Plus, X } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { BANDS, hourRange, MIN_SPAN, stackDay } from "@/lib/week-grid";
import { Card, cx } from "./ui";

/** block: true = khối giữ bề ngang (buổi dạy, cuộc họp); false = chip nhỏ nổi ở mép khi trùng giờ; bỏ trống = theo thời lượng. */
export type GridEntry = { key: string; start?: number; end?: number; block?: boolean };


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
  const [openGroup, setOpenGroupState] = useState<string | null>(null);
  const setOpenGroup = (v: string | null | ((g: string | null) => string | null)) => setOpenGroupState(v);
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

        {/* Cột ngày: mục trùng giờ gom thành một chồng (StackCell) */}
        {days.map((d, di) => {
          const list = (byDay.get(d) ?? []).filter((e) => e.start != null).map((e) => ({ e, key: e.key, start: e.start!, end: e.end ?? e.start!, block: e.block }));
          const byKey = new Map(list.map((x) => [x.key, x]));
          const stacks = stackDay(list);
          return (
            <div key={d} className={cx("relative border-l border-white/10", d === today && "bg-violet-500/[0.06]")} style={{ height }}>
              {bands.map((b) => (
                <div key={b.key} className={cx("absolute inset-x-0 border-t border-white/20", BAND_BG[b.key])} style={{ top: top(b.a), height: top(b.z) - top(b.a) }} aria-hidden />
              ))}
              {Array.from({ length: hi - lo }, (_, k) => lo + k).filter((h) => !BANDS.some((b) => b.from === h * 60)).map((h) => (
                <div key={h} className="absolute inset-x-0 border-t border-white/[0.06]" style={{ top: top(h * 60) }} aria-hidden />
              ))}
              {stacks.map((st) => {
                const y = Math.min(top(st.start), height - (MIN_SPAN / 60) * H);
                const h = Math.min(((st.end - st.start) / 60) * H, height - y);
                const items = st.keys.map((k) => byKey.get(k)!);
                const primary = byKey.get(st.primary)!;
                const id = `${d}:${st.keys[0]}`;
                return (
                  <StackCell key={id} top={y} height={h} open={openGroup === id} onOpen={(v) => setOpenGroup(v ? id : (g) => (g === id ? null : g))}
                    alignRight={di >= 5} clash={st.clash}
                    primary={render(primary.e as E, st.end - st.start < 50)}
                    others={items.filter((x) => x.key !== st.primary).map((x) => ({ key: x.key, block: !!x.block, node: render(x.e as E, false) }))}
                    all={items.map((x) => ({ key: x.key, node: render(x.e as E, false) }))} />
                );
              })}
            </div>
          );
        })}
      </div>
    </Card>
  );
}

/** Một chồng lịch (27/12/2026): mục trên cùng phủ cả khoảng giờ, các mục cùng giờ là lớp ló ra phía sau + nhãn đếm.
 *  Rê chuột (máy tính) hoặc chạm nhãn (điện thoại) thì tách ra thành danh sách đầy đủ, nổi trên lưới. */
function StackCell({ top, height, primary, others, all, clash, open, onOpen, alignRight }: {
  top: number; height: number; primary: ReactNode; others: { key: string; block: boolean; node: ReactNode }[]; all: { key: string; node: ReactNode }[];
  clash: boolean; open: boolean; onOpen: (v: boolean) => void; alignRight: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const layers = Math.min(others.length, 2);
  const canHover = typeof window !== "undefined" && window.matchMedia?.("(hover: hover) and (pointer: fine)").matches;
  useEffect(() => {
    if (!open) return;
    const away = (ev: PointerEvent) => { if (!ref.current?.contains(ev.target as Node)) onOpen(false); };
    const esc = (ev: KeyboardEvent) => ev.key === "Escape" && onOpen(false);
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("pointerdown", away); document.removeEventListener("keydown", esc); };
  }, [open, onOpen]);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  const hover = (v: boolean) => {
    if (!canHover || !others.length) return;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => onOpen(v), v ? 180 : 120);
  };
  const tasks = others.filter((o) => !o.block).length;
  const label = clash ? `${others.length + 1} lịch trùng giờ` : tasks === others.length ? `+${tasks} việc` : `+${others.length} mục`;
  return (
    <div ref={ref} className={cx("absolute inset-x-0", open ? "z-40" : "z-10")} style={{ top, height }}
      onMouseEnter={() => hover(true)} onMouseLeave={() => hover(false)}>
      {/* Lớp ló ra phía sau: mỗi lớp lệch 4px sang phải / xuống dưới */}
      {Array.from({ length: layers }, (_, i) => (
        <div key={i} aria-hidden className="absolute rounded-xl border border-[var(--line)] bg-[var(--surface-2)] shadow-sm"
          style={{ top: 1 + (layers - i) * 4, left: 1 + (layers - i) * 4, right: 1, bottom: 1 }} />
      ))}
      <div className="absolute overflow-hidden [&>*:first-child]:flex [&>*:first-child]:h-full [&>*:first-child]:flex-col [&>*:first-child]:justify-start"
        style={{ top: 1, left: 1, right: 1 + layers * 4, bottom: 1 + layers * 4 }}>
        {primary}
      </div>
      {clash && <span className="pointer-events-none absolute rounded-xl ring-2 ring-inset ring-amber-400/90" style={{ top: 1, left: 1, right: 1 + layers * 4, bottom: 1 + layers * 4 }} aria-hidden />}
      {others.length > 0 && (
        <button type="button" onClick={() => onOpen(!open)} aria-expanded={open} aria-label={`${label}: bấm để xem tất cả`}
          className={cx("absolute right-1 bottom-1 z-10 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold shadow-md",
            clash ? "bg-[#f59e0b] text-[#1f1300]" : "bg-[var(--ink)] text-[var(--surface)]")}>
          {clash ? <AlertTriangle size={11} aria-hidden /> : <Layers size={11} aria-hidden />} {label}
        </button>
      )}
      {open && others.length > 0 && (
        <div role="dialog" aria-label="Các lịch cùng giờ"
          className={cx("absolute top-0 w-[max(100%,17rem)] space-y-1.5 rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-2 shadow-[0_12px_32px_-8px_rgb(0_0_0/0.35)] motion-safe:animate-[fade-up_0.18s_ease-out]", alignRight ? "right-0" : "left-0")}>
          <div className="flex items-center justify-between px-1 text-[11px] font-semibold text-[var(--ink-2)]">
            <span>{all.length} mục cùng giờ{clash ? " · trùng lịch" : ""}</span>
            <button type="button" onClick={() => onOpen(false)} aria-label="Thu gọn" className="grid h-6 w-6 place-items-center rounded-md hover:bg-white/10"><X size={13} aria-hidden /></button>
          </div>
          {all.map((x) => <div key={x.key}>{x.node}</div>)}
        </div>
      )}
    </div>
  );
}
