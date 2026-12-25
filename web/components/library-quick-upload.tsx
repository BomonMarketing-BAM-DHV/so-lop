"use client";
import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { sb, viError } from "@/lib/supabase/client";
import { MATERIAL_COLS, type Material } from "@/lib/course-library";
import { uploadToFolder } from "@/lib/library-upload";

export function LibraryQuickUpload() {
  const id = useSearchParams().get("thu-muc") ?? "";
  const [name, setName] = useState("");
  const [list, setList] = useState<Material[]>([]);
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const load = useCallback(async () => {
    const [f, m] = await Promise.all([
      sb().from("library_folders").select("code, name").eq("id", id).maybeSingle(),
      sb().from("course_materials").select(MATERIAL_COLS).eq("folder_id", id),
    ]);
    if (f.error || m.error) return setErr(viError(f.error ?? m.error));
    setName(f.data ? `${f.data.code ?? ""} ${f.data.name}`.trim() : "Không thấy thư mục");
    setList((m.data ?? []) as unknown as Material[]);
  }, [id]);
  useEffect(() => { Promise.resolve().then(load); }, [load]);

  async function go(files: File[]) {
    setErr(""); setMsg("");
    try {
      const n = await uploadToFolder(id, files, list, setBusy);
      setMsg(`Xong ${n} file.`);
    } catch (e) {
      const x = e as { fileName?: string; done?: number };
      setErr(`Lỗi ở “${x.fileName ?? ""}” (đã xong ${x.done ?? 0}): ${viError(e)}`);
    }
    setBusy("");
    await load();
  }

  return (
    <main className="mx-auto max-w-xl space-y-3 p-4 text-slate-100">
      <h1 className="text-lg font-semibold">Nạp nhanh: {name}</h1>
      <p className="text-sm text-slate-400">Đang có {list.length} mục, {list.reduce((a, m) => a + m.files.length, 0)} file.</p>
      <label className="block rounded-lg border border-dashed border-slate-500 p-4 text-sm">
        Chọn file (được chọn nhiều file)
        <input type="file" multiple className="mt-2 block" disabled={!!busy} onChange={(e) => { const f = [...(e.target.files ?? [])]; e.target.value = ""; if (f.length) go(f); }} />
      </label>
      <p role="status" className="text-sm">{busy || msg}</p>
      {err && <p className="text-sm text-rose-300">{err}</p>}
      <a href={`/hoc-lieu?thu-muc=${id}`} className="text-sm text-cyan-300 hover:underline">Mở thư mục</a>
    </main>
  );
}
