"use client";
// Cổng sinh viên → Học liệu (0045): slide, tài liệu của môn đang hiện, theo buổi. Bấm để tải về.
import { Link2, Paperclip } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { openStored } from "@/lib/files";
import type { LibFile } from "@/lib/course-library";
import { isMissingObject } from "@/lib/system-status";
import { sb, viError } from "@/lib/supabase/client";
import { mb } from "../assignments-tab";
import { Card, ErrorText, Spinner } from "../ui";
import type { MyClass } from "./portal";

type Row = { id: string; kind: string; session_no: number | null; title: string; description: string | null; files: LibFile[]; url: string | null };

export function StudentMaterials({ cls }: { cls: MyClass }) {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [err, setErr] = useState("");
  const load = useCallback(async () => {
    const { data, error } = await sb().rpc("my_course_materials", { p_class: cls.class_id });
    if (error) {
      if (isMissingObject(error)) return setRows([]);
      return setErr(viError(error));
    }
    setRows((data ?? []) as Row[]);
  }, [cls.class_id]);
  useEffect(() => {
    Promise.resolve().then(load);
  }, [load]);

  if (err) return <ErrorText>{err}</ErrorText>;
  if (!rows) return <Spinner />;
  const withContent = rows.filter((r) => r.files.length || r.url);
  if (!withContent.length) return <Card className="p-5 text-sm text-slate-300">Giảng viên chưa đưa slide, tài liệu của môn này lên.</Card>;
  const nos = [...new Set(withContent.map((r) => r.session_no))];
  const open = (f: LibFile) => openStored("course-library", f.path, f.store, f.name, true).catch((e) => setErr(viError(e)));

  return (
    <div className="space-y-3">
      {nos.map((no) => (
        <Card key={no ?? "all"} className="p-4">
          <div className="mb-2 font-semibold text-slate-50">{no == null ? "Tài liệu chung của môn" : `Buổi ${no}`}</div>
          <ul className="space-y-2">
            {withContent.filter((r) => r.session_no === no).map((r) => (
              <li key={r.id} className="space-y-1">
                <div className="text-sm text-slate-200">{r.title}</div>
                {r.files.map((f) => (
                  <button key={f.path} type="button" onClick={() => open(f)} className="flex max-w-full items-center gap-1 truncate text-left text-sm text-cyan-300 hover:underline">
                    <Paperclip size={13} className="shrink-0" aria-hidden /> <span className="truncate">{f.name}</span> <span className="shrink-0 text-xs text-slate-400">({mb(f.size)})</span>
                  </button>
                ))}
                {r.url && <a href={r.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-sm text-cyan-300 hover:underline"><Link2 size={13} /> Mở link</a>}
              </li>
            ))}
          </ul>
        </Card>
      ))}
    </div>
  );
}
