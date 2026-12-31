"use client";
// Tab "Buổi học": ngày, giờ / phòng, nội dung từng buổi (sửa tay, tự lưu khi rời ô) + đề cương bằng AI + soạn thông báo.
import { BookOpenText, UserRoundPlus, X } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { aiEnabled } from "@/lib/ai-client";
import { shortDate } from "@/lib/schedule";
import { sb, viError } from "@/lib/supabase/client";
import type { ClassRow } from "@/lib/types";
import { NoticeAiButton } from "./notice-ai";
import { SyllabusAiDialog, type Sess } from "./syllabus-ai";
import { clearSubstitute, fetchSubstitutions, personName, setSubstitute, type SubTarget, type Substitution } from "@/lib/substitutes";
import { Button, Card, cx, ErrorText, Dialog, Field, Input, LoadError, Notice, Select, Spinner } from "./ui";
import { xhWord } from "@/lib/xung-ho";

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
  const [subs, setSubs] = useState<Map<string, Substitution>>(new Map());
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [asking, setAsking] = useState(false);

  const loadSubs = useCallback(() => {
    fetchSubstitutions(null, null).then(
      (xs) => setSubs(new Map(xs.filter((x) => x.role === "out" && x.class_id === cls.id).map((x) => [x.session_id, x]))),
      () => {},
    );
  }, [cls.id]);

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
    Promise.resolve().then(loadSubs);
    aiEnabled().then(setAi);
  }, [load, loadSubs]);

  function toggle(id: string) {
    setPicked((p) => {
      const n = new Set(p);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  }

  async function cancelSub(id: string) {
    setErr("");
    try {
      await clearSubstitute([id]);
      loadSubs();
    } catch (e) {
      setErr(viError(e as Error));
    }
  }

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
          <Button variant="secondary" disabled={!picked.size} onClick={() => { setOk(""); setAsking(true); }}
            title={picked.size ? "" : "Tick ô trước các buổi cần nhờ"}>
            <UserRoundPlus size={15} aria-hidden /> Nhờ dạy thay{picked.size ? ` (${picked.size} buổi)` : ""}
          </Button>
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
            <label className="col-span-4 flex cursor-pointer items-start gap-2 tabular-nums sm:col-span-2">
              <input type="checkbox" checked={picked.has(s.id)} onChange={() => toggle(s.id)} className="mt-0.5 h-5 w-5 shrink-0 accent-violet-400"
                aria-label={`Chọn buổi ${s.no} để nhờ dạy thay`} />
              <span>
                <b>Buổi {s.no}</b>
                <span className="block text-xs text-slate-400">{s.date ? shortDate(s.date) : "Chưa có ngày"}</span>
              </span>
            </label>
            <div className="col-span-8 text-xs text-slate-300 sm:col-span-3">
              {[s.start_time ? `${hm(s.start_time)}–${hm(s.end_time)}` : null, s.room].filter(Boolean).join(" · ") || <span className="text-slate-500">Theo lịch cố định</span>}
              {s.note && <div className="text-amber-200">{s.note}</div>}
              {subs.get(s.id) && (
                <div className="flex items-center gap-1 text-violet-200">
                  <span>Dạy thay: {subs.get(s.id)!.other_name}{subs.get(s.id)!.marked ? ` · đã điểm danh ${subs.get(s.id)!.marked}` : ""}</span>
                  <button className="rounded p-1 text-slate-400 hover:bg-white/10 hover:text-slate-100" onClick={() => cancelSub(s.id)} aria-label={`Huỷ nhờ dạy thay buổi ${s.no}`}><X size={13} /></button>
                </div>
              )}
            </div>
            <div className="col-span-12 sm:col-span-7">
              <Input key={`${s.id}:${s.topic ?? ""}`} defaultValue={s.topic ?? ""} disabled={noTopic} placeholder="Nội dung buổi học…" aria-label={`Nội dung buổi ${s.no}`}
                className={cx("py-1", flash === s.id && "ring-2 ring-emerald-400/50")} onBlur={(e) => saveTopic(s, e.target.value)} />
            </div>
          </div>
        ))}
        {!rows.length && <p className="p-4 text-sm text-slate-400">Lớp chưa có buổi học. Vào Cài đặt để xếp lịch.</p>}
      </Card>
      {asking && (
        <SubstituteDialog sessions={rows.filter((r) => picked.has(r.id))} onClose={() => setAsking(false)}
          onDone={(m) => { setAsking(false); setPicked(new Set()); setOk(m); loadSubs(); }} />
      )}
      {open && <SyllabusAiDialog classId={cls.id} sessions={rows} onClose={() => setOpen(false)} onSaved={(m) => { setOpen(false); setOk(m); load(); }} />}
    </div>
  );
}

function SubstituteDialog({ sessions, onClose, onDone }: { sessions: Row[]; onClose: () => void; onDone: (msg: string) => void }) {
  const [targets, setTargets] = useState<SubTarget[] | null>(null);
  const [to, setTo] = useState("");
  const [note, setNote] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    sb().rpc("class_transfer_targets").then(({ data, error }) => (error ? setErr(viError(error)) : setTargets((data ?? []) as SubTarget[])));
  }, []);
  const who = targets?.find((t) => t.user_id === to);

  async function go() {
    if (!who) return;
    setBusy(true);
    setErr("");
    try {
      await setSubstitute(sessions.map((s) => s.id), to, note);
      onDone(`Đã nhờ ${personName(who)} dạy thay ${sessions.length} buổi. ${personName(who)} nhận chuông thông báo, thấy buổi trên Thời khoá biểu và điểm danh được.`);
    } catch (e) {
      setErr(viError(e as Error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open onClose={onClose} title="Nhờ dạy thay">
      <div className="space-y-3">
        <p className="text-sm text-slate-300">
          {sessions.map((s) => `Buổi ${s.no}${s.date ? ` (${shortDate(s.date)})` : ""}`).join(", ")}
        </p>
        <Field label="Giảng viên dạy thay" hint={`Giảng viên cùng bộ môn đã có tài khoản Sổ lớp. Người dạy thay chỉ xem danh sách, điểm danh và ghi nội dung đúng các buổi này; lớp vẫn là của ${xhWord()}.`}>
          <Select value={to} onChange={(e) => setTo(e.target.value)}>
            <option value="">Chọn giảng viên…</option>
            {(targets ?? []).map((t) => <option key={t.user_id} value={t.user_id}>{personName(t)}{t.full_name ? ` · ${t.email}` : ""}</option>)}
          </Select>
        </Field>
        <Field label="Lời nhắn (không bắt buộc)">
          <Input value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} placeholder="Vd: dạy chương 1, slide trong nhóm Zalo" />
        </Field>
        <ErrorText>{err}</ErrorText>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>Huỷ</Button>
          <Button disabled={!who || busy} onClick={go}><UserRoundPlus size={15} /> {busy ? "Đang lưu…" : who ? `Nhờ ${personName(who)}` : "Nhờ dạy thay"}</Button>
        </div>
      </div>
    </Dialog>
  );
}
