"use client";
// Trang Học liệu (/hoc-lieu, 0046): thư mục môn của giảng viên (slide, tài liệu, bài tập mẫu theo buổi), tách khỏi lớp.
// Lớp nào dạy môn đó thì tích chọn thư mục ở tab "Học liệu môn" của lớp.
import { ArrowLeft, FolderOpen, FolderPlus, Pencil, Trash2 } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { FOLDER_COLS, type Folder } from "@/lib/course-library";
import { sb, viError } from "@/lib/supabase/client";
import { LibraryBrowser } from "./library-browser";
import { Button, Card, Dialog, ErrorText, Field, Input, Spinner, Textarea } from "./ui";

type Row = Folder & { n_items: number; n_classes: number };

export function LibraryPage() {
  const router = useRouter();
  const open = useSearchParams().get("thu-muc");
  const [list, setList] = useState<Row[] | null>(null);
  const [err, setErr] = useState("");
  const [edit, setEdit] = useState<Folder | "new" | null>(null);

  const load = useCallback(async () => {
    const { data, error } = await sb().from("library_folders").select(`${FOLDER_COLS}, course_materials(count), classes(count)`).order("name");
    if (error) return setErr(viError(error));
    setList(((data ?? []) as unknown as (Folder & { course_materials: { count: number }[]; classes: { count: number }[] })[]).map((f) => ({
      ...f, n_items: f.course_materials?.[0]?.count ?? 0, n_classes: f.classes?.[0]?.count ?? 0,
    })));
  }, []);
  useEffect(() => {
    Promise.resolve().then(load);
  }, [load]);

  const go = (id: string | null) => router.replace(id ? `/hoc-lieu?thu-muc=${id}` : "/hoc-lieu", { scroll: false });

  async function remove(f: Row) {
    if (!confirm(`Xoá thư mục “${f.name}” cùng ${f.n_items} học liệu trong đó? Bài đã giao cho lớp vẫn còn ở lớp.`)) return;
    const { error } = await sb().from("library_folders").delete().eq("id", f.id);
    if (error) return setErr(viError(error));
    go(null);
    await load();
  }

  if (!list) return err ? <ErrorText>{err}</ErrorText> : <Spinner />;
  const cur = open ? list.find((f) => f.id === open) : null;

  if (cur) {
    return (
      <div className="space-y-4">
        <button type="button" onClick={() => go(null)} className="inline-flex items-center gap-1 text-sm text-cyan-300 hover:underline"><ArrowLeft size={14} /> Tất cả thư mục môn</button>
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="mr-auto text-lg font-semibold">{cur.code && <span className="font-mono text-cyan-200">{cur.code} </span>}{cur.name}</h2>
          <Button variant="ghost" onClick={() => setEdit(cur)}><Pencil size={15} /> Sửa thư mục</Button>
          <Button variant="ghost" onClick={() => remove(cur)}><Trash2 size={15} /> Xoá</Button>
        </div>
        <ErrorText>{err}</ErrorText>
        <LibraryBrowser key={`${cur.id}-${cur.session_count}`} folder={cur} />
        {edit && <FolderEditor initial={edit === "new" ? null : edit} onClose={() => setEdit(null)} onSaved={async () => { setEdit(null); await load(); }} />}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <p className="mr-auto text-sm text-slate-300">Mỗi môn một thư mục: slide, tài liệu, bài tập mẫu theo buổi. Khi dạy môn nào, vào tab <b>Học liệu môn</b> của lớp và tích chọn thư mục.</p>
        <Button onClick={() => setEdit("new")}><FolderPlus size={16} /> Thư mục môn mới</Button>
      </div>
      <ErrorText>{err}</ErrorText>
      {!list.length ? (
        <Card className="p-6 text-sm text-slate-300">Chưa có thư mục môn nào. Bấm <b>Thư mục môn mới</b> để tạo.</Card>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {list.map((f) => (
            <Card key={f.id} sheen className="cursor-pointer p-4" onClick={() => go(f.id)} role="button" tabIndex={0} onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), go(f.id))}>
              <div className="flex items-start gap-2">
                <FolderOpen size={20} className="mt-0.5 shrink-0 text-cyan-300" aria-hidden />
                <div className="min-w-0">
                  {f.code && <div className="font-mono text-xs text-cyan-200">{f.code}</div>}
                  <div className="font-semibold text-slate-50">{f.name}</div>
                  <div className="mt-1 text-xs text-slate-400">{f.session_count} buổi · {f.n_items} học liệu · {f.n_classes ? `${f.n_classes} lớp đang dùng` : "chưa lớp nào dùng"}</div>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}
      {edit && <FolderEditor initial={edit === "new" ? null : edit} onClose={() => setEdit(null)} onSaved={async (id) => { setEdit(null); await load(); go(id); }} />}
    </div>
  );
}

function FolderEditor({ initial, onClose, onSaved }: { initial: Folder | null; onClose: () => void; onSaved: (id: string) => void }) {
  const [f, setF] = useState(() => ({ code: initial?.code ?? "", name: initial?.name ?? "", school: initial?.school ?? "", n: String(initial?.session_count ?? 15), note: initial?.note ?? "" }));
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  async function save(e: React.FormEvent) {
    e.preventDefault();
    const n = Number(f.n);
    if (!f.name.trim()) return setErr("Thầy/cô nhập tên môn.");
    if (!Number.isInteger(n) || n < 1 || n > 60) return setErr("Số buổi từ 1 đến 60.");
    setBusy(true);
    const row = { code: f.code.trim() || null, name: f.name.trim(), school: f.school.trim() || null, session_count: n, note: f.note.trim() || null };
    const r = initial
      ? await sb().from("library_folders").update(row).eq("id", initial.id).select("id").single()
      : await sb().from("library_folders").insert(row).select("id").single();
    setBusy(false);
    if (r.error) return setErr(viError(r.error));
    onSaved((r.data as { id: string }).id);
  }
  return (
    <Dialog open onClose={onClose} title={initial ? "Sửa thư mục môn" : "Thư mục môn mới"}>
      <form onSubmit={save} className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Mã môn"><Input value={f.code} onChange={(e) => setF({ ...f, code: e.target.value })} placeholder="17022" /></Field>
          <div className="sm:col-span-2"><Field label="Tên môn"><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field></div>
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Số buổi"><Input type="number" min={1} max={60} value={f.n} onChange={(e) => setF({ ...f, n: e.target.value })} /></Field>
          <div className="sm:col-span-2"><Field label="Trường (tuỳ chọn)"><Input value={f.school} onChange={(e) => setF({ ...f, school: e.target.value })} /></Field></div>
        </div>
        <Field label="Ghi chú (tuỳ chọn)"><Textarea rows={3} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></Field>
        <ErrorText>{err}</ErrorText>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onClose}>Huỷ</Button>
          <Button type="submit" disabled={busy}>{busy ? "Đang lưu…" : "Lưu"}</Button>
        </div>
      </form>
    </Dialog>
  );
}
