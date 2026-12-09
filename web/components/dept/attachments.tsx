"use client";
// Tài liệu đính kèm của một công việc: file (bucket "department") hoặc link. Lưu trong dept_documents.task_id.
import { ExternalLink, FileText, Link2, Paperclip, Trash2, Upload } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { DEPT_MAX_MB, deptFilePath, normalizeUrl, type Doc } from "@/lib/dept";
import { sb, viError } from "@/lib/supabase/client";
import { mb } from "../assignments-tab";
import { Button, ErrorText, Input } from "../ui";
import { useDept } from "./shared";

export async function openDeptFile(path: string, download?: string) {
  const w = window.open("", "_blank"); // mở trước để Safari không chặn cửa sổ bật lên
  const { data, error } = await sb().storage.from("department").createSignedUrl(path, 300, download ? { download } : undefined);
  if (error) {
    w?.close();
    throw error;
  }
  if (w) w.location.href = data.signedUrl;
  else window.location.href = data.signedUrl;
}

/** Xoá file Storage của các đính kèm trước khi xoá công việc (dòng tài liệu tự xoá theo công việc). */
export async function removeTaskFiles(taskId: string) {
  const { data, error } = await sb().from("dept_documents").select("storage_path").eq("task_id", taskId).not("storage_path", "is", null);
  if (error) throw error;
  const paths = (data ?? []).map((d) => d.storage_path as string);
  if (paths.length) await sb().storage.from("department").remove(paths);
}

export function Attachments({ taskId }: { taskId: string }) {
  const { dept, meId, isHead } = useDept();
  const [list, setList] = useState<Doc[]>([]);
  const [link, setLink] = useState("");
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    const { data, error } = await sb().from("dept_documents").select("*").eq("task_id", taskId).order("created_at");
    if (error) return setErr(viError(error));
    setList(data as Doc[]);
  }, [taskId]);
  useEffect(() => {
    Promise.resolve().then(load);
  }, [load]);

  async function upload(files: File[]) {
    setErr("");
    for (const f of files) {
      if (f.size > DEPT_MAX_MB * 1048576) { setErr(`“${f.name}” vượt ${DEPT_MAX_MB} MB. File lớn hãy để trên Drive rồi dán link.`); continue; }
      setBusy(`Đang tải ${f.name}…`);
      const p = deptFilePath(dept.id, f.name);
      const up = await sb().storage.from("department").upload(p, f, { contentType: f.type || undefined });
      if (up.error) { setErr(viError(up.error)); continue; }
      const { error } = await sb().from("dept_documents").insert({ department_id: dept.id, task_id: taskId, kind: "file", title: f.name, storage_path: p, size_bytes: f.size, mime: f.type || null, created_by: meId });
      if (error) { await sb().storage.from("department").remove([p]); setErr(viError(error)); }
    }
    setBusy("");
    load();
  }
  async function addLink() {
    const u = normalizeUrl(link);
    if (!u) return setErr("Link không hợp lệ. Dán link bắt đầu bằng https://");
    const { error } = await sb().from("dept_documents").insert({ department_id: dept.id, task_id: taskId, kind: "link", title: new URL(u).hostname.replace(/^www\./, ""), url: u, created_by: meId });
    if (error) return setErr(viError(error));
    setLink("");
    load();
  }
  async function del(d: Doc) {
    if (!confirm(`Xoá đính kèm “${d.title}”?`)) return;
    const { error } = await sb().from("dept_documents").delete().eq("id", d.id);
    if (error) return setErr(viError(error));
    if (d.storage_path) await sb().storage.from("department").remove([d.storage_path]);
    load();
  }
  async function open(d: Doc) {
    try {
      if (d.url) window.open(d.url, "_blank", "noopener");
      else if (d.storage_path) await openDeptFile(d.storage_path);
    } catch (e) {
      setErr(viError(e));
    }
  }

  return (
    <section className="space-y-2 border-t border-white/10 pt-3">
      <h3 className="flex items-center gap-1.5 text-sm font-medium text-slate-200"><Paperclip size={14} aria-hidden /> Tài liệu đính kèm</h3>
      {list.map((d) => (
        <div key={d.id} className="flex items-center gap-2 text-sm">
          {d.kind === "link" ? <ExternalLink size={14} className="shrink-0 text-cyan-300" aria-hidden /> : <FileText size={14} className="shrink-0 text-violet-300" aria-hidden />}
          <button type="button" onClick={() => open(d)} className="min-w-0 flex-1 truncate text-left hover:underline">{d.title}{d.size_bytes ? <span className="text-xs text-slate-400"> · {mb(d.size_bytes)}</span> : null}</button>
          {(d.created_by === meId || isHead) && (
            <button type="button" onClick={() => del(d)} className="rounded p-1 text-slate-400 hover:text-rose-300" aria-label={`Xoá đính kèm ${d.title}`}><Trash2 size={14} /></button>
          )}
        </div>
      ))}
      <div className="flex flex-wrap gap-2">
        <input ref={fileRef} type="file" multiple className="sr-only" aria-label="Chọn file đính kèm" onChange={(e) => { upload(Array.from(e.target.files ?? [])); e.target.value = ""; }} />
        <Button type="button" variant="secondary" onClick={() => fileRef.current?.click()} disabled={!!busy}><Upload size={14} /> {busy || "Tải file"}</Button>
        <Input value={link} onChange={(e) => setLink(e.target.value)} placeholder="hoặc dán link Drive…" className="min-w-0 flex-1 py-1.5" inputMode="url"
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addLink(); } }} />
        <Button type="button" variant="secondary" onClick={addLink}><Link2 size={14} /> Gắn link</Button>
      </div>
      <ErrorText>{err}</ErrorText>
    </section>
  );
}
