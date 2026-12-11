"use client";
// Tab "Chương trình đào tạo" của bộ môn (0015): các CTĐT (ngành / khoá) → danh sách môn theo mã môn.
// Người quản lý bộ môn (trưởng / phó, quản trị) tạo CTĐT, nhập môn từ Excel hoặc thêm tay; thành viên xem.
import { BookOpen, Download, FileUp, Pencil, Plus, Search, Sparkles, Trash2 } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import * as XLSX from "xlsx";
import { normKey } from "@/lib/import/normalize";
import { readSheetRows } from "@/lib/import/parse-xlsx";
import { KIND_LABEL, parseProgramSheet, TEMPLATE_HEADER, TEMPLATE_ROWS, type CourseKind, type ProgramRow } from "@/lib/import/program";
import { sb, viError } from "@/lib/supabase/client";
import { Badge, Button, Card, Dialog, ErrorText, Field, Input, Notice, Select, Spinner, Textarea } from "../ui";
import { useDept } from "./shared";

export type Program = { id: string; department_id: string; code: string | null; name: string; cohort: string | null; level: string | null; note: string | null };
export type ProgramCourse = ProgramRow & { id: string; program_id: string; sort_order: number };

const LAST = "solop.ctdt";
export const programLabel = (p: Pick<Program, "name" | "code" | "cohort">) => [p.code, p.name, p.cohort].filter(Boolean).join(" · ");

export function ProgramsPanel() {
  const { dept, canManage } = useDept();
  const [programs, setPrograms] = useState<Program[] | null>(null);
  const [sel, setSel] = useState("");
  const [courses, setCourses] = useState<ProgramCourse[] | null>(null);
  const [q, setQ] = useState("");
  const [err, setErr] = useState("");
  const [info, setInfo] = useState("");
  const [dialog, setDialog] = useState<"new" | "edit" | "import" | null>(null);
  const [editCourse, setEditCourse] = useState<ProgramCourse | "new" | null>(null);
  // Số lớp đang mở (học kỳ hiện tại của bộ môn) theo mã môn
  const [open, setOpen] = useState<{ term: string; n: Map<string, number> } | null>(null);
  useEffect(() => {
    sb().from("dept_offerings").select("course_code, dept_sections(count), dept_terms!inner(name, department_id, is_current)")
      .eq("dept_terms.department_id", dept.id).eq("dept_terms.is_current", true)
      .then(({ data }) => {
        type R = { course_code: string | null; dept_sections: { count: number }[]; dept_terms: { name: string } };
        const rows = (data ?? []) as unknown as R[];
        const n = new Map<string, number>();
        for (const r of rows) if (r.course_code) n.set(r.course_code.toUpperCase(), (n.get(r.course_code.toUpperCase()) ?? 0) + (r.dept_sections[0]?.count ?? 0));
        setOpen(rows.length ? { term: rows[0].dept_terms.name, n } : null);
      });
  }, [dept.id]);

  const loadPrograms = useCallback(async (prefer?: string) => {
    const { data, error } = await sb().from("programs").select("*").eq("department_id", dept.id).order("name").order("cohort");
    if (error) return setErr(viError(error));
    const list = (data ?? []) as Program[];
    setPrograms(list);
    const last = prefer ?? localStorage.getItem(LAST) ?? "";
    setSel(list.some((p) => p.id === last) ? last : (list[0]?.id ?? ""));
  }, [dept.id]);
  const loadCourses = useCallback(async () => {
    if (!sel) return setCourses([]);
    const { data, error } = await sb().from("program_courses").select("*").eq("program_id", sel)
      .order("semester_no", { nullsFirst: false }).order("sort_order");
    if (error) return setErr(viError(error));
    setCourses((data ?? []) as ProgramCourse[]);
  }, [sel]);
  useEffect(() => { Promise.resolve().then(() => loadPrograms()); }, [loadPrograms]);
  useEffect(() => {
    if (sel) localStorage.setItem(LAST, sel);
    Promise.resolve().then(loadCourses);
  }, [sel, loadCourses]);

  const program = programs?.find((p) => p.id === sel) ?? null;
  const shown = useMemo(() => {
    const k = normKey(q);
    return (courses ?? []).filter((c) => !k || normKey(`${c.course_code ?? ""} ${c.course_name}`).includes(k));
  }, [courses, q]);
  const groups = useMemo(() => {
    const m = new Map<number | null, ProgramCourse[]>();
    for (const c of shown) m.set(c.semester_no, [...(m.get(c.semester_no) ?? []), c]);
    return [...m.entries()];
  }, [shown]);
  const totalCredits = (courses ?? []).reduce((a, c) => a + (Number(c.credits) || 0), 0);

  async function removeProgram() {
    if (!program || !confirm(`Xoá chương trình "${programLabel(program)}" và toàn bộ ${courses?.length ?? 0} môn của nó? Lớp và môn đã tạo trước đó không bị ảnh hưởng.`)) return;
    const { error } = await sb().from("programs").delete().eq("id", program.id);
    if (error) return setErr(viError(error));
    setInfo("Đã xoá chương trình.");
    loadPrograms("");
  }

  if (!programs) return err ? <ErrorText>{err}</ErrorText> : <Spinner />;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        {programs.length > 0 && (
          <label className="min-w-0">
            <span className="sr-only">Chọn chương trình đào tạo</span>
            <Select value={sel} onChange={(e) => setSel(e.target.value)} className="w-auto! max-w-full">
              {programs.map((p) => <option key={p.id} value={p.id}>{programLabel(p)}</option>)}
            </Select>
          </label>
        )}
        {canManage && (
          <div className="ml-auto flex flex-wrap gap-2">
            {program && <Button variant="ghost" onClick={() => setDialog("edit")} aria-label="Sửa thông tin chương trình"><Pencil size={15} /><span className="hidden sm:inline">Sửa</span></Button>}
            {program && <Button variant="secondary" onClick={() => setDialog("import")}><FileUp size={15} /> Nhập từ Excel</Button>}
            <Button onClick={() => setDialog("new")}><Plus size={15} /> Chương trình mới</Button>
          </div>
        )}
      </div>
      <ErrorText>{err}</ErrorText>
      <Notice>{info}</Notice>

      {programs.length === 0 ? (
        <Card className="space-y-2 p-6 text-center">
          <BookOpen className="mx-auto text-violet-300" size={32} aria-hidden />
          <p className="font-medium">Chưa có chương trình đào tạo</p>
          <p className="text-sm text-slate-300">
            {canManage
              ? "Bấm “Chương trình mới” (vd: Marketing, khoá K2025), rồi “Nhập từ Excel” để đưa danh sách môn (mã môn, tên, tín chỉ, học kỳ…) vào. Sau đó khi tạo lớp hoặc thêm môn vào học kỳ, chỉ cần chọn môn là tự điền."
              : "Trưởng / phó bộ môn sẽ nhập chương trình đào tạo ở đây."}
          </p>
          <button onClick={downloadTemplate} className="text-sm text-cyan-300 hover:underline"><Download size={13} className="mr-1 inline" aria-hidden />Tải file Excel mẫu</button>
        </Card>
      ) : program && (
        <>
          <div className="flex flex-wrap items-center gap-2 text-sm text-slate-300">
            <span>{courses?.length ?? 0} môn · {totalCredits} tín chỉ</span>
            {program.level && <Badge tone="cyan">{program.level}</Badge>}
            {program.note && <span className="text-slate-400">· {program.note}</span>}
            <label className="relative ml-auto w-full sm:w-64">
              <span className="sr-only">Tìm môn</span>
              <Search size={14} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-slate-400" aria-hidden />
              <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tìm mã / tên môn" className="pl-8" />
            </label>
          </div>
          {!courses ? <Spinner /> : courses.length === 0 ? (
            <Card className="p-5 text-center text-sm text-slate-300">
              Chương trình chưa có môn. {canManage && <>Bấm <b>Nhập từ Excel</b> hoặc <button className="text-cyan-300 hover:underline" onClick={() => setEditCourse("new")}>thêm từng môn</button>.</>}
            </Card>
          ) : (
            <Card dense className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-sm">
                <thead className="border-b border-white/10 text-left text-xs text-slate-400">
                  <tr>
                    <th className="px-3 py-2">Mã môn</th><th className="px-3 py-2">Tên môn</th>
                    <th className="px-3 py-2 text-right">Tín chỉ</th><th className="px-3 py-2 text-right">LT / TH</th>
                    <th className="px-3 py-2">Loại</th><th className="px-3 py-2">Khối kiến thức</th>
                    {canManage && <th className="w-10" />}
                  </tr>
                </thead>
                {groups.map(([sem, list]) => (
                  <tbody key={sem ?? "x"} className="divide-y divide-white/[0.05]">
                    <tr className="bg-white/[0.03]">
                      <td colSpan={canManage ? 7 : 6} className="px-3 py-1.5 text-xs font-semibold text-violet-200">
                        {sem ? `Học kỳ ${sem}` : "Chưa xếp học kỳ"} · {list.reduce((a, c) => a + (Number(c.credits) || 0), 0)} tín chỉ
                      </td>
                    </tr>
                    {list.map((c) => (
                      <tr key={c.id} className="hover:bg-white/[0.03]">
                        <td className="px-3 py-1.5 font-mono text-cyan-200">{c.course_code ?? "—"}</td>
                        <td className="px-3 py-1.5">{c.course_name}
                          {c.course_code && open?.n.get(c.course_code.toUpperCase()) ? (
                            <Badge tone="emerald" className="ml-1.5">Đang mở {open.n.get(c.course_code.toUpperCase())} lớp · {open.term}</Badge>
                          ) : null}{c.note && <span className="block text-xs text-slate-400">{c.note}</span>}</td>
                        <td className="px-3 py-1.5 text-right tabular-nums">{c.credits ?? ""}</td>
                        <td className="px-3 py-1.5 text-right text-slate-300 tabular-nums">{c.theory_hours != null || c.practice_hours != null ? `${c.theory_hours ?? 0} / ${c.practice_hours ?? 0}` : ""}</td>
                        <td className="px-3 py-1.5">{c.kind && <Badge tone={c.kind === "required" ? "violet" : "amber"}>{KIND_LABEL[c.kind]}</Badge>}</td>
                        <td className="px-3 py-1.5 text-xs text-slate-400">{c.block}</td>
                        {canManage && (
                          <td className="px-1">
                            <button onClick={() => setEditCourse(c)} className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white" aria-label={`Sửa môn ${c.course_name}`}><Pencil size={14} /></button>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                ))}
              </table>
            </Card>
          )}
          <div className="flex flex-wrap gap-3 text-sm">
            {canManage && courses && courses.length > 0 && <button className="text-cyan-300 hover:underline" onClick={() => setEditCourse("new")}><Plus size={13} className="mr-0.5 inline" aria-hidden />Thêm môn</button>}
            {courses && courses.length > 0 && <button className="text-cyan-300 hover:underline" onClick={() => exportProgram(program, courses)}><Download size={13} className="mr-1 inline" aria-hidden />Xuất Excel</button>}
            {canManage && <button className="ml-auto text-rose-300 hover:underline" onClick={removeProgram}><Trash2 size={13} className="mr-1 inline" aria-hidden />Xoá chương trình</button>}
          </div>
        </>
      )}

      {(dialog === "new" || dialog === "edit") && (
        <ProgramDialog program={dialog === "edit" ? program : null} onClose={() => setDialog(null)}
          onSaved={(id, isNew) => { setDialog(isNew ? "import" : null); loadPrograms(id); }} />
      )}
      {dialog === "import" && program && (
        <ImportDialog program={program} hasCourses={(courses?.length ?? 0) > 0} onClose={() => setDialog(null)}
          onDone={(n) => { setDialog(null); setInfo(`Đã nhập ${n} môn vào “${programLabel(program)}”.`); loadCourses(); }} />
      )}
      {editCourse && program && (
        <CourseDialog programId={program.id} course={editCourse === "new" ? null : editCourse} onClose={() => setEditCourse(null)}
          onSaved={() => { setEditCourse(null); loadCourses(); }} />
      )}
    </div>
  );
}

function ProgramDialog({ program, onClose, onSaved }: { program: Program | null; onClose: () => void; onSaved: (id: string, isNew: boolean) => void }) {
  const { dept } = useDept();
  const [name, setName] = useState(program?.name ?? "");
  const [code, setCode] = useState(program?.code ?? "");
  const [cohort, setCohort] = useState(program?.cohort ?? "");
  const [level, setLevel] = useState(program?.level ?? "Đại học chính quy");
  const [note, setNote] = useState(program?.note ?? "");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return setErr("Nhập tên chương trình / ngành.");
    setBusy(true);
    const row = { name: name.trim(), code: code.trim() || null, cohort: cohort.trim() || null, level: level.trim() || null, note: note.trim() || null };
    const res = program
      ? await sb().from("programs").update(row).eq("id", program.id).select("id").single()
      : await sb().from("programs").insert({ ...row, department_id: dept.id }).select("id").single();
    setBusy(false);
    if (res.error) return setErr(viError(res.error));
    onSaved(res.data.id, !program);
  }
  return (
    <Dialog open onClose={onClose} title={program ? "Sửa chương trình đào tạo" : "Chương trình đào tạo mới"}>
      <form onSubmit={save} className="space-y-3" autoComplete="off" data-form-type="other">
        <div className="grid grid-cols-[1fr_8rem] gap-3">
          <Field label="Tên ngành / chương trình"><Input name="ctdt-ten-nganh" value={name} onChange={(e) => setName(e.target.value)} required autoFocus placeholder="Marketing" /></Field>
          <Field label="Mã ngành" hint="Tuỳ chọn"><Input name="ctdt-ma-nganh" inputMode="numeric" value={code} onChange={(e) => setCode(e.target.value)} placeholder="7340115" /></Field>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Khoá áp dụng" hint="Vd K2025 hoặc 2025–2029"><Input name="ctdt-khoa" value={cohort} onChange={(e) => setCohort(e.target.value)} placeholder="K2025" /></Field>
          <Field label="Hệ đào tạo">
            <Input name="ctdt-he" value={level} onChange={(e) => setLevel(e.target.value)} list="ctdt-levels" />
            <datalist id="ctdt-levels">{["Đại học chính quy", "Liên thông", "Văn bằng 2", "Vừa làm vừa học", "Thạc sĩ"].map((x) => <option key={x} value={x} />)}</datalist>
          </Field>
        </div>
        <Field label="Ghi chú"><Textarea name="ctdt-ghi-chu" rows={2} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
        <ErrorText>{err}</ErrorText>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onClose}>Huỷ</Button>
          <Button type="submit" disabled={busy}>{busy ? "Đang lưu…" : program ? "Lưu" : "Tạo, rồi nhập môn"}</Button>
        </div>
      </form>
    </Dialog>
  );
}

function ImportDialog({ program, hasCourses, onClose, onDone }: { program: Program; hasCourses: boolean; onClose: () => void; onDone: (n: number) => void }) {
  const [sheets, setSheets] = useState<{ sheet: string; rows: ProgramRow[]; skipped: number }[] | null>(null);
  const [pick, setPick] = useState(0);
  const [replace, setReplace] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [ai, setAi] = useState(false);
  const [aiBusy, setAiBusy] = useState(false);
  useEffect(() => {
    fetch("/api/ai/config", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).then((j) => setAi(j?.enabled === true)).catch(() => {});
  }, []);

  // PDF gửi nguyên (base64); Word (.docx) đổi sang chữ ngay trên trình duyệt rồi mới gửi. Kết quả chỉ để xem trước.
  async function onAiFile(f: File | undefined) {
    setErr("");
    setSheets(null);
    if (!f) return;
    const isPdf = /\.pdf$/i.test(f.name) || f.type === "application/pdf";
    const isDocx = /\.docx$/i.test(f.name);
    if (!isPdf && !isDocx) return setErr("Chọn file .pdf hoặc .docx (Word đời cũ .doc: mở bằng Word rồi lưu lại dạng .docx).");
    if (f.size > 3 * 1024 * 1024) return setErr("File lớn hơn 3 MB. Hãy tách riêng các trang khung chương trình rồi thử lại.");
    setAiBusy(true);
    try {
      let body: { kind: "pdf" | "text"; data: string };
      if (isPdf) {
        const bytes = new Uint8Array(await f.arrayBuffer());
        let bin = "";
        for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
        body = { kind: "pdf", data: btoa(bin) };
      } else {
        const mammoth = await import("mammoth");
        const { value } = await mammoth.extractRawText({ arrayBuffer: await f.arrayBuffer() });
        if (!value.trim()) throw new Error("File Word không có chữ (có thể là ảnh scan).");
        body = { kind: "text", data: value };
      }
      const token = (await sb().auth.getSession()).data.session?.access_token;
      const res = await fetch("/api/ctdt/extract", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token ?? ""}` },
        body: JSON.stringify({ program: program.id, ...body }),
      });
      const j = (await res.json().catch(() => ({}))) as { rows?: ProgramRow[]; error?: string };
      if (!res.ok || !j.rows) throw new Error(j.error || `Máy chủ báo lỗi ${res.status}.`);
      setSheets([{ sheet: `AI đọc: ${f.name}`, rows: j.rows, skipped: 0 }]);
      setPick(0);
    } catch (e) {
      setErr(e instanceof Error ? e.message : viError(e));
    } finally {
      setAiBusy(false);
    }
  }

  async function onFile(f: File | undefined) {
    setErr("");
    setSheets(null);
    if (!f) return;
    try {
      const all = await readSheetRows(f);
      const parsed = all.flatMap(({ sheet, rows }) => {
        const r = parseProgramSheet(rows);
        return r && r.rows.length ? [{ sheet, ...r }] : [];
      });
      if (!parsed.length) return setErr("Không thấy bảng môn. File cần có dòng tiêu đề với cột “Tên học phần” (hoặc “Tên môn”) và “Mã học phần” hoặc “Số tín chỉ”. Thầy có thể tải file mẫu bên dưới.");
      setSheets(parsed);
      setPick(parsed.reduce((b, s, i) => (s.rows.length > parsed[b].rows.length ? i : b), 0));
    } catch {
      setErr("Không đọc được file. Hãy lưu lại dạng .xlsx rồi thử lại.");
    }
  }
  const cur = sheets?.[pick];

  async function save() {
    if (!cur) return;
    if (replace && hasCourses && !confirm("Xoá toàn bộ môn đang có của chương trình này rồi nhập lại từ file?")) return;
    setBusy(true);
    const { data, error } = await sb().rpc("import_program_courses", { p_program: program.id, p_rows: cur.rows, p_replace: replace });
    setBusy(false);
    if (error) return setErr(viError(error));
    onDone(data as number);
  }

  return (
    <Dialog open wide onClose={onClose} title={`Nhập môn vào “${programLabel(program)}”`}>
      <div className="space-y-3">
        <p className="text-sm text-slate-300">
          Chọn file Excel CTĐT của trường. App tự nhận các cột: <b>Mã học phần</b>, <b>Tên học phần</b>, <b>Số tín chỉ</b>, Lý thuyết / Thực hành, Học kỳ, Bắt buộc / Tự chọn, Khối kiến thức, Ghi chú.
          Dòng tiêu đề nhóm như “Học kỳ 3” hay “Khối kiến thức đại cương” cũng được hiểu. Môn trùng mã sẽ được cập nhật, không bị nhân đôi.
        </p>
        <input type="file" accept=".xlsx,.xls,.csv" onChange={(e) => onFile(e.target.files?.[0])} aria-label="Chọn file Excel"
          className="block w-full text-sm text-slate-300 file:mr-3 file:rounded-lg file:border-0 file:bg-cyan-500/20 file:px-3 file:py-1.5 file:text-cyan-100" />
        <button type="button" onClick={downloadTemplate} className="text-sm text-cyan-300 hover:underline"><Download size={13} className="mr-1 inline" aria-hidden />Tải file Excel mẫu</button>
        {ai && (
          <div className="space-y-1.5 rounded-xl border border-violet-400/25 bg-violet-500/[0.06] p-3">
            <p className="flex items-center gap-1.5 text-sm font-medium text-violet-100"><Sparkles size={14} aria-hidden /> Chỉ có PDF / Word? Để AI đọc giúp</p>
            <p className="text-xs text-slate-400">
              File được gửi tới Claude (Anthropic) để đọc bảng môn, tối đa 3 MB, mất khoảng 30 giây – 2 phút. Không gửi file có thông tin sinh viên.
              Kết quả hiện ở bảng xem trước bên dưới để thầy cô kiểm tra trước khi bấm Nhập; AI có thể đọc sai.
            </p>
            <input type="file" accept=".pdf,.docx,application/pdf" disabled={aiBusy} onChange={(e) => onAiFile(e.target.files?.[0])} aria-label="Chọn file PDF hoặc Word để AI đọc"
              className="block w-full text-sm text-slate-300 file:mr-3 file:rounded-lg file:border-0 file:bg-violet-500/25 file:px-3 file:py-1.5 file:text-violet-100" />
            {aiBusy && <p className="text-sm text-violet-200 motion-safe:animate-pulse">AI đang đọc file…</p>}
          </div>
        )}
        {sheets && sheets.length > 1 && (
          <Field label="Sheet">
            <Select value={pick} onChange={(e) => setPick(Number(e.target.value))}>
              {sheets.map((s, i) => <option key={s.sheet} value={i}>{s.sheet} ({s.rows.length} môn)</option>)}
            </Select>
          </Field>
        )}
        {cur && (
          <>
            <p className="text-sm">Đọc được <b>{cur.rows.length}</b> môn, {cur.rows.reduce((a, r) => a + (r.credits ?? 0), 0)} tín chỉ{cur.skipped ? `, bỏ qua ${cur.skipped} dòng thiếu tên` : ""}. Xem trước:</p>
            <div className="max-h-72 overflow-auto rounded-xl border border-white/10">
              <table className="w-full text-xs">
                <thead className="sticky top-0 bg-[#0D122B] text-left text-slate-400">
                  <tr><th className="px-2 py-1">Mã</th><th className="px-2 py-1">Tên môn</th><th className="px-2 py-1 text-right">TC</th><th className="px-2 py-1 text-right">HK</th><th className="px-2 py-1">Loại</th><th className="px-2 py-1">Khối</th></tr>
                </thead>
                <tbody className="divide-y divide-white/[0.05]">
                  {cur.rows.map((r, i) => (
                    <tr key={i}>
                      <td className="px-2 py-1 font-mono text-cyan-200">{r.course_code ?? "—"}</td>
                      <td className="px-2 py-1">{r.course_name}</td>
                      <td className="px-2 py-1 text-right tabular-nums">{r.credits ?? ""}</td>
                      <td className="px-2 py-1 text-right tabular-nums">{r.semester_no ?? ""}</td>
                      <td className="px-2 py-1">{r.kind ? KIND_LABEL[r.kind] : ""}</td>
                      <td className="px-2 py-1 text-slate-400">{r.block}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {hasCourses && (
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={replace} onChange={(e) => setReplace(e.target.checked)} />
                Xoá các môn đang có rồi nhập lại từ đầu (mặc định: giữ, chỉ thêm / cập nhật theo mã môn)
              </label>
            )}
          </>
        )}
        <ErrorText>{err}</ErrorText>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>Đóng</Button>
          <Button onClick={save} disabled={!cur || busy}>{busy ? "Đang nhập…" : `Nhập ${cur?.rows.length ?? ""} môn`}</Button>
        </div>
      </div>
    </Dialog>
  );
}

function CourseDialog({ programId, course, onClose, onSaved }: { programId: string; course: ProgramCourse | null; onClose: () => void; onSaved: () => void }) {
  const { dept } = useDept();
  const [f, setF] = useState({
    code: course?.course_code ?? "", name: course?.course_name ?? "", credits: course?.credits?.toString() ?? "",
    sem: course?.semester_no?.toString() ?? "", kind: course?.kind ?? "", lt: course?.theory_hours?.toString() ?? "",
    th: course?.practice_hours?.toString() ?? "", block: course?.block ?? "", note: course?.note ?? "",
  });
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value }));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const n = (s: string) => (s.trim() === "" ? null : Number(s));
  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!f.name.trim()) return setErr("Nhập tên môn.");
    setBusy(true);
    const row = {
      course_code: f.code.replace(/\s+/g, "").toUpperCase() || null, course_name: f.name.trim(), credits: n(f.credits), semester_no: n(f.sem),
      kind: (f.kind || null) as CourseKind | null, theory_hours: n(f.lt), practice_hours: n(f.th), block: f.block.trim() || null, note: f.note.trim() || null,
    };
    const { error } = course
      ? await sb().from("program_courses").update(row).eq("id", course.id)
      : await sb().from("program_courses").insert({ ...row, program_id: programId, department_id: dept.id, sort_order: 100000 });
    setBusy(false);
    if (error) return setErr(/program_courses_code/.test(error.message) ? "Mã môn này đã có trong chương trình." : viError(error));
    onSaved();
  }
  async function remove() {
    if (!course || !confirm(`Xoá môn "${course.course_name}" khỏi chương trình?`)) return;
    const { error } = await sb().from("program_courses").delete().eq("id", course.id);
    if (error) return setErr(viError(error));
    onSaved();
  }
  return (
    <Dialog open onClose={onClose} title={course ? "Sửa môn" : "Thêm môn"}>
      <form onSubmit={save} className="space-y-3">
        <div className="grid grid-cols-[8rem_1fr] gap-3">
          <Field label="Mã môn"><Input value={f.code} onChange={set("code")} placeholder="MAR421" /></Field>
          <Field label="Tên môn"><Input value={f.name} onChange={set("name")} required autoFocus /></Field>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Field label="Tín chỉ"><Input type="number" min={0} step={0.5} value={f.credits} onChange={set("credits")} /></Field>
          <Field label="Học kỳ"><Input type="number" min={1} max={20} value={f.sem} onChange={set("sem")} /></Field>
          <Field label="Lý thuyết (tiết)"><Input type="number" min={0} value={f.lt} onChange={set("lt")} /></Field>
          <Field label="Thực hành (tiết)"><Input type="number" min={0} value={f.th} onChange={set("th")} /></Field>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Loại">
            <Select value={f.kind} onChange={set("kind")}>
              <option value="">—</option><option value="required">Bắt buộc</option><option value="elective">Tự chọn</option>
            </Select>
          </Field>
          <Field label="Khối kiến thức"><Input value={f.block} onChange={set("block")} placeholder="Chuyên ngành" /></Field>
        </div>
        <Field label="Ghi chú"><Input value={f.note} onChange={set("note")} placeholder="Học trước: MAR101" /></Field>
        <ErrorText>{err}</ErrorText>
        <div className="flex gap-2">
          {course && <Button type="button" variant="danger" onClick={remove}><Trash2 size={15} /> Xoá</Button>}
          <Button type="button" variant="ghost" className="ml-auto" onClick={onClose}>Huỷ</Button>
          <Button type="submit" disabled={busy}>{busy ? "Đang lưu…" : "Lưu"}</Button>
        </div>
      </form>
    </Dialog>
  );
}

function downloadTemplate() {
  const ws = XLSX.utils.aoa_to_sheet([TEMPLATE_HEADER, ...TEMPLATE_ROWS]);
  ws["!cols"] = [{ wch: 5 }, { wch: 13 }, { wch: 40 }, { wch: 10 }, { wch: 14 }, { wch: 14 }, { wch: 8 }, { wch: 18 }, { wch: 18 }, { wch: 24 }];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "CTĐT");
  XLSX.writeFile(wb, "Mau-chuong-trinh-dao-tao.xlsx");
}

function exportProgram(p: Program, courses: ProgramCourse[]) {
  const ws = XLSX.utils.aoa_to_sheet([
    TEMPLATE_HEADER,
    ...courses.map((c, i) => [i + 1, c.course_code ?? "", c.course_name, c.credits ?? "", c.theory_hours ?? "", c.practice_hours ?? "", c.semester_no ?? "",
      c.kind ? KIND_LABEL[c.kind] : "", c.block ?? "", c.note ?? ""]),
  ]);
  ws["!cols"] = [{ wch: 5 }, { wch: 13 }, { wch: 40 }, { wch: 10 }, { wch: 14 }, { wch: 14 }, { wch: 8 }, { wch: 18 }, { wch: 18 }, { wch: 24 }];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "CTĐT");
  XLSX.writeFile(wb, `CTDT-${programLabel(p).replace(/[^\p{L}\p{N}]+/gu, "-")}.xlsx`);
}
