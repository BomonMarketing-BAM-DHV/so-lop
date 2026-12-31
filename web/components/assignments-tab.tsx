"use client";
// Tab Bài tập / Form: tạo bài (nộp file, điền form, hoặc nộp giấy), hạn chót, trừ điểm trễ,
// công bố cho sinh viên; xem bài nộp (Đúng hạn / Nộp trễ), mở file bằng link ký tạm thời,
// chấm điểm + nhận xét ngay trong bảng.
import { ClipboardCheck, Eye, EyeOff, FileText, ListChecks, Paperclip, Pencil, Plus, Scale, Sparkles, Trash2, Upload, X } from "lucide-react";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useState } from "react";
import { dueIn, fromVNInput, lateDays, toVNInput, vnDateTime } from "@/lib/datetime";
import { orderAfterMove, renumberSteps, type Numbered } from "@/lib/assignment-order";
import { fmt } from "@/lib/grading/words";
import { openStored, removeStored, storeFile, type Store } from "@/lib/files";
import { assignmentFilePath } from "@/lib/upload";
import { attachmentBucket } from "@/lib/course-library";
import { sb, viError } from "@/lib/supabase/client";
import { fetchAllRows } from "@/lib/supabase/fetch-all";
import { n, type ClassRow, type Enrollment } from "@/lib/types";
import { FormAnswers, FormBuilder, type Answers, type Question } from "./form-fields";
import { CellInput, parseNum } from "./grade-cells";
import { Kbd } from "./hotkeys";
import { Badge, Button, Card, cx, Dialog, ErrorText, Field, Input, Select, Spinner, Textarea } from "./ui";
import { parseMarks, parseRubric, type Marks, type Rubric } from "@/lib/rubric";
import { isMissingObject } from "@/lib/system-status";
import { LEVELS, PARTICIPATION_SQL } from "@/lib/participation";
import { groupKeyOf, groupProgress } from "@/lib/group-progress";
import { COLOR_CLS } from "@/lib/tracker";
import type { GradeTarget } from "./rubric";
import { Xh } from "./xh";
import { XhWord, xhWord } from "@/lib/xung-ho";

// Rubric (0047): hộp thiết lập và hộp chấm lần lượt chỉ tải khi bấm.
const RubricEditorDialog = dynamic(() => import("./rubric").then((m) => m.RubricEditorDialog), { ssr: false });
const GradeOneDialog = dynamic(() => import("./rubric").then((m) => m.GradeOneDialog), { ssr: false });
// Hoạt động chấm mức tham gia (0050): bảng chấm mức chỉ tải khi mở hoạt động.
const ParticipationPanel = dynamic(() => import("./participation-panel").then((m) => m.ParticipationPanel), { ssr: false });

export type AsgMode = "file" | "form" | "offline";
export type AsgKind = "individual" | "group_mid" | "group_final";
export type Assignment = {
  id: string;
  class_id: string;
  no: number;
  title: string;
  kind: AsgKind;
  description: string | null;
  due_at: string | null;
  max_score: number;
  mode: AsgMode;
  form_schema: Question[] | null;
  accept: string[] | null;
  max_file_mb: number;
  max_files: number;
  allow_late: boolean;
  late_penalty_per_day: number;
  late_penalty_max: number | null;
  is_graded: boolean;
  published: boolean;
  /** File đề / tài liệu giảng viên đính kèm (0038); sinh viên tải được khi bài đã công bố. */
  attachments: FileRef[] | null;
  /** Hoạt động không cần nộp bài, chấm mức tham gia (0050; đọc riêng, chưa chạy file SQL thì luôn false). */
  participation?: boolean;
};
type SqlState = "loading" | "ok" | "missing";
export type FileRef = { path: string; name: string; size: number; type?: string; store?: Store; added_at?: string };
type Sub = {
  assignment_id: string;
  enrollment_id: string;
  submitted: boolean;
  submitted_at: string | null;
  submit_count: number;
  files: FileRef[] | null;
  form_answers: Answers | null;
  source: string;
  score: number | null;
  feedback: string | null;
  timeliness: string | null;
  days_late: number;
  final_score: number | null;
};

/** Đánh lại số Bài 1, 2, 3… theo `order` (danh sách id). Trả lỗi (tiếng Việt) hoặc "". */
async function applyOrder(list: Numbered[], order: string[]) {
  for (const step of renumberSteps(list, order)) {
    const res = await Promise.all(step.map((x) => sb().from("assignments").update({ no: x.no }).eq("id", x.id)));
    const bad = res.find((r) => r.error);
    if (bad?.error) return viError(bad.error);
  }
  return "";
}

export const MODE_LABEL: Record<AsgMode, string> = { file: "Nộp file", form: "Điền form", offline: "Nộp giấy / trên lớp" };
export const KIND_LABEL: Record<AsgKind, string> = { individual: "Cá nhân", group_mid: "Nhóm giữa kỳ (TT)", group_final: "Nhóm cuối kỳ (CK)" };
const ASG_COLS = "id, class_id, no, title, kind, description, due_at, max_score, mode, form_schema, accept, max_file_mb, max_files, allow_late, late_penalty_per_day, late_penalty_max, is_graded, published, attachments";

export function mb(bytes: number) {
  return bytes >= 1048576 ? `${(bytes / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

/** Mở file nộp bằng link ký tạm thời (R2: 1 giờ; Supabase: 5 phút). */
export function openFile(f: FileRef, download = false) {
  return openStored("submissions", f.path, f.store, f.name, download);
}

/** Mở file đề giảng viên đính vào bài tập (bucket riêng `assignment-files` khi không qua R2; file giao từ thư viện học phần ở `course-library`). */
export function openAttachment(f: FileRef, download = false) {
  return openStored(attachmentBucket(f.path), f.path, f.store, f.name, download);
}

/** Danh sách file đề, bấm để tải (dùng ở tab Bài tập và Cổng sinh viên). */
export function AttachmentList({ files, onError, className }: { files: FileRef[] | null | undefined; onError: (msg: string) => void; className?: string }) {
  if (!files?.length) return null;
  return (
    <div className={cx("space-y-1", className)}>
      {files.map((f) => (
        <button key={f.path} type="button" onClick={(e) => { e.stopPropagation(); openAttachment(f, true).catch((err) => onError(viError(err))); }} className="flex max-w-full items-center gap-1 truncate text-left text-sm text-cyan-300 hover:underline">
          <Paperclip size={13} className="shrink-0" aria-hidden /> <span className="truncate">{f.name}</span> <span className="shrink-0 text-xs text-slate-400">({mb(f.size)})</span>
        </button>
      ))}
    </div>
  );
}

export function AssignmentsTab({ cls, enrollments, onChanged }: { cls: ClassRow; enrollments: Enrollment[]; onChanged: () => void }) {
  const [list, setList] = useState<Assignment[]>([]);
  const [counts, setCounts] = useState<Map<string, number>>(new Map());
  // Ai đã nộp từng bài (để bài nhóm đếm theo nhóm)
  const [subIds, setSubIds] = useState<Map<string, Set<string>>>(new Map());
  const [sel, setSel] = useState<string>("");
  const [edit, setEdit] = useState<Assignment | "new" | null>(null);
  const [err, setErr] = useState("");
  const [loading, setLoading] = useState(true);
  const [partSql, setPartSql] = useState<SqlState>("loading");
  // số bạn đã chấm mức của từng hoạt động
  const [rated, setRated] = useState<Map<string, number>>(new Map());

  const load = useCallback(async () => {
    const { data, error } = await sb().from("assignments").select(ASG_COLS).eq("class_id", cls.id).order("no");
    if (error) return setErr(viError(error));
    // Hoạt động chấm mức tham gia (0050): đọc riêng để lớp chưa chạy file SQL vẫn mở tab như cũ.
    const pr = await sb().from("assignments").select("id, participation").eq("class_id", cls.id);
    const part = new Set(pr.error ? [] : (pr.data as { id: string; participation: boolean }[]).filter((x) => x.participation).map((x) => x.id));
    setPartSql(pr.error ? "missing" : "ok");
    const l = (data as Assignment[]).map((a) => ({ ...a, max_score: Number(a.max_score), late_penalty_per_day: Number(a.late_penalty_per_day), late_penalty_max: n(a.late_penalty_max), participation: part.has(a.id) }));
    setList(l);
    if (l.length) {
      // lớp đông nhiều bài có thể quá 1000 dòng: đọc theo trang để số "đã nộp" đúng
      const { data: sd, error: e2 } = await fetchAllRows<{ assignment_id: string; enrollment_id: string }>(() =>
        sb().from("submissions").select("assignment_id, enrollment_id").eq("submitted", true).in("assignment_id", l.map((a) => a.id)).order("assignment_id").order("enrollment_id"),
      );
      if (e2) setErr(viError(e2));
      const m = new Map<string, number>();
      const who = new Map<string, Set<string>>();
      for (const s of sd) {
        m.set(s.assignment_id, (m.get(s.assignment_id) ?? 0) + 1);
        who.set(s.assignment_id, (who.get(s.assignment_id) ?? new Set()).add(s.enrollment_id));
      }
      setCounts(m);
      setSubIds(who);
      if (part.size) {
        const { data: ld } = await fetchAllRows<{ assignment_id: string }>(() =>
          sb().from("submissions").select("assignment_id, enrollment_id").not("level", "is", null).in("assignment_id", [...part]).order("assignment_id").order("enrollment_id"),
        );
        const lm = new Map<string, number>();
        for (const s of ld ?? []) lm.set(s.assignment_id, (lm.get(s.assignment_id) ?? 0) + 1);
        setRated(lm);
      }
    }
    setSel((cur) => (cur && l.some((a) => a.id === cur) ? cur : l.at(-1)?.id ?? ""));
  }, [cls.id]);

  useEffect(() => {
    Promise.resolve().then(load).finally(() => setLoading(false));
  }, [load]);

  async function togglePublish(a: Assignment) {
    setErr("");
    const { error } = await sb().from("assignments").update({ published: !a.published }).eq("id", a.id);
    if (error) return setErr(viError(error));
    setList((l) => l.map((x) => (x.id === a.id ? { ...x, published: !a.published } : x)));
  }

  async function remove(a: Assignment) {
    // đếm lại ngay trên máy chủ: xoá bài là xoá luôn bài nộp của sinh viên
    const { count, error: ec } = await sb().from("submissions").select("assignment_id", { count: "exact", head: true }).eq("assignment_id", a.id).eq("submitted", true);
    if (ec) return setErr(viError(ec));
    if (count || counts.get(a.id)) return setErr(`“${a.title}” đã có bài nộp nên không xoá được (để giữ bài của sinh viên). ${XhWord()} có thể bấm “Ẩn” để sinh viên không thấy nữa.`);
    if (!confirm(`Xoá bài “${a.title}”? Điểm đã nhập tay cho bài này cũng bị xoá.`)) return;
    const { error } = await sb().from("assignments").delete().eq("id", a.id);
    if (error) return setErr(viError(error));
    // các bài sau lùi lên cho liền số (xoá Bài 1 thì Bài 2 thành Bài 1)
    const rest = list.filter((x) => x.id !== a.id);
    const e2 = await applyOrder(rest, orderAfterMove(rest));
    if (e2) setErr(e2);
    await load();
    onChanged();
  }

  if (loading) return <Spinner />;
  const cur = list.find((a) => a.id === sel);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="mr-auto text-lg font-semibold">Bài tập & Hoạt động</h2>
        <Button onClick={() => setEdit("new")}>
          <Plus size={16} /> Bài tập / hoạt động mới
        </Button>
      </div>
      <ErrorText>{err}</ErrorText>

      {list.length === 0 ? (
        <Card className="p-6 text-sm text-slate-300">
          Lớp chưa có bài tập / hoạt động nào. Bấm <b>Bài tập / hoạt động mới</b> để tạo: sinh viên nộp file (PDF, Word…), điền form, nộp giấy trên lớp (<Xh /> chỉ nhập điểm), hoặc hoạt động không cần nộp bài (<Xh /> chấm mức tham gia).
        </Card>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {list.map((a) => {
            const d = dueIn(a.due_at);
            const c = counts.get(a.id) ?? 0;
            return (
              <Card key={a.id} sheen className={cx("cursor-pointer p-4 transition-colors", a.id === sel && "ring-2 ring-violet-400/60")} onClick={() => setSel(a.id)} role="button" tabIndex={0} aria-pressed={a.id === sel} onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && e.target === e.currentTarget && (e.preventDefault(), setSel(a.id))}>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs text-slate-400">{a.participation ? `Hoạt động ${a.no}` : `Bài ${a.no} · ${KIND_LABEL[a.kind]}`}</div>
                    <div className="truncate font-semibold text-slate-50">{a.title}</div>
                  </div>
                  <Badge tone={a.published ? "green" : "slate"}>{a.published ? "Đã công bố" : "Nháp"}</Badge>
                </div>
                <div className="mt-2 flex flex-wrap gap-1.5 text-xs">
                  {a.participation ? (
                    <Badge tone="cyan"><Sparkles size={12} /> Không cần nộp · mức tham gia</Badge>
                  ) : (
                    <Badge tone="cyan">{a.mode === "file" ? <Paperclip size={12} /> : a.mode === "form" ? <ListChecks size={12} /> : <FileText size={12} />} {MODE_LABEL[a.mode]}</Badge>
                  )}
                  {a.due_at && <Badge tone={d?.late ? "amber" : "slate"}>Hạn {vnDateTime(a.due_at)}</Badge>}
                  {!a.is_graded && !a.participation && <Badge>Không tính điểm</Badge>}
                  {!!a.attachments?.length && <Badge tone="slate"><Paperclip size={12} /> {a.attachments.length} file đề</Badge>}
                </div>
                <div className="mt-3 flex items-center gap-1">
                  <span className="mr-auto text-sm tabular-nums text-slate-200">
                    {a.participation ? <><b className="text-emerald-300">{rated.get(a.id) ?? 0}</b> / {enrollments.length} đã chấm mức</> : a.mode === "offline" ? "Nhập điểm trên bảng" : (() => {
                      const gp = groupProgress(a.kind, enrollments, subIds.get(a.id) ?? new Set());
                      return gp ? <><b className="text-emerald-300">{gp.done}</b> / {gp.total} nhóm đã nộp</> : <><b className="text-emerald-300">{c}</b> / {enrollments.length} đã nộp</>;
                    })()}
                  </span>
                  <Button variant="ghost" className="px-2 py-1" aria-label={a.published ? `Ẩn ${a.title}` : `Công bố ${a.title}`} title={a.published ? "Ẩn khỏi sinh viên" : "Công bố cho sinh viên"} onClick={(e) => { e.stopPropagation(); togglePublish(a); }}>
                    {a.published ? <EyeOff size={15} /> : <Eye size={15} />}
                  </Button>
                  <Button variant="ghost" className="px-2 py-1" aria-label={`Sửa ${a.title}`} onClick={(e) => { e.stopPropagation(); setEdit(a); }}>
                    <Pencil size={15} />
                  </Button>
                  <Button variant="ghost" className="px-2 py-1" aria-label={`Xoá ${a.title}`} onClick={(e) => { e.stopPropagation(); remove(a); }}>
                    <Trash2 size={15} />
                  </Button>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {cur && (cur.participation
        ? <ParticipationPanel key={cur.id} a={cur} enrollments={enrollments} onChanged={() => load()} />
        : <SubmissionsPanel key={cur.id} a={cur} enrollments={enrollments} onChanged={() => { load(); onChanged(); }} />)}

      {edit && (
        <AssignmentEditor
          classId={cls.id}
          partSql={partSql}
          initial={edit === "new" ? null : edit}
          nextNo={list.length + 1}
          all={list}
          onClose={() => setEdit(null)}
          onSaved={async (id) => {
            setEdit(null);
            setSel(id);
            await load();
            onChanged();
          }}
        />
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */

function AssignmentEditor({ classId, partSql, initial, nextNo, all, onClose, onSaved }: {
  classId: string;
  partSql: SqlState;
  initial: Assignment | null;
  nextNo: number;
  all: Numbered[];
  onClose: () => void;
  onSaved: (id: string) => void;
}) {
  const [f, setF] = useState(() => ({
    no: String(initial?.no ?? nextNo),
    title: initial?.title ?? "",
    kind: initial?.kind ?? ("individual" as AsgKind),
    mode: initial?.mode ?? ("file" as AsgMode),
    description: initial?.description ?? "",
    due: toVNInput(initial?.due_at),
    allow_late: initial?.allow_late ?? true,
    per_day: String(initial?.late_penalty_per_day ?? 0),
    max_pen: initial?.late_penalty_max == null ? "" : String(initial.late_penalty_max),
    accept: (initial?.accept ?? ["pdf"]).join(", "),
    max_file_mb: initial?.max_file_mb ?? 20,
    max_files: initial?.max_files ?? 1,
    is_graded: initial?.is_graded ?? true,
    published: initial?.published ?? false,
    schema: initial?.form_schema ?? ([{ id: "q1", type: "textarea", label: "", required: true }] as Question[]),
    participation: initial?.participation ?? false,
  }));
  const part = f.participation;
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState("");
  // file đề: giữ file cũ (bỏ bớt được) + file mới chọn, tải lên khi bấm Lưu (bài mới cần id trước)
  const [kept, setKept] = useState<FileRef[]>(() => initial?.attachments ?? []);
  const [added, setAdded] = useState<File[]>([]);
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((x) => ({ ...x, [k]: v }));

  function pickFiles(list: FileList | null) {
    if (!list?.length) return;
    const all = [...added, ...Array.from(list)];
    const big = all.find((x) => x.size > 50 * 1048576);
    if (big) return setErr(`“${big.name}” vượt giới hạn 50 MB.`);
    const empty = all.find((x) => x.size === 0);
    if (empty) return setErr(`“${empty.name}” rỗng.`);
    if (kept.length + all.length > 20) return setErr("Mỗi bài đính tối đa 20 file.");
    setErr("");
    setAdded(all);
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setErr("");
    const perDay = parseNum(f.per_day);
    const maxPen = parseNum(f.max_pen);
    if (!f.title.trim()) return setErr(part ? `${XhWord()} nhập tiêu đề hoạt động.` : `${XhWord()} nhập tên bài.`);
    const wantNo = Number(f.no);
    if (!Number.isInteger(wantNo) || wantNo < 1) return setErr("Số bài phải là số nguyên từ 1 trở lên.");
    if (perDay === "bad" || (perDay ?? 0) < 0 || maxPen === "bad" || (maxPen ?? 0) < 0) return setErr("Điểm trừ trễ phải là số không âm.");
    const schema = f.schema.map((q) => ({ ...q, label: q.label.trim(), options: q.options?.map((o) => o.trim()).filter(Boolean) }));
    if (f.mode === "form" && !part) {
      if (!schema.length) return setErr("Form cần ít nhất 1 câu hỏi.");
      if (schema.some((q) => !q.label)) return setErr("Còn câu hỏi chưa có nội dung.");
      if (schema.some((q) => (q.type === "choice" || q.type === "multi") && !q.options?.length)) return setErr("Câu chọn một / chọn nhiều cần có lựa chọn.");
    }
    const accept = f.accept.split(/[\s,;]+/).map((s) => s.replace(/^\./, "").toLowerCase()).filter(Boolean);
    const row = {
      class_id: classId,
      title: f.title.trim(),
      kind: f.kind,
      mode: f.mode,
      description: f.description.trim() || null,
      due_at: fromVNInput(f.due),
      allow_late: f.allow_late,
      late_penalty_per_day: perDay ?? 0,
      late_penalty_max: maxPen,
      accept: f.mode === "file" && accept.length ? accept : null,
      max_file_mb: Math.min(50, Math.max(1, f.max_file_mb)),
      max_files: Math.min(10, Math.max(1, f.max_files)),
      is_graded: f.is_graded,
      published: f.published,
      form_schema: f.mode === "form" ? schema : initial?.form_schema ?? null,
      // Hoạt động không cần nộp bài: sinh viên không nộp online, không hạn chót, không tính điểm; chấm mức từng bạn.
      ...(part ? { kind: "individual" as AsgKind, mode: "offline" as AsgMode, due_at: null, allow_late: true, late_penalty_per_day: 0, late_penalty_max: null, accept: null, is_graded: false } : {}),
      // Chỉ gửi cột participation khi database đã có (đã chạy file SQL 0050), để lớp chưa nâng cấp vẫn lưu bài như cũ.
      ...(partSql === "ok" ? { participation: part } : {}),
    };
    setBusy(true);
    // bài mới thêm vào cuối trước, rồi mới chuyển tới số thầy/cô chọn
    const free = Math.max(0, ...all.map((a) => a.no)) + 1;
    const q = initial
      ? sb().from("assignments").update(row).eq("id", initial.id).select("id").single()
      : sb().from("assignments").insert({ ...row, no: free }).select("id").single();
    const { data, error } = await q;
    if (error) {
      setBusy(false);
      return setErr(viError(error));
    }
    const id = (data as { id: string }).id;
    const removed = (initial?.attachments ?? []).filter((x) => !kept.some((k) => k.path === x.path));
    if (added.length || removed.length) {
      const refs: FileRef[] = [...kept];
      let i = 0;
      try {
        for (; i < added.length; i++) {
          const file = added[i];
          const path = assignmentFilePath(classId, id, file.name);
          const store = await storeFile("assignment-files", path, file, (pct) => setProgress(`Đang tải file ${i + 1}/${added.length}: ${pct}%`));
          refs.push({ path, name: file.name, size: file.size, type: file.type || undefined, store });
        }
      } catch (ex) {
        setBusy(false);
        setProgress("");
        await sb().from("assignments").update({ attachments: refs }).eq("id", id);
        setKept(refs);
        setAdded(added.slice(i));
        return setErr(`Đã lưu bài nhưng chưa tải hết file đề: ${viError(ex)}`);
      }
      setProgress("");
      const { error: ea } = await sb().from("assignments").update({ attachments: refs }).eq("id", id);
      if (ea) {
        setBusy(false);
        return setErr(viError(ea));
      }
      // file đã gỡ: xoá khỏi kho (lỗi thì bỏ qua, sinh viên cũng không mở được nữa vì không còn trong danh sách)
      // file dùng chung của thư viện học phần (hp/…) chỉ gỡ khỏi bài, không xoá khỏi thư viện
      const own = removed.filter((x) => !x.path.startsWith("hp/"));
      if (own.length) await removeStored("assignment-files", own.map((x) => ({ key: x.path, store: x.store }))).catch(() => undefined);
    }
    const now = initial ? all : [...all, { id, no: free }];
    const e2 = await applyOrder(now, orderAfterMove(now, id, wantNo));
    setBusy(false);
    if (e2) return setErr(e2);
    onSaved(id);
  }

  return (
    <Dialog open onClose={onClose} title={initial ? `Sửa ${initial.participation ? "hoạt động" : "bài"} ${initial.no}` : `Bài tập / hoạt động mới (số ${nextNo})`} wide>
      <form onSubmit={save} className="space-y-4">
        <div className="space-y-1.5">
          <div className="grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label="Sinh viên có cần nộp bài không">
            {([
              [false, "Sinh viên nộp bài", "Nộp file, điền form hoặc nộp giấy; chấm điểm."],
              [true, "Không cần nộp bài", `Hoạt động trên lớp; ${xhWord()} chấm mức tham gia từng bạn.`],
            ] as const).map(([v, label, hint]) => {
              const off = v && partSql === "missing";
              return (
                <button key={label} type="button" role="radio" aria-checked={part === v} disabled={off} onClick={() => set("participation", v)}
                  title={off ? `Cần chạy file SQL ${PARTICIPATION_SQL} trên Supabase` : undefined}
                  className={cx("rounded-xl border px-3 py-2 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-50",
                    part === v ? "border-violet-300/60 bg-violet-500/15 ring-1 ring-violet-300/40" : "border-white/15 hover:border-cyan-300/50")}>
                  <span className="block text-sm font-medium text-slate-50">{label}</span>
                  <span className="block text-xs text-slate-400">{off ? `Cần chạy file SQL ${PARTICIPATION_SQL} trên Supabase.` : hint}</span>
                </button>
              );
            })}
          </div>
          {part && (
            <p className="flex flex-wrap items-center gap-1.5 text-xs text-slate-300">
              Mức tham gia:
              {LEVELS.map((l) => <span key={l.v} className={cx("rounded px-1.5 py-0.5 font-medium", COLOR_CLS[l.color])}>{l.label}</span>)}
              <span>· chỉ để theo dõi, không đổi thành điểm.</span>
            </p>
          )}
        </div>
        <div className="grid gap-3 sm:grid-cols-[7rem_1fr]">
          <Field label="Số thứ tự" hint={`1 – ${initial ? all.length : all.length + 1}`}>
            <Input type="number" min={1} max={initial ? all.length : all.length + 1} value={f.no} onChange={(e) => set("no", e.target.value)} />
          </Field>
          <Field label={part ? "Tiêu đề hoạt động" : "Tên bài tập"}>
            <Input value={f.title} onChange={(e) => set("title", e.target.value)} placeholder={part ? "Vd: Hoạt động 1 – Thảo luận nhóm về định vị thương hiệu" : "Vd: Bài tập 1 – Phân tích SWOT"} autoFocus />
          </Field>
        </div>
        {!part && (
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Cách nộp">
            <Select value={f.mode} onChange={(e) => set("mode", e.target.value as AsgMode)}>
              {(Object.keys(MODE_LABEL) as AsgMode[]).map((m) => (
                <option key={m} value={m}>{MODE_LABEL[m]}</option>
              ))}
            </Select>
          </Field>
          <Field label="Ai nộp" hint={f.kind !== "individual" ? "Một bạn nộp là cả nhóm được ghi nhận; điểm nhập cho một bạn áp cho cả nhóm." : undefined}>
            <Select value={f.kind} onChange={(e) => set("kind", e.target.value as AsgKind)}>
              {(Object.keys(KIND_LABEL) as AsgKind[]).map((k) => (
                <option key={k} value={k}>{KIND_LABEL[k]}</option>
              ))}
            </Select>
          </Field>
        </div>
        )}
        <Field label={part ? "Đề bài / nội dung hoạt động (không bắt buộc)" : "Đề bài / hướng dẫn cho sinh viên (không bắt buộc)"}>
          <Textarea value={f.description} onChange={(e) => set("description", e.target.value)} placeholder={part ? "Câu hỏi thảo luận, tình huống, cách làm trên lớp…" : "Yêu cầu, độ dài, cách đặt tên file…"} />
        </Field>

        <fieldset className="space-y-2 rounded-xl border border-white/10 p-3">
          <legend className="px-1 text-sm font-medium text-slate-200">File đề / tài liệu cho sinh viên</legend>
          <p className="text-xs text-slate-400">Sinh viên của lớp tải được khi bài đã công bố. Không đính file đáp án ở đây. Tối đa 50 MB/file.</p>
          {kept.map((x) => (
            <div key={x.path} className="flex items-center gap-2 text-sm">
              <button type="button" onClick={() => openAttachment(x, true).catch((e) => setErr(viError(e)))} className="flex min-w-0 items-center gap-1 truncate text-left text-cyan-300 hover:underline">
                <Paperclip size={13} className="shrink-0" aria-hidden /> <span className="truncate">{x.name}</span>
              </button>
              <span className="shrink-0 text-xs text-slate-400">{mb(x.size)}</span>
              <Button type="button" variant="ghost" className="ml-auto px-2 py-1" aria-label={`Gỡ ${x.name}`} onClick={() => setKept((l) => l.filter((y) => y.path !== x.path))}>
                <X size={14} />
              </Button>
            </div>
          ))}
          {added.map((x, i) => (
            <div key={`${x.name}-${i}`} className="flex items-center gap-2 text-sm">
              <span className="flex min-w-0 items-center gap-1 truncate text-slate-100"><Upload size={13} className="shrink-0" aria-hidden /> <span className="truncate">{x.name}</span></span>
              <span className="shrink-0 text-xs text-slate-400">{mb(x.size)} · tải lên khi lưu</span>
              <Button type="button" variant="ghost" className="ml-auto px-2 py-1" aria-label={`Bỏ ${x.name}`} onClick={() => setAdded((l) => l.filter((_, j) => j !== i))}>
                <X size={14} />
              </Button>
            </div>
          ))}
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-white/15 px-3 py-1.5 text-sm text-slate-100 hover:bg-white/5">
            <Paperclip size={14} aria-hidden /> Chọn file đề…
            <input type="file" multiple className="sr-only" onChange={(e) => { pickFiles(e.target.files); e.target.value = ""; }} />
          </label>
        </fieldset>

        {!part && (
        <fieldset className="grid gap-3 rounded-xl border border-white/10 p-3 sm:grid-cols-3">
          <legend className="px-1 text-sm font-medium text-slate-200">Hạn chót & trễ hạn</legend>
          <Field label="Hạn chót (giờ VN)" hint="Để trống = không có hạn.">
            <Input type="datetime-local" value={f.due} onChange={(e) => set("due", e.target.value)} />
          </Field>
          <Field label="Trừ mỗi ngày trễ" hint="Điểm (thang 10). 0 = không trừ.">
            <Input inputMode="decimal" value={f.per_day} onChange={(e) => set("per_day", e.target.value)} />
          </Field>
          <Field label="Trừ tối đa" hint="Để trống = không giới hạn.">
            <Input inputMode="decimal" value={f.max_pen} onChange={(e) => set("max_pen", e.target.value)} />
          </Field>
          <label className="flex items-center gap-2 text-sm text-slate-200 sm:col-span-3">
            <input type="checkbox" checked={f.allow_late} onChange={(e) => set("allow_late", e.target.checked)} className="h-4 w-4 accent-cyan-400" />
            Cho nộp sau hạn (bị ghi “Nộp trễ” và trừ điểm như trên). Bỏ chọn = khoá nộp khi hết hạn.
          </label>
        </fieldset>
        )}

        {f.mode === "file" && !part && (
          <fieldset className="grid gap-3 rounded-xl border border-white/10 p-3 sm:grid-cols-3">
            <legend className="px-1 text-sm font-medium text-slate-200">File nộp</legend>
            <Field label="Loại file cho phép" hint="Vd: pdf, docx. Để trống = mọi loại.">
              <Input value={f.accept} onChange={(e) => set("accept", e.target.value)} />
            </Field>
            <Field label="Dung lượng tối đa / file (MB)" hint="Khuyên dùng ≤ 20 MB (gói miễn phí có 1 GB tổng).">
              <Input type="number" min={1} max={50} value={f.max_file_mb} onChange={(e) => set("max_file_mb", Number(e.target.value) || 20)} />
            </Field>
            <Field label="Số file tối đa">
              <Input type="number" min={1} max={10} value={f.max_files} onChange={(e) => set("max_files", Number(e.target.value) || 1)} />
            </Field>
          </fieldset>
        )}

        {f.mode === "form" && !part && (
          <fieldset className="space-y-2 rounded-xl border border-white/10 p-3">
            <legend className="px-1 text-sm font-medium text-slate-200">Câu hỏi</legend>
            <FormBuilder value={f.schema} onChange={(v) => set("schema", v)} />
          </fieldset>
        )}

        <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm text-slate-200">
          {!part && (
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={f.is_graded} onChange={(e) => set("is_graded", e.target.checked)} className="h-4 w-4 accent-cyan-400" />
            Tính vào điểm BT (điểm quá trình)
          </label>
          )}
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={f.published} onChange={(e) => set("published", e.target.checked)} className="h-4 w-4 accent-cyan-400" />
            Công bố ngay cho sinh viên
          </label>
        </div>

        <ErrorText>{err}</ErrorText>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onClose}>Huỷ</Button>
          {progress && <span className="mr-auto self-center text-xs text-slate-300" role="status">{progress}</span>}
          <Button type="submit" disabled={busy}>{busy ? "Đang lưu…" : part ? "Lưu hoạt động" : "Lưu bài"}</Button>
        </div>
      </form>
    </Dialog>
  );
}

/* ------------------------------------------------------------------ */

function SubmissionsPanel({ a, enrollments, onChanged }: { a: Assignment; enrollments: Enrollment[]; onChanged: () => void }) {
  const [subs, setSubs] = useState<Map<string, Sub>>(new Map());
  const [view, setView] = useState<{ e: Enrollment; s: Sub } | null>(null);
  const [filter, setFilter] = useState<"all" | "done" | "missing" | "late">("all");
  const [err, setErr] = useState("");
  const groupKey = groupKeyOf(a.kind);
  // Bài nhóm: mặc định xem mỗi nhóm một dòng (tên nhóm, thành viên, bài / câu trả lời của nhóm), bấm để xem từng bạn.
  const [byGroup, setByGroup] = useState(!!groupKey);
  const [gnames, setGnames] = useState<Map<string, string>>(new Map());
  // Rubric (0047): đọc riêng để lớp chưa chạy file SQL vẫn mở được bài như cũ.
  const [rubric, setRubric] = useState<Rubric | null>(null);
  const [rubricSql, setRubricSql] = useState<"loading" | "ok" | "missing">("loading");
  const [marks, setMarks] = useState<Map<string, Marks>>(new Map());
  const [editRubric, setEditRubric] = useState(false);
  const [grading, setGrading] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (groupKey) {
      sb().from("class_groups").select("id, name").eq("class_id", a.class_id).eq("kind", groupKey === "tt_group_id" ? "TT" : "CK")
        .then(({ data }) => setGnames(new Map(((data ?? []) as { id: string; name: string }[]).map((g) => [g.id, g.name]))));
    }
    const [v, rb, mk] = await Promise.all([
      sb().from("v_submissions").select("*").eq("assignment_id", a.id),
      sb().from("assignments").select("rubric").eq("id", a.id).maybeSingle(),
      sb().from("submissions").select("enrollment_id, rubric_marks").eq("assignment_id", a.id).not("rubric_marks", "is", null),
    ]);
    if (v.error) return setErr(viError(v.error));
    setSubs(new Map((v.data as Sub[]).map((s) => [s.enrollment_id, { ...s, score: n(s.score), final_score: n(s.final_score) }])));
    if (rb.error) setRubricSql(isMissingObject(rb.error) ? "missing" : "ok");
    else {
      setRubricSql("ok");
      setRubric(parseRubric((rb.data as { rubric: unknown } | null)?.rubric));
    }
    if (!mk.error) setMarks(new Map((mk.data as { enrollment_id: string; rubric_marks: unknown }[]).map((x) => [x.enrollment_id, parseMarks(x.rubric_marks)])));
  }, [a.id, a.class_id, groupKey]);
  useEffect(() => {
    Promise.resolve().then(load);
  }, [load]);

  /** Bài nhóm: nhập cho một bạn → áp cho cả nhóm. */
  const targets = (e: Enrollment) => (groupKey && e[groupKey] ? enrollments.filter((x) => x[groupKey] === e[groupKey]) : [e]);

  async function save(e: Enrollment, patch: Partial<Pick<Sub, "score" | "feedback" | "submitted">> & { rubric_marks?: Marks | null }) {
    setErr("");
    const ts = targets(e);
    if ("rubric_marks" in patch)
      setMarks((m) => {
        const next = new Map(m);
        for (const t of ts) if (patch.rubric_marks) next.set(t.id, patch.rubric_marks); else next.delete(t.id);
        return next;
      });
    const rows = ts.map((t) => ({ assignment_id: a.id, enrollment_id: t.id, ...patch, ...(patch.submitted !== undefined ? { source: "manual", checked_at: new Date().toISOString() } : {}) }));
    const { error } = await sb().from("submissions").upsert(rows);
    if (error) {
      setErr(viError(error));
      return false;
    }
    setSubs((m) => {
      const next = new Map(m);
      for (const t of ts) {
        const old = next.get(t.id) ?? ({ assignment_id: a.id, enrollment_id: t.id, submitted: false, submitted_at: null, submit_count: 0, files: null, form_answers: null, source: "manual", score: null, feedback: null, timeliness: null, days_late: 0, final_score: null } as Sub);
        const merged = { ...old, ...patch };
        const late = lateDays(merged.submitted_at, a.due_at);
        const pen = Math.min(a.late_penalty_max ?? Infinity, late * a.late_penalty_per_day);
        next.set(t.id, { ...merged, final_score: merged.score == null ? null : Math.max(0, merged.score - pen) });
      }
      return next;
    });
    onChanged();
    return true;
  }

  async function saveScore(e: Enrollment, raw: string) {
    const v = parseNum(raw);
    if (v === "bad" || (v != null && (v < 0 || v > 10))) {
      setErr("Điểm phải từ 0 đến 10.");
      return false;
    }
    return save(e, { score: v });
  }

  const rows = useMemo(() => {
    return enrollments.filter((e) => {
      const s = subs.get(e.id);
      if (filter === "done") return s?.submitted;
      if (filter === "missing") return !s?.submitted;
      if (filter === "late") return s?.timeliness === "Nộp trễ";
      return true;
    });
  }, [enrollments, subs, filter]);

  // Mỗi nhóm một dòng; bạn chưa có nhóm đứng riêng ở cuối. Dòng nhóm lấy bài của bạn đã nộp (cả nhóm như nhau).
  const groupRows = useMemo(() => {
    if (!groupKey) return [];
    const m = new Map<string, Enrollment[]>();
    const loose: Enrollment[] = [];
    for (const e of enrollments) {
      const g = e[groupKey];
      if (g) m.set(g, [...(m.get(g) ?? []), e]);
      else loose.push(e);
    }
    const out = [...m.entries()].map(([gid, members]) => {
      const rep = members.find((x) => subs.get(x.id)?.submitted) ?? members[0];
      return { key: gid, name: gnames.get(gid) ?? "Nhóm", members, rep, sub: subs.get(rep.id) };
    }).sort((x, y) => x.name.localeCompare(y.name, "vi", { numeric: true }));
    for (const e of loose) out.push({ key: e.id, name: "Chưa có nhóm", members: [e], rep: e, sub: subs.get(e.id) });
    return out.filter((g) => {
      if (filter === "done") return g.sub?.submitted;
      if (filter === "missing") return !g.sub?.submitted;
      if (filter === "late") return g.sub?.timeliness === "Nộp trễ";
      return true;
    });
  }, [groupKey, enrollments, subs, gnames, filter]);
  const gp = groupProgress(a.kind, enrollments, new Set(enrollments.filter((e) => subs.get(e.id)?.submitted).map((e) => e.id)));

  const gradeList: GradeTarget[] = rows.map((e) => {
    const s = subs.get(e.id);
    return {
      id: e.id,
      mssv: e.students.student_code,
      name: e.students.full_name,
      submitted: !!s?.submitted,
      status: s?.submitted ? (a.mode === "offline" ? "Đã nộp" : s.timeliness ?? "Đã nộp") : "Chưa nộp",
      files: (s?.files ?? []).map((f) => ({ path: f.path, name: f.name })),
      hasForm: !!s?.form_answers,
      score: s?.score ?? null,
      feedback: s?.feedback ?? null,
      marks: marks.get(e.id) ?? {},
    };
  });
  const firstToGrade = () => (gradeList.find((x) => x.submitted && x.score == null) ?? gradeList.find((x) => x.submitted) ?? gradeList[0])?.id ?? null;

  const done = enrollments.filter((e) => subs.get(e.id)?.submitted).length;
  const late = enrollments.filter((e) => subs.get(e.id)?.timeliness === "Nộp trễ").length;
  const gradedDone = enrollments.filter((e) => subs.get(e.id)?.submitted && subs.get(e.id)?.score != null).length;
  const online = a.mode !== "offline";

  return (
    <Card dense className="overflow-hidden">
      <div className="flex flex-wrap items-center gap-2 border-b border-white/10 px-4 py-3">
        <div className="mr-auto">
          <div className="text-xs text-slate-400">Bài {a.no} · {MODE_LABEL[a.mode]} · {KIND_LABEL[a.kind]}</div>
          <h3 className="font-semibold text-slate-50">{a.title}</h3>
          {a.due_at && (
            <div className="text-xs text-slate-300">
              Hạn: {vnDateTime(a.due_at)}
              {a.late_penalty_per_day > 0 && ` · trễ trừ ${fmt(a.late_penalty_per_day, 2)}/ngày${a.late_penalty_max != null ? `, tối đa ${fmt(a.late_penalty_max, 2)}` : ""}`}
              {!a.allow_late && " · khoá nộp khi hết hạn"}
            </div>
          )}
          {done > 0 && (
            <div className="mt-1.5 flex items-center gap-2 text-xs text-slate-300" title="Bài đã nộp đã có điểm">
              <span className="h-1.5 w-28 overflow-hidden rounded-full bg-white/10" aria-hidden>
                <span className="block h-full rounded-full bg-emerald-400 transition-[width] duration-500" style={{ width: `${Math.round((gradedDone / done) * 100)}%` }} />
              </span>
              {gradedDone === done ? "Đã chấm hết bài đã nộp" : `Đã chấm ${gradedDone}/${done} bài đã nộp`}
            </div>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" className="px-2.5 py-1 text-xs" onClick={() => setGrading(firstToGrade())} disabled={gradeList.length === 0} title="Mở từng bài, chấm, lưu rồi sang bạn tiếp theo (phím G)" data-hotkey="g">
            <ClipboardCheck size={14} /> Chấm lần lượt <Kbd k="G" />
          </Button>
          <Button variant="ghost" className="px-2.5 py-1 text-xs" onClick={() => setEditRubric(true)} disabled={rubricSql !== "ok"}
            title={rubricSql === "missing" ? "Cần chạy file SQL 2026-12-26-cham-rubric.sql trên Supabase" : "Chấm theo tiêu chí, tự cộng ra điểm"}>
            <Scale size={14} /> {rubric ? `Rubric · ${rubric.criteria.length} tiêu chí` : "Thêm rubric"}
          </Button>
        </div>
        <div className="flex flex-wrap gap-1" role="tablist" aria-label="Lọc bài nộp">
          {groupKey && (
            <button type="button" onClick={() => setByGroup((v) => !v)} className="mr-1 rounded-lg px-2.5 py-1 text-xs text-cyan-300 ring-1 ring-inset ring-cyan-300/30 hover:bg-white/[0.06]">
              {byGroup ? "Xem từng bạn" : "Xem theo nhóm"}
            </button>
          )}
          {(byGroup && gp ? ([
            ["all", `Tất cả ${gp.total} nhóm`],
            ["done", `Đã nộp ${gp.done}`],
            ["missing", `Chưa nộp ${gp.total - gp.done}`],
            ["late", `Nộp trễ ${new Set(enrollments.filter((e) => subs.get(e.id)?.timeliness === "Nộp trễ").map((e) => e[groupKey!])).size}`],
          ] as const) : ([
            ["all", `Tất cả ${enrollments.length}`],
            ["done", `Đã nộp ${done}`],
            ["missing", `Chưa nộp ${enrollments.length - done}`],
            ["late", `Nộp trễ ${late}`],
          ] as const)).map(([k, label]) => (
            <button key={k} role="tab" aria-selected={filter === k} onClick={() => setFilter(k)} className={cx("rounded-lg px-2.5 py-1 text-xs", filter === k ? "bg-violet-500/30 text-violet-50 ring-1 ring-violet-300/40" : "text-slate-200 hover:bg-white/[0.06]")}>
              {label}
            </button>
          ))}
        </div>
      </div>
      {err && <div className="px-4 pt-3"><ErrorText>{err}</ErrorText></div>}
      {byGroup && groupKey ? (
        <div className="max-h-[65dvh] overflow-auto">
          {gp && gp.noGroup > 0 && (
            <p className="border-b border-white/10 bg-amber-500/[0.06] px-4 py-2 text-xs text-amber-200">
              {gp.noGroup} bạn chưa có nhóm nên chưa nộp được bài này (xếp nhóm ở Sinh viên &amp; nhóm → Nhóm).
            </p>
          )}
          <table className="w-full min-w-[44rem] text-sm">
            <thead className="sticky top-0 z-10 bg-galaxy-panel text-left text-xs text-slate-300">
              <tr>
                <th className="px-3 py-2">Nhóm</th>
                <th className="px-3 py-2">{online ? "Trạng thái" : "Đã nộp"}</th>
                {online && <th className="px-3 py-2">{a.mode === "form" ? "Câu trả lời" : "Bài nộp"}</th>}
                <th className="w-20 px-3 py-2 text-right">Điểm ✎</th>
                <th className="min-w-48 px-3 py-2">Nhận xét ✎</th>
              </tr>
            </thead>
            <tbody>
              {groupRows.map((g, i) => {
                const s = g.sub;
                return (
                  <tr key={g.key} className="border-t border-white/[0.06] align-top">
                    <td className="px-3 py-2">
                      <button className="text-left font-medium text-slate-50 hover:text-cyan-200 hover:underline" onClick={() => setGrading(g.rep.id)} title="Mở hộp chấm bài của nhóm">
                        {g.name}
                      </button>
                      <div className="mt-0.5 max-w-64 text-xs leading-snug text-slate-400">{g.members.map((m) => m.students.full_name).join(", ")}</div>
                    </td>
                    <td className="px-3 py-2">
                      {online ? (
                        s?.submitted && s.submitted_at ? (
                          <div className="flex flex-col items-start gap-0.5">
                            <Badge tone={s.timeliness === "Nộp trễ" ? "amber" : "green"}>{s.timeliness}{s.timeliness === "Nộp trễ" && ` ${s.days_late} ngày`}</Badge>
                            <span className="text-[11px] tabular-nums text-slate-400">{vnDateTime(s.submitted_at)}{s.submit_count > 1 && ` · ${s.submit_count} lần`}</span>
                          </div>
                        ) : g.name === "Chưa có nhóm" ? <Badge tone="amber">Chưa có nhóm</Badge> : <Badge tone="rose">Chưa nộp</Badge>
                      ) : (
                        <label className="flex items-center gap-2 text-xs text-slate-300">
                          <input type="checkbox" checked={!!s?.submitted} onChange={(ev) => save(g.rep, { submitted: ev.target.checked })} className="h-4 w-4 accent-cyan-400" aria-label={`Đã nộp: ${g.name}`} />
                          {s?.submitted ? "Đã nộp" : "Chưa"}
                        </label>
                      )}
                    </td>
                    {online && (
                      <td className="px-3 py-2">
                        {a.mode === "file" ? (
                          <div className="flex flex-col gap-0.5">
                            {(s?.files ?? []).map((f) => (
                              <button key={f.path} onClick={() => openFile(f).catch((x) => setErr(viError(x)))} className="inline-flex max-w-64 items-center gap-1 truncate text-left text-xs text-cyan-300 hover:underline" title={f.name}>
                                <Paperclip size={12} className="shrink-0" /> <span className="truncate">{f.name}</span>
                              </button>
                            ))}
                          </div>
                        ) : s?.form_answers ? (
                          <InlineAnswers schema={a.form_schema ?? []} answers={s.form_answers} onMore={() => setView({ e: g.rep, s })} />
                        ) : null}
                      </td>
                    )}
                    <td className="bg-cyan-400/[0.04] px-0.5 py-1">
                      <CellInput id={`g${i}:score`} label={`Điểm ${g.name}`} placeholder="—" value={s?.score == null ? "" : fmt(s.score, 2)} onCommit={(v) => saveScore(g.rep, v)} />
                    </td>
                    <td className="px-0.5 py-1">
                      <CellInput id={`g${i}:fb`} align="left" label={`Nhận xét ${g.name}`} placeholder="Nhận xét…" value={s?.feedback ?? ""} onCommit={(v) => save(g.rep, { feedback: v.trim() || null })} />
                    </td>
                  </tr>
                );
              })}
              {groupRows.length === 0 && (
                <tr><td colSpan={5} className="p-6 text-center text-slate-400">Không có nhóm nào ở mục này.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      ) : (
      <div className="max-h-[65dvh] overflow-auto">
        <table className="w-full min-w-[44rem] text-sm">
          <thead className="sticky top-0 z-10 bg-galaxy-panel text-left text-xs text-slate-300">
            <tr>
              <th className="px-3 py-2">MSSV</th>
              <th className="px-3 py-2">Họ tên</th>
              <th className="px-3 py-2">{online ? "Trạng thái" : "Đã nộp"}</th>
              {online && <th className="px-3 py-2">Bài nộp</th>}
              <th className="w-20 px-3 py-2 text-right">Điểm ✎</th>
              <th className="w-24 px-3 py-2 text-right">Sau trừ trễ</th>
              <th className="min-w-56 px-3 py-2">Nhận xét ✎</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((e, i) => {
              const s = subs.get(e.id);
              return (
                <tr key={e.id} className="border-t border-white/[0.06] align-middle">
                  <td className="px-3 py-1 font-mono text-xs">{e.students.student_code}</td>
                  <td className="px-3 py-1">
                    <button className="text-left hover:text-cyan-200 hover:underline" onClick={() => setGrading(e.id)} title="Mở hộp chấm bài này">
                      {e.students.full_name}
                    </button>
                    {rubric && marks.has(e.id) && <span className="ml-1 text-[11px] text-slate-400">· theo rubric</span>}
                  </td>
                  <td className="px-3 py-1">
                    {online ? (
                      s?.submitted && s.submitted_at ? (
                        <div className="flex flex-col items-start gap-0.5">
                          <Badge tone={s.timeliness === "Nộp trễ" ? "amber" : "green"}>
                            {s.timeliness}{s.timeliness === "Nộp trễ" && ` ${s.days_late} ngày`}
                          </Badge>
                          <span className="text-[11px] text-slate-400 tabular-nums">{vnDateTime(s.submitted_at)}{s.submit_count > 1 && ` · nộp ${s.submit_count} lần`}</span>
                        </div>
                      ) : (
                        <Badge tone="rose">Chưa nộp</Badge>
                      )
                    ) : (
                      <label className="flex items-center gap-2 text-xs text-slate-300">
                        <input type="checkbox" checked={!!s?.submitted} onChange={(ev) => save(e, { submitted: ev.target.checked })} className="h-4 w-4 accent-cyan-400" aria-label={`Đã nộp: ${e.students.full_name}`} />
                        {s?.submitted ? "Đã nộp" : "Chưa"}
                      </label>
                    )}
                  </td>
                  {online && (
                    <td className="px-3 py-1">
                      {a.mode === "file" ? (
                        <div className="flex flex-col gap-0.5">
                          {(s?.files ?? []).map((f) => (
                            <span key={f.path} className="flex flex-col items-start">
                              <button onClick={() => openFile(f).catch((x) => setErr(viError(x)))} className="inline-flex max-w-56 items-center gap-1 truncate text-left text-xs text-cyan-300 hover:underline" title={f.name}>
                                <Paperclip size={12} className="shrink-0" /> <span className="truncate">{f.name}</span>
                              </button>
                              {f.added_at && (
                                <span className={cx("text-[11px] tabular-nums", a.due_at && new Date(f.added_at) > new Date(a.due_at) ? "text-amber-200" : "text-slate-400")}>
                                  Bổ sung {vnDateTime(f.added_at)}{a.due_at && new Date(f.added_at) > new Date(a.due_at) ? " (sau hạn)" : ""}
                                </span>
                              )}
                            </span>
                          ))}
                        </div>
                      ) : s?.form_answers ? (
                        <Button variant="ghost" className="px-2 py-0.5 text-xs" onClick={() => setView({ e, s })}>
                          <ListChecks size={13} /> Xem câu trả lời
                        </Button>
                      ) : null}
                    </td>
                  )}
                  <td className="bg-cyan-400/[0.04] px-0.5 py-0.5">
                    <CellInput id={`${i}:score`} label={`Điểm ${e.students.full_name}`} placeholder="—" value={s?.score == null ? "" : fmt(s.score, 2)} onCommit={(v) => saveScore(e, v)} />
                  </td>
                  <td className={cx("px-3 py-1 text-right tabular-nums", s?.final_score != null && s.score != null && s.final_score < s.score ? "text-amber-200" : "text-slate-200")}>
                    {s?.final_score == null ? "—" : fmt(s.final_score, 2)}
                  </td>
                  <td className="px-0.5 py-0.5">
                    <CellInput id={`${i}:fb`} align="left" label={`Nhận xét ${e.students.full_name}`} placeholder="Nhận xét…" value={s?.feedback ?? ""} onCommit={(v) => save(e, { feedback: v.trim() || null })} />
                  </td>
                </tr>
              );
            })}
            {rows.length === 0 && (
              <tr>
                <td colSpan={7} className="p-6 text-center text-slate-400">Không có sinh viên nào ở mục này.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      )}
      <p className="border-t border-white/10 px-4 py-2 text-xs text-slate-400">
        <Upload size={12} className="mr-1 inline" aria-hidden />
        Bấm tên file để mở (link có hiệu lực 5 phút). {groupKey && "Bài nhóm: điểm và nhận xét nhập cho một bạn sẽ áp cho cả nhóm. "}
        “Sau trừ trễ” là điểm được tính vào BT của điểm quá trình{a.is_graded ? "" : " (bài này đang không tính điểm)"}.
      </p>

      {editRubric && (
        <RubricEditorDialog
          assignmentId={a.id}
          title={a.title}
          initial={rubric}
          onClose={() => setEditRubric(false)}
          onSaved={(r) => {
            setRubric(r);
            setEditRubric(false);
          }}
        />
      )}
      {grading && (
        <GradeOneDialog
          title={a.title}
          rubric={rubric}
          list={gradeList}
          startId={grading}
          onClose={() => setGrading(null)}
          onSave={(id, p) => {
            const e = enrollments.find((x) => x.id === id);
            return e ? save(e, rubricSql === "ok" ? p : { score: p.score, feedback: p.feedback }) : Promise.resolve(false);
          }}
          onOpenFile={(id, path) => {
            const f = subs.get(id)?.files?.find((x) => x.path === path);
            if (f) openFile(f).catch((x) => setErr(viError(x)));
          }}
          onShowForm={(id) => {
            const e = enrollments.find((x) => x.id === id);
            const s = subs.get(id);
            if (e && s) setView({ e, s });
          }}
        />
      )}
      {view && (
        <Dialog open onClose={() => setView(null)} title={`${view.e.students.full_name} · ${a.title}`}>
          <FormAnswers schema={a.form_schema ?? []} answers={view.s.form_answers} />
        </Dialog>
      )}
    </Card>
  );
}

/** Câu trả lời form ngay trên dòng (tối đa 3 câu, mỗi câu 1 dòng); bấm "Xem đủ" để mở hộp đầy đủ. */
function InlineAnswers({ schema, answers, onMore }: { schema: Question[]; answers: Answers; onMore: () => void }) {
  const lines = schema.map((q) => {
    const v = answers[q.id];
    return { q, text: v == null || v === "" ? "—" : Array.isArray(v) ? v.join(", ") : String(v) };
  });
  return (
    <div className="max-w-80 space-y-0.5 text-xs">
      {lines.slice(0, 3).map(({ q, text }) => (
        <div key={q.id} className="truncate" title={`${q.label}: ${text}`}>
          <span className="text-slate-400">{q.label}: </span><span className="text-slate-50">{text}</span>
        </div>
      ))}
      <button type="button" onClick={onMore} className="text-cyan-300 hover:underline">{lines.length > 3 ? `Xem đủ ${lines.length} câu` : "Xem đủ"}</button>
    </div>
  );
}
