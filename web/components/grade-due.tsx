"use client";
// Hạn nộp điểm (0016): thẻ "Thi & nộp điểm" ở Cài đặt lớp, và bảng quy định hạn nộp điểm (trường × hình thức thi).
import { FileCheck2, Plus, Scale, Trash2 } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { dmy } from "@/lib/schedule";
import { computeGradeDue, EXAM_FORMS, examFormLabel, fetchGradeRules, ruleText, type ExamForm, type GradeRule } from "@/lib/grade-due";
import { SCHOOLS } from "@/lib/brand";
import { sb, viError } from "@/lib/supabase/client";
import type { ClassRow } from "@/lib/types";
import { Button, Card, ErrorText, FoldCard, Field, Input, Notice, Select, Textarea } from "./ui";

/** Ngày thi + hình thức thi của 1 lớp → hạn nộp điểm (tự tính, hoặc ghi tay). */
export function ExamCard({ cls, onSaved }: { cls: ClassRow; onSaved: (p: Partial<ClassRow>) => void }) {
  const [exam, setExam] = useState(cls.exam_date ?? "");
  const [form, setForm] = useState(cls.exam_form ?? "");
  const [override, setOverride] = useState(cls.grade_due_override ?? "");
  const [auto, setAuto] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [info, setInfo] = useState("");
  // Cơ cấu đánh giá theo ĐCCT (0052). Đọc riêng để lớp vẫn mở được khi chưa chạy file nâng cấp: null = chưa có cột.
  const [note, setNote] = useState<string | null>(null);
  const [noteSaved, setNoteSaved] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    sb().from("classes").select("exam_note").eq("id", cls.id).maybeSingle().then(({ data, error }) => {
      if (!alive || error) return;
      const v = ((data as { exam_note?: string | null } | null)?.exam_note ?? "") as string;
      setNote(v);
      setNoteSaved(v);
    });
    return () => {
      alive = false;
    };
  }, [cls.id]);
  useEffect(() => {
    let alive = true;
    computeGradeDue(cls.school, form || null, exam || null).then((d) => alive && setAuto(d));
    return () => {
      alive = false;
    };
  }, [cls.school, form, exam]);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr("");
    setInfo("");
    const patch = { exam_date: exam || null, exam_form: form || null, grade_due_override: override || null };
    const { error } = await sb().from("classes").update(patch).eq("id", cls.id);
    if (error) {
      setBusy(false);
      return setErr(viError(error));
    }
    if (note !== null && note.trim() !== (noteSaved ?? "").trim()) {
      const v = note.trim() || null;
      const r = await sb().from("classes").update({ exam_note: v }).eq("id", cls.id);
      if (r.error) {
        setBusy(false);
        onSaved(patch);
        return setErr(`Đã lưu ngày thi, chưa lưu được cơ cấu đánh giá: ${viError(r.error)}`);
      }
      setNoteSaved(v ?? "");
    }
    setBusy(false);
    onSaved(patch);
    setInfo("Đã lưu. Hạn nộp điểm hiện trên Thời khoá biểu, Dashboard và link lịch xuất; app nhắc trước 3 ngày và 1 ngày.");
  }
  const due = override || auto;
  return (
    <FoldCard icon={FileCheck2} title="Thi & hạn nộp điểm" defaultOpen={!due} summary={due ? `Hạn nộp điểm ${dmy(due)}` : "Chưa có ngày thi"}
      hint={<>Nhập ngày thi và hình thức thi, app tự tính hạn nộp điểm cuối kỳ theo quy định của {cls.school || "trường"}
        {" "}(quy định chỉnh ở Bộ môn → Học kỳ & phân công → Hạn nộp điểm).</>}>
      <form onSubmit={save} className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Ngày thi"><Input type="date" value={exam} onChange={(e) => setExam(e.target.value)} /></Field>
          <Field label="Hình thức thi">
            <Select value={form} onChange={(e) => setForm(e.target.value)}>
              <option value="">— Chọn —</option>
              {EXAM_FORMS.map((f) => <option key={f.k} value={f.k}>{f.label}</option>)}
            </Select>
          </Field>
        </div>
        <div className="rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2 text-sm">
          {due ? (
            <>Hạn nộp điểm: <b className="text-rose-200">{dmy(due)}</b>{override ? " (ghi tay)" : " (theo quy định)"}</>
          ) : exam && form ? (
            <span className="text-amber-200">Chưa có quy định cho “{examFormLabel(form)}” của {cls.school || "trường này"}. Ghi tay hạn bên dưới, hoặc nhờ quản trị / trưởng bộ môn thêm quy định.</span>
          ) : (
            <span className="text-slate-400">Nhập ngày thi + hình thức thi để tính hạn.</span>
          )}
        </div>
        {note !== null && (
          <Field label="Cơ cấu đánh giá (theo ĐCCT)" hint="Hình thức giữa kỳ, tỷ trọng quá trình / cuối kỳ, thời gian làm bài, điểm còn chờ chốt. Chỉ để ghi nhớ, không đổi cách tính điểm.">
            <Textarea rows={4} maxLength={2000} value={note} onChange={(e) => setNote(e.target.value)}
              placeholder="Vd: Quá trình 50%: chuyên cần 20%, bài tập nhóm 40%, giữa kỳ 40% (tự luận 60 phút). Cuối kỳ 50%: tự luận 90 phút." />
          </Field>
        )}
        <Field label="Ghi tay hạn nộp điểm (tuỳ chọn)" hint="Khi văn phòng khoa báo hạn khác quy định. Để trống: dùng hạn tự tính.">
          <Input type="date" value={override} onChange={(e) => setOverride(e.target.value)} />
        </Field>
        <ErrorText>{err}</ErrorText>
        <Notice>{info}</Notice>
        <Button type="submit" disabled={busy}>{busy ? "Đang lưu…" : "Lưu"}</Button>
      </form>
    </FoldCard>
  );
}

/** Bảng quy định hạn nộp điểm. Ai cũng xem; quản trị / trưởng, phó bộ môn sửa. */
export function GradeRulesPanel() {
  const [rules, setRules] = useState<GradeRule[] | null>(null);
  const [canEdit, setCanEdit] = useState(false);
  const [err, setErr] = useState("");
  const [draft, setDraft] = useState({ school: SCHOOLS[0] ?? "", form: "tap_trung" as ExamForm, days: "10", business: true, note: "" });
  const load = useCallback(async () => {
    try {
      setRules(await fetchGradeRules());
    } catch (e) {
      setErr(viError(e));
    }
  }, []);
  useEffect(() => {
    Promise.resolve().then(load);
    sb().rpc("can_edit_grade_rules").then(({ data }) => setCanEdit(data === true));
  }, [load]);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    setErr("");
    const days = Number(draft.days);
    if (!Number.isInteger(days) || days < 0 || days > 120) return setErr("Số ngày từ 0 đến 120.");
    const { error } = await sb().from("grade_rules").insert({ school: draft.school.trim(), exam_form: draft.form, days, business_days: draft.business, note: draft.note.trim() || null });
    if (error) return setErr(/grade_rules_unique/.test(error.message) ? "Đã có quy định cho trường + hình thức này. Sửa dòng đó trong bảng." : viError(error));
    setDraft((d) => ({ ...d, note: "" }));
    load();
  }
  /** Mẫu ĐH Văn Hiến theo thư văn phòng khoa (12/2026): GV kiểm lại rồi sửa trong bảng nếu khác. */
  async function fillVanHien() {
    setErr("");
    const school = SCHOOLS[0];
    const note = "Mẫu theo thư văn phòng khoa 12/2026, kiểm lại";
    const { error } = await sb().from("grade_rules").insert([
      { school, exam_form: "tieu_luan", days: 10, business_days: true, note },
      { school, exam_form: "tap_trung", days: 15, business_days: true, note },
      { school, exam_form: "van_dap", days: 0, business_days: true, note },
    ]);
    if (error) return setErr(/grade_rules_unique/.test(error.message) ? "Đã có quy định cho Văn Hiến. Sửa trong bảng." : viError(error));
    load();
  }
  async function update(r: GradeRule, patch: Partial<GradeRule>) {
    setRules((l) => l?.map((x) => (x.id === r.id ? { ...x, ...patch } : x)) ?? l);
    const { error } = await sb().from("grade_rules").update(patch).eq("id", r.id);
    if (error) {
      setErr(viError(error));
      load();
    }
  }
  async function remove(r: GradeRule) {
    if (!confirm(`Xoá quy định “${r.school || "Mọi trường"} · ${examFormLabel(r.exam_form)}”?`)) return;
    const { error } = await sb().from("grade_rules").delete().eq("id", r.id);
    if (error) return setErr(viError(error));
    load();
  }

  return (
    <Card className="space-y-3 p-4">
      <div>
        <h3 className="flex items-center gap-2 font-semibold"><Scale size={18} className="text-cyan-300" aria-hidden /> Quy định hạn nộp điểm</h3>
        <p className="mt-1 text-xs text-slate-400">
          Hạn nộp điểm cuối kỳ = ngày thi + số ngày theo quy định của trường và hình thức thi. Áp cho mọi lớp có nhập ngày thi
          (Cài đặt lớp, và lớp trong phân công bộ môn). “Ngày làm việc” bỏ thứ 7, chủ nhật (chưa trừ ngày lễ). Trường để trống = áp cho mọi trường chưa có quy định riêng.
          {!canEdit && " Chỉ quản trị và trưởng / phó bộ môn sửa được."}
        </p>
      </div>
      {!rules ? <p className="text-sm text-slate-400">Đang tải…</p> : rules.length === 0 ? (
        <div className="space-y-2">
          <p className="text-sm text-amber-200">Chưa có quy định nào, nên app chưa tự tính được hạn nộp điểm.</p>
          {canEdit && (
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="secondary" onClick={fillVanHien}><Plus size={15} /> Điền mẫu ĐH Văn Hiến</Button>
              <span className="text-xs text-slate-400">Tiểu luận 10, thi tập trung 15 ngày làm việc, vấn đáp nộp ngay (theo thư văn phòng khoa). Hùng Vương thêm khi có quy định.</span>
            </div>
          )}
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[560px] text-sm">
            <thead className="text-left text-xs text-slate-400">
              <tr><th className="py-1 pr-2">Trường</th><th className="pr-2">Hình thức thi</th><th className="pr-2">Số ngày</th><th className="pr-2">Cách tính</th><th className="pr-2">Ghi chú</th><th /></tr>
            </thead>
            <tbody className="divide-y divide-white/[0.06]">
              {rules.map((r) => (
                <tr key={r.id}>
                  <td className="py-1.5 pr-2">{r.school || <span className="text-slate-400">Mọi trường</span>}</td>
                  <td className="pr-2">{examFormLabel(r.exam_form)}</td>
                  <td className="w-20 pr-2">
                    {canEdit ? <Input type="number" min={0} max={120} defaultValue={r.days} aria-label="Số ngày" className="py-1"
                      onBlur={(e) => Number(e.target.value) !== r.days && update(r, { days: Number(e.target.value) })} /> : r.days}
                  </td>
                  <td className="pr-2">
                    {canEdit ? (
                      <Select value={r.business_days ? "1" : "0"} onChange={(e) => update(r, { business_days: e.target.value === "1" })} className="py-1" aria-label="Cách tính">
                        <option value="1">Ngày làm việc</option><option value="0">Ngày lịch</option>
                      </Select>
                    ) : ruleText(r)}
                  </td>
                  <td className="pr-2 text-xs text-slate-400">{r.note}</td>
                  <td>{canEdit && <button onClick={() => remove(r)} className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-rose-300" aria-label="Xoá quy định"><Trash2 size={14} /></button>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {canEdit && (
        <form onSubmit={add} className="grid items-end gap-2 sm:grid-cols-[1fr_1fr_5rem_9rem_1fr_auto]">
          <Field label="Trường">
            <Input value={draft.school} onChange={(e) => setDraft({ ...draft, school: e.target.value })} list="grade-rule-schools" placeholder="Để trống = mọi trường" />
            <datalist id="grade-rule-schools">{SCHOOLS.map((s) => <option key={s} value={s} />)}</datalist>
          </Field>
          <Field label="Hình thức thi">
            <Select value={draft.form} onChange={(e) => setDraft({ ...draft, form: e.target.value as ExamForm })}>
              {EXAM_FORMS.map((f) => <option key={f.k} value={f.k}>{f.label}</option>)}
            </Select>
          </Field>
          <Field label="Số ngày"><Input type="number" min={0} max={120} value={draft.days} onChange={(e) => setDraft({ ...draft, days: e.target.value })} /></Field>
          <Field label="Cách tính">
            <Select value={draft.business ? "1" : "0"} onChange={(e) => setDraft({ ...draft, business: e.target.value === "1" })}>
              <option value="1">Ngày làm việc</option><option value="0">Ngày lịch</option>
            </Select>
          </Field>
          <Field label="Ghi chú"><Input value={draft.note} onChange={(e) => setDraft({ ...draft, note: e.target.value })} placeholder="Theo thư văn phòng khoa…" /></Field>
          <Button type="submit"><Plus size={15} /> Thêm</Button>
        </form>
      )}
      <ErrorText>{err}</ErrorText>
    </Card>
  );
}
