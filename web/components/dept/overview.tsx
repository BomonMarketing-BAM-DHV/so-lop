"use client";
// Tổng quan bộ môn: việc của tôi, việc quá hạn, lịch 14 ngày tới, tài liệu mới.
import { CalendarDays, FileText, ListTodo, MapPin } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { vnDateTime } from "@/lib/datetime";
import { displayName, dueState, EVENT_KIND, isOverdue, sortTasks, STATUS, type DeptEvent, type Doc, type Task } from "@/lib/dept";
import { addDays, todayVN } from "@/lib/schedule";
import { sb, viError } from "@/lib/supabase/client";
import { Badge, Card, cx, LoadError, Spinner } from "../ui";
import { fetchEvents } from "./calendar";
import { AvatarStack, useDept } from "./shared";
import { fetchTasks } from "./tasks";
import { CopyZaloButton } from "../copy-zalo";
import { weekDigestText } from "@/lib/zalo";
import { Xh } from "../xh";

export type DeptTab = "tong-quan" | "cong-viec" | "hoc-ky" | "lich" | "tai-lieu" | "ctdt" | "minh-chung" | "thanh-vien";

export function DeptOverview({ go }: { go: (t: DeptTab) => void }) {
  const { dept, meId, byId } = useDept();
  const today = todayVN();
  const [data, setData] = useState<{ tasks: Task[]; events: DeptEvent[]; docs: Doc[] } | null>(null);
  const [err, setErr] = useState("");

  const load = useCallback(async () => {
    try {
      const [tasks, events, docs] = await Promise.all([
        fetchTasks(dept.id),
        fetchEvents(dept.id, today, addDays(today, 14)),
        sb().from("dept_documents").select("*").eq("department_id", dept.id).is("task_id", null).order("created_at", { ascending: false }).limit(5)
          .then(({ data, error }) => { if (error) throw error; return data as Doc[]; }),
      ]);
      setData({ tasks, events, docs });
    } catch (e) {
      setErr(viError(e));
    }
  }, [dept.id, today]);
  useEffect(() => {
    Promise.resolve().then(load);
  }, [load]);

  if (!data) return err ? <LoadError>{err}</LoadError> : <Spinner />;
  const open = data.tasks.filter((t) => t.status !== "done");
  const overdue = open.filter((t) => isOverdue(t));
  const mine = open.filter((t) => t.assignees.includes(meId)).sort(sortTasks);
  const stats = [
    { label: "Việc đang mở", value: open.length, tone: "text-cyan-200", tab: "cong-viec" as const },
    { label: "Việc của tôi", value: mine.length, tone: "text-violet-200", tab: "cong-viec" as const },
    { label: "Quá hạn", value: overdue.length, tone: overdue.length ? "text-rose-300" : "text-slate-300", tab: "cong-viec" as const },
    { label: "Lịch 14 ngày tới", value: data.events.length, tone: "text-amber-200", tab: "lich" as const },
  ];

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <CopyZaloButton label="Copy lịch & việc tuần này cho nhóm Zalo" text={() => weekDigestText(dept.name, data.tasks, data.events, (id) => displayName(byId.get(id)))} />
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {stats.map((s) => (
          <button key={s.label} onClick={() => go(s.tab)} className="mirror sheen rounded-2xl p-4 text-left">
            <div className={cx("text-3xl font-semibold tabular-nums", s.tone)}>{s.value}</div>
            <div className="text-sm text-slate-300">{s.label}</div>
          </button>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="space-y-2 p-4">
          <h2 className="flex items-center gap-2 font-semibold"><ListTodo size={18} className="text-cyan-300" aria-hidden /> Việc của tôi</h2>
          {mine.length === 0 && <p className="text-sm text-slate-400">Không có việc nào đang giao cho <Xh />.</p>}
          <ul className="space-y-1.5">
            {mine.slice(0, 8).map((t) => {
              const due = dueState(t.due_at, false);
              const st = STATUS.find((s) => s.v === t.status)!;
              return (
                <li key={t.id}>
                  <button onClick={() => go("cong-viec")} className="flex w-full items-center gap-2 rounded-xl px-2 py-1.5 text-left text-sm hover:bg-white/[0.06]">
                    <Badge tone={st.tone}>{st.label}</Badge>
                    <span className="min-w-0 flex-1 truncate">{t.title}</span>
                    {due && <span className={cx("shrink-0 text-xs tabular-nums", due.tone === "rose" ? "text-rose-300" : due.tone === "amber" ? "text-amber-200" : "text-slate-400")}>{due.text}</span>}
                  </button>
                </li>
              );
            })}
          </ul>
          {overdue.length > 0 && (
            <div className="border-t border-white/10 pt-2">
              <h3 className="mb-1 text-sm font-medium text-rose-200">Việc quá hạn của bộ môn</h3>
              <ul className="space-y-1">
                {overdue.slice(0, 5).map((t) => (
                  <li key={t.id} className="flex items-center gap-2 text-sm">
                    <span className="min-w-0 flex-1 truncate">{t.title}</span>
                    <AvatarStack ids={t.assignees} max={3} />
                    <span className="text-xs tabular-nums text-rose-300">{dueState(t.due_at, false)?.text}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </Card>

        <Card className="space-y-2 p-4">
          <h2 className="flex items-center gap-2 font-semibold"><CalendarDays size={18} className="text-violet-300" aria-hidden /> Lịch sắp tới</h2>
          {data.events.length === 0 && <p className="text-sm text-slate-400">Không có lịch họp / sự kiện nào trong 14 ngày tới.</p>}
          <ul className="space-y-1.5">
            {data.events.slice(0, 6).map((e) => (
              <li key={e.id}>
                <button onClick={() => go("lich")} className={cx("block w-full rounded-xl border px-3 py-2 text-left text-sm", EVENT_KIND[e.kind].cls)}>
                  <div className="font-medium">{e.title}</div>
                  <div className="flex flex-wrap gap-x-2 text-xs opacity-90">
                    <span className="tabular-nums">{EVENT_KIND[e.kind].label} · {e.all_day ? `Cả ngày ${vnDateTime(e.starts_at).slice(6, 11)}` : vnDateTime(e.starts_at)}</span>
                    {e.location && <span className="flex items-center gap-1"><MapPin size={11} aria-hidden /> {e.location}</span>}
                  </div>
                </button>
              </li>
            ))}
          </ul>

          <h2 className="flex items-center gap-2 border-t border-white/10 pt-3 font-semibold"><FileText size={18} className="text-emerald-300" aria-hidden /> Tài liệu mới</h2>
          {data.docs.length === 0 && <p className="text-sm text-slate-400">Kho tài liệu còn trống.</p>}
          <ul className="space-y-1">
            {data.docs.map((d) => (
              <li key={d.id}>
                <button onClick={() => go("tai-lieu")} className="flex w-full items-center gap-2 rounded-lg px-2 py-1 text-left text-sm hover:bg-white/[0.06]">
                  <span className="min-w-0 flex-1 truncate">{d.title}</span>
                  <span className="shrink-0 text-xs text-slate-400">{displayName(byId.get(d.created_by ?? ""))}</span>
                </button>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </div>
  );
}
