"use client";
// Rubric chấm điểm (0047): thiết lập tiêu chí cho một bài, chấm lần lượt từng bài theo tiêu chí, và khung tiêu chí
// cho sinh viên xem. Điểm bài = tổng tiêu chí quy về thang 10, lưu vào submissions.score như nhập tay.
import { ArrowDown, ArrowUp, Check, ChevronLeft, ChevronRight, ListChecks, Paperclip, Plus, Trash2 } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { fmt } from "@/lib/grading/words";
import {
  addComment,
  cleanRubric,
  complete,
  DEFAULT_LEVELS,
  levelPoints,
  matchedLevel,
  newId,
  parseRubric,
  PRESETS,
  rubricScore,
  totalMarks,
  totalMax,
  validateRubric,
  type Marks,
  type Rubric,
} from "@/lib/rubric";
import { sb, viError } from "@/lib/supabase/client";
import { Badge, Button, cx, Dialog, ErrorText, Field, Input, Select, Textarea } from "./ui";

const num = (s: string) => {
  const v = Number(s.replace(",", "."));
  return s.trim() === "" || !Number.isFinite(v) ? null : v;
};

/* --------------------------- Thiết lập rubric --------------------------- */

type OtherAsg = { id: string; title: string; rubric: unknown; classes: { section_code: string } | null };

export function RubricEditorDialog({ assignmentId, title, initial, onClose, onSaved }: {
  assignmentId: string;
  title: string;
  initial: Rubric | null;
  onClose: () => void;
  onSaved: (r: Rubric | null) => void;
}) {
  const [r, setR] = useState<Rubric>(() => initial ?? { criteria: [], levels: DEFAULT_LEVELS, comments: [], show: true });
  const [comments, setComments] = useState((initial?.comments ?? []).join("\n"));
  const [others, setOthers] = useState<OtherAsg[]>([]);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    // Rubric đã làm ở bài khác (mọi lớp của giảng viên, RLS chỉ trả bài của mình)
    sb().from("assignments").select("id, title, rubric, classes(section_code)").not("rubric", "is", null).neq("id", assignmentId).order("created_at", { ascending: false }).limit(40)
      .then(({ data }) => setOthers(((data ?? []) as unknown as OtherAsg[]).filter((x) => parseRubric(x.rubric))));
  }, [assignmentId]);

  const max = totalMax(r);
  const setCrit = (i: number, p: Partial<Rubric["criteria"][0]>) => setR((x) => ({ ...x, criteria: x.criteria.map((c, j) => (j === i ? { ...c, ...p } : c)) }));
  const move = (i: number, d: -1 | 1) =>
    setR((x) => {
      const list = [...x.criteria];
      const j = i + d;
      if (j < 0 || j >= list.length) return x;
      [list[i], list[j]] = [list[j], list[i]];
      return { ...x, criteria: list };
    });
  const use = (next: Rubric) => {
    setR({ ...next, criteria: next.criteria.map((c) => ({ ...c, id: newId() })) });
    setComments((next.comments ?? []).join("\n"));
  };

  async function save(clear = false) {
    setErr("");
    let value: Rubric | null = null;
    if (!clear) {
      value = cleanRubric({ ...r, comments: comments.split("\n") });
      const bad = validateRubric(value);
      if (bad) return setErr(bad);
    } else if (!confirm("Bỏ rubric của bài này? Điểm đã chấm vẫn giữ nguyên.")) return;
    setBusy(true);
    const { error } = await sb().from("assignments").update({ rubric: value }).eq("id", assignmentId);
    setBusy(false);
    if (error) return setErr(viError(error));
    onSaved(value);
  }

  return (
    <Dialog open onClose={onClose} title={`Rubric chấm · ${title}`} wide>
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm text-slate-300">Bắt đầu từ mẫu:</span>
          {PRESETS.map((p) => (
            <Button key={p.key} variant="secondary" className="px-2.5 py-1 text-xs" onClick={() => use(p.make())}>
              {p.label}
            </Button>
          ))}
          {others.length > 0 && (
            <Select
              aria-label="Chép rubric từ bài khác"
              className="w-auto text-xs"
              value=""
              onChange={(e) => {
                const o = others.find((x) => x.id === e.target.value);
                const pr = o && parseRubric(o.rubric);
                if (pr) use(pr);
              }}
            >
              <option value="">Chép từ bài khác…</option>
              {others.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.classes?.section_code ? `${o.classes.section_code} · ` : ""}{o.title}
                </option>
              ))}
            </Select>
          )}
        </div>

        <div className="space-y-2">
          {r.criteria.map((c, i) => (
            <div key={c.id} className="grid gap-2 rounded-xl border border-white/10 p-2 sm:grid-cols-[1fr_6rem_auto]">
              <div className="space-y-1.5">
                <Input value={c.name} onChange={(e) => setCrit(i, { name: e.target.value })} placeholder={`Tiêu chí ${i + 1}`} aria-label={`Tên tiêu chí ${i + 1}`} />
                <Input value={c.desc ?? ""} onChange={(e) => setCrit(i, { desc: e.target.value })} placeholder="Mô tả ngắn (tuỳ chọn)" aria-label={`Mô tả tiêu chí ${i + 1}`} className="text-xs" />
              </div>
              <Field label="Tối đa">
                <Input type="number" step="0.25" min={0} value={c.max} onChange={(e) => setCrit(i, { max: Number(e.target.value) || 0 })} />
              </Field>
              <div className="flex items-start gap-1 pt-1">
                <button className="grid h-9 w-9 place-items-center rounded-lg hover:bg-white/10" onClick={() => move(i, -1)} aria-label="Lên"><ArrowUp size={15} /></button>
                <button className="grid h-9 w-9 place-items-center rounded-lg hover:bg-white/10" onClick={() => move(i, 1)} aria-label="Xuống"><ArrowDown size={15} /></button>
                <button className="grid h-9 w-9 place-items-center rounded-lg text-rose-300 hover:bg-rose-500/15" onClick={() => setR((x) => ({ ...x, criteria: x.criteria.filter((_, j) => j !== i) }))} aria-label="Xoá tiêu chí"><Trash2 size={15} /></button>
              </div>
            </div>
          ))}
          <div className="flex flex-wrap items-center gap-3">
            <Button variant="ghost" onClick={() => setR((x) => ({ ...x, criteria: [...x.criteria, { id: newId(), name: "", max: 1 }] }))} disabled={r.criteria.length >= 20}>
              <Plus size={15} /> Thêm tiêu chí
            </Button>
            <span className="text-sm text-slate-300">
              Tổng tối đa <b className="tabular-nums">{fmt(max, 2)}</b> điểm
              {max > 0 && max !== 10 && <span className="text-slate-400"> · quy về thang 10 khi lưu điểm (chia {fmt(max / 10, 2)})</span>}
            </span>
          </div>
        </div>

        <fieldset className="space-y-2 rounded-xl border border-white/10 p-3">
          <legend className="px-1 text-sm font-medium text-slate-200">Mức chấm nhanh (% điểm tối đa của tiêu chí)</legend>
          <div className="flex flex-wrap gap-2">
            {r.levels.map((l, i) => (
              <div key={i} className="flex items-center gap-1 rounded-lg ring-1 ring-white/15">
                <input className="w-24 bg-transparent px-2 py-1 text-sm outline-none" value={l.label} aria-label={`Tên mức ${i + 1}`}
                  onChange={(e) => setR((x) => ({ ...x, levels: x.levels.map((y, j) => (j === i ? { ...y, label: e.target.value } : y)) }))} />
                <input className="w-12 bg-transparent px-1 py-1 text-right text-sm tabular-nums outline-none" inputMode="numeric" value={l.pct} aria-label={`Tỉ lệ mức ${i + 1}`}
                  onChange={(e) => setR((x) => ({ ...x, levels: x.levels.map((y, j) => (j === i ? { ...y, pct: Number(e.target.value) || 0 } : y)) }))} />
                <span className="text-xs text-slate-400">%</span>
                <button className="px-1.5 text-slate-400 hover:text-rose-300" onClick={() => setR((x) => ({ ...x, levels: x.levels.filter((_, j) => j !== i) }))} aria-label="Xoá mức">×</button>
              </div>
            ))}
            {r.levels.length < 8 && (
              <button className="rounded-lg px-2 py-1 text-xs text-cyan-300 ring-1 ring-white/15 hover:bg-white/[0.06]" onClick={() => setR((x) => ({ ...x, levels: [...x.levels, { label: "Mức mới", pct: 50 }] }))}>
                + Mức
              </button>
            )}
          </div>
        </fieldset>

        <Field label="Nhận xét mẫu (mỗi dòng một câu, bấm để chèn khi chấm)">
          <Textarea rows={4} value={comments} onChange={(e) => setComments(e.target.value)} placeholder={"Bài làm tốt, bám sát yêu cầu.\nCần thêm số liệu thực tế."} />
        </Field>
        <label className="flex items-center gap-2 text-sm text-slate-200">
          <input type="checkbox" checked={!!r.show} onChange={(e) => setR((x) => ({ ...x, show: e.target.checked }))} className="h-4 w-4 accent-cyan-400" />
          Cho sinh viên xem tiêu chí chấm ở Cổng sinh viên (điểm từng tiêu chí chỉ hiện khi lớp cho xem điểm)
        </label>

        <ErrorText>{err}</ErrorText>
        <div className="flex flex-wrap justify-end gap-2">
          {initial && <Button variant="danger" className="mr-auto" onClick={() => save(true)} disabled={busy}>Bỏ rubric</Button>}
          <Button variant="ghost" onClick={onClose}>Huỷ</Button>
          <Button onClick={() => save()} disabled={busy}>{busy ? "Đang lưu…" : "Lưu rubric"}</Button>
        </div>
      </div>
    </Dialog>
  );
}

/* --------------------------- Chấm lần lượt --------------------------- */

export type GradeTarget = {
  id: string;
  mssv: string;
  name: string;
  submitted: boolean;
  status: string;
  files: { path: string; name: string }[];
  hasForm: boolean;
  score: number | null;
  feedback: string | null;
  marks: Marks;
};

const QUICK_SCORES = [10, 9, 8.5, 8, 7.5, 7, 6, 5];
// Nhận xét nhanh khi rubric chưa có câu nhận xét mẫu riêng.
const QUICK_COMMENTS = ["Bài làm tốt.", "Trình bày rõ ràng, mạch lạc.", "Cần thêm ví dụ thực tế.", "Phân tích còn sơ sài, cần đi sâu hơn.", "Cần trích dẫn nguồn đầy đủ.", "Chú ý chính tả và định dạng."];

export function GradeOneDialog({ title, rubric, list, startId, onSave, onOpenFile, onShowForm, onClose }: {
  title: string;
  rubric: Rubric | null;
  list: GradeTarget[];
  startId: string;
  onSave: (id: string, p: { score: number | null; feedback: string | null; rubric_marks?: Marks | null }) => Promise<boolean>;
  onOpenFile: (id: string, path: string) => void;
  onShowForm: (id: string) => void;
  onClose: () => void;
}) {
  const [id, setId] = useState(startId);
  const idx = Math.max(0, list.findIndex((t) => t.id === id));
  const t = list[idx];
  const [marks, setMarks] = useState<Marks>(t?.marks ?? {});
  const [scoreText, setScoreText] = useState(t?.score == null ? "" : fmt(t.score, 2));
  const [feedback, setFeedback] = useState(t?.feedback ?? "");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const scoreRef = useRef<HTMLInputElement>(null);
  // Mỗi lần sang bài khác: con trỏ đặt sẵn vào ô điểm để gõ ngay (không rubric).
  useEffect(() => {
    if (!rubric) requestAnimationFrame(() => scoreRef.current?.select());
  }, [id, rubric]);

  function go(nextId: string) {
    const n = list.find((x) => x.id === nextId);
    if (!n) return;
    setId(nextId);
    setMarks(n.marks);
    setScoreText(n.score == null ? "" : fmt(n.score, 2));
    setFeedback(n.feedback ?? "");
    setErr("");
    setSaved(false);
  }

  const rScore = rubric ? rubricScore(rubric, marks) : null;
  const score = rubric ? rScore : num(scoreText);
  const nextUngraded = useMemo(() => {
    for (let k = 1; k <= list.length; k++) {
      const x = list[(idx + k) % list.length];
      if (x.id !== id && x.submitted && x.score == null) return x.id;
    }
    return list[idx + 1]?.id ?? null;
  }, [list, idx, id]);

  async function save(andNext: boolean) {
    if (!t) return;
    setErr("");
    if (!rubric && scoreText.trim() && (score == null || score < 0 || score > 10)) return setErr("Điểm phải từ 0 đến 10.");
    if (rubric) for (const c of rubric.criteria) if (marks[c.id] != null && (marks[c.id] < 0 || marks[c.id] > c.max)) return setErr(`"${c.name}" chỉ từ 0 đến ${fmt(c.max, 2)}.`);
    setBusy(true);
    const ok = await onSave(t.id, { score, feedback: feedback.trim() || null, ...(rubric ? { rubric_marks: Object.keys(marks).length ? marks : null } : {}) });
    setBusy(false);
    if (!ok) return setErr("Chưa lưu được, thử lại.");
    if (andNext && nextUngraded) go(nextUngraded);
    else setSaved(true);
  }

  if (!t) return null;
  const graded = list.filter((x) => x.score != null).length;

  const comments = rubric?.comments?.length ? rubric.comments : QUICK_COMMENTS;
  // Ctrl/⌘ Enter: lưu và sang bài tiếp theo · Ctrl/⌘ S: lưu · Alt ← →: bài trước / sau.
  function onKey(e: React.KeyboardEvent) {
    if ((e.ctrlKey || e.metaKey) && e.key === "Enter") { e.preventDefault(); if (!busy) save(!!nextUngraded); }
    else if ((e.ctrlKey || e.metaKey) && (e.key === "s" || e.key === "S")) { e.preventDefault(); if (!busy) save(false); }
    else if (e.altKey && e.key === "ArrowLeft" && idx > 0) { e.preventDefault(); go(list[idx - 1].id); }
    else if (e.altKey && e.key === "ArrowRight" && idx < list.length - 1) { e.preventDefault(); go(list[idx + 1].id); }
  }
  return (
    <Dialog open onClose={onClose} title={`Chấm bài · ${title}`} wide>
      <div className="space-y-4" onKeyDown={onKey}>
        <div className="flex flex-wrap items-center gap-2">
          <button className="grid h-10 w-10 place-items-center rounded-lg ring-1 ring-white/15 hover:bg-white/[0.06] disabled:opacity-40" disabled={idx === 0} onClick={() => go(list[idx - 1].id)} aria-label="Bài trước">
            <ChevronLeft size={18} />
          </button>
          <div className="mr-auto min-w-0">
            <div className="truncate font-semibold text-slate-50">{t.name}</div>
            <div className="text-xs text-slate-400">
              <span className="font-mono">{t.mssv}</span> · {idx + 1}/{list.length} · đã chấm {graded}
            </div>
            <div className="mt-1 h-1 w-full max-w-48 overflow-hidden rounded-full bg-white/10" aria-hidden>
              <div className="h-full rounded-full bg-emerald-400 transition-[width] duration-500" style={{ width: `${list.length ? Math.round((graded / list.length) * 100) : 0}%` }} />
            </div>
          </div>
          <Badge tone={t.status === "Nộp trễ" ? "amber" : t.submitted ? "green" : "rose"}>{t.status}</Badge>
          <button className="grid h-10 w-10 place-items-center rounded-lg ring-1 ring-white/15 hover:bg-white/[0.06] disabled:opacity-40" disabled={idx >= list.length - 1} onClick={() => go(list[idx + 1].id)} aria-label="Bài sau">
            <ChevronRight size={18} />
          </button>
        </div>

        {(t.files.length > 0 || t.hasForm) && (
          <div className="flex flex-wrap gap-2">
            {t.files.map((f) => (
              <button key={f.path} onClick={() => onOpenFile(t.id, f.path)} className="inline-flex max-w-72 items-center gap-1 truncate rounded-lg px-2 py-1 text-sm text-cyan-300 ring-1 ring-white/15 hover:bg-white/[0.06]" title={f.name}>
                <Paperclip size={13} className="shrink-0" aria-hidden /> <span className="truncate">{f.name}</span>
              </button>
            ))}
            {t.hasForm && (
              <Button variant="ghost" className="px-2 py-1 text-sm" onClick={() => onShowForm(t.id)}>
                <ListChecks size={14} /> Xem câu trả lời
              </Button>
            )}
          </div>
        )}

        {rubric ? (
          <div className="space-y-2">
            {rubric.criteria.map((c) => {
              const v = marks[c.id];
              const hit = matchedLevel(rubric, c, v);
              return (
                <div key={c.id} className="rounded-xl border border-white/10 p-2.5">
                  <div className="flex items-start gap-2">
                    <div className="mr-auto min-w-0">
                      <div className="text-sm font-medium text-slate-100">{c.name}</div>
                      {c.desc && <div className="text-xs text-slate-400">{c.desc}</div>}
                    </div>
                    <input
                      className="w-16 rounded-lg border border-white/20 bg-white/[0.05] px-2 py-1 text-right text-sm tabular-nums outline-none focus:border-cyan-400/70"
                      inputMode="decimal"
                      value={v == null ? "" : String(v).replace(".", ",")}
                      onChange={(e) => {
                        const x = num(e.target.value);
                        setMarks((m) => {
                          const next = { ...m };
                          if (x == null) delete next[c.id];
                          else next[c.id] = x;
                          return next;
                        });
                        setSaved(false);
                      }}
                      aria-label={`Điểm ${c.name}`}
                    />
                    <span className="pt-1 text-sm text-slate-400 tabular-nums">/{fmt(c.max, 2)}</span>
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {rubric.levels.map((l, i) => (
                      <button
                        key={i}
                        type="button"
                        onClick={() => {
                          setMarks((m) => ({ ...m, [c.id]: levelPoints(c, l.pct) }));
                          setSaved(false);
                        }}
                        className={cx(
                          "min-h-8 rounded-full px-2.5 text-xs ring-1 ring-inset",
                          hit === i ? "bg-cyan-500/20 font-semibold text-cyan-50 ring-cyan-400" : "text-slate-300 ring-white/20 hover:bg-white/[0.06]",
                        )}
                      >
                        {l.label} · {fmt(levelPoints(c, l.pct), 2)}
                      </button>
                    ))}
                  </div>
                </div>
              );
            })}
            <div className="flex flex-wrap items-center gap-3 text-sm">
              <span>
                Tổng <b className="tabular-nums">{fmt(totalMarks(rubric, marks), 2)}</b>/{fmt(totalMax(rubric), 2)}
              </span>
              <span className="text-slate-300">
                → Điểm bài <b className="tabular-nums text-emerald-300">{rScore == null ? "—" : fmt(rScore, 2)}</b>/10
              </span>
              {!complete(rubric, marks) && Object.keys(marks).length > 0 && <span className="text-xs text-amber-200">Còn tiêu chí chưa chấm (tính 0)</span>}
            </div>
          </div>
        ) : (
          <Field label="Điểm (0–10)">
            <div className="flex flex-wrap items-center gap-1.5">
              <Input ref={scoreRef} className="w-24! shrink-0" inputMode="decimal" value={scoreText} onChange={(e) => { setScoreText(e.target.value); setSaved(false); }} placeholder="—" />
              {QUICK_SCORES.map((v) => (
                <button key={v} type="button" onClick={() => { setScoreText(String(v).replace(".", ",")); setSaved(false); }}
                  className={cx("min-h-8 min-w-9 rounded-full px-2 text-xs tabular-nums ring-1 ring-inset", num(scoreText) === v ? "bg-cyan-500/20 font-semibold text-cyan-50 ring-cyan-400" : "text-slate-300 ring-white/20 hover:bg-white/[0.06]")}>
                  {String(v).replace(".", ",")}
                </button>
              ))}
            </div>
          </Field>
        )}

        <div className="space-y-2">
          <Textarea rows={3} value={feedback} onChange={(e) => { setFeedback(e.target.value); setSaved(false); }} placeholder="Nhận xét cho sinh viên…" aria-label="Nhận xét" />
          {(
            <div className="flex flex-wrap gap-1.5">
              {comments.map((s) => (
                <button key={s} type="button" onClick={() => { setFeedback((f) => addComment(f, s)); setSaved(false); }} className="rounded-full px-2.5 py-1 text-left text-xs text-slate-300 ring-1 ring-white/15 hover:bg-white/[0.06]">
                  + {s}
                </button>
              ))}
            </div>
          )}
        </div>

        <ErrorText>{err}</ErrorText>
        <div className="flex flex-wrap items-center justify-end gap-2">
          {saved && <span className="mr-auto inline-flex items-center gap-1 text-sm text-emerald-300"><Check size={15} /> Đã lưu</span>}
          <Button variant="ghost" onClick={onClose}>Đóng</Button>
          <Button variant="secondary" onClick={() => save(false)} disabled={busy}>Lưu</Button>
          <Button onClick={() => save(true)} disabled={busy || !nextUngraded}>
            {busy ? "Đang lưu…" : "Lưu & bài tiếp theo"} <ChevronRight size={15} />
          </Button>
        </div>
        <p className="text-xs text-slate-400">
          “Bài tiếp theo” nhảy tới bạn đã nộp mà chưa có điểm. Bài nhóm: điểm áp cho cả nhóm.
          <span className="hidden lg:inline"> Phím: <kbd>Ctrl Enter</kbd> lưu &amp; tiếp · <kbd>Ctrl S</kbd> lưu · <kbd>Alt ← →</kbd> bài trước / sau.</span>
        </p>
      </div>
    </Dialog>
  );
}
