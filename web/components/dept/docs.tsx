"use client";
// Kho tài liệu bộ môn: thư mục, file (Storage bucket "department", tối đa 50 MB/file) và đường link
// (Google Drive, web…) — lưu link không tốn dung lượng.
import { ChevronRight, ExternalLink, FileText, Folder as FolderIcon, FolderPlus, Home, Link2, Pencil, Search, Trash2 } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { DEPT_MAX_MB, deptFilePath, displayName, normalizeUrl, type Doc, type Folder } from "@/lib/dept";
import { dmy } from "@/lib/schedule";
import { sb, viError } from "@/lib/supabase/client";
import { mb } from "../assignments-tab";
import { Button, Card, Dialog, ErrorText, Field, GlowDropzone, Input, LoadError, Notice, Select, Spinner, Textarea } from "../ui";
import { openDeptFile } from "./attachments";
import { removeStored, storeFile, type Store } from "@/lib/files";
import { useDept } from "./shared";

export function DocsLibrary() {
  const { dept, meId, isHead, byId } = useDept();
  const [folders, setFolders] = useState<Folder[] | null>(null);
  const [docs, setDocs] = useState<Doc[]>([]);
  const [cur, setCur] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [err, setErr] = useState("");
  const [info, setInfo] = useState("");
  const [uploading, setUploading] = useState<string>("");
  const [dialog, setDialog] = useState<"folder" | "link" | { doc: Doc } | { folder: Folder } | null>(null);

  const load = useCallback(async () => {
    const [f, d] = await Promise.all([
      sb().from("dept_folders").select("*").eq("department_id", dept.id).order("name"),
      sb().from("dept_documents").select("*").eq("department_id", dept.id).is("task_id", null).order("created_at", { ascending: false }),
    ]);
    if (f.error || d.error) return setErr(viError(f.error ?? d.error));
    setFolders(f.data as Folder[]);
    setDocs(d.data as Doc[]);
  }, [dept.id]);
  useEffect(() => {
    Promise.resolve().then(load);
  }, [load]);

  const path = useMemo(() => {
    const out: Folder[] = [];
    let id = cur;
    while (id && folders) {
      const f = folders.find((x) => x.id === id);
      if (!f) break;
      out.unshift(f);
      id = f.parent_id;
    }
    return out;
  }, [cur, folders]);

  const s = q.trim().toLowerCase();
  const subFolders = s ? [] : (folders ?? []).filter((f) => f.parent_id === cur);
  const shownDocs = s ? docs.filter((d) => d.title.toLowerCase().includes(s) || (d.description ?? "").toLowerCase().includes(s)) : docs.filter((d) => d.folder_id === cur);
  const totalMb = docs.reduce((a, d) => a + (d.size_bytes ?? 0), 0) / 1048576;
  const canChange = (owner: string | null) => owner === meId || isHead;

  async function upload(files: File[]) {
    setErr("");
    setInfo("");
    const bad = files.find((f) => f.size > DEPT_MAX_MB * 1048576);
    if (bad) return setErr(`“${bad.name}” nặng ${(bad.size / 1048576).toFixed(1)} MB, vượt giới hạn ${DEPT_MAX_MB} MB. Với file lớn, hãy để trên Google Drive rồi bấm “Thêm link”.`);
    let ok = 0;
    for (const f of files) {
      setUploading(`Đang tải ${f.name}…`);
      const p = deptFilePath(dept.id, f.name);
      let store: Store;
      try {
        store = await storeFile("department", p, f, (pct) => setUploading(`Đang tải ${f.name}… ${pct}%`));
      } catch (e) {
        setErr(`${f.name}: ${viError(e)}`);
        continue;
      }
      const { error } = await sb().from("dept_documents").insert({
        department_id: dept.id, folder_id: cur, kind: "file", title: f.name, storage_path: p, storage: store,
        size_bytes: f.size, mime: f.type || null, created_by: meId,
      });
      if (error) {
        await removeStored("department", [{ key: p, store }]).catch(() => {});
        setErr(`${f.name}: ${viError(error)}`);
        continue;
      }
      ok++;
    }
    setUploading("");
    if (ok) setInfo(`Đã tải lên ${ok} file.`);
    load();
  }

  async function removeDoc(d: Doc) {
    if (!confirm(`Xoá “${d.title}”?${d.kind === "file" ? " File sẽ bị xoá hẳn khỏi kho, không khôi phục được." : ""}`)) return;
    const { error } = await sb().from("dept_documents").delete().eq("id", d.id);
    if (error) return setErr(viError(error));
    if (d.storage_path) await removeStored("department", [{ key: d.storage_path, store: d.storage }]).catch(() => {});
    load();
  }

  async function removeFolder(f: Folder) {
    if (!confirm(`Xoá thư mục “${f.name}”? (Chỉ xoá được thư mục trống.)`)) return;
    const { error } = await sb().from("dept_folders").delete().eq("id", f.id);
    if (error) return setErr(/foreign key/i.test(error.message) ? "Thư mục còn tài liệu hoặc thư mục con. Hãy chuyển / xoá chúng trước." : viError(error));
    load();
  }

  async function open(d: Doc) {
    try {
      if (d.kind === "link" && d.url) window.open(d.url, "_blank", "noopener");
      else if (d.storage_path) await openDeptFile(d);
    } catch (e) {
      setErr(viError(e));
    }
  }

  if (!folders) return err ? <LoadError>{err}</LoadError> : <Spinner />;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <label className="relative">
          <span className="sr-only">Tìm tài liệu</span>
          <Search size={14} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tìm trong cả kho…" className="w-56 py-1.5 pl-8" />
        </label>
        <span className="text-xs text-slate-400 tabular-nums">{docs.length} tài liệu · {totalMb.toLocaleString("vi-VN", { maximumFractionDigits: 1 })} MB</span>
        <div className="ml-auto flex gap-2">
          <Button variant="secondary" onClick={() => setDialog("folder")}><FolderPlus size={16} /> Thư mục mới</Button>
          <Button variant="secondary" onClick={() => setDialog("link")}><Link2 size={16} /> Thêm link</Button>
        </div>
      </div>

      {!s && (
        <nav aria-label="Đường dẫn thư mục" className="flex flex-wrap items-center gap-1 text-sm">
          <button onClick={() => setCur(null)} className="flex items-center gap-1 rounded-lg px-2 py-1 text-cyan-300 hover:bg-white/10"><Home size={14} aria-hidden /> Kho tài liệu</button>
          {path.map((f) => (
            <span key={f.id} className="flex items-center gap-1">
              <ChevronRight size={14} className="text-slate-500" aria-hidden />
              <button onClick={() => setCur(f.id)} className="rounded-lg px-2 py-1 text-slate-200 hover:bg-white/10">{f.name}</button>
            </span>
          ))}
        </nav>
      )}

      <ErrorText>{err}</ErrorText>
      <Notice>{info}</Notice>

      {!s && (
        <GlowDropzone multiple onFiles={upload}
          title={uploading || `Kéo thả file vào đây để lưu vào “${path.at(-1)?.name ?? "Kho tài liệu"}”`}
          hint={`Tối đa ${DEPT_MAX_MB} MB/file. Nên dùng PDF. File lớn / video: để trên Drive rồi bấm “Thêm link”.`} />
      )}

      <Card dense className="overflow-hidden">
        <ul className="divide-y divide-white/[0.06]">
          {subFolders.map((f) => (
            <li key={f.id} className="flex items-center gap-3 px-3 py-2">
              <button onClick={() => setCur(f.id)} className="flex min-w-0 flex-1 items-center gap-3 text-left">
                <FolderIcon size={18} className="shrink-0 text-amber-300" aria-hidden />
                <span className="truncate font-medium">{f.name}</span>
                <span className="text-xs text-slate-400">
                  {docs.filter((d) => d.folder_id === f.id).length + folders.filter((x) => x.parent_id === f.id).length} mục
                </span>
              </button>
              {canChange(f.created_by) && (
                <>
                  <button onClick={() => setDialog({ folder: f })} className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white" aria-label={`Đổi tên thư mục ${f.name}`}><Pencil size={14} /></button>
                  <button onClick={() => removeFolder(f)} className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-rose-300" aria-label={`Xoá thư mục ${f.name}`}><Trash2 size={14} /></button>
                </>
              )}
            </li>
          ))}
          {shownDocs.map((d) => (
            <li key={d.id} className="flex items-center gap-3 px-3 py-2">
              <button onClick={() => open(d)} className="flex min-w-0 flex-1 items-center gap-3 text-left">
                {d.kind === "link" ? <ExternalLink size={18} className="shrink-0 text-cyan-300" aria-hidden /> : <FileText size={18} className="shrink-0 text-violet-300" aria-hidden />}
                <span className="min-w-0">
                  <span className="block truncate font-medium hover:underline">{d.title}</span>
                  <span className="block truncate text-xs text-slate-400">
                    {d.kind === "link" ? (safeHost(d.url) ?? "Link") : mb(d.size_bytes ?? 0)} · {displayName(byId.get(d.created_by ?? ""))} · {dmy(d.created_at.slice(0, 10))}
                    {s && d.folder_id && ` · trong “${folders.find((f) => f.id === d.folder_id)?.name}”`}
                    {d.description && ` · ${d.description}`}
                  </span>
                </span>
              </button>
              {canChange(d.created_by) && (
                <>
                  <button onClick={() => setDialog({ doc: d })} className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white" aria-label={`Sửa ${d.title}`}><Pencil size={14} /></button>
                  <button onClick={() => removeDoc(d)} className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-rose-300" aria-label={`Xoá ${d.title}`}><Trash2 size={14} /></button>
                </>
              )}
            </li>
          ))}
        </ul>
        {subFolders.length + shownDocs.length === 0 && (
          <p className="p-6 text-center text-sm text-slate-400">{s ? "Không tìm thấy tài liệu nào." : "Thư mục trống."}</p>
        )}
      </Card>

      {dialog === "folder" && <FolderDialog parent={cur} onClose={() => setDialog(null)} onSaved={() => { setDialog(null); load(); }} />}
      {dialog && typeof dialog === "object" && "folder" in dialog && <FolderDialog folder={dialog.folder} parent={dialog.folder.parent_id} onClose={() => setDialog(null)} onSaved={() => { setDialog(null); load(); }} />}
      {(dialog === "link" || (dialog && typeof dialog === "object" && "doc" in dialog)) && (
        <DocDialog doc={typeof dialog === "object" ? dialog.doc : null} folderId={cur} folders={folders} onClose={() => setDialog(null)} onSaved={() => { setDialog(null); load(); }} />
      )}
    </div>
  );
}

function safeHost(url: string | null) {
  try {
    return url ? new URL(url).hostname.replace(/^www\./, "") : null;
  } catch {
    return null;
  }
}

function FolderDialog({ folder, parent, onClose, onSaved }: { folder?: Folder; parent: string | null; onClose: () => void; onSaved: () => void }) {
  const { dept, meId } = useDept();
  const [name, setName] = useState(folder?.name ?? "");
  const [err, setErr] = useState("");
  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return setErr("Nhập tên thư mục.");
    const { error } = folder
      ? await sb().from("dept_folders").update({ name: name.trim() }).eq("id", folder.id)
      : await sb().from("dept_folders").insert({ department_id: dept.id, parent_id: parent, name: name.trim(), created_by: meId });
    if (error) return setErr(viError(error));
    onSaved();
  }
  return (
    <Dialog open onClose={onClose} title={folder ? "Đổi tên thư mục" : "Thư mục mới"}>
      <form onSubmit={save} className="space-y-3">
        <Field label="Tên thư mục"><Input value={name} onChange={(e) => setName(e.target.value)} autoFocus required placeholder="VD: Đề cương học phần" /></Field>
        <ErrorText>{err}</ErrorText>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onClose}>Huỷ</Button>
          <Button type="submit">Lưu</Button>
        </div>
      </form>
    </Dialog>
  );
}

/** Thêm link mới, hoặc sửa tên / mô tả / thư mục của tài liệu có sẵn. */
function DocDialog({ doc, folderId, folders, onClose, onSaved }: { doc: Doc | null; folderId: string | null; folders: Folder[]; onClose: () => void; onSaved: () => void }) {
  const { dept, meId } = useDept();
  const [title, setTitle] = useState(doc?.title ?? "");
  const [url, setUrl] = useState(doc?.url ?? "");
  const [description, setDescription] = useState(doc?.description ?? "");
  const [folder, setFolder] = useState(doc ? doc.folder_id ?? "" : folderId ?? "");
  const [err, setErr] = useState("");
  async function save(e: React.FormEvent) {
    e.preventDefault();
    const fields: Record<string, unknown> = { title: title.trim(), description: description.trim() || null, folder_id: folder || null };
    if (!doc || doc.kind === "link") {
      const u = normalizeUrl(url);
      if (!u) return setErr("Link không hợp lệ. Dán link bắt đầu bằng https://");
      fields.url = u;
      if (!fields.title) fields.title = safeHost(u) ?? u;
    }
    if (!fields.title) return setErr("Nhập tên tài liệu.");
    const { error } = doc
      ? await sb().from("dept_documents").update(fields).eq("id", doc.id)
      : await sb().from("dept_documents").insert({ ...fields, department_id: dept.id, kind: "link", created_by: meId });
    if (error) return setErr(viError(error));
    onSaved();
  }
  return (
    <Dialog open onClose={onClose} title={doc ? "Sửa tài liệu" : "Thêm link tài liệu"}>
      <form onSubmit={save} className="space-y-3">
        {(!doc || doc.kind === "link") && (
          <Field label="Đường link" hint="Link Google Drive / Docs / Sheets nhớ chia sẻ cho các thầy cô trong bộ môn.">
            <Input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://drive.google.com/…" required autoFocus={!doc} inputMode="url" />
          </Field>
        )}
        <Field label="Tên tài liệu"><Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="VD: Đề cương IMC 2026" /></Field>
        <Field label="Ghi chú"><Textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={2} /></Field>
        <Field label="Thư mục">
          <Select value={folder} onChange={(e) => setFolder(e.target.value)}>
            <option value="">(Gốc) Kho tài liệu</option>
            {folders.map((f) => <option key={f.id} value={f.id}>{folderLabel(f, folders)}</option>)}
          </Select>
        </Field>
        <ErrorText>{err}</ErrorText>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onClose}>Huỷ</Button>
          <Button type="submit">Lưu</Button>
        </div>
      </form>
    </Dialog>
  );
}

function folderLabel(f: Folder, all: Folder[]) {
  const parts = [f.name];
  let p = f.parent_id;
  while (p && parts.length < 6) {
    const x = all.find((y) => y.id === p);
    if (!x) break;
    parts.unshift(x.name);
    p = x.parent_id;
  }
  return parts.join(" / ");
}
