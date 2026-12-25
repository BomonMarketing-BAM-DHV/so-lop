"use client";
// Nội dung một thư mục môn (0045, 0046): slide / tài liệu theo buổi (sinh viên của lớp đã chọn thư mục xem ở Cổng → Học liệu
// khi đang hiện), bài tập mẫu giao sang lớp đã chọn thư mục thành bài tập thật (file đề dùng chung file của thư viện, không chép).
// Dùng ở trang Học liệu (/hoc-lieu, không có lớp) và tab "Học liệu môn" của lớp (có `cls`).
import { BookCopy, Eye, EyeOff, FileUp, Link2, Paperclip, Pencil, Plus, Send, Trash2 } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { toVNInput, fromVNInput, vnDateTime } from "@/lib/datetime";
import { openStored, removeStored, storeFile } from "@/lib/files";
import {
  courseFilePath, defaultDueAt, KIND_NAME, type Folder, MATERIAL_COLS, planSlideUploads, titleFromName,
  type LibFile, type Material, type MaterialKind, type MaterialTemplate,
} from "@/lib/course-library";
import { sb, viError } from "@/lib/supabase/client";
import type { ClassRow, ScheduleRow } from "@/lib/types";
import { KIND_LABEL, mb, type AsgKind } from "./assignments-tab";
import { Badge, Button, Card, Dialog, ErrorText, Field, GlowDropzone, Input, Notice, Select, Spinner, Textarea } from "./ui";

type Cls = ClassRow & { class_schedules?: ScheduleRow[] };
type Sess = { no: number; date: string | null; start_time: string | null; topic?: string | null };
type Sib = { id: string; section_code: string; label: string | null; semester: string };
const BUCKET = "course-library" as const;

export function LibraryBrowser({ folder, cls }: { folder: Folder; cls?: Cls | null }) {
  const course = folder;
  const [list, setList] = useState<Material[]>([]);
  const [sessions, setSessions] = useState<Sess[]>([]);
  const [sibs, setSibs] = useState<Sib[]>([]);
  const [given, setGiven] = useState<Map<string, Set<string>>>(new Map()); // material_id → lớp đã giao
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const [edit, setEdit] = useState<Material | { kind: MaterialKind; session_no: number | null } | null>(null);
  const [assign, setAssign] = useState<Material | null>(null);

  const load = useCallback(async () => {
    const [m, s, k] = await Promise.all([
      sb().from("course_materials").select(MATERIAL_COLS).eq("folder_id", course.id).order("session_no", { nullsFirst: true }).order("position").order("title"),
      cls ? sb().from("sessions").select("no, date, start_time, topic").eq("class_id", cls.id).order("no") : Promise.resolve({ data: [] as Sess[] }),
      sb().from("classes").select("id, section_code, label, semesters(code)").eq("library_id", course.id).order("section_code"),
    ]);
    if (m.error) return setErr(viError(m.error));
    setList((m.data ?? []) as unknown as Material[]);
    setSessions((s.data ?? []) as Sess[]);
    const kk = ((k.data ?? []) as unknown as { id: string; section_code: string; label: string | null; semesters: { code: string } | null }[])
      .map((x) => ({ id: x.id, section_code: x.section_code, label: x.label, semester: x.semesters?.code ?? "" }));
    setSibs(kk);
    if (kk.length) {
      const a = await sb().from("assignments").select("class_id, material_id").in("class_id", kk.map((x) => x.id)).not("material_id", "is", null);
      const g = new Map<string, Set<string>>();
      for (const r of (a.data ?? []) as { class_id: string; material_id: string }[]) {
        if (!g.has(r.material_id)) g.set(r.material_id, new Set());
        g.get(r.material_id)!.add(r.class_id);
      }
      setGiven(g);
    }
  }, [course.id, cls]);

  useEffect(() => {
    Promise.resolve().then(load).finally(() => setLoading(false));
  }, [load]);

  const maxNo = useMemo(() => Math.max(course.session_count, cls?.session_total ?? 0, ...list.map((m) => m.session_no ?? 0)), [course.session_count, cls?.session_total, list]);
  if (loading) return <Spinner />;

  async function uploadSlides(files: File[]) {
    setErr("");
    setMsg("");
    const plan = planSlideUploads(files, list);
    let done = 0;
    for (const p of plan) {
      setBusy(`Đang tải ${done + 1}/${plan.length}: ${p.file.name}`);
      try {
        const path = courseFilePath(course.id, p.file.name);
        const store = await storeFile(BUCKET, path, p.file, (pct) => setBusy(`Đang tải ${done + 1}/${plan.length}: ${p.file.name} (${pct}%)`));
        const ref: LibFile = { path, name: p.file.name, size: p.file.size, type: p.file.type || undefined, store };
        const r = p.material_id
          ? await sb().from("course_materials").update({ files: [ref] }).eq("id", p.material_id)
          : await sb().from("course_materials").insert({ folder_id: course.id, kind: "slide", session_no: p.session_no, title: p.title, files: [ref] });
        if (r.error) throw r.error;
        done++;
      } catch (e) {
        setErr(`“${p.file.name}”: ${viError(e)}`);
        break;
      }
    }
    setBusy("");
    if (done) setMsg(`Đã thêm ${done} file vào thư viện môn.`);
    await load();
  }

  async function addFile(m: Material, file: File) {
    setErr("");
    setBusy(`Đang tải ${file.name}`);
    try {
      const path = courseFilePath(course.id, file.name);
      const store = await storeFile(BUCKET, path, file, (pct) => setBusy(`Đang tải ${file.name} (${pct}%)`));
      const files = [...m.files, { path, name: file.name, size: file.size, type: file.type || undefined, store }];
      const { error } = await sb().from("course_materials").update({ files }).eq("id", m.id);
      if (error) throw error;
    } catch (e) {
      setErr(viError(e));
    }
    setBusy("");
    await load();
  }

  async function removeFile(m: Material, f: LibFile) {
    const used = m.kind === "bai_tap" && (given.get(m.id)?.size ?? 0) > 0;
    if (!confirm(`Gỡ file “${f.name}” khỏi “${m.title}”?${used ? " Bài đã giao cho lớp vẫn giữ file này cho sinh viên." : ""}`)) return;
    const { error } = await sb().from("course_materials").update({ files: m.files.filter((x) => x.path !== f.path) }).eq("id", m.id);
    if (error) return setErr(viError(error));
    if (!used) await removeStored(BUCKET, [{ key: f.path, store: f.store }]).catch(() => undefined);
    await load();
  }

  async function toggle(m: Material) {
    const { error } = await sb().from("course_materials").update({ visible: !m.visible }).eq("id", m.id);
    if (error) return setErr(viError(error));
    setList((l) => l.map((x) => (x.id === m.id ? { ...x, visible: !m.visible } : x)));
  }

  async function remove(m: Material) {
    const used = (given.get(m.id)?.size ?? 0) > 0;
    if (!confirm(`Xoá “${m.title}” khỏi thư viện môn?${used ? " Bài đã giao cho lớp vẫn còn ở các lớp." : " File của mục này cũng bị xoá."}`)) return;
    const { error } = await sb().from("course_materials").delete().eq("id", m.id);
    if (error) return setErr(viError(error));
    if (!used && m.files.length) await removeStored(BUCKET, m.files.map((f) => ({ key: f.path, store: f.store }))).catch(() => undefined);
    await load();
  }

  const open = (f: LibFile) => openStored(BUCKET, f.path, f.store, f.name, true).catch((e) => setErr(viError(e)));
  const byNo = (no: number | null) => list.filter((m) => m.session_no === no);
  const rows: (number | null)[] = [null, ...Array.from({ length: maxNo }, (_, i) => i + 1)];
  const nSlides = list.filter((m) => m.kind !== "bai_tap" && m.files.length).length;
  const nTpl = list.filter((m) => m.kind === "bai_tap").length;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="mr-auto min-w-0 text-sm text-slate-300">
          {sibs.length ? `Lớp đang dùng thư mục này: ${sibs.map((s) => s.section_code).join(", ")}.` : "Chưa lớp nào chọn thư mục này. Vào tab Học liệu môn của lớp để tích chọn."}
        </div>
        <Button variant="secondary" onClick={() => setEdit({ kind: "bai_tap", session_no: null })}><Plus size={16} /> Bài tập mẫu</Button>
      </div>
      <ErrorText>{err}</ErrorText>
      {msg && <Notice>{msg}</Notice>}

      <GlowDropzone multiple onFiles={uploadSlides} title={busy || "Kéo thả slide / tài liệu vào đây (chọn được nhiều file một lần)"}
        hint={`File có “Buổi 01”, “Buổi 02”… trong tên tự vào đúng buổi. Đã có ${nSlides} mục có file, ${nTpl} bài tập mẫu.`} />

      <div className="space-y-3">
        {rows.map((no) => {
          const items = byNo(no);
          const s = no == null ? null : sessions.find((x) => x.no === no);
          if (no == null && !items.length) return null;
          return (
            <Card key={no ?? "all"} className="p-4">
              <div className="mb-2 flex flex-wrap items-center gap-2">
                <div className="mr-auto min-w-0">
                  <div className="font-semibold text-slate-50">{no == null ? "Cả môn" : `Buổi ${no}`}{s?.date ? <span className="ml-2 text-xs font-normal text-slate-400">{s.date.split("-").reverse().join("/")} (lớp này)</span> : null}</div>
                  {s?.topic && <div className="truncate text-sm text-slate-300">{s.topic}</div>}
                </div>
                <Button variant="ghost" className="px-2 py-1 text-xs" onClick={() => setEdit({ kind: "tai_lieu", session_no: no })}><Plus size={14} /> Tài liệu / link</Button>
                <Button variant="ghost" className="px-2 py-1 text-xs" onClick={() => setEdit({ kind: "bai_tap", session_no: no })}><Plus size={14} /> Bài mẫu</Button>
              </div>
              {!items.length ? (
                <div className="text-sm text-slate-400">Chưa có học liệu.</div>
              ) : (
                <ul className="space-y-2">
                  {items.map((m) => {
                    const cnt = given.get(m.id);
                    const here = cls ? cnt?.has(cls.id) : false;
                    return (
                      <li key={m.id} className="rounded-xl bg-white/[0.03] px-3 py-2 ring-1 ring-inset ring-white/10">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Badge tone={m.kind === "bai_tap" ? "violet" : m.kind === "slide" ? "cyan" : "slate"}>{KIND_NAME[m.kind]}</Badge>
                          <span className="mr-auto min-w-0 truncate font-medium text-slate-100">{m.title}</span>
                          {m.kind !== "bai_tap" && (
                            <Button variant="ghost" className="px-2 py-1" title={m.visible ? "Sinh viên đang thấy ở Cổng. Bấm để ẩn" : "Đang ẩn với sinh viên. Bấm để hiện"} aria-label={m.visible ? `Ẩn ${m.title}` : `Hiện ${m.title}`} onClick={() => toggle(m)}>
                              {m.visible ? <Eye size={15} /> : <EyeOff size={15} className="text-amber-300" />}
                            </Button>
                          )}
                          <label className="cursor-pointer rounded-lg px-2 py-1 text-slate-300 hover:bg-white/10" title="Thêm file" aria-label={`Thêm file vào ${m.title}`}>
                            <FileUp size={15} />
                            <input type="file" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) addFile(m, f); }} />
                          </label>
                          <Button variant="ghost" className="px-2 py-1" aria-label={`Sửa ${m.title}`} onClick={() => setEdit(m)}><Pencil size={15} /></Button>
                          <Button variant="ghost" className="px-2 py-1" aria-label={`Xoá ${m.title}`} onClick={() => remove(m)}><Trash2 size={15} /></Button>
                        </div>
                        {m.kind === "bai_tap" && m.description && <p className="mt-1 line-clamp-2 whitespace-pre-line text-sm text-slate-300">{m.description}</p>}
                        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
                          {m.files.map((f) => (
                            <span key={f.path} className="inline-flex max-w-full items-center gap-1 text-sm">
                              <button type="button" onClick={() => open(f)} className="inline-flex max-w-full items-center gap-1 truncate text-cyan-300 hover:underline">
                                <Paperclip size={13} className="shrink-0" aria-hidden /> <span className="truncate">{f.name}</span>
                              </button>
                              <span className="shrink-0 text-xs text-slate-400">({mb(f.size)})</span>
                              <button type="button" className="text-xs text-slate-500 hover:text-rose-300" aria-label={`Gỡ ${f.name}`} onClick={() => removeFile(m, f)}>×</button>
                            </span>
                          ))}
                          {m.url && <a href={m.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-sm text-cyan-300 hover:underline"><Link2 size={13} /> Mở link</a>}
                          {m.kind !== "bai_tap" && !m.files.length && !m.url && <span className="text-sm text-amber-300">Chưa có file</span>}
                        </div>
                        {m.kind === "bai_tap" && (
                          <div className="mt-2 flex flex-wrap items-center gap-2">
                            {here ? <Badge tone="green">Đã giao lớp này</Badge> : sibs.some((s) => !cnt?.has(s.id)) ? (
                              <Button className="px-3 py-1 text-sm" onClick={() => setAssign(m)}><Send size={14} /> Giao cho lớp</Button>
                            ) : null}
                            {!!cnt?.size && <span className="text-xs text-slate-400">Đã giao {cnt.size}/{sibs.length} lớp</span>}
                            {m.template.due_session ? <span className="text-xs text-slate-400">Hạn mặc định: đầu buổi {m.template.due_session}</span> : null}
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </Card>
          );
        })}
      </div>

      {edit && (
        <MaterialEditor
          folderId={course.id}
          initial={"id" in edit ? edit : null}
          kind={"id" in edit ? edit.kind : edit.kind}
          sessionNo={edit.session_no}
          maxNo={maxNo}
          onClose={() => setEdit(null)}
          onSaved={async () => { setEdit(null); await load(); }}
        />
      )}
      {assign && (
        <AssignDialog
          m={assign}
          cls={cls}
          sessions={sessions}
          sibs={sibs.filter((s) => !given.get(assign.id)?.has(s.id))}
          onClose={() => setAssign(null)}
          onDone={async (n) => { setAssign(null); setMsg(`Đã giao “${assign.title}” cho ${n} lớp. Xem ở tab Bài tập & Form.`); await load(); }}
        />
      )}
    </div>
  );
}

function MaterialEditor({ folderId, initial, kind, sessionNo, maxNo, onClose, onSaved }: {
  folderId: string; initial: Material | null; kind: MaterialKind; sessionNo: number | null; maxNo: number; onClose: () => void; onSaved: () => void;
}) {
  const t = initial?.template ?? {};
  const [f, setF] = useState(() => ({
    kind: initial?.kind ?? kind,
    session_no: String(initial?.session_no ?? sessionNo ?? ""),
    title: initial?.title ?? "",
    description: initial?.description ?? "",
    url: initial?.url ?? "",
    asg_kind: (t.kind ?? "individual") as AsgKind,
    is_graded: t.is_graded ?? false,
    due_session: String(t.due_session ?? (sessionNo ? sessionNo + 1 : "")),
  }));
  const [file, setFile] = useState<File | null>(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const tpl = f.kind === "bai_tap";

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setErr("");
    const title = f.title.trim() || (file ? titleFromName(file.name) : "");
    if (!title) return setErr("Thầy/cô nhập tên.");
    const url = f.url.trim();
    if (url && !/^https?:\/\//i.test(url)) return setErr("Link phải bắt đầu bằng http:// hoặc https://");
    const no = f.session_no ? Number(f.session_no) : null;
    const due = f.due_session ? Number(f.due_session) : null;
    const template: MaterialTemplate = tpl ? { kind: f.asg_kind, mode: "file", is_graded: f.is_graded, due_session: due } : {};
    setBusy(true);
    try {
      let files = initial?.files ?? [];
      if (file) {
        const path = courseFilePath(folderId, file.name);
        const store = await storeFile(BUCKET, path, file);
        files = [...files, { path, name: file.name, size: file.size, type: file.type || undefined, store }];
      }
      const row = { kind: f.kind, session_no: no, title, description: f.description.trim() || null, url: url || null, template, files };
      const r = initial
        ? await sb().from("course_materials").update(row).eq("id", initial.id)
        : await sb().from("course_materials").insert({ ...row, folder_id: folderId });
      if (r.error) throw r.error;
      onSaved();
    } catch (ex) {
      setErr(viError(ex));
      setBusy(false);
    }
  }

  const nos = Array.from({ length: maxNo }, (_, i) => i + 1);
  return (
    <Dialog open onClose={onClose} title={initial ? `Sửa ${KIND_NAME[f.kind].toLowerCase()}` : tpl ? "Bài tập mẫu mới" : "Thêm tài liệu / link"} wide={tpl}>
      <form onSubmit={save} className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Loại">
            <Select value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value as MaterialKind })}>
              <option value="slide">Slide</option>
              <option value="tai_lieu">Tài liệu</option>
              <option value="bai_tap">Bài tập mẫu</option>
            </Select>
          </Field>
          <Field label="Buổi">
            <Select value={f.session_no} onChange={(e) => setF({ ...f, session_no: e.target.value })}>
              <option value="">Cả môn</option>
              {nos.map((n) => <option key={n} value={n}>Buổi {n}</option>)}
            </Select>
          </Field>
        </div>
        <Field label="Tên"><Input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder={tpl ? "Bài về nhà buổi 1: …" : "Để trống thì lấy tên file"} /></Field>
        {tpl && <Field label="Đề bài / hướng dẫn cho sinh viên"><Textarea rows={7} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field>}
        {tpl && (
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Hình thức">
              <Select value={f.asg_kind} onChange={(e) => setF({ ...f, asg_kind: e.target.value as AsgKind })}>
                {(Object.keys(KIND_LABEL) as AsgKind[]).map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}
              </Select>
            </Field>
            <Field label="Hạn nộp mặc định">
              <Select value={f.due_session} onChange={(e) => setF({ ...f, due_session: e.target.value })}>
                <option value="">Không đặt hạn</option>
                {nos.map((n) => <option key={n} value={n}>Đầu buổi {n}</option>)}
              </Select>
            </Field>
            <label className="flex items-end gap-2 pb-2 text-sm text-slate-200">
              <input type="checkbox" checked={f.is_graded} onChange={(e) => setF({ ...f, is_graded: e.target.checked })} /> Tính vào điểm bài tập
            </label>
          </div>
        )}
        {!tpl && <Field label="Link (tuỳ chọn)" hint="Ví dụ link YouTube, bài báo. Không cần nếu đã tải file."><Input value={f.url} onChange={(e) => setF({ ...f, url: e.target.value })} placeholder="https://…" /></Field>}
        <Field label={tpl ? "File đề kèm theo (tuỳ chọn, sinh viên tải được: không đính đáp án)" : "File"}>
          <input type="file" onChange={(e) => setFile(e.target.files?.[0] ?? null)} className="text-sm text-slate-200" />
        </Field>
        <ErrorText>{err}</ErrorText>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onClose}>Huỷ</Button>
          <Button type="submit" disabled={busy}>{busy ? "Đang lưu…" : "Lưu vào thư viện"}</Button>
        </div>
      </form>
    </Dialog>
  );
}

function AssignDialog({ m, cls, sessions, sibs, onClose, onDone }: {
  m: Material; cls?: Cls | null; sessions: Sess[]; sibs: Sib[]; onClose: () => void; onDone: (n: number) => void;
}) {
  const [pick, setPick] = useState<Set<string>>(() => new Set(cls ? [cls.id] : sibs.length === 1 ? [sibs[0].id] : []));
  const [due, setDue] = useState(() => (cls ? toVNInput(defaultDueAt(m.template.due_session, sessions, cls.class_schedules ?? [])) : ""));
  const [publish, setPublish] = useState(true);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const others = sibs.filter((s) => s.id !== cls?.id);

  async function go() {
    setErr("");
    setBusy(true);
    let n = 0;
    for (const id of pick) {
      let dueAt = fromVNInput(due);
      if (id !== cls?.id && m.template.due_session) {
        // lớp khác: hạn theo ngày buổi của chính lớp đó
        const [s, c] = await Promise.all([
          sb().from("sessions").select("no, date, start_time").eq("class_id", id),
          sb().from("class_schedules").select("weekday, start_time").eq("class_id", id),
        ]);
        dueAt = defaultDueAt(m.template.due_session, (s.data ?? []) as Sess[], (c.data ?? []) as ScheduleRow[]) ?? dueAt;
      }
      const { error } = await sb().rpc("course_material_assign", { p_material: m.id, p_class: id, p_due_at: dueAt, p_published: publish });
      if (error) {
        setBusy(false);
        return setErr(`${sibs.find((s) => s.id === id)?.section_code ?? "Lớp"}: ${viError(error)}`);
      }
      n++;
    }
    onDone(n);
  }

  return (
    <Dialog open onClose={onClose} title={`Giao “${m.title}”`}>
      <div className="space-y-3 text-sm">
        {cls ? (
          <Field label="Hạn nộp (lớp này)" hint={m.template.due_session ? `Mặc định đầu buổi ${m.template.due_session}. Lớp khác tự lấy ngày buổi ${m.template.due_session} của lớp đó.` : "Để trống: không có hạn."}>
            <Input type="datetime-local" value={due} onChange={(e) => setDue(e.target.value)} />
          </Field>
        ) : (
          <div className="text-slate-300">{m.template.due_session ? `Hạn nộp: đầu buổi ${m.template.due_session} theo lịch của từng lớp.` : "Bài không đặt hạn nộp."}</div>
        )}
        {others.length > 0 && (
          <div className="space-y-1">
            <div className="text-slate-300">{cls ? "Giao luôn cho lớp khác đang dùng thư mục:" : "Giao cho lớp:"}</div>
            {others.map((s) => (
              <label key={s.id} className="flex items-center gap-2 text-slate-200">
                <input type="checkbox" checked={pick.has(s.id)} onChange={(e) => setPick((p) => { const q = new Set(p); if (e.target.checked) q.add(s.id); else q.delete(s.id); return q; })} />
                {s.section_code}{s.label ? ` (${s.label})` : ""} · {s.semester}
              </label>
            ))}
          </div>
        )}
        <label className="flex items-center gap-2 text-slate-200">
          <input type="checkbox" checked={publish} onChange={(e) => setPublish(e.target.checked)} /> Công bố ngay cho sinh viên
        </label>
        {m.files.length > 0 && <div className="text-slate-400"><BookCopy size={13} className="mr-1 inline" />Kèm {m.files.length} file đề từ thư viện.</div>}
        {due && <div className="text-slate-400">Hạn: {vnDateTime(fromVNInput(due))}</div>}
        <ErrorText>{err}</ErrorText>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onClose}>Huỷ</Button>
          <Button onClick={go} disabled={busy || !pick.size}>{busy ? "Đang giao…" : `Giao cho ${pick.size} lớp`}</Button>
        </div>
      </div>
    </Dialog>
  );
}
