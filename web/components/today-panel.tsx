"use client";
// Ô "Hôm nay" ở Dashboard (0016): buổi dạy hôm nay + việc còn tồn (chưa điểm danh, đơn chờ duyệt, bài chưa chấm, khiếu nại điểm)
// + minh chứng đồng nghiệp gắn thẻ đang chờ mình xác nhận (0028) + to-do nhanh (Việc của tôi đến hạn hôm nay / quá hạn).
import { AlertTriangle, ClipboardCheck, Tags, FileCheck2, Inbox, MapPin, PenLine, Sun } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { fetchAgendaAll, sessionHref, type AgendaItem } from "@/lib/agenda";
import { fetchPending } from "@/lib/evidence";
import { todayVN } from "@/lib/schedule";
import { sb } from "@/lib/supabase/client";
import { TodayTodos } from "./today-todos";
import { Card, Skeleton } from "./ui";

type TodayRow = { kind: "unmarked" | "request" | "ungraded" | "dispute"; class_id: string; section_code: string; course_name: string; n: number; ref_date: string | null };

const KIND = {
  unmarked: { icon: ClipboardCheck, tab: "diem-danh", text: (n: number) => `${n} buổi đã dạy chưa điểm danh`, tone: "text-amber-200" },
  request: { icon: Inbox, tab: "don", text: (n: number) => `${n} đơn chờ duyệt`, tone: "text-cyan-200" },
  ungraded: { icon: PenLine, tab: "bai-tap", text: (n: number) => `${n} bài nộp chưa chấm`, tone: "text-violet-200" },
  dispute: { icon: AlertTriangle, tab: "xac-nhan", text: (n: number) => `${n} sinh viên khiếu nại điểm`, tone: "text-rose-200" },
} as const;

const timeOf = (s: AgendaItem) =>
  s.start_time ? `${s.start_time.slice(0, 5)}${s.end_time ? `–${s.end_time.slice(0, 5)}` : ""}` : s.period_from ? `Tiết ${s.period_from}${s.period_to && s.period_to !== s.period_from ? `–${s.period_to}` : ""}` : "";

export function TodayPanel({ refreshKey }: { refreshKey?: number }) {
  const [rows, setRows] = useState<TodayRow[] | null>(null);
  const [items, setItems] = useState<AgendaItem[]>([]);
  const [tags, setTags] = useState(0);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let alive = true;
    const d = todayVN();
    let bad = false;
    Promise.all([
      sb().rpc("my_today").then(({ data, error }) => { if (error) bad = true; return error ? [] : ((data ?? []) as TodayRow[]); }),
      fetchAgendaAll(d, d).catch(() => { bad = true; return [] as AgendaItem[]; }),
      fetchPending().then((p) => p?.length ?? 0, () => 0),
    ]).then(([r, a, t]) => {
      if (!alive) return;
      setFailed(bad);
      setRows(r);
      setTags(t);
      setItems(a.filter((x) => x.at_date === d && (x.kind === "session" || x.kind === "grade")));
    });
    return () => {
      alive = false;
    };
  }, [refreshKey]);

  if (!rows)
    return (
      <Card className="space-y-2.5 p-4" aria-busy="true">
        <h2 className="flex items-center gap-2 font-semibold"><Sun size={17} className="text-amber-300" aria-hidden /> Hôm nay</h2>
        <Skeleton className="h-10 w-full rounded-xl" />
        <Skeleton className="h-4 w-2/3" />
      </Card>
    );
  const sessions = items.filter((x) => x.kind === "session").sort((a, b) => (a.start_time ?? "").localeCompare(b.start_time ?? "") || (a.period_from ?? 0) - (b.period_from ?? 0));
  const grades = items.filter((x) => x.kind === "grade");
  const empty = !sessions.length && !grades.length && !rows.length && !tags;
  return (
    <Card className="space-y-2.5 p-4" aria-labelledby="today-h">
      <h2 id="today-h" className="flex items-center gap-2 font-semibold"><Sun size={17} className="text-amber-300" aria-hidden /> Hôm nay
        <span className="ml-auto flex items-center">
          <Link href="/viec/ke-hoach" className="inline-flex min-h-9 items-center rounded-lg px-2 text-xs font-medium text-cyan-300 hover:bg-white/[0.06]">Kế hoạch →</Link>
          <Link href="/len-lop" className="inline-flex min-h-9 items-center rounded-lg px-2 text-xs font-medium text-cyan-300 hover:bg-white/[0.06]">Lên lớp →</Link>
        </span></h2>
      {failed && <p className="text-sm text-rose-300" role="alert">Chưa tải được đủ lịch hôm nay. Kiểm tra mạng rồi mở lại trang.</p>}
      {empty && !failed && <p className="text-sm text-slate-400">Hôm nay không có buổi dạy, các lớp cũng không còn việc tồn. 🎉</p>}
      {sessions.length > 0 && (
        <ul className="space-y-1.5">
          {sessions.map((s) => (
            <li key={`${s.class_id}-${s.session_no}`}>
              <Link href={sessionHref(s, "diem-danh")} className="flex items-center gap-2 rounded-xl bg-cyan-500/[0.08] px-3 py-2 text-sm ring-1 ring-cyan-300/20 hover:bg-cyan-500/15">
                <span className="w-24 shrink-0 tabular-nums text-cyan-100">{timeOf(s)}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[15px] font-bold text-slate-50">{s.course_name || s.section_code}</span>
                  <span className="block truncate text-xs text-slate-300"><span className="font-mono">{s.section_code}</span>{s.session_no ? ` · buổi ${s.session_no}` : ""}{s.sub ? (s.sub.role === "in" ? ` · dạy thay cho ${s.sub.name}` : ` · nhờ ${s.sub.name} dạy thay`) : ""}</span>
                  {s.room && <span className="mt-0.5 flex min-w-0 items-center gap-1 text-xs text-slate-300 sm:hidden"><MapPin size={12} className="shrink-0" aria-hidden /><span className="truncate">{s.room}</span></span>}
                </span>
                {s.room && <span className="hidden max-w-[40%] min-w-0 items-center gap-1 text-xs text-slate-300 sm:flex"><MapPin size={12} className="shrink-0" aria-hidden /><span className="truncate">{s.room}</span></span>}
              </Link>
            </li>
          ))}
        </ul>
      )}
      <TodayTodos refreshKey={refreshKey} />
      {(grades.length > 0 || rows.length > 0 || tags > 0) && (
        <ul className="space-y-1">
          {grades.map((g) => (
            <li key={`g-${g.class_id}`}>
              <Link href={`/lop/${g.class_id}?tab=cai-dat`} className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm text-rose-200 hover:bg-white/[0.06]">
                <FileCheck2 size={15} aria-hidden /> <span>Hôm nay là hạn nộp điểm cuối kỳ lớp <b className="font-mono">{g.section_code}</b></span>
              </Link>
            </li>
          ))}
          {rows.map((r) => {
            const k = KIND[r.kind];
            if (!k) return null;
            return (
              <li key={`${r.kind}-${r.class_id}`}>
                <Link href={`/lop/${r.class_id}?tab=${k.tab}`} className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm hover:bg-white/[0.06]">
                  <k.icon size={15} className={k.tone} aria-hidden />
                  <span className="min-w-0 flex-1 truncate"><b className="font-mono">{r.section_code}</b>: {k.text(r.n)}</span>
                </Link>
              </li>
            );
          })}
          {tags > 0 && (
            <li>
              <Link href="/viec/minh-chung" className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm hover:bg-white/[0.06]">
                <Tags size={15} className="text-amber-200" aria-hidden />
                <span className="min-w-0 flex-1 truncate">{tags} minh chứng đồng nghiệp gắn thẻ, chờ xác nhận</span>
              </Link>
            </li>
          )}
        </ul>
      )}
    </Card>
  );
}
