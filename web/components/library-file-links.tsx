"use client";
import { Download, Paperclip, Presentation } from "lucide-react";
import { useCallback, useState } from "react";
import { fileUrl, openStored } from "@/lib/files";
import { SlideViewer } from "@/components/slide-viewer";
import { pairFiles, type LibFile } from "@/lib/course-library";

import { mb } from "./assignments-tab";

/** Danh sách file học liệu: có bản PDF cùng tên thì bấm tên là xem ngay, kèm nút tải bản gốc. */
export function LibraryFileLinks({ files, bucket = "course-library", onError, onRemove, block }: {
  files: LibFile[];
  bucket?: "course-library";
  onError: (e: unknown) => void;
  onRemove?: (f: LibFile) => void;
  block?: boolean;
}) {
  const open = (f: LibFile, download = false) => openStored(bucket, f.path, f.store, f.name, download).catch(onError);
  // PDF (bản xem nhanh của slide, hoặc file PDF) mở trong khung trình chiếu ngay trên trang; file khác tải về như cũ.
  const [show, setShow] = useState<{ pdf: LibFile; orig: LibFile } | null>(null);
  const getUrl = useCallback(() => (show ? fileUrl(bucket, show.pdf.path, show.pdf.store, show.pdf.name, false) : Promise.reject(new Error("—"))), [show, bucket]);
  const view = (f: LibFile, p: LibFile | null) => {
    const pdf = p ?? (/\.pdf$/i.test(f.name) ? f : null);
    if (pdf) setShow({ pdf, orig: f });
    else open(f);
  };
  return (
    <>
      {show && (
        <SlideViewer title={show.orig.name.replace(/\.[^.]+$/, "")} getUrl={getUrl} onClose={() => setShow(null)} onDownload={() => open(show.orig, true)} />
      )}
      {pairFiles(files).map(({ file: f, preview: p }) => (
        <span key={f.path} className={`${block ? "flex" : "inline-flex"} max-w-full flex-wrap items-center gap-x-1 text-sm`}>
          <button type="button" onClick={() => view(f, p)} className="inline-flex max-w-full items-center gap-1 truncate text-left text-cyan-300 hover:underline">
            {p || /\.pdf$/i.test(f.name) ? <Presentation size={13} className="shrink-0" aria-hidden /> : <Paperclip size={13} className="shrink-0" aria-hidden />}
            <span className="truncate">{f.name}</span>
          </button>
          <span className="shrink-0 text-xs text-slate-400">({mb((p ?? f).size)}{p || /\.pdf$/i.test(f.name) ? ", trình chiếu" : ""})</span>
          {p && (
            <button type="button" onClick={() => open(f, true)} className="inline-flex shrink-0 items-center gap-0.5 text-xs text-slate-400 hover:text-cyan-300" aria-label={`Tải bản gốc ${f.name}`}>
              <Download size={12} aria-hidden /> Tải bản gốc ({mb(f.size)})
            </button>
          )}
          {onRemove && (
            <>
              <button type="button" className="text-xs text-slate-500 hover:text-rose-300" aria-label={`Gỡ ${f.name}`} onClick={() => onRemove(f)}>×</button>
              {p && <button type="button" className="text-xs text-slate-500 hover:text-rose-300" aria-label={`Gỡ bản xem nhanh ${p.name}`} title="Gỡ bản PDF xem nhanh" onClick={() => onRemove(p)}>× PDF</button>}
            </>
          )}
        </span>
      ))}
    </>
  );
}
