"use client";
// "Nhập đề cương (AI)": PDF / Word / ảnh đề cương học phần → AI chia nội dung cho từng buổi của lớp + liệt kê bài tập
// → xem trước, sửa → lưu: nội dung vào sessions.topic, bài tập mới ở trạng thái CHƯA công bố (sinh viên chưa thấy).
import { Check } from "lucide-react";
import { useState } from "react";
import { postAi, type AiFile } from "@/lib/ai-client";
import { shortDate } from "@/lib/schedule";
import { sb, viError } from "@/lib/supabase/client";
import { AiCapture } from "./ai-capture";
import { KIND_LABEL, type AsgKind } from "./assignments-tab";
import { Button, Dialog, ErrorText, Input, Notice, Select } from "./ui";
import { Xh } from "./xh";

export type Sess = { id: string; no: number; date: string | null; topic: string | null };
type AiAsg = { title: string; description: string | null; kind: AsgKind; mode: "file" | "offline"; due_session_no: number | null; due_date: string | null; is_graded: boolean };
type Draft = { course_name: string | null; sessions: { no: number; topic: string }[]; assignments: AiAsg[] };
type SessRow = { no: number; id: string; date: string | null; old: string | null; topic: string; on: boolean };
type AsgRow = AiAsg & { key: number; due: string; on: boolean };

/** Hạn: ngày ghi rõ > ngày của buổi nộp. */
export function dueOf(a: { due_date: string | null; due_session_no: number | null }, sessions: Pick<Sess, "no" | "date">[]) {
  return a.due_date ?? (a.due_session_no ? sessions.find((s) => s.no === a.due_session_no)?.date ?? "" : "");
}

export function SyllabusAiDialog({ classId, sessions, onClose, onSaved }: { classId: string; sessions: Sess[]; onClose: () => void; onSaved: (msg: string) => void }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [rows, setRows] = useState<SessRow[] | null>(null);
  const [asgs, setAsgs] = useState<AsgRow[]>([]);
  const [saving, setSaving] = useState(false);

  async function read(input: { text: string; file: AiFile | null }) {
    setBusy(true);
    setErr("");
    setRows(null);
    try {
      const d = await postAi<Draft>("/api/ai/syllabus", { class_id: classId, text: input.text, file: input.file && { mime: input.file.mime, base64: input.file.base64 } });
      const byNo = new Map(d.sessions.map((x) => [x.no, x.topic]));
      setRows(sessions.filter((s) => byNo.has(s.no)).map((s) => ({ no: s.no, id: s.id, date: s.date, old: s.topic, topic: byNo.get(s.no) as string, on: true })));
      setAsgs(d.assignments.map((a, key) => ({ ...a, key, due: dueOf(a, sessions), on: true })));
      if (!d.sessions.length && !d.assignments.length) setErr("AI không đọc được nội dung buổi học nào từ đề cương này.");
    } catch (e) {
      setErr(viError(e));
    } finally {
      setBusy(false);
    }
  }

  async function save() {
    if (!rows) return;
    setSaving(true);
    setErr("");
    try {
      const c = sb();
      const ss = rows.filter((r) => r.on && r.topic.trim());
      for (const r of ss) {
        const { error } = await c.from("sessions").update({ topic: r.topic.trim() }).eq("id", r.id);
        if (error) throw /topic/.test(error.message) ? new Error("Database chưa được nâng cấp: chạy file SQL của đợt này trên Supabase trước.") : error;
      }
      const list = asgs.filter((a) => a.on && a.title.trim());
      if (list.length) {
        const { data: last } = await c.from("assignments").select("no").eq("class_id", classId).order("no", { ascending: false }).limit(1);
        let no = (last?.[0]?.no as number | undefined) ?? 0;
        const { error } = await c.from("assignments").insert(list.map((a) => ({
          class_id: classId, no: ++no, title: a.title.trim(), description: a.description, kind: a.kind, mode: a.mode,
          due_at: a.due ? `${a.due}T23:59:00+07:00` : null, is_graded: a.is_graded, published: false,
        })));
        if (error) throw error;
      }
      onSaved(`Đã lưu nội dung ${ss.length} buổi${list.length ? ` và tạo ${list.length} bài tập (chưa công bố: vào tab Bài tập & Form để xem lại rồi bấm Công bố)` : ""}.`);
    } catch (e) {
      setErr(viError(e));
    } finally {
      setSaving(false);
    }
  }

  const setRow = (no: number, p: Partial<SessRow>) => setRows((xs) => xs && xs.map((x) => (x.no === no ? { ...x, ...p } : x)));
  const setAsg = (key: number, p: Partial<AsgRow>) => setAsgs((xs) => xs.map((x) => (x.key === key ? { ...x, ...p } : x)));
  const nS = rows?.filter((r) => r.on).length ?? 0;
  const nA = asgs.filter((a) => a.on).length;

  return (
    <Dialog open wide onClose={onClose} title="Nhập đề cương học phần (AI)">
      <div className="space-y-3">
        <AiCapture docs busy={busy} onSubmit={read} submitLabel="Đọc đề cương"
          placeholder={"Chọn file đề cương chi tiết (PDF, Word hoặc ảnh chụp), hoặc dán phần kế hoạch giảng dạy.\nAI chia nội dung cho từng buổi của lớp và liệt kê bài tập, bài kiểm tra, tiểu luận."} />
        {rows && (
          <>
            {rows.length > 0 && (
              <section className="space-y-1.5">
                <h3 className="text-sm font-medium">Nội dung {rows.length} buổi (sửa được, bỏ tick buổi không muốn ghi đè):</h3>
                <div className="max-h-[38vh] space-y-1 overflow-auto pr-1">
                  {rows.map((r) => (
                    <div key={r.no} className="flex items-start gap-2 rounded-xl bg-white/[0.04] px-2 py-1.5 ring-1 ring-white/10">
                      <input type="checkbox" className="mt-2 h-4 w-4 accent-cyan-400" checked={r.on} onChange={(e) => setRow(r.no, { on: e.target.checked })} aria-label={`Ghi nội dung buổi ${r.no}`} />
                      <div className="w-20 shrink-0 pt-1.5 text-xs tabular-nums text-slate-300">Buổi {r.no}<div className="text-slate-500">{shortDate(r.date)}</div></div>
                      <div className="min-w-0 flex-1">
                        <Input value={r.topic} onChange={(e) => setRow(r.no, { topic: e.target.value })} aria-label={`Nội dung mới buổi ${r.no}`} className="py-1 text-sm" />
                        {r.old && r.old !== r.topic && <p className="mt-0.5 truncate text-xs text-slate-500">Đang có: {r.old}</p>}
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}
            {asgs.length > 0 && (
              <section className="space-y-1.5">
                <h3 className="text-sm font-medium">Bài tập AI tìm thấy (tạo mới, chưa công bố):</h3>
                {asgs.map((a) => (
                  <div key={a.key} className="grid grid-cols-12 items-center gap-2 rounded-xl bg-white/[0.04] p-2 ring-1 ring-white/10">
                    <input type="checkbox" className="col-span-1 h-4 w-4 accent-cyan-400" checked={a.on} onChange={(e) => setAsg(a.key, { on: e.target.checked })} aria-label={`Tạo bài ${a.title}`} />
                    <Input className="col-span-11 py-1 text-sm sm:col-span-5" value={a.title} onChange={(e) => setAsg(a.key, { title: e.target.value })} aria-label="Tên bài" />
                    <Select className="col-span-6 py-1 text-sm sm:col-span-3" value={a.kind} onChange={(e) => setAsg(a.key, { kind: e.target.value as AsgKind })} aria-label={`Ai nộp: ${a.title}`}>
                      {(Object.keys(KIND_LABEL) as AsgKind[]).map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}
                    </Select>
                    <Input type="date" className="col-span-6 py-1 text-sm sm:col-span-3" value={a.due} onChange={(e) => setAsg(a.key, { due: e.target.value })} aria-label={`Hạn nộp: ${a.title}`} />
                    <p className="col-span-12 text-xs text-slate-400">
                      {a.mode === "offline" ? "Làm / trình bày trên lớp" : "Nộp file qua app"}{a.due_session_no ? ` · buổi ${a.due_session_no}` : ""}{a.is_graded ? " · có tính điểm" : " · không tính điểm"}
                      {a.description ? ` · ${a.description}` : ""}
                      {!a.due && a.due_session_no && <span className="block text-amber-200">Buổi {a.due_session_no} chưa có ngày (lớp chưa xếp lịch): điền hạn tay, hoặc xếp lịch ở Cài đặt rồi nhập lại.</span>}
                    </p>
                  </div>
                ))}
              </section>
            )}
            {(nS > 0 || nA > 0) && <Notice>Bài tập mới ở trạng thái <b>chưa công bố</b>: sinh viên chưa thấy cho tới khi <Xh /> bấm Công bố. Bài chưa có điểm không ảnh hưởng điểm quá trình.</Notice>}
          </>
        )}
        <ErrorText>{err}</ErrorText>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>Đóng</Button>
          {rows && <Button onClick={save} disabled={saving || (nS === 0 && nA === 0)}><Check size={15} /> {saving ? "Đang lưu…" : `Lưu ${nS} buổi${nA ? ` + ${nA} bài tập` : ""}`}</Button>}
        </div>
      </div>
    </Dialog>
  );
}
