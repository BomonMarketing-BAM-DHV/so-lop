"use client";
// "Nhập phân công từ file (AI)": ảnh / PDF / Word / Excel phân công của khoa → AI đọc → xem trước, chọn GV → lưu vào học kỳ bộ môn.
// Chỉ trưởng / phó bộ môn hoặc quản trị. Lưu qua dept_import_sections (trùng mã môn / mã lớp thì cập nhật, không xoá gì).
import { Check, Sparkles } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { aiEnabled, postAi, type AiFile } from "@/lib/ai-client";
import { matchLecturer, slotsLabel, type Slot } from "@/lib/assignment-ai";
import { shortDate } from "@/lib/schedule";
import { sb, viError } from "@/lib/supabase/client";
import { AiCapture } from "../ai-capture";
import { Button, Dialog, ErrorText, Notice, Select } from "../ui";
import { useDept } from "./shared";

type AiRow = {
  course_code: string | null; course_name: string; credits: number | null; section_code: string; lecturer_name: string | null;
  students: number | null; slots: Slot[]; start_date: string | null; end_date: string | null; exam_date: string | null;
  exam_form: string | null; note: string | null;
};
type Draft = AiRow & { key: number; lecturer_id: string };

export function AssignmentAiButton({ termId, onDone }: { termId: string; onDone: () => void }) {
  const { canManage } = useDept();
  const [on, setOn] = useState(false);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    aiEnabled().then(setOn);
  }, []);
  if (!on || !canManage) return null;
  return (
    <>
      <Button variant="secondary" onClick={() => setOpen(true)}><Sparkles size={15} aria-hidden /> Nhập từ file (AI)</Button>
      {open && <AssignmentAiDialog termId={termId} onClose={() => setOpen(false)} onDone={() => { setOpen(false); onDone(); }} />}
    </>
  );
}

function AssignmentAiDialog({ termId, onClose, onDone }: { termId: string; onClose: () => void; onDone: () => void }) {
  const { members, meId } = useDept();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [rows, setRows] = useState<Draft[] | null>(null);
  const [pick, setPick] = useState<Set<number>>(new Set());
  const [saving, setSaving] = useState(false);
  const active = useMemo(() => members.filter((m) => m.active), [members]);

  async function read(input: { text: string; file: AiFile | null }) {
    setBusy(true);
    setErr("");
    setRows(null);
    try {
      const r = await postAi<{ rows: AiRow[] }>("/api/ai/assignment", { term_id: termId, text: input.text, file: input.file && { mime: input.file.mime, base64: input.file.base64 } });
      const d = r.rows.map((x, key) => ({ ...x, key, lecturer_id: matchLecturer(x.lecturer_name, active) ?? "" }));
      setRows(d);
      setPick(new Set(d.map((x) => x.key)));
      if (!d.length) setErr("AI không thấy lớp học phần nào trong nội dung này.");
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
    const list = rows.filter((x) => pick.has(x.key)).map((x) => ({
      course_code: x.course_code, course_name: x.course_name, credits: x.credits, section_code: x.section_code,
      lecturer_id: x.lecturer_id || null, lecturer_name: x.lecturer_id ? null : x.lecturer_name, students: x.students,
      schedule: x.slots, start_date: x.start_date, end_date: x.end_date, exam_date: x.exam_date, exam_form: x.exam_form, note: x.note,
    }));
    const { error } = await sb().rpc("dept_import_sections", { p_term: termId, p_rows: list });
    setSaving(false);
    if (error) return setErr(/dept_import_sections/.test(error.message) ? "Database chưa được nâng cấp: chạy file SQL của đợt này trên Supabase trước." : viError(error));
    onDone();
  }

  const n = rows?.filter((x) => pick.has(x.key)).length ?? 0;
  const matched = rows?.filter((x) => x.lecturer_id).length ?? 0;
  const setRow = (key: number, patch: Partial<Draft>) => setRows((xs) => xs && xs.map((x) => (x.key === key ? { ...x, ...patch } : x)));
  const toggle = (key: number, on: boolean) => setPick((s) => { const t = new Set(s); if (on) t.add(key); else t.delete(key); return t; });

  return (
    <Dialog open wide onClose={onClose} title="Nhập phân công giảng dạy từ file (AI)">
      <div className="space-y-3">
        <AiCapture docs busy={busy} onSubmit={read} submitLabel="Đọc phân công"
          placeholder={"Chọn file phân công của khoa (ảnh chụp, PDF, Word, Excel), dán ảnh chụp màn hình (Ctrl/⌘+V), hoặc dán bảng.\nAI đọc: môn, mã lớp, giảng viên, sĩ số, lịch học (thứ, tiết, phòng), ngày thi."} />
        {rows && rows.length > 0 && (
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <span className="font-medium">AI đọc được {rows.length} lớp · {matched} lớp khớp giảng viên trong bộ môn.</span>
              <Button variant="ghost" className="ml-auto px-2 text-xs" onClick={() => setPick(new Set(rows.filter((x) => x.lecturer_id).map((x) => x.key)))}>Chỉ chọn lớp của bộ môn</Button>
              <Button variant="ghost" className="px-2 text-xs" onClick={() => setPick(new Set(rows.map((x) => x.key)))}>Chọn tất cả</Button>
            </div>
            <div className="max-h-[50vh] overflow-auto rounded-xl ring-1 ring-white/10">
              <table className="w-full min-w-[720px] text-left text-sm">
                <thead className="sticky top-0 bg-galaxy-panel text-xs text-slate-400">
                  <tr><th className="w-8 p-2" /><th className="p-2 font-normal">Môn</th><th className="p-2 font-normal">Lớp</th><th className="p-2 font-normal">Giảng viên</th>
                    <th className="p-2 font-normal">Sĩ số</th><th className="p-2 font-normal">Lịch học</th><th className="p-2 font-normal">Ngày thi</th></tr>
                </thead>
                <tbody>
                  {rows.map((x) => (
                    <tr key={x.key} className="border-t border-white/5 align-top">
                      <td className="p-2"><input type="checkbox" className="h-4 w-4 accent-cyan-400" checked={pick.has(x.key)} aria-label={`Nhập lớp ${x.section_code}`} onChange={(e) => toggle(x.key, e.target.checked)} /></td>
                      <td className="p-2"><span className="font-mono text-xs text-cyan-100">{x.course_code ?? "—"}</span> {x.course_name}{x.credits ? <span className="text-xs text-slate-400"> · {x.credits} TC</span> : null}</td>
                      <td className="p-2 font-mono">{x.section_code}</td>
                      <td className="p-2">
                        <Select value={x.lecturer_id} onChange={(e) => setRow(x.key, { lecturer_id: e.target.value })} aria-label={`Giảng viên lớp ${x.section_code}`} className="py-1 text-sm">
                          <option value="">{x.lecturer_name ? `${x.lecturer_name} (ghi tên)` : "— Chưa phân công —"}</option>
                          {active.map((m) => <option key={m.user_id} value={m.user_id}>{m.full_name || m.email}{m.user_id === meId ? " (tôi)" : ""}</option>)}
                        </Select>
                        {x.lecturer_name && !x.lecturer_id && <p className="mt-0.5 text-xs text-amber-200">Không khớp thành viên bộ môn: chọn tay hoặc để ghi tên.</p>}
                      </td>
                      <td className="p-2 tabular-nums">{x.students ?? ""}</td>
                      <td className="p-2 text-xs">{slotsLabel(x.slots) || <span className="text-slate-500">—</span>}{x.start_date && <div className="text-slate-400">từ {shortDate(x.start_date)}{x.end_date ? ` đến ${shortDate(x.end_date)}` : ""}</div>}</td>
                      <td className="p-2 text-xs tabular-nums">{x.exam_date ? shortDate(x.exam_date) : ""}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Notice>Lưu vào học kỳ này: môn / lớp đã có (trùng mã) thì cập nhật, không xoá gì. Sau đó mỗi giảng viên bấm “Tạo các lớp của tôi” để có lớp trong Sổ lớp với lịch học điền sẵn.</Notice>
          </div>
        )}
        <ErrorText>{err}</ErrorText>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>Đóng</Button>
          {rows && <Button onClick={save} disabled={saving || n === 0}><Check size={15} /> {saving ? "Đang lưu…" : `Lưu ${n} lớp vào phân công`}</Button>}
        </div>
      </div>
    </Dialog>
  );
}
