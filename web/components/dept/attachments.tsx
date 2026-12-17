"use client";
// Tài liệu đính kèm của một công việc: file (bucket "department") hoặc link. Lưu trong dept_documents.task_id.
import { ExternalLink, FileText, Link2, Paperclip, Trash2, Upload } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { DEPT_MAX_MB, deptFilePath, normalizeUrl, type Doc } from "@/lib/dept";
import { openStored, removeStored, storeFile, type Store } from "@/lib/files";
import { sb, viError } from "@/lib/supabase/client";
import { mb } from "../assignments-tab";
import { Button, ErrorText, Input } from "../ui";
import { useDept } from "./shared";

export function openDeptFile(d: Pick<Doc, "storage_path" | "storage" | "title">, download = false) {
  return openStored("department", d.storage_path!, d.storage, d.title, download);
}

/** Xoá file của các đính kèm trước khi xoá công việc (dòng tài liệu tự xoá theo công việc). */
/** Xoá việc rồi mới xoá file: lấy danh sách file trước, xoá dòng việc (deleteRow), thành công mới dọn file,
 *  để xoá việc lỗi thì việc vẫn còn đủ file đính kèm. */
export async function removeTaskFiles(taskId: string, deleteRow: () => Promise<void>) {
  const { data, error } = await sb().from("dept_documents").select("storage_path, storage").eq("task_id", taskId).not("storage_path", "is", null);
  if (error) throw error;
  await deleteRow();
  await removeStored("department", (data ?? []).map((d) => ({ key: d.storage_path as string, store: d.storage as Store })));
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
      let store: Store;
      try {
        store = await storeFile("department", p, f, (pct) => setBusy(`Đang tải ${f.name}… ${pct}%`));
      } catch (e) { setErr(viError(e)); continue; }
      const { error } = await sb().from("dept_documents").insert({ department_id: dept.id, task_id: taskId, kind: "file", title: f.name, storage_path: p, storage: store, size_bytes: f.size, mime: f.type || null, created_by: meId });
      if (error) { await removeStored("department", [{ key: p, store }]).catch(() => {}); setErr(viError(error)); }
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
    if (d.storage_path) await removeStored("department", [{ key: d.storage_path, store: d.storage }]).catch(() => {});
    load();
  }
  async function open(d: Doc) {
    try {
      if (d.url) window.open(d.url, "_blank", "noopener");
      else if (d.storage_path) await openDeptFile(d);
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
