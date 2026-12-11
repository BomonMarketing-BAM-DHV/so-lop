"use client";
// Cổng sinh viên: Bảng tin lớp (tin giảng viên đăng) + Lịch học (ngày, giờ, phòng, nội dung từng buổi, buổi nghỉ / bù).
import { Pin } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { fetchPosts, postTime, type Post } from "@/lib/posts";
import { shortDate, slotText, todayVN } from "@/lib/schedule";
import { sb, viError } from "@/lib/supabase/client";
import { Badge, Card, cx, ErrorText, Spinner } from "../ui";
import type { MyClass } from "./portal";

export function StudentNews({ cls }: { cls: MyClass }) {
  const [posts, setPosts] = useState<Post[] | null>(null);
  const [err, setErr] = useState("");
  const load = useCallback(async () => {
    try {
      setPosts(await fetchPosts(cls.class_id));
    } catch (e) {
      setErr(viError(e));
      setPosts([]);
    }
  }, [cls.class_id]);
  useEffect(() => {
    Promise.resolve().then(load);
  }, [load]);

  if (!posts) return <Spinner />;
  if (err && !/SQL/.test(err)) return <ErrorText>{err}</ErrorText>;
  if (!posts.length) return <Card className="p-5 text-sm text-slate-300">Chưa có thông báo nào từ giảng viên.</Card>;
  return (
    <div className="space-y-2">
      {posts.map((p) => (
        <Card key={p.id} className={cx("p-4", p.pinned && "ring-1 ring-violet-300/30")}>
          <div className="mb-1 flex items-center gap-2 text-xs text-slate-400">
            {p.pinned && <Badge tone="violet"><Pin size={11} aria-hidden /> Ghim</Badge>}
            {postTime(p.created_at)}
          </div>
          <p className="whitespace-pre-wrap text-sm text-slate-100">{p.body}</p>
        </Card>
      ))}
    </div>
  );
}

type Sess = {
  id: string; no: number; date: string | null; room: string | null; start_time: string | null; end_time: string | null;
  period_from: number | null; period_to: number | null; note: string | null; topic?: string | null;
  class_schedules: { period_from: number | null; period_to: number | null; start_time: string | null; end_time: string | null; room: string | null } | null;
};

export function StudentSchedule({ cls }: { cls: MyClass }) {
  const [rows, setRows] = useState<Sess[] | null>(null);
  const [err, setErr] = useState("");
  const load = useCallback(async () => {
    const base = "id, no, date, room, start_time, end_time, period_from, period_to, note, class_schedules(period_from, period_to, start_time, end_time, room)";
    let r = await sb().from("sessions").select(`${base}, topic`).eq("class_id", cls.class_id).order("no");
    if (r.error) r = (await sb().from("sessions").select(base).eq("class_id", cls.class_id).order("no")) as typeof r; // chưa có cột nội dung (0017)
    if (r.error) return setErr(viError(r.error));
    setRows((r.data ?? []) as unknown as Sess[]);
  }, [cls.class_id]);
  useEffect(() => {
    Promise.resolve().then(load);
  }, [load]);

  if (err) return <ErrorText>{err}</ErrorText>;
  if (!rows) return <Spinner />;
  if (!rows.some((s) => s.date)) return <Card className="p-5 text-sm text-slate-300">Giảng viên chưa xếp lịch học cho lớp này.</Card>;
  const today = todayVN();
  const next = rows.find((s) => s.date && s.date >= today);
  return (
    <Card dense className="overflow-hidden">
      <ul className="divide-y divide-white/[0.06]">
        {rows.map((s) => {
          const fixed = s.class_schedules;
          const when = slotText({
            period_from: s.period_from ?? fixed?.period_from ?? null, period_to: s.period_to ?? fixed?.period_to ?? null,
            start_time: s.start_time ?? fixed?.start_time ?? null, end_time: s.end_time ?? fixed?.end_time ?? null, room: s.room ?? fixed?.room ?? null,
          });
          const past = !!s.date && s.date < today;
          const isNext = next?.id === s.id;
          return (
            <li key={s.id} className={cx("px-4 py-2.5 text-sm", past && "opacity-60", isNext && "bg-cyan-400/[0.07]")}>
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                <b>Buổi {s.no}</b>
                <span className="tabular-nums text-slate-300">{s.date ? shortDate(s.date) : "Chưa có ngày"}</span>
                {isNext && <Badge tone="cyan">Buổi tới</Badge>}
                {when && <span className="text-xs text-slate-400">{when}</span>}
              </div>
              {s.note && <div className="text-xs text-amber-200">{s.note}</div>}
              {s.topic && <div className="text-slate-200">{s.topic}</div>}
            </li>
          );
        })}
      </ul>
    </Card>
  );
}
