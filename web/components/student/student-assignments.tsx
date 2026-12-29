"use client";
// Sinh viên: xem bài đã công bố, nộp file (Glowing Dropzone, tải thẳng lên Storage) hoặc
// điền form; nhận nhãn Đúng hạn / Nộp trễ ngay sau khi nộp; xem điểm & nhận xét.
import { CheckCircle2, Clock, Paperclip, Send, X } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { dueIn, vnDateTime } from "@/lib/datetime";
import { fmt } from "@/lib/grading/words";
import { sb, viError } from "@/lib/supabase/client";
import { n } from "@/lib/types";
import { storeFile } from "@/lib/files";
import { appendPath, checkFile, submissionPath } from "@/lib/upload";
import { AttachmentList, KIND_LABEL, mb, openFile, type Assignment, type FileRef } from "../assignments-tab";
import { FormAnswers, FormFill, missingAnswers, type Answers } from "../form-fields";
import { Badge, Button, Card, cx, ErrorText, GlowDropzone, Spinner } from "../ui";
import type { MyClass } from "./portal";
import { RubricView } from "../rubric-view";
import { parseMarks, parseRubric, type Marks, type Rubric } from "@/lib/rubric";
import { levelInfo, type Level, asLevel } from "@/lib/participation";
import { COLOR_CLS } from "@/lib/tracker";

type MySub = {
  assignment_id: string;
  submitted: boolean;
  submitted_at: string | null;
  submit_count: number;
  files: FileRef[] | null;
  form_answers: Answers | null;
  score: number | null;
  final_score: number | null;
  feedback: string | null;
  timeliness: string | null;
  days_late: number;
};

const ASG_COLS = "id, class_id, no, title, kind, description, due_at, max_score, mode, form_schema, accept, max_file_mb, max_files, allow_late, late_penalty_per_day, late_penalty_max, is_graded, published, attachments";

export function StudentAssignments({ cls, mssv }: { cls: MyClass; mssv: string }) {
  const [list, setList] = useState<Assignment[] | null>(null);
  const [subs, setSubs] = useState<Map<string, MySub>>(new Map());
  // Rubric (0047): đọc riêng, lớp chưa chạy file SQL thì bỏ qua.
  const [rubrics, setRubrics] = useState<Map<string, Rubric>>(new Map());
  const [marks, setMarks] = useState<Map<string, Marks>>(new Map());
  // Hoạt động chấm mức tham gia (0050): đọc riêng, lớp chưa chạy file SQL thì bỏ qua.
  const [part, setPart] = useState<Set<string>>(new Set());
  const [levels, setLevels] = useState<Map<string, Level>>(new Map());
  const [err, setErr] = useState("");
  // Nhóm hiện tại của mình (đọc mới, vì có thể vừa chọn nhóm ở mục Nhóm): bài nhóm cần có nhóm mới nộp được.
  const [myGroups, setMyGroups] = useState<{ tt_group_id: string | null; ck_group_id: string | null } | null>(null);
  // Thứ tự xếp một lần khi mở (chưa nộp lên đầu); nộp xong thẻ đứng yên để sinh viên thấy ngay dòng "Đã nộp lúc…".
  const [order, setOrder] = useState<Map<string, number> | null>(null);

  const load = useCallback(async () => {
    const [a, s, g] = await Promise.all([
      sb().from("assignments").select(ASG_COLS).eq("class_id", cls.class_id).order("due_at", { ascending: true, nullsFirst: false }),
      sb().from("v_submissions").select("assignment_id, submitted, submitted_at, submit_count, files, form_answers, score, final_score, feedback, timeliness, days_late").eq("class_id", cls.class_id).eq("enrollment_id", cls.enrollment_id),
      sb().from("enrollments").select("tt_group_id, ck_group_id").eq("id", cls.enrollment_id).maybeSingle(),
    ]);
    if (a.error || s.error) return setErr(viError(a.error ?? s.error));
    setMyGroups(g.error ? null : (g.data as { tt_group_id: string | null; ck_group_id: string | null } | null));
    Promise.all([
      sb().from("assignments").select("id, rubric").eq("class_id", cls.class_id).not("rubric", "is", null),
      sb().from("submissions").select("assignment_id, rubric_marks").eq("enrollment_id", cls.enrollment_id).not("rubric_marks", "is", null),
    ]).then(([r, m]) => {
      if (!r.error) {
        const out = new Map<string, Rubric>();
        for (const x of r.data as { id: string; rubric: unknown }[]) {
          const p = parseRubric(x.rubric);
          if (p) out.set(x.id, p);
        }
        setRubrics(out);
      }
      if (!m.error) setMarks(new Map((m.data as { assignment_id: string; rubric_marks: unknown }[]).map((x) => [x.assignment_id, parseMarks(x.rubric_marks)])));
    });
    Promise.all([
      sb().from("assignments").select("id").eq("class_id", cls.class_id).eq("participation", true),
      sb().from("submissions").select("assignment_id, level").eq("enrollment_id", cls.enrollment_id).not("level", "is", null),
    ]).then(([p, l]) => {
      if (!p.error) setPart(new Set((p.data as { id: string }[]).map((x) => x.id)));
      if (!l.error) {
        const out = new Map<string, Level>();
        for (const x of l.data as { assignment_id: string; level: unknown }[]) {
          const v = asLevel(x.level);
          if (v) out.set(x.assignment_id, v);
        }
        setLevels(out);
      }
    });
    setList((a.data as Assignment[]).map((x) => ({ ...x, late_penalty_per_day: Number(x.late_penalty_per_day), late_penalty_max: n(x.late_penalty_max) })));
    const sm = new Map((s.data as MySub[]).map((x) => [x.assignment_id, { ...x, score: n(x.score), final_score: n(x.final_score) }]));
    setSubs(sm);
    setOrder((cur) => {
      if (cur) return cur;
      const ids = (a.data as Assignment[]).map((x) => x.id);
      const sorted = [...ids].sort((x, y) => Number(!!sm.get(x)?.submitted) - Number(!!sm.get(y)?.submitted));
      return new Map(sorted.map((id, i) => [id, i]));
    });
  }, [cls.class_id, cls.enrollment_id]);

  useEffect(() => {
    Promise.resolve().then(load);
  }, [load]);

  if (err) return <ErrorText>{err}</ErrorText>;
  if (!list) return <Spinner />;
  if (!list.length) return <Card className="p-5 text-sm text-slate-300">Chưa có bài tập nào được công bố.</Card>;

  // chưa nộp + còn hạn lên đầu
  const rank = (id: string) => order?.get(id) ?? Number.MAX_SAFE_INTEGER;
  const sorted = [...list].sort((x, y) => rank(x.id) - rank(y.id));
  return (
    <div className="space-y-3">
      {sorted.map((a) => (
        <AssignmentCard key={a.id} a={part.has(a.id) ? { ...a, participation: true } : a} level={levels.get(a.id) ?? null}
          noGroup={!!myGroups && ((a.kind === "group_mid" && !myGroups.tt_group_id) || (a.kind === "group_final" && !myGroups.ck_group_id))} sub={subs.get(a.id)} cls={cls} mssv={mssv} showScore={cls.portal?.show_grades === true} onDone={load} rubric={rubrics.get(a.id)} marks={marks.get(a.id)} />
      ))}
    </div>
  );
}

function AssignmentCard({ a, level, noGroup, sub, cls, mssv, showScore, onDone, rubric, marks }: { a: Assignment; level: Level | null; noGroup: boolean; sub?: MySub; cls: MyClass; mssv: string; showScore: boolean; onDone: () => Promise<void>; rubric?: Rubric; marks?: Marks }) {
  const [open, setOpen] = useState(!sub?.submitted);
  // "replace" = Nộp bài / Nộp lại (thay bài cũ); "append" = Nộp bổ sung (0044, giữ file cũ, không đổi giờ nộp).
  const [how, setHow] = useState<"replace" | "append">("replace");
  const [files, setFiles] = useState<File[]>([]);
  const [answers, setAnswers] = useState<Answers>(sub?.form_answers ?? {});
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const [result, setResult] = useState<{ at: string; label: string } | null>(null);
  const d = dueIn(a.due_at);
  const locked = !!d?.late && !a.allow_late;
  const group = a.kind !== "individual";

  function addFiles(fs: File[]) {
    setErr("");
    const all = [...files, ...fs].slice(0, a.max_files);
    if (files.length + fs.length > a.max_files) setErr(`Tối đa ${a.max_files} file.`);
    const bad = all.map((f) => checkFile(f, a.accept, a.max_file_mb)).find(Boolean);
    if (bad) return setErr(bad);
    setFiles(all);
  }

  async function submit() {
    setErr("");
    setResult(null);
    try {
      let payload: { p_assignment: string; p_files?: FileRef[]; p_answers?: Answers } = { p_assignment: a.id };
      const append = how === "append" && a.mode === "file" && !!sub?.submitted;
      if (a.mode === "file") {
        if (!files.length) throw new Error("Chọn file để nộp.");
        const refs: FileRef[] = [];
        for (const [i, f] of files.entries()) {
          setBusy(`Đang tải lên ${i + 1}/${files.length}: ${f.name}`);
          const path = append ? appendPath(cls.semester_id, cls.class_id, a.id, mssv, f.name) : submissionPath(cls.semester_id, cls.class_id, a.id, mssv, f.name);
          const store = await storeFile("submissions", path, f, (pct) => setBusy(`Đang tải lên ${i + 1}/${files.length}: ${f.name} · ${pct}%`));
          refs.push({ path, name: f.name, size: f.size, type: f.type, ...(store === "r2" ? { store } : {}) });
        }
        payload = { ...payload, p_files: refs };
      } else {
        const miss = missingAnswers(a.form_schema ?? [], answers);
        if (miss.length) throw new Error(`Còn câu bắt buộc chưa trả lời: ${miss.join("; ")}`);
        payload = { ...payload, p_answers: answers };
      }
      setBusy("Đang ghi nhận…");
      if (append) {
        const { data, error } = await sb().rpc("append_submission", { p_assignment: a.id, p_files: payload.p_files });
        if (error) throw error;
        const r = (Array.isArray(data) ? data[0] : data) as { files_total: number; appended_at: string };
        setResult({ at: r.appended_at, label: `Đã thêm ${payload.p_files?.length ?? 0} file, bài nộp có ${r.files_total} file; giờ nộp vẫn tính theo lần nộp trước` });
      } else {
        const { data, error } = await sb().rpc("submit_assignment", payload);
        if (error) throw error;
        const r = (Array.isArray(data) ? data[0] : data) as { submitted_at: string; timeliness: string };
        setResult({ at: r.submitted_at, label: r.timeliness });
      }
      setFiles([]);
      setOpen(false);
      setHow("replace");
      await onDone();
    } catch (e) {
      setErr(viError(e));
    } finally {
      setBusy("");
    }
  }

  const done = sub?.submitted;
  return (
    <Card className={cx("p-4", !done && !locked && "ring-1 ring-cyan-300/25")}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="text-xs text-slate-400">{a.participation ? `Hoạt động ${a.no} · không cần nộp bài` : <>Bài {a.no}{group && ` · ${KIND_LABEL[a.kind]}`}{!a.is_graded && " · không tính điểm"}</>}</div>
          <h3 className="font-semibold text-slate-50">{a.title}</h3>
        </div>
        {a.participation ? (
          (() => {
            const li = levelInfo(level);
            return li ? <span className={cx("rounded-md px-2 py-0.5 text-xs font-medium", COLOR_CLS[li.color])}>{li.label}</span> : <Badge>Hoạt động trên lớp</Badge>;
          })()
        ) : done ? (
          <Badge tone={sub?.timeliness === "Nộp trễ" ? "amber" : "green"}>
            <CheckCircle2 size={12} /> {sub?.timeliness ?? "Đã nộp"}
          </Badge>
        ) : a.mode === "offline" ? (
          <Badge>Nộp trên lớp</Badge>
        ) : (
          <Badge tone={locked ? "rose" : "slate"}>{locked ? "Đã khoá" : "Chưa nộp"}</Badge>
        )}
      </div>

      {!a.participation && (
      <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-xs text-slate-300">
        {a.due_at ? (
          <span className={cx("inline-flex items-center gap-1", d?.late ? "text-amber-200" : "")}>
            <Clock size={12} aria-hidden /> Hạn {vnDateTime(a.due_at)} ({d?.text})
          </span>
        ) : (
          <span>Không có hạn chót</span>
        )}
        {a.due_at && a.late_penalty_per_day > 0 && (
          <span>Trễ trừ {fmt(a.late_penalty_per_day, 2)} điểm/ngày{a.late_penalty_max != null && ` (tối đa ${fmt(a.late_penalty_max, 2)})`}</span>
        )}
        {a.due_at && !a.allow_late && <span className="text-rose-200">Hết hạn là khoá nộp</span>}
        {group && a.mode !== "offline" && !noGroup && <span>Bài nhóm: một bạn nộp là cả nhóm được tính</span>}
      </div>
      )}
      {noGroup && !done && a.mode !== "offline" && !a.participation && (
        <p className="mt-2 rounded-xl border border-amber-400/30 bg-amber-500/10 px-3 py-2 text-sm text-amber-100" role="note">
          Đây là bài nhóm mà bạn chưa có nhóm, nên chưa nộp được.{" "}
          {cls.portal?.self_register === true ? "Vào mục Nhóm để chọn nhóm trước." : "Bạn báo giảng viên xếp nhóm cho mình."}
        </p>
      )}
      {a.description && <p className="mt-2 whitespace-pre-wrap text-sm text-slate-200">{a.description}</p>}
      {!!a.attachments?.length && (
        <div className="mt-2 rounded-xl border border-cyan-400/20 bg-cyan-500/5 p-2.5">
          <div className="mb-1 text-xs font-medium text-cyan-100">File đề / tài liệu của giảng viên</div>
          <AttachmentList files={a.attachments} onError={setErr} />
        </div>
      )}

      {rubric && (rubric.show || (showScore && marks)) && (
        <div className="mt-2">
          <RubricView rubric={rubric} marks={marks} showMarks={showScore} />
        </div>
      )}

      {result && (
        <p className={cx("mt-2 rounded-xl border px-3 py-2 text-sm", result.label === "Nộp trễ" ? "border-amber-400/30 bg-amber-500/10 text-amber-100" : "border-emerald-400/30 bg-emerald-500/10 text-emerald-200")} role="status">
          Đã nộp lúc {vnDateTime(result.at)} — <b>{result.label}</b>.
        </p>
      )}

      {done && (
        <div className="mt-3 space-y-1 rounded-xl border border-white/10 bg-white/[0.03] p-3 text-sm">
          <div className="text-xs text-slate-400">
            Nộp lúc {vnDateTime(sub?.submitted_at)}
            {sub && sub.submit_count > 1 && ` · ${sub.submit_count} lần`}
            {sub?.timeliness === "Nộp trễ" && ` · trễ ${sub.days_late} ngày`}
            {group && " · bài nhóm (một bạn nộp cho cả nhóm)"}
          </div>
          {(sub?.files ?? []).map((f) => (
            <button key={f.path} onClick={() => openFile(f).catch((e) => setErr(viError(e)))} className="flex max-w-full items-center gap-1 truncate text-left text-cyan-300 hover:underline">
              <Paperclip size={13} className="shrink-0" /> <span className="truncate">{f.name}</span> <span className="shrink-0 text-xs text-slate-400">({mb(f.size)}{f.added_at && ` · bổ sung ${vnDateTime(f.added_at)}`})</span>
            </button>
          ))}
          {a.mode === "form" && !open && <FormAnswers schema={a.form_schema ?? []} answers={sub?.form_answers ?? null} />}
          {showScore && sub?.score != null && (
            <div className="pt-1">
              Điểm: <b className="tabular-nums text-emerald-300">{fmt(sub.final_score, 2)}</b>
              {sub.final_score !== sub.score && <span className="text-xs text-amber-200"> (gốc {fmt(sub.score, 2)}, trừ trễ)</span>}
            </div>
          )}
          {sub?.feedback && <div className="whitespace-pre-wrap text-slate-200">Nhận xét: {sub.feedback}</div>}
        </div>
      )}

      {a.mode !== "offline" && !locked && !(noGroup && !done) && (
        <div className="mt-3">
          {!open ? (
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" onClick={() => { setHow("replace"); setOpen(true); }}>Nộp lại</Button>
              {done && a.mode === "file" && (
                <Button variant="secondary" onClick={() => { setHow("append"); setOpen(true); }}>Nộp bổ sung</Button>
              )}
            </div>
          ) : (
            <div className="space-y-3">
              {a.mode === "file" ? (
                <>
                  <GlowDropzone
                    multiple={a.max_files > 1}
                    accept={a.accept?.map((x) => "." + x).join(",")}
                    onFiles={addFiles}
                    title="Kéo thả file vào đây, hoặc bấm để chọn"
                    hint={`${a.accept?.length ? a.accept.map((x) => "." + x).join(", ") : "Mọi loại file"} · tối đa ${a.max_file_mb} MB/file · ${a.max_files} file`}
                  />
                  {files.length > 0 && (
                    <ul className="space-y-1 text-sm">
                      {files.map((f, i) => (
                        <li key={i} className="flex items-center gap-2 rounded-lg bg-white/[0.04] px-2 py-1">
                          <Paperclip size={13} className="shrink-0 text-slate-400" />
                          <span className="min-w-0 flex-1 truncate">{f.name}</span>
                          <span className="text-xs text-slate-400">{mb(f.size)}</span>
                          <button onClick={() => setFiles(files.filter((_, j) => j !== i))} aria-label={`Bỏ ${f.name}`} className="rounded p-0.5 text-slate-400 hover:text-white">
                            <X size={14} />
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </>
              ) : (
                <FormFill schema={a.form_schema ?? []} value={answers} onChange={setAnswers} disabled={!!busy} />
              )}
              <ErrorText>{err}</ErrorText>
              {busy && (
                <div className="flex items-center gap-2 text-sm text-cyan-200" role="status">
                  <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/20 border-t-cyan-300" /> {busy}
                </div>
              )}
              <div className="flex gap-2">
                <Button onClick={submit} disabled={!!busy || (a.mode === "file" && !files.length)}>
                  <Send size={16} /> {how === "append" && done ? "Thêm vào bài đã nộp" : d?.late ? "Nộp (trễ hạn)" : "Nộp bài"}
                </Button>
                {done && <Button variant="ghost" onClick={() => { setOpen(false); setHow("replace"); setFiles([]); }}>Huỷ</Button>}
              </div>
              {done && (
                <p className="text-xs text-slate-400">
                  {how === "append"
                    ? "Nộp bổ sung giữ các file đã nộp và thêm file mới; giờ nộp vẫn tính theo lần nộp trước, giảng viên thấy giờ bổ sung của từng file."
                    : "Nộp lại sẽ thay bài cũ; thời điểm nộp tính theo lần cuối."}
                </p>
              )}
            </div>
          )}
        </div>
      )}
      {!open && err && <div className="mt-2"><ErrorText>{err}</ErrorText></div>}
    </Card>
  );
}
