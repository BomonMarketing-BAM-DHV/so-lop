"use client";
// To-do hôm nay trong ô Hôm nay: ô gõ nhanh + việc đến hạn hôm nay hoặc đã quá hạn, tick là xong (gạch ngang, bỏ tick được).
import { useEffect, useState } from "react";
import { fetchDueTasks, setItemDone, type MyItem } from "@/lib/my-items";
import { dayLabel, vnDay, vnHm } from "@/lib/quick-todo";
import { todayVN } from "@/lib/schedule";
import { viError } from "@/lib/supabase/client";
import { QuickAdd } from "./quick-add";
import { cx } from "./ui";

const SHOW = 8;

export function TodayTodos({ refreshKey, demo }: { refreshKey?: number; demo?: MyItem[] }) {
  const today = todayVN();
  const [items, setItems] = useState<MyItem[] | null>(null);
  const [err, setErr] = useState("");
  const [all, setAll] = useState(false);

  useEffect(() => {
    let alive = true;
    (demo ? Promise.resolve(demo) : fetchDueTasks(today)).then(
      (x) => alive && setItems(x),
      (e) => {
        if (!alive) return;
        setItems([]);
        setErr(viError(e));
      },
    );
    return () => {
      alive = false;
    };
  }, [today, refreshKey]); // eslint-disable-line react-hooks/exhaustive-deps

  function tick(it: MyItem, done: boolean) {
    const at = done ? new Date().toISOString() : null;
    setItems((x) => x?.map((i) => (i.id === it.id ? { ...i, done_at: at, status: done ? "done" : "todo" } : i)) ?? x);
    (demo ? Promise.resolve() : setItemDone(it.id, done)).catch((e) => {
      setErr(viError(e));
      setItems((x) => x?.map((i) => (i.id === it.id ? it : i)) ?? x);
    });
  }

  const list = (items ?? []).slice().sort((a, b) => Number(!!a.done_at) - Number(!!b.done_at) || (a.starts_at ?? "").localeCompare(b.starts_at ?? ""));
  const shown = all ? list : list.slice(0, SHOW);

  return (
    <div className="space-y-1.5">
      <QuickAdd
        defaultDate={today}
        placeholder="Việc hôm nay… (gõ “mai 9h”, “t6”, “15/1” để hẹn ngày)"
        onAdd={(it) => setItems((x) => [...(x ?? []), it])}
        onFail={(id) => setItems((x) => x?.filter((i) => i.id !== id) ?? x)}
        dry={!!demo}
      />
      {err && <p className="px-1 text-xs text-rose-300" role="alert">{err}</p>}
      {shown.length > 0 && (
        <ul className="space-y-0.5">
          {shown.map((it) => {
            const day = it.starts_at ? vnDay(it.starts_at) : today;
            const late = !it.done_at && day < today;
            const notToday = !it.done_at && it.starts_at && vnDay(it.starts_at) !== today;
            return (
              <li key={it.id} className="flex min-h-10 items-center gap-2 rounded-lg px-1 hover:bg-white/[0.04]">
                <label className="grid h-9 w-9 shrink-0 cursor-pointer place-items-center">
                  <input type="checkbox" className="h-5 w-5 accent-emerald-500" checked={!!it.done_at} onChange={(e) => tick(it, e.target.checked)} aria-label={`Xong: ${it.title}`} />
                </label>
                <span className={cx("min-w-0 flex-1 text-sm leading-snug break-words", it.done_at ? "text-slate-500 line-through" : "text-slate-100")}>
                  {it.priority !== "normal" && !it.done_at && (
                    <span className={cx("mr-1 font-bold", it.priority === "urgent" ? "text-rose-300" : "text-amber-300")} aria-label={it.priority === "urgent" ? "Gấp" : "Quan trọng"}>!</span>
                  )}
                  {it.title}
                </span>
                {late ? (
                  <span className="shrink-0 text-xs font-medium text-rose-300">quá hạn {dayLabel(day, today)}</span>
                ) : notToday ? null : (
                  it.starts_at && !it.all_day && !it.done_at && <span className="shrink-0 text-xs tabular-nums text-slate-400">{vnHm(it.starts_at)}</span>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {list.length > SHOW && (
        <button type="button" onClick={() => setAll(!all)} className="px-1 text-xs text-cyan-300 hover:underline">
          {all ? "Thu gọn" : `Xem thêm ${list.length - SHOW} việc`}
        </button>
      )}
    </div>
  );
}
