"use client";
// Tab "Học liệu môn" của lớp (0046): lớp tích chọn một thư mục môn trong Học liệu (/hoc-lieu). Chưa chọn thì lớp không
// có học liệu gì (thư viện không tự gắn vào lớp). Đã chọn: xem, thêm slide, giao bài mẫu cho lớp. Sinh viên không xem slide / tài liệu (29/12/2026), chỉ nhận file đề của bài đã giao.
import { FolderOpen } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { FOLDER_COLS, type Folder } from "@/lib/course-library";
import { sb, viError } from "@/lib/supabase/client";
import type { ClassRow, ScheduleRow } from "@/lib/types";
import { LibraryBrowser } from "./library-browser";
import { Badge, Button, Card, ErrorText, Spinner } from "./ui";
import { Xh } from "./xh";

type Cls = ClassRow & { class_schedules?: ScheduleRow[] };

export function CourseLibraryTab({ cls, onLinked }: { cls: Cls; onLinked: (id: string | null) => void }) {
  const [folders, setFolders] = useState<Folder[] | null>(null);
  const [err, setErr] = useState("");
  const [picking, setPicking] = useState(false);
  const load = useCallback(async () => {
    const { data, error } = await sb().from("library_folders").select(FOLDER_COLS).order("name");
    if (error) return setErr(viError(error));
    setFolders((data ?? []) as Folder[]);
  }, []);
  useEffect(() => {
    Promise.resolve().then(load);
  }, [load]);

  async function link(id: string | null) {
    setErr("");
    const { error } = await sb().from("classes").update({ library_id: id }).eq("id", cls.id);
    if (error) return setErr(viError(error));
    setPicking(false);
    onLinked(id);
  }

  if (!folders) return err ? <ErrorText>{err}</ErrorText> : <Spinner />;
  const cur = folders.find((f) => f.id === cls.library_id) ?? null;
  const code = cls.courses?.code ?? "";
  const sorted = [...folders].sort((a, b) => Number(b.code === code) - Number(a.code === code));

  if (cur && !picking) {
    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="mr-auto text-lg font-semibold">
            Học liệu: {cur.code && <span className="font-mono text-cyan-200">{cur.code} </span>}{cur.name}
          </h2>
          <Link href={`/hoc-lieu?thu-muc=${cur.id}`} className="text-sm text-cyan-300 hover:underline">Mở thư mục</Link>
          <Button variant="ghost" onClick={() => setPicking(true)}>Đổi / bỏ chọn</Button>
        </div>
        <ErrorText>{err}</ErrorText>
        <LibraryBrowser folder={cur} cls={cls} />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg font-semibold">Chọn thư mục học liệu cho lớp</h2>
        <p className="text-sm text-slate-300">
          Tích chọn thư mục môn mà lớp này dạy. Sau khi chọn, lớp dùng slide và bài tập mẫu của thư mục. Slide, tài liệu chỉ <Xh /> xem; sinh viên chỉ nhận file đề của bài <Xh /> giao.
          Tạo hoặc sửa thư mục ở trang <Link href="/hoc-lieu" className="text-cyan-300 hover:underline">Học liệu</Link>.
        </p>
      </div>
      <ErrorText>{err}</ErrorText>
      {!folders.length ? (
        <Card className="p-5 text-sm text-slate-300">Chưa có thư mục môn nào. Vào <Link href="/hoc-lieu" className="text-cyan-300 hover:underline">Học liệu</Link> để tạo.</Card>
      ) : (
        <div className="grid gap-2 sm:grid-cols-2">
          {sorted.map((f) => {
            const on = f.id === cls.library_id;
            return (
              <Card key={f.id} className="flex items-center gap-3 p-3">
                <FolderOpen size={18} className="shrink-0 text-cyan-300" aria-hidden />
                <div className="mr-auto min-w-0">
                  <div className="truncate font-medium text-slate-100">{f.code && <span className="font-mono text-cyan-200">{f.code} </span>}{f.name}</div>
                  <div className="text-xs text-slate-400">{f.session_count} buổi{f.school ? ` · ${f.school}` : ""}</div>
                </div>
                {f.code === code && !on && <Badge tone="cyan">Cùng mã môn</Badge>}
                <label className="flex items-center gap-1.5 text-sm text-slate-200">
                  <input type="checkbox" checked={on} onChange={(e) => link(e.target.checked ? f.id : null)} /> Dùng cho lớp
                </label>
              </Card>
            );
          })}
        </div>
      )}
      {picking && <Button variant="ghost" onClick={() => setPicking(false)}>Quay lại</Button>}
    </div>
  );
}
