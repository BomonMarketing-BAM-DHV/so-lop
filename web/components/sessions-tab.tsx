"use client";
// Tab "Buổi học": ngày, giờ / phòng, nội dung từng buổi (sửa tay, tự lưu khi rời ô) + đề cương bằng AI + soạn thông báo.
import { BookOpenText } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { aiEnabled } from "@/lib/ai-client";
import { shortDate } from "@/lib/schedule";
import { sb, viError } from "@/lib/supabase/client";
import type { ClassRow } from "@/lib/types";
import { NoticeAiButton } from "./notice-ai";
import { SyllabusAiDialog, type Sess } from "./syllabus-ai";
import { Button, Card, cx, ErrorText, Input, LoadError, Notice, Spinner } from "./ui";

type Row = Sess & { room: string | null; start_time: string | null; end_time: string | null; note: string | null };
const hm = (t: string | null) => t?.slice(0, 5) ?? "";

export function SessionsTab({ cls }: { cls: ClassRow }) {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [noTopic, setNoTopic] = useState(false);
  const [err, setErr] = useState("");
  const [ok, setOk] = useState("");
  const [ai, setAi] = useState(false);
  const [open, setOpen] = useState(false);
  const [flash, setFlash] = useState<string | null>(null);

  const load = useCallback(async () => {
    let r = await sb().from("sessions").select("id, no, date, room, start_time, end_time, note, topic").eq("class_id", cls.id).order("no");
    if (r.error) {
      // chưa chạy nâng cấp 0017: chưa có cột nội dung
      r = (await sb().from("sessions").select("id, no, date, room, start_time, end_time, note").eq("class_id", cls.id).order("no")) as typeof r;
      setNoTopic(true);
    }
    if (r.error) return setErr(viError(r.error));
    setRows((r.data ?? []) as Row[]);
  }, [cls.id]);

  useEffect(() => {
    Promise.resolve().then(load);
    aiEnabled().then(setAi);
  }, [load]);

  async function saveTopic(s: Row, v: string) {
    const topic = v.trim() || null;
    if (topic === (s.topic ?? null)) return;
    setRows((xs) => xs && xs.map((x) => (x.id === s.id ? { ...x, topic } : x)));
    const { error } = await sb().from("sessions").update({ topic }).eq("id", s.id);
    if (error) {
      setErr(viError(error));
      return load();
    }
    setFlash(s.id);
    setTimeout(() => setFlash((f) => (f === s.id ? null : f)), 800);
  }

  if (!rows) return err ? <LoadError>{err}</LoadError> : <Spinner />;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-sm text-slate-300">{rows.length} buổi · nội dung buổi hiện trong tab này; sửa trực tiếp, rời ô là tự lưu.</p>
        <div className="ml-auto flex flex-wrap gap-2">
          <NoticeAiButton classId={cls.id} />
          {ai && !noTopic && <Button onClick={() => { setOk(""); setOpen(true); }}><BookOpenText size={15} aria-hidden /> Nhập đề cương (AI)</Button>}
        </div>
      </div>
      {noTopic && <Notice>Muốn ghi nội dung từng buổi: chạy file SQL nâng cấp của đợt này trên Supabase (thầy quản trị làm 1 lần).</Notice>}
      {ok && <Notice>{ok}</Notice>}
      <ErrorText>{err}</ErrorText>
      <Card dense className="divide-y divide-white/[0.06]">
        {rows.map((s) => (
          <div key={s.id} className="grid grid-cols-12 items-center gap-2 px-3 py-2 text-sm">
            <div className="col-span-4 tabular-nums sm:col-span-2">
              <b>Buổi {s.no}</b>
              <div className="text-xs text-slate-400">{s.date ? shortDate(s.date) : "Chưa có ngày"}</div>
            </div>
            <div className="col-span-8 text-xs text-slate-300 sm:col-span-3">
              {[s.start_time ? `${hm(s.start_time)}–${hm(s.end_time)}` : null, s.room].filter(Boolean).join(" · ") || <span className="text-slate-500">Theo lịch cố định</span>}
              {s.note && <div className="text-amber-200">{s.note}</div>}
            </div>
            <div className="col-span-12 sm:col-span-7">
              <Input key={`${s.id}:${s.topic ?? ""}`} defaultValue={s.topic ?? ""} disabled={noTopic} placeholder="Nội dung buổi học…" aria-label={`Nội dung buổi ${s.no}`}
                className={cx("py-1", flash === s.id && "ring-2 ring-emerald-400/50")} onBlur={(e) => saveTopic(s, e.target.value)} />
            </div>
          </div>
        ))}
        {!rows.length && <p className="p-4 text-sm text-slate-400">Lớp chưa có buổi học. Vào Cài đặt để xếp lịch.</p>}
      </Card>
      {open && <SyllabusAiDialog classId={cls.id} sessions={rows} onClose={() => setOpen(false)} onSaved={(m) => { setOpen(false); setOk(m); load(); }} />}
    </div>
  );
}
