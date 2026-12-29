"use client";
// Thời khoá biểu tuần / tháng. Kính tối đặc, không hiệu ứng theo từng ô (CLAUDE.md §7.3).
import Link from "next/link";
import { useEffect, useState } from "react";
import { fetchAgendaAll, type AgendaItem } from "@/lib/agenda";
import { addDays, todayVN } from "@/lib/schedule";
import { viError } from "@/lib/supabase/client";
import { Card, cx, ErrorText } from "./ui";
import { AgendaChip, CancelChip, chipKey, DOW, dm, SessionChip } from "./agenda-chips";

/** Khung nhỏ ở Dashboard: ca dạy 7 ngày tới + hạn chót 14 ngày tới. */
export function UpcomingPanel({ refreshKey = 0 }: { refreshKey?: number }) {
  const today = todayVN();
  const [items, setItems] = useState<AgendaItem[] | null>(null);
  const [err, setErr] = useState("");
  useEffect(() => {
    let alive = true;
    fetchAgendaAll(today, addDays(today, 13)).then(
      (x) => alive && setItems(x),
      (e) => alive && setErr(viError(e)),
    );
    return () => {
      alive = false;
    };
  }, [today, refreshKey]);
  const week = addDays(today, 6);
  const sessions = items?.filter((x) => (x.kind === "session" || x.kind === "cancel") && x.at_date <= week) ?? [];
  const deadlines = items?.filter((x) => x.kind === "deadline" || x.kind === "grade" || ((x.kind === "task" || x.kind === "mine") && x.status !== "done")) ?? [];
  const label = (iso: string) => (iso === today ? "Hôm nay" : iso === addDays(today, 1) ? "Ngày mai" : `${DOW[(new Date(iso + "T00:00:00Z").getUTCDay() + 6) % 7]} ${dm(iso)}`);

  return (
    <Card dense className="space-y-4 p-4">
      <div>
        <div className="mb-2 flex items-center justify-between">
          <h2 className="font-semibold">Lịch dạy 7 ngày tới</h2>
          <Link href="/lich" className="text-xs text-cyan-300 hover:underline">Xem thời khoá biểu →</Link>
        </div>
        <ErrorText>{err}</ErrorText>
        {items === null && !err && <p className="text-sm text-slate-400">Đang tải…</p>}
        {items && sessions.length === 0 && <p className="text-sm text-slate-400">Không có buổi dạy nào. Lớp cần có lịch học cố định để hiện ở đây.</p>}
        <ul className="space-y-1.5">
          {sessions.map((it) => (
            <li key={chipKey(it)} className="flex items-start gap-2 text-sm">
              <span className={cx("w-20 shrink-0 text-xs tabular-nums", it.at_date === today ? "font-semibold text-[var(--accent)]" : "text-slate-400")}>{label(it.at_date)}</span>
              <div className="min-w-0 flex-1">{it.kind === "cancel" ? <CancelChip it={it} /> : <SessionChip it={it} />}</div>
            </li>
          ))}
        </ul>
      </div>
      <div>
        <div className="mb-2 flex items-center justify-between">
          <h2 className="font-semibold">Hạn chót & lịch họp sắp tới</h2>
          <Link href="/viec" className="text-xs text-cyan-300 hover:underline">Việc của tôi →</Link>
        </div>
        {items && deadlines.length === 0 && <p className="text-sm text-slate-400">Chưa có hạn chót nào trong 2 tuần tới.</p>}
        <ul className="space-y-1.5">
          {deadlines.map((it) => (
            <li key={chipKey(it)} className="flex items-start gap-2 text-sm">
              <span className="w-20 shrink-0 text-xs text-slate-400 tabular-nums">{label(it.at_date)}</span>
              <div className="min-w-0 flex-1"><AgendaChip it={it} /></div>
            </li>
          ))}
        </ul>
      </div>
    </Card>
  );
}

