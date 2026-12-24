"use client";
// Tab "Học kỳ & phân công" của bộ môn (0012): phân công giảng dạy (môn → lớp → giảng viên),
// đầu việc của học kỳ, bảng tiến độ (đầu việc × môn / lớp) có tick hoàn thành.
import { BookPlus, CalendarRange, Check, ClipboardList, FileCheck2, Pencil, Plus, RefreshCw, Trash2, Users, Wand2 } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { fromVNInput, toVNInput, vnDateTime } from "@/lib/datetime";
import {
  cellKey, displayName, isOverdue, SCOPE_LABEL, taskProgress, workload,
  type Category, type CheckItem, type Milestone, type MilestoneScope, type Offering, type Section, type Task, type Term,
} from "@/lib/dept";
import { sb, viError } from "@/lib/supabase/client";
import { Badge, Button, Card, cx, Dialog, ErrorText, Field, Input, LoadError, Notice, ScrollTabs, Select, Spinner, Textarea } from "../ui";
import { CatalogWarning, CoursePicker } from "../course-picker";
import { GradeRulesPanel } from "../grade-due";
import { computeGradeDue, EXAM_FORMS } from "@/lib/grade-due";
import { SCHOOLS } from "@/lib/brand";
import { dmy } from "@/lib/schedule";
import { slotsLabel } from "@/lib/assignment-ai";
import { AssignmentAiButton } from "./assignment-ai";
import { CreateMyClassesButton } from "./my-classes-bulk";
import { Avatar, AvatarStack, useDept } from "./shared";
import { fetchCategories, TaskDialog } from "./tasks";

type Sub = "phan-cong" | "tien-do" | "dau-viec" | "han-diem";
type Plan = { offerings: Offering[]; sections: Section[]; milestones: Milestone[]; tasks: Task[]; cats: Category[] };
type TaskRow = Omit<Task, "assignees" | "checklist"> & { checklist: CheckItem[] | null; dept_task_assignees: { user_id: string }[] };

const dm = (iso: string | null) => (iso ? vnDateTime(iso).slice(6, 11) : "");

async function fetchPlan(deptId: string, termId: string): Promise<Plan> {
  const q = <T,>(p: PromiseLike<{ data: T[] | null; error: unknown }>) => p.then(({ data, error }) => { if (error) throw error; return data ?? []; });
  const [offerings, sections, milestones, rows, cats] = await Promise.all([
    q<Offering>(sb().from("dept_offerings").select("*").eq("term_id", termId).order("course_code", { nullsFirst: false }).order("course_name")),
    q<Section>(sb().from("dept_sections").select("*, dept_offerings!inner(term_id)").eq("dept_offerings.term_id", termId).order("section_code")),
    q<Milestone>(sb().from("dept_milestones").select("*").eq("term_id", termId).order("sort_order").order("created_at")),
    q<TaskRow>(sb().from("dept_tasks").select("*, dept_task_assignees(user_id)").eq("term_id", termId)),
    fetchCategories(deptId),
  ]);
  const tasks = rows.map((r) => ({ ...r, checklist: r.checklist ?? [], assignees: r.dept_task_assignees.map((a) => a.user_id) }));
  return { offerings, sections, milestones, tasks, cats };
}

export function TermsPanel() {
  const { dept, canManage } = useDept();
  const [terms, setTerms] = useState<Term[] | null>(null);
  const [sel, setSel] = useState("");
  const [plan, setPlan] = useState<{ term: string; p: Plan } | null>(null);
  const [sub, setSub] = useState<Sub>("phan-cong");
  const [err, setErr] = useState("");
  const [info, setInfo] = useState("");
  const [dialog, setDialog] = useState<"new" | "edit" | null>(null);
  const [syncing, setSyncing] = useState(false);

  const loadTerms = useCallback(async (prefer?: string) => {
    const { data, error } = await sb().from("dept_terms").select("*").eq("department_id", dept.id).order("created_at", { ascending: false });
    if (error) return setErr(viError(error));
    const list = (data ?? []) as Term[];
    setTerms(list);
    setSel((cur) => list.find((t) => t.id === (prefer ?? cur))?.id ?? list.find((t) => t.is_current)?.id ?? list[0]?.id ?? "");
  }, [dept.id]);
  useEffect(() => {
    Promise.resolve().then(() => loadTerms());
  }, [loadTerms]);

  const reload = useCallback(async () => {
    if (!sel) return;
    try {
      setPlan({ term: sel, p: await fetchPlan(dept.id, sel) });
    } catch (e) {
      setErr(viError(e));
    }
  }, [dept.id, sel]);
  useEffect(() => {
    Promise.resolve().then(reload);
  }, [reload]);

  async function sync() {
    setSyncing(true);
    setErr("");
    setInfo("");
    const { data, error } = await sb().rpc("dept_sync_term_tasks", { p_term: sel });
    setSyncing(false);
    if (error) return setErr(viError(error));
    const r = (data as { created: number; updated: number }[])[0];
    setInfo(r.created || r.updated
      ? `Đã tạo ${r.created} công việc mới, cập nhật ${r.updated}. Giảng viên được giao sẽ thấy ở chuông thông báo, Kanban và Thời khoá biểu.`
      : "Công việc đã khớp với phân công, không có gì thay đổi.");
    reload();
    setSub("tien-do");
  }

  if (!terms) return err ? <LoadError>{err}</LoadError> : <Spinner />;
  const term = terms.find((t) => t.id === sel);
  const p = plan?.term === sel ? plan.p : null;

  if (terms.length === 0) {
    return (
      <Card className="mx-auto max-w-xl space-y-3 p-6 text-center">
        <CalendarRange className="mx-auto text-violet-300" size={34} aria-hidden />
        <h2 className="text-lg font-semibold">Chưa có học kỳ nào</h2>
        <p className="text-sm text-slate-300">
          Mỗi học kỳ: khai báo môn → lớp → giảng viên dạy, rồi app tự chia các đầu việc (phân lớp, nộp điểm giữa kỳ, nộp đề thi, chấm bài…) cho đúng người để theo dõi và tick hoàn thành.
        </p>
        {canManage ? <Button onClick={() => setDialog("new")}><Plus size={16} /> Tạo học kỳ</Button> : <p className="text-sm text-slate-400">Trưởng / phó bộ môn sẽ tạo học kỳ.</p>}
        {dialog && <TermDialog terms={terms} onClose={() => setDialog(null)} onSaved={(id) => { setDialog(null); loadTerms(id); }} />}
      </Card>
    );
  }

  const mine = p ? workload(p.sections) : new Map();
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <label className="flex items-center gap-2">
          <span className="sr-only">Chọn học kỳ</span>
          <Select value={sel} onChange={(e) => setSel(e.target.value)} className="w-auto! font-semibold">
            {terms.map((t) => <option key={t.id} value={t.id}>{t.name}{t.is_current ? " (hiện tại)" : ""}</option>)}
          </Select>
        </label>
        {term?.start_date && <span className="text-sm text-slate-400 tabular-nums">{term.end_date ? `${term.start_date.split("-").reverse().join("/")} – ${term.end_date.split("-").reverse().join("/")}` : `từ ${term.start_date.split("-").reverse().join("/")}`}</span>}
        {p && <span className="text-sm text-slate-400">{p.offerings.length} môn · {p.sections.length} lớp · {mine.size} giảng viên</span>}
        {canManage && (
          <div className="ml-auto flex flex-wrap gap-2">
            <Button variant="ghost" onClick={() => setDialog("edit")} aria-label="Sửa học kỳ"><Pencil size={15} /><span className="hidden sm:inline">Sửa</span></Button>
            <Button variant="secondary" onClick={() => setDialog("new")}><Plus size={15} /> Học kỳ mới</Button>
            <Button onClick={sync} disabled={syncing || !p}>
              <Wand2 size={15} className={cx(syncing && "motion-safe:animate-pulse")} aria-hidden />
              {syncing ? "Đang chia việc…" : "Chia việc theo phân công"}
            </Button>
          </div>
        )}
      </div>
      <ErrorText>{err}</ErrorText>
      <Notice>{info}</Notice>

      <ScrollTabs label="Mục học kỳ" active={sub} wrap tablist className="w-full sm:w-fit">
        {([["phan-cong", "Phân công giảng dạy", Users], ["tien-do", "Tiến độ công việc", ClipboardList], ["dau-viec", "Đầu việc học kỳ", Check], ["han-diem", "Hạn nộp điểm", FileCheck2]] as const).map(([k, label, Icon]) => (
          <button key={k} role="tab" aria-selected={sub === k} onClick={() => setSub(k)}
            className={cx("flex min-h-10 items-center gap-1.5 whitespace-nowrap rounded-xl px-3 py-1.5 text-sm", sub === k ? "bg-violet-500/30 text-violet-50" : "text-slate-300 hover:text-white")}>
            <Icon size={14} aria-hidden /> {label}
          </button>
        ))}
      </ScrollTabs>

      {sub === "han-diem" ? (
        <div className="space-y-2">
          <p className="text-sm text-slate-300">
            Nhập <b>ngày thi</b> và <b>hình thức thi</b> cho từng lớp ở mục “Phân công giảng dạy”; app tự tính hạn nộp điểm theo bảng dưới
            {term?.school ? <> (trường của học kỳ: <b>{term.school}</b>)</> : " (học kỳ chưa chọn trường: bấm Sửa để chọn)"}, đặt hạn cho việc “Nộp điểm cuối kỳ” và nhắc giảng viên trước 3 ngày, 1 ngày.
          </p>
          <GradeRulesPanel />
        </div>
      ) : !p ? (
        <Spinner />
      ) : sub === "phan-cong" ? (
        <AssignView termId={sel} termName={term?.name ?? ""} school={term?.school ?? ""} p={p} reload={reload} setErr={setErr} />
      ) : sub === "tien-do" ? (
        <ProgressView p={p} reload={reload} setPlan={(np) => setPlan({ term: sel, p: np })} onSync={canManage ? sync : undefined} />
      ) : (
        <MilestonesView termId={sel} p={p} reload={reload} setErr={setErr} />
      )}

      {dialog === "new" && <TermDialog terms={terms} onClose={() => setDialog(null)} onSaved={(id) => { setDialog(null); setPlan(null); loadTerms(id); }} />}
      {dialog === "edit" && term && <TermDialog terms={terms} term={term} onClose={() => setDialog(null)} onSaved={(id) => { setDialog(null); loadTerms(id || undefined); }} />}
    </div>
  );
}

// ===================== Học kỳ: tạo / sửa =====================
function suggestName(now = new Date()) {
  const y = now.getFullYear();
  const m = now.getMonth() + 1;
  // HK1: tháng 8–12, HK2: tháng 1–5, HK hè: 6–7 (theo năm học bắt đầu tháng 8)
  if (m >= 8) return `${y}-${y + 1} HK1`;
  if (m >= 6) return `${y - 1}-${y} HK hè`;
  return `${y - 1}-${y} HK2`;
}

function TermDialog({ terms, term, onClose, onSaved }: { terms: Term[]; term?: Term; onClose: () => void; onSaved: (id: string) => void }) {
  const { dept } = useDept();
  const [name, setName] = useState(term?.name ?? suggestName());
  const [start, setStart] = useState(term?.start_date ?? "");
  const [end, setEnd] = useState(term?.end_date ?? "");
  const [current, setCurrent] = useState(term?.is_current ?? true);
  const [school, setSchool] = useState(term?.school ?? SCHOOLS[0] ?? "");
  const [copyFrom, setCopyFrom] = useState(term ? "" : (terms[0]?.id ?? ""));
  const [copyPlan, setCopyPlan] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return setErr("Nhập tên học kỳ.");
    setBusy(true);
    if (term) {
      const { error } = await sb().from("dept_terms").update({ name: name.trim(), start_date: start || null, end_date: end || null, is_current: current, school }).eq("id", term.id);
      setBusy(false);
      return error ? setErr(/dept_terms_department_id_name_key/.test(error.message) ? "Đã có học kỳ trùng tên." : viError(error)) : onSaved(term.id);
    }
    const { data, error } = await sb().rpc("dept_create_term", {
      p_dept: dept.id, p_name: name.trim(), p_start: start || null, p_end: end || null, p_copy_from: copyFrom || null, p_copy_plan: copyPlan,
    });
    if (!error && school) await sb().from("dept_terms").update({ school }).eq("id", data as string);
    setBusy(false);
    if (error) return setErr(/dept_terms_department_id_name_key/.test(error.message) ? "Đã có học kỳ trùng tên." : viError(error));
    onSaved(data as string);
  }
  async function remove() {
    if (!term || !confirm(`Xoá học kỳ "${term.name}"? Toàn bộ phân công, đầu việc và các công việc đã chia của học kỳ này sẽ bị xoá hẳn.`)) return;
    const { error } = await sb().from("dept_terms").delete().eq("id", term.id);
    if (error) return setErr(viError(error));
    onSaved("");
  }

  return (
    <Dialog open onClose={onClose} title={term ? "Sửa học kỳ" : "Học kỳ mới"}>
      <form onSubmit={save} className="space-y-3">
        <Field label="Tên học kỳ" hint="VD: 2026-2027 HK2">
          <Input value={name} onChange={(e) => setName(e.target.value)} required autoFocus />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Bắt đầu"><Input type="date" value={start} onChange={(e) => setStart(e.target.value)} /></Field>
          <Field label="Kết thúc"><Input type="date" value={end} onChange={(e) => setEnd(e.target.value)} /></Field>
        </div>
        <Field label="Trường" hint="Dùng để tính hạn nộp điểm cuối kỳ theo quy định của trường.">
          <Select value={school} onChange={(e) => setSchool(e.target.value)}>
            <option value="">(Không chọn)</option>
            {SCHOOLS.map((x) => <option key={x} value={x}>{x}</option>)}
          </Select>
        </Field>
        {term ? (
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={current} onChange={(e) => setCurrent(e.target.checked)} className="accent-violet-400" /> Đây là học kỳ hiện tại</label>
        ) : (
          <>
            <Field label="Đầu việc" hint="Chép từ học kỳ trước, hoặc dùng 6 đầu việc mặc định: Phân lớp, Phân công giảng viên, Nộp điểm giữa kỳ, Nộp đề thi (đề, đáp án, biên bản, phiếu thẩm định), Chấm bài thi, Nộp điểm cuối kỳ.">
              <Select value={copyFrom} onChange={(e) => setCopyFrom(e.target.value)}>
                <option value="">Dùng 6 đầu việc mặc định</option>
                {terms.map((t) => <option key={t.id} value={t.id}>Chép từ {t.name}</option>)}
              </Select>
            </Field>
            {copyFrom && (
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={copyPlan} onChange={(e) => setCopyPlan(e.target.checked)} className="accent-violet-400" />
                Chép luôn môn, lớp và giảng viên (sửa lại sau)
              </label>
            )}
          </>
        )}
        <ErrorText>{err}</ErrorText>
        <div className="flex gap-2 pt-1">
          {term && <Button type="button" variant="danger" onClick={remove}><Trash2 size={15} /> Xoá</Button>}
          <Button type="button" variant="ghost" className="ml-auto" onClick={onClose}>Huỷ</Button>
          <Button type="submit" disabled={busy}>{busy ? "Đang lưu…" : term ? "Lưu" : "Tạo học kỳ"}</Button>
        </div>
      </form>
    </Dialog>
  );
}

// ===================== Phân công giảng dạy =====================
function LecturerCell({ s, canEdit, onChange }: { s: Section; canEdit: boolean; onChange: (patch: Partial<Section>) => void }) {
  const { members, byId, meId } = useDept();
  if (!canEdit) {
    return s.lecturer_id ? (
      <span className="flex items-center gap-1.5"><Avatar id={s.lecturer_id} size={20} /> {displayName(byId.get(s.lecturer_id))}{s.lecturer_id === meId && " (tôi)"}</span>
    ) : s.lecturer_name ? <span className="text-slate-300">{s.lecturer_name} <span className="text-xs text-slate-500">(chưa có tài khoản)</span></span>
      : <span className="text-amber-200">Chưa phân công</span>;
  }
  const value = s.lecturer_id ?? (s.lecturer_name ? "__name" : "");
  return (
    <Select
      value={value}
      aria-label={`Giảng viên lớp ${s.section_code}`}
      className={cx("py-1 text-sm", !value && "text-amber-200")}
      onChange={(e) => {
        const v = e.target.value;
        if (v === "__other") {
          const n = prompt("Tên giảng viên (chưa có tài khoản / thỉnh giảng):", s.lecturer_name ?? "");
          if (n?.trim()) onChange({ lecturer_id: null, lecturer_name: n.trim() });
        } else if (v !== "__name") onChange({ lecturer_id: v || null, lecturer_name: null });
      }}
    >
      <option value="">— Chưa phân công —</option>
      {members.map((m) => <option key={m.user_id} value={m.user_id}>{displayName(m)}{m.user_id === meId ? " (tôi)" : ""}</option>)}
      {s.lecturer_name && <option value="__name">{s.lecturer_name} (ghi tên)</option>}
      <option value="__other">Khác (ghi tên)…</option>
    </Select>
  );
}

function AssignView({ termId, termName, school, p, reload, setErr }: { termId: string; termName: string; school: string; p: Plan; reload: () => void; setErr: (s: string) => void }) {
  const { canManage, meId, byId, members } = useDept();
  const [mode, setMode] = useState<"course" | "lecturer">("course");
  const [mineOnly, setMineOnly] = useState(false);
  const [edit, setEdit] = useState<Offering | "new" | null>(null);
  const [sections, setSections] = useState(p.sections);
  useEffect(() => {
    Promise.resolve().then(() => setSections(p.sections));
  }, [p.sections]);

  async function patch(s: Section, change: Partial<Section>) {
    setSections((xs) => xs.map((x) => (x.id === s.id ? { ...x, ...change } : x)));
    const { error } = await sb().from("dept_sections").update(change).eq("id", s.id);
    if (error) {
      setErr(viError(error));
      reload();
    }
  }
  async function removeSection(s: Section) {
    if (!confirm(`Xoá lớp ${s.section_code}? Các công việc đã chia cho lớp này cũng bị xoá.`)) return;
    const { error } = await sb().from("dept_sections").delete().eq("id", s.id);
    if (error) setErr(viError(error));
    reload();
  }

  const shownOfferings = p.offerings.filter((o) => !mineOnly || o.coordinator_id === meId || sections.some((s) => s.offering_id === o.id && s.lecturer_id === meId));
  const load = workload(sections);
  const unassigned = sections.filter((s) => !s.lecturer_id && !s.lecturer_name);
  const offeringById = new Map(p.offerings.map((o) => [o.id, o]));

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="mirror flex rounded-xl p-0.5" role="tablist" aria-label="Kiểu xem phân công">
          {([["course", "Theo môn"], ["lecturer", "Theo giảng viên"]] as const).map(([k, l]) => (
            <button key={k} role="tab" aria-selected={mode === k} onClick={() => setMode(k)}
              className={cx("rounded-lg px-3 py-1 text-sm", mode === k ? "bg-violet-500/30 text-violet-50" : "text-slate-300 hover:text-white")}>{l}</button>
          ))}
        </div>
        {mode === "course" && (
          <label className="flex items-center gap-1.5 text-sm text-slate-300">
            <input type="checkbox" checked={mineOnly} onChange={(e) => setMineOnly(e.target.checked)} className="accent-violet-400" /> Chỉ môn tôi dạy
          </label>
        )}
        {unassigned.length > 0 && <Badge tone="amber">{unassigned.length} lớp chưa phân công</Badge>}
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <CreateMyClassesButton sections={sections.filter((s) => s.lecturer_id === meId)} termName={termName} school={school}
            label={(s) => offeringById.get(s.offering_id)?.course_name ?? ""} />
          <AssignmentAiButton termId={termId} onDone={reload} />
          {canManage && <Button onClick={() => setEdit("new")}><Plus size={15} /> Thêm môn</Button>}
        </div>
      </div>

      {p.offerings.length === 0 && (
        <Card dense className="p-5 text-sm text-slate-300">
          Chưa có môn nào trong học kỳ này. {canManage ? "Bấm “Thêm môn”, rồi thêm các lớp học phần và chọn giảng viên dạy từng lớp." : "Trưởng / phó bộ môn sẽ nhập phân công."}
        </Card>
      )}

      {mode === "course" ? (
        <div className="grid gap-3 lg:grid-cols-2">
          {shownOfferings.map((o) => {
            const ss = sections.filter((s) => s.offering_id === o.id);
            const lecturers = [...new Set(ss.map((s) => s.lecturer_id).filter((x): x is string => !!x))];
            return (
              <Card dense key={o.id} className="space-y-2 p-4">
                <div className="flex items-start gap-2">
                  <div className="min-w-0 flex-1">
                    <h3 className="font-semibold">{o.course_code && <span className="mr-1.5 font-mono text-cyan-200">{o.course_code}</span>}{o.course_name}</h3>
                    <p className="text-xs text-slate-400">
                      {[o.credits ? `${o.credits} tín chỉ` : null, `${ss.length} lớp`, (ss.reduce((a, s) => a + (s.students ?? 0), 0) ? `${ss.reduce((a, s) => a + (s.students ?? 0), 0)} SV` : "chưa có sĩ số"),
                        o.coordinator_id ? `Phụ trách môn: ${displayName(byId.get(o.coordinator_id))}` : null].filter(Boolean).join(" · ")}
                    </p>
                  </div>
                  <AvatarStack ids={lecturers} />
                  {canManage && <Button variant="ghost" className="px-2" onClick={() => setEdit(o)} aria-label={`Sửa môn ${o.course_name}`}><Pencil size={14} /></Button>}
                </div>
                <div className="text-sm">
                  <div className="hidden grid-cols-[9rem_1fr_5rem_2rem] gap-x-2 pb-1 text-xs text-slate-400 sm:grid">
                    <span>Lớp</span><span>Giảng viên</span><span>Sĩ số</span><span />
                  </div>
                  {ss.map((s) => (
                    <div key={s.id} className={cx("grid grid-cols-[1fr_5rem_auto] items-center gap-x-2 gap-y-1.5 border-t border-white/[0.06] px-1 py-2 sm:grid-cols-[9rem_1fr_5rem_2rem]", s.lecturer_id === meId && "bg-violet-500/[0.07]")}>
                      <div className="min-w-0">
                        <span className="font-mono text-cyan-100">{s.section_code}</span>
                        {s.schedule?.length ? <div className="text-xs text-slate-400">{slotsLabel(s.schedule)}</div> : null}
                      </div>
                      <div className="col-span-3 row-start-2 min-w-0 sm:col-span-1 sm:row-start-auto"><LecturerCell s={s} canEdit={canManage} onChange={(c) => patch(s, c)} /></div>
                      <div className="tabular-nums">
                        {canManage ? (
                          <Input type="number" min={0} defaultValue={s.students ?? ""} placeholder="Sĩ số" aria-label={`Sĩ số lớp ${s.section_code}`} className="py-1"
                            onBlur={(e) => { const v = e.target.value === "" ? null : Number(e.target.value); if (v !== s.students) patch(s, { students: v }); }} />
                        ) : (s.students ? `${s.students} SV` : "—")}
                      </div>
                      <div>
                        {canManage && <button onClick={() => removeSection(s)} className="grid h-10 w-8 place-items-center rounded text-slate-500 hover:text-rose-300" aria-label={`Xoá lớp ${s.section_code}`}><Trash2 size={15} /></button>}
                      </div>
                      {(canManage || s.exam_date || s.lecturer_id === meId) && (
                        <div className="col-span-3 sm:col-span-4">
                          <SectionExam s={s} school={school} canEdit={canManage} onChange={(c) => patch(s, c)} extra={s.lecturer_id === meId ? (
                            <Link href={`/?tao-lop=${s.id}`} className="ml-auto inline-flex min-h-9 items-center gap-1 rounded-lg px-2 py-0.5 text-cyan-200 hover:bg-white/10">
                              <BookPlus size={13} aria-hidden /> Tạo lớp này trong Sổ lớp của tôi
                            </Link>
                          ) : undefined} />
                        </div>
                      )}
                    </div>
                  ))}
                </div>
                {canManage && <AddSections offeringId={o.id} onAdded={reload} setErr={setErr} />}
              </Card>
            );
          })}
        </div>
      ) : (
        <Card dense className="overflow-x-auto">
          <table className="w-full min-w-[36rem] text-sm">
            <thead className="border-b border-white/10 text-left text-xs text-slate-400">
              <tr><th className="p-3 font-normal">Giảng viên</th><th className="p-3 font-normal">Số môn</th><th className="p-3 font-normal">Số lớp</th><th className="p-3 font-normal">Lớp dạy</th></tr>
            </thead>
            <tbody>
              {members.map((m) => {
                const ss = sections.filter((s) => s.lecturer_id === m.user_id);
                const w = load.get(m.user_id);
                return (
                  <tr key={m.user_id} className={cx("border-b border-white/[0.06] align-top", m.user_id === meId && "bg-violet-500/[0.07]")}>
                    <td className="p-3"><span className="flex items-center gap-2"><Avatar id={m.user_id} /> {displayName(m)}{m.title ? <span className="text-xs text-slate-400">· {m.title}</span> : null}</span></td>
                    <td className="p-3 tabular-nums">{w?.courses ?? 0}</td>
                    <td className="p-3 tabular-nums">{w?.sections ?? 0}</td>
                    <td className="p-3 text-slate-300">
                      {ss.length ? ss.map((s) => `${s.section_code} (${offeringById.get(s.offering_id)?.course_name ?? ""})`).join(", ") : <span className="text-slate-500">—</span>}
                    </td>
                  </tr>
                );
              })}
              {sections.some((s) => !s.lecturer_id) && (
                <tr className="align-top">
                  <td className="p-3 text-amber-200">Chưa có tài khoản / chưa phân công</td>
                  <td className="p-3" />
                  <td className="p-3 tabular-nums">{sections.filter((s) => !s.lecturer_id).length}</td>
                  <td className="p-3 text-slate-300">
                    {sections.filter((s) => !s.lecturer_id).map((s) => `${s.section_code}${s.lecturer_name ? ` – ${s.lecturer_name}` : ""}`).join(", ")}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </Card>
      )}

      {edit && <OfferingDialog termId={termId} offering={edit === "new" ? null : edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); reload(); }} />}
    </div>
  );
}

/** Thêm 1 hoặc nhiều lớp (cách nhau bằng dấu phẩy / xuống dòng) cùng 1 giảng viên. */
function AddSections({ offeringId, onAdded, setErr }: { offeringId: string; onAdded: () => void; setErr: (s: string) => void }) {
  const { members, meId, dept } = useDept();
  const [codes, setCodes] = useState("");
  const [who, setWho] = useState("");
  const [busy, setBusy] = useState(false);
  async function add(e: React.FormEvent) {
    e.preventDefault();
    const list = [...new Set(codes.split(/[\s,;]+/).map((x) => x.trim()).filter(Boolean))];
    if (!list.length) return;
    setBusy(true);
    const { error } = await sb().from("dept_sections").insert(list.map((c) => ({ offering_id: offeringId, department_id: dept.id, section_code: c, lecturer_id: who || null })));
    setBusy(false);
    if (error) return setErr(/dept_sections_offering_id_section_code_key/.test(error.message) ? "Có mã lớp đã tồn tại trong môn này." : viError(error));
    setCodes("");
    onAdded();
  }
  return (
    <form onSubmit={add} className="flex flex-wrap gap-2 border-t border-white/[0.06] pt-2">
      <Input value={codes} onChange={(e) => setCodes(e.target.value)} placeholder="Mã lớp, VD: MAR42106, MAR42107" aria-label="Mã lớp mới" className="min-w-40 flex-1 py-1" />
      <Select value={who} onChange={(e) => setWho(e.target.value)} aria-label="Giảng viên cho lớp mới" className="w-auto! py-1">
        <option value="">— Giảng viên —</option>
        {members.map((m) => <option key={m.user_id} value={m.user_id}>{displayName(m)}{m.user_id === meId ? " (tôi)" : ""}</option>)}
      </Select>
      <Button type="submit" variant="secondary" disabled={busy || !codes.trim()}><Plus size={14} /> Thêm lớp</Button>
    </form>
  );
}

function OfferingDialog({ termId, offering, onClose, onSaved }: { termId: string; offering: Offering | null; onClose: () => void; onSaved: () => void }) {
  const { members, dept } = useDept();
  const [code, setCode] = useState(offering?.course_code ?? "");
  const [name, setName] = useState(offering?.course_name ?? "");
  const [credits, setCredits] = useState(offering?.credits?.toString() ?? "");
  const [coord, setCoord] = useState(offering?.coordinator_id ?? "");
  const [note, setNote] = useState(offering?.note ?? "");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return setErr("Nhập tên môn.");
    setBusy(true);
    const row = { course_code: code.trim() || null, course_name: name.trim(), credits: credits ? Number(credits) : null, coordinator_id: coord || null, note: note.trim() || null };
    const { error } = offering
      ? await sb().from("dept_offerings").update(row).eq("id", offering.id)
      : await sb().from("dept_offerings").insert({ ...row, term_id: termId, department_id: dept.id });
    setBusy(false);
    if (error) return setErr(/dept_offerings_unique/.test(error.message) ? "Môn này đã có trong học kỳ." : viError(error));
    onSaved();
  }
  async function remove() {
    if (!offering || !confirm(`Xoá môn "${offering.course_name}" khỏi học kỳ? Các lớp và công việc đã chia của môn này cũng bị xoá.`)) return;
    const { error } = await sb().from("dept_offerings").delete().eq("id", offering.id);
    if (error) return setErr(viError(error));
    onSaved();
  }

  return (
    <Dialog open onClose={onClose} title={offering ? "Sửa môn học" : "Thêm môn học"}>
      <form onSubmit={save} className="space-y-3">
        {!offering && <CoursePicker departmentId={dept.id} onPick={(c) => { setCode(c.course_code ?? ""); setName(c.course_name); setCredits(c.credits?.toString() ?? ""); }} />}
        <div className="grid grid-cols-[8rem_1fr] gap-3">
          <Field label="Mã môn" hint="Để trống được">
            <Input value={code} onChange={(e) => setCode(e.target.value)} placeholder="MAR421" />
          </Field>
          <Field label="Tên môn">
            <Input value={name} onChange={(e) => setName(e.target.value)} required autoFocus placeholder="Truyền thông marketing tích hợp" />
          </Field>
        </div>
        <CatalogWarning code={code} name={name} />
        <div className="grid grid-cols-[8rem_1fr] gap-3">
          <Field label="Số tín chỉ">
            <Input type="number" min={0.5} step={0.5} value={credits} onChange={(e) => setCredits(e.target.value)} />
          </Field>
          <Field label="Giảng viên phụ trách môn" hint="Người lo việc chung của môn (ra đề thi…). Để trống: giao cho mọi GV dạy môn.">
            <Select value={coord} onChange={(e) => setCoord(e.target.value)}>
              <option value="">— Mọi giảng viên dạy môn —</option>
              {members.map((m) => <option key={m.user_id} value={m.user_id}>{displayName(m)}</option>)}
            </Select>
          </Field>
        </div>
        <Field label="Ghi chú"><Textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
        {!offering && <p className="text-xs text-slate-400">Lưu xong, thêm các lớp học phần và giảng viên ngay trên thẻ môn.</p>}
        <ErrorText>{err}</ErrorText>
        <div className="flex gap-2 pt-1">
          {offering && <Button type="button" variant="danger" onClick={remove}><Trash2 size={15} /> Xoá môn</Button>}
          <Button type="button" variant="ghost" className="ml-auto" onClick={onClose}>Huỷ</Button>
          <Button type="submit" disabled={busy}>{busy ? "Đang lưu…" : "Lưu"}</Button>
        </div>
      </form>
    </Dialog>
  );
}

// ===================== Tiến độ: đầu việc × môn / lớp =====================
function ProgressView({ p, reload, setPlan, onSync }: { p: Plan; reload: () => void; setPlan: (p: Plan) => void; onSync?: () => void }) {
  const { meId, byId, members } = useDept();
  const [mineOnly, setMineOnly] = useState(false);
  const [who, setWho] = useState("");
  const [pendingOnly, setPendingOnly] = useState(false);
  const [copied, setCopied] = useState(false);
  const [open, setOpen] = useState<Task | null>(null);
  const [err, setErr] = useState("");
  const byKey = useMemo(() => new Map(p.tasks.map((t) => [cellKey(t.milestone_id ?? "", t.offering_id, t.section_id), t])), [p.tasks]);

  async function toggle(t: Task) {
    const status = t.status === "done" ? "todo" : "done";
    setPlan({ ...p, tasks: p.tasks.map((x) => (x.id === t.id ? { ...x, status } : x)) });
    setErr("");
    const { error } = await sb().from("dept_tasks").update({ status }).eq("id", t.id);
    if (error) {
      setErr(`Chưa lưu được “${t.title}”: ${viError(error)}`);
      reload();
    }
  }

  if (p.milestones.length === 0) return <Card dense className="p-5 text-sm text-slate-300">Học kỳ chưa có đầu việc. Thêm ở mục “Đầu việc học kỳ”.</Card>;

  const cell = (m: Milestone, row: MilestoneScope, offeringId?: string, sectionId?: string) => {
    if (m.scope !== row) return <td key={m.id} className="border-l border-white/[0.06] bg-black/10" />;
    const t = byKey.get(cellKey(m.id, offeringId, sectionId));
    if (!t) return <td key={m.id} className="border-l border-white/[0.06] p-1.5 text-center text-xs text-slate-500">chưa chia</td>;
    const pr = taskProgress(t);
    const late = isOverdue(t);
    const mine = t.assignees.includes(meId);
    return (
      <td key={m.id} className={cx("border-l border-white/[0.06] p-1", mine && "bg-violet-500/[0.08]")}>
        <div className="flex items-center gap-1.5">
          <button
            onClick={() => toggle(t)}
            aria-label={`${pr.done ? "Bỏ tick" : "Tick hoàn thành"}: ${t.title}`}
            aria-pressed={pr.done}
            className={cx("grid h-5 w-5 shrink-0 place-items-center rounded-md ring-1 ring-inset",
              pr.done ? "bg-emerald-500/80 text-white ring-emerald-300/60" : "ring-white/25 hover:bg-white/10")}
          >
            {pr.done && <Check size={13} aria-hidden />}
          </button>
          <button onClick={() => setOpen(t)} className="min-w-0 flex-1 text-left text-xs hover:underline" title={`${t.title}${t.assignees.length ? ` · ${t.assignees.map((a) => displayName(byId.get(a))).join(", ")}` : ""}`}>
            <span className={cx(pr.done ? "text-emerald-300" : late ? "text-rose-300" : "text-slate-200")}>{pr.done ? "Xong" : late ? "Quá hạn" : pr.text}</span>
            {!pr.done && t.due_at && <span className="ml-1 text-slate-500 tabular-nums">{dm(t.due_at)}</span>}
          </button>
          {t.assignees.length > 0 && <span className="hidden xl:block"><AvatarStack ids={t.assignees} max={2} /></span>}
        </div>
      </td>
    );
  };

  const col = (m: Milestone) => {
    const ts = p.tasks.filter((t) => t.milestone_id === m.id);
    return { done: ts.filter((t) => t.status === "done").length, all: ts.length };
  };
  const person = mineOnly ? meId : who;
  const sectionPending = (sid: string) => p.tasks.some((t) => t.section_id === sid && t.status !== "done");
  const showSection = (s: Section, o: Offering) =>
    (!person || s.lecturer_id === person || o.coordinator_id === person) && (!pendingOnly || sectionPending(s.id));
  const offerings = p.offerings.filter((o) => {
    if (!person && !pendingOnly) return true;
    const own = o.coordinator_id === person || p.tasks.some((t) => t.offering_id === o.id && !t.section_id && (!person || t.assignees.includes(person)) && (!pendingOnly || t.status !== "done"));
    return own || p.sections.some((s) => s.offering_id === o.id && showSection(s, o));
  });
  const total = p.tasks.length;
  const done = p.tasks.filter((t) => t.status === "done").length;

  // Tổng hợp theo giảng viên (cho trưởng / phó bộ môn): xong / tổng, quá hạn, hạn gần nhất
  const people = members.map((m) => {
    const ts = p.tasks.filter((t) => t.assignees.includes(m.user_id));
    const late = ts.filter((t) => isOverdue(t));
    const next = ts.filter((t) => t.status !== "done" && t.due_at && !isOverdue(t)).sort((a, b) => a.due_at!.localeCompare(b.due_at!))[0];
    return { m, all: ts.length, done: ts.filter((t) => t.status === "done").length, late, next };
  }).filter((x) => x.all > 0);
  const lateAll = people.flatMap((x) => x.late.map((t) => ({ who: displayName(x.m), t })));

  async function copyLate() {
    const lines = ["⏰ Nhắc việc bộ môn đã quá hạn:", ...lateAll.map(({ who, t }) => `• ${who}: ${t.title}${t.due_at ? ` (hạn ${dm(t.due_at)})` : ""}`)];
    const { copyText } = await import("@/lib/zalo");
    if (await copyText(lines.join("\n"))) {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    }
  }

  return (
    <div className="space-y-2">
      <ErrorText>{err}</ErrorText>
      {people.length > 0 && (
        <Card dense className="overflow-x-auto p-3">
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-semibold">Tiến độ theo giảng viên</h3>
            {lateAll.length > 0 && <Badge tone="rose">{lateAll.length} việc quá hạn</Badge>}
            {lateAll.length > 0 && <Button variant="ghost" className="ml-auto min-h-9" onClick={copyLate}>{copied ? "Đã chép" : "Chép nhắc việc quá hạn (Zalo)"}</Button>}
          </div>
          <table className="w-full min-w-[30rem] text-sm">
            <thead className="text-left text-xs text-slate-400">
              <tr><th className="py-1 font-normal">Giảng viên</th><th className="py-1 font-normal">Hoàn thành</th><th className="py-1 font-normal">Quá hạn</th><th className="py-1 font-normal">Hạn gần nhất</th></tr>
            </thead>
            <tbody>
              {people.map(({ m, all, done: d, late, next }) => (
                <tr key={m.user_id} className={cx("border-t border-white/[0.06]", who === m.user_id && "bg-violet-500/[0.1]")}>
                  <td className="py-1">
                    <button className="flex min-h-9 items-center gap-2 text-left hover:underline" onClick={() => { setMineOnly(false); setWho(who === m.user_id ? "" : m.user_id); }} aria-pressed={who === m.user_id}>
                      <Avatar id={m.user_id} size={22} /> {displayName(m)}
                    </button>
                  </td>
                  <td className="py-1">
                    <span className="flex items-center gap-2 tabular-nums">
                      <span className="h-1.5 w-16 overflow-hidden rounded-full bg-white/10"><span className="block h-full bg-emerald-400" style={{ width: `${(d / all) * 100}%` }} /></span>{d}/{all}
                    </span>
                  </td>
                  <td className={cx("py-1 tabular-nums", late.length ? "text-rose-300" : "text-slate-500")}>{late.length || "—"}</td>
                  <td className="py-1 text-xs text-slate-300">{next ? `${dm(next.due_at!)} · ${next.title.split(" · ")[0]}` : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <label className="flex min-h-10 items-center gap-1.5 text-slate-300">
          <input type="checkbox" checked={mineOnly} onChange={(e) => setMineOnly(e.target.checked)} className="accent-violet-400" /> Chỉ môn / lớp của tôi
        </label>
        {!mineOnly && (
          <Select value={who} onChange={(e) => setWho(e.target.value)} aria-label="Lọc theo giảng viên" className="w-auto! py-1 text-sm">
            <option value="">Mọi giảng viên</option>
            {members.map((m) => <option key={m.user_id} value={m.user_id}>{displayName(m)}</option>)}
          </Select>
        )}
        <label className="flex min-h-10 items-center gap-1.5 text-slate-300">
          <input type="checkbox" checked={pendingOnly} onChange={(e) => setPendingOnly(e.target.checked)} className="accent-violet-400" /> Chỉ lớp còn việc chưa xong
        </label>
        {total > 0 && (
          <span className="flex items-center gap-2 text-slate-300">
            <span className="h-2 w-32 overflow-hidden rounded-full bg-white/10"><span className="block h-full bg-emerald-400" style={{ width: `${(done / total) * 100}%` }} /></span>
            {done}/{total} việc hoàn thành
          </span>
        )}
        {onSync && total === 0 && <Button variant="secondary" onClick={onSync}><RefreshCw size={14} /> Chia việc theo phân công</Button>}
      </div>
      <Card dense className="overflow-x-auto">
        <table className="w-full min-w-[48rem] border-collapse text-sm">
          <thead className="border-b border-white/10 text-left text-xs text-slate-300">
            <tr>
              <th className="sticky left-0 z-10 bg-galaxy-panel p-2 font-medium">Môn / lớp</th>
              {p.milestones.map((m) => {
                const c = col(m);
                return (
                  <th key={m.id} className="min-w-32 border-l border-white/[0.06] p-2 align-bottom font-medium">
                    <div>{m.title}</div>
                    <div className="font-normal text-slate-500 tabular-nums">{m.due_at ? `Hạn ${dm(m.due_at)}` : "Chưa đặt hạn"}{c.all ? ` · ${c.done}/${c.all}` : ""}</div>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {p.milestones.some((m) => m.scope === "term") && (
              <tr className="border-b border-white/10 bg-white/[0.02]">
                <th className="sticky left-0 z-10 bg-galaxy-panel-2 p-2 text-left font-medium text-violet-200">Cả bộ môn</th>
                {p.milestones.map((m) => cell(m, "term"))}
              </tr>
            )}
            {offerings.map((o) => {
              const ss = p.sections.filter((s) => s.offering_id === o.id && showSection(s, o));
              return [
                <tr key={o.id} className="border-t border-white/10 bg-white/[0.02]">
                  <th className="sticky left-0 z-10 max-w-36 bg-galaxy-panel-2 p-2 text-left text-xs font-semibold sm:max-w-80 sm:text-sm">
                    {o.course_code && <span className="mr-1 font-mono text-xs text-cyan-200">{o.course_code}</span>}{o.course_name}
                  </th>
                  {p.milestones.map((m) => cell(m, "course", o.id))}
                </tr>,
                ...ss.map((s) => (
                  <tr key={s.id} className="border-t border-white/[0.04]">
                    <th className="sticky left-0 z-10 max-w-36 bg-galaxy-panel py-1.5 pr-2 pl-3 text-left text-xs font-normal sm:max-w-80 sm:pl-5 sm:text-sm">
                      <span className="font-mono text-cyan-100">{s.section_code}</span>
                      <span className="ml-1.5 hidden text-xs text-slate-400 sm:inline">{s.lecturer_id ? displayName(byId.get(s.lecturer_id)) : s.lecturer_name ?? "chưa phân công"}</span>
                    </th>
                    {p.milestones.map((m) => cell(m, "section", o.id, s.id))}
                  </tr>
                )),
              ];
            })}
          </tbody>
        </table>
        {p.offerings.length === 0 && <p className="p-4 text-sm text-slate-400">Chưa có môn nào. Nhập ở “Phân công giảng dạy”.</p>}
      </Card>
      <p className="text-xs text-slate-400">Ô tím: việc của tôi. Tick ô vuông để đánh dấu hoàn thành; bấm chữ để mở chi tiết (checklist đề thi, đính kèm file, trao đổi).</p>
      {open && <TaskDialog task={open} initialStatus={open.status} categories={p.cats} onClose={() => setOpen(null)} onSaved={() => { setOpen(null); reload(); }} />}
    </div>
  );
}

// ===================== Đầu việc học kỳ =====================
function MilestonesView({ termId, p, reload, setErr }: { termId: string; p: Plan; reload: () => void; setErr: (s: string) => void }) {
  const { canManage, dept } = useDept();
  const used = useMemo(() => {
    const m = new Map<string, number>();
    for (const t of p.tasks) if (t.milestone_id) m.set(t.milestone_id, (m.get(t.milestone_id) ?? 0) + 1);
    return m;
  }, [p.tasks]);

  async function patch(m: Milestone, change: Partial<Milestone>) {
    const { error } = await sb().from("dept_milestones").update(change).eq("id", m.id);
    if (error) setErr(viError(error));
    reload();
  }
  async function add() {
    const { error } = await sb().from("dept_milestones").insert({
      term_id: termId, department_id: dept.id, title: "Đầu việc mới", scope: "section", sort_order: (p.milestones.at(-1)?.sort_order ?? 0) + 10,
    });
    if (error) setErr(viError(error));
    reload();
  }
  async function remove(m: Milestone) {
    const n = used.get(m.id) ?? 0;
    if (!confirm(`Xoá đầu việc "${m.title}"?${n ? ` ${n} công việc đã chia từ đầu việc này cũng bị xoá.` : ""}`)) return;
    const { error } = await sb().from("dept_milestones").delete().eq("id", m.id);
    if (error) setErr(viError(error));
    reload();
  }

  return (
    <div className="space-y-2">
      <p className="text-sm text-slate-300">
        Mỗi đầu việc tự nhân ra thành công việc cho đúng người: <b>cả bộ môn</b> → giao trưởng / phó bộ môn; <b>mỗi môn</b> → giảng viên phụ trách môn (hoặc mọi GV dạy môn);
        <b> mỗi lớp</b> → giảng viên dạy lớp đó. Sửa xong bấm <b>“Chia việc theo phân công”</b> để áp dụng (việc đã tick giữ nguyên).
      </p>
      <Card dense className="divide-y divide-white/[0.06]">
        {p.milestones.map((m) => {
          const n = used.get(m.id) ?? 0;
          return canManage ? (
            <div key={m.id} className="grid gap-2 p-3 md:grid-cols-[1.3fr_1.1fr_1.6fr_1fr_auto] md:items-center">
              <Input defaultValue={m.title} aria-label="Tên đầu việc" onBlur={(e) => e.target.value.trim() && e.target.value.trim() !== m.title && patch(m, { title: e.target.value.trim() })} />
              <Select value={m.scope} disabled={n > 0} title={n > 0 ? "Đã chia việc: muốn đổi phạm vi thì xoá đầu việc rồi tạo lại" : undefined}
                aria-label="Phạm vi" onChange={(e) => patch(m, { scope: e.target.value as MilestoneScope })}>
                {Object.entries(SCOPE_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
              </Select>
              <Input defaultValue={m.checklist.join("; ")} placeholder="Mục con, cách nhau bằng ;" aria-label="Các mục con (checklist)"
                onBlur={(e) => {
                  const list = e.target.value.split(";").map((x) => x.trim()).filter(Boolean);
                  if (list.join(";") !== m.checklist.join(";")) patch(m, { checklist: list });
                }} />
              <Input type="datetime-local" defaultValue={toVNInput(m.due_at)} aria-label="Hạn chót (giờ VN)"
                onBlur={(e) => { const v = fromVNInput(e.target.value); if (v !== m.due_at) patch(m, { due_at: v }); }} />
              <div className="flex items-center gap-2">
                {n > 0 && <Badge tone="emerald">{n} việc</Badge>}
                <button onClick={() => remove(m)} className="rounded p-1.5 text-slate-400 hover:text-rose-300" aria-label={`Xoá đầu việc ${m.title}`}><Trash2 size={15} /></button>
              </div>
            </div>
          ) : (
            <div key={m.id} className="flex flex-wrap items-center gap-2 p-3 text-sm">
              <span className="font-medium">{m.title}</span>
              <Badge>{SCOPE_LABEL[m.scope]}</Badge>
              {m.checklist.length > 0 && <span className="text-slate-400">{m.checklist.join(" · ")}</span>}
              <span className="ml-auto text-slate-400 tabular-nums">{m.due_at ? `Hạn ${vnDateTime(m.due_at)}` : "Chưa đặt hạn"}</span>
            </div>
          );
        })}
        {p.milestones.length === 0 && <p className="p-4 text-sm text-slate-400">Chưa có đầu việc.</p>}
      </Card>
      {canManage && <Button variant="secondary" onClick={add}><Plus size={15} /> Thêm đầu việc</Button>}
      {canManage && <p className="text-xs text-slate-400">Gợi ý thêm: Nộp đề cương chi tiết; Coi thi; Nhập điểm lên hệ thống của trường; Lưu hồ sơ môn học.</p>}
    </div>
  );
}

// ===================== Ngày thi + hình thức thi của 1 lớp (0016) =====================
function SectionExam({ s, school, canEdit, onChange, extra }: {
  s: Section; school: string; canEdit: boolean; onChange: (c: Partial<Section>) => void; extra?: React.ReactNode;
}) {
  const [due, setDue] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    computeGradeDue(school, s.exam_form ?? null, s.exam_date ?? null).then((d) => alive && setDue(d));
    return () => {
      alive = false;
    };
  }, [school, s.exam_form, s.exam_date]);
  const shown = s.grade_due_override ?? due;
  const formLabel = EXAM_FORMS.find((f) => f.k === s.exam_form)?.label;
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-400">
      {canEdit ? (
        <>
          <label className="flex items-center gap-1">Thi
            <Input type="date" value={s.exam_date ?? ""} onChange={(e) => onChange({ exam_date: e.target.value || null })} className="w-auto! py-0.5 text-xs" aria-label={`Ngày thi lớp ${s.section_code}`} />
          </label>
          <Select value={s.exam_form ?? ""} onChange={(e) => onChange({ exam_form: e.target.value || null })} className="w-auto! py-0.5 text-xs" aria-label={`Hình thức thi lớp ${s.section_code}`}>
            <option value="">Hình thức thi…</option>
            {EXAM_FORMS.map((f) => <option key={f.k} value={f.k}>{f.label}</option>)}
          </Select>
        </>
      ) : s.exam_date ? (
        <span>Thi {dmy(s.exam_date)}{formLabel ? ` · ${formLabel}` : ""}</span>
      ) : null}
      {shown && <Badge tone="rose">Hạn nộp điểm {dmy(shown)}</Badge>}
      {s.exam_date && s.exam_form && !shown && <span className="text-amber-200">Chưa có quy định hạn nộp điểm cho trường / hình thức này</span>}
      {extra}
    </div>
  );
}
