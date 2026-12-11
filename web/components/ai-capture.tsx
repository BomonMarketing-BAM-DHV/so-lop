"use client";
// Ô nhập cho các tính năng AI: dán tin nhắn, dán ảnh chụp màn hình (Ctrl/⌘+V), hoặc chọn ảnh / PDF.
// docs: nhận thêm Word (.docx) và Excel / CSV: đọc thành chữ ngay trên trình duyệt rồi gửi kèm.
import { ImagePlus, Sparkles, X } from "lucide-react";
import { useState } from "react";
import { prepareFile, type AiFile } from "@/lib/ai-client";
import { Button, ErrorText, Textarea } from "./ui";

/** Word / Excel / CSV → chữ (đọc trên trình duyệt). */
async function docToText(f: File): Promise<string> {
  if (/\.docx$/i.test(f.name)) {
    const mammoth = await import("mammoth");
    return (await mammoth.extractRawText({ arrayBuffer: await f.arrayBuffer() })).value;
  }
  const XLSX = await import("xlsx");
  const wb = XLSX.read(await f.arrayBuffer());
  return wb.SheetNames.map((n) => `### ${n}\n${XLSX.utils.sheet_to_csv(wb.Sheets[n], { blankrows: false })}`).join("\n\n");
}
const DOC = /\.(docx|xlsx|xls|csv)$/i;

export function AiCapture({ placeholder, busy, onSubmit, submitLabel, docs, rows = 5, initialText = "" }: {
  placeholder: string; busy: boolean; submitLabel: string; docs?: boolean; rows?: number; initialText?: string;
  onSubmit: (input: { text: string; file: AiFile | null }) => void;
}) {
  const [text, setText] = useState(initialText);
  const [file, setFile] = useState<AiFile | null>(null);
  const [doc, setDoc] = useState<{ name: string; text: string } | null>(null);
  const [err, setErr] = useState("");

  async function take(f: File | undefined | null) {
    if (!f) return;
    setErr("");
    try {
      if (docs && DOC.test(f.name)) {
        const t = (await docToText(f)).trim();
        if (!t) throw new Error("File không có chữ để đọc.");
        setFile(null);
        return setDoc({ name: f.name, text: t.slice(0, 55_000) });
      }
      setDoc(null);
      setFile(await prepareFile(f));
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    }
  }

  return (
    <div className="space-y-2">
      <Textarea
        rows={rows} value={text} onChange={(e) => setText(e.target.value)} placeholder={placeholder} aria-label="Nội dung cho AI đọc"
        onPaste={(e) => {
          const f = [...e.clipboardData.files].find((x) => x.type.startsWith("image/"));
          if (f) {
            e.preventDefault();
            take(f);
          }
        }}
      />
      <div className="flex flex-wrap items-center gap-2">
        <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl px-3 py-2 text-sm text-slate-200 ring-1 ring-white/15 hover:bg-white/10">
          <ImagePlus size={15} aria-hidden /> {docs ? "Chọn file (ảnh, PDF, Word, Excel)" : "Chọn ảnh / PDF"}
          <input type="file" accept={docs ? "image/*,application/pdf,.docx,.xlsx,.xls,.csv" : "image/*,application/pdf"} className="sr-only"
            onChange={(e) => { take(e.target.files?.[0]); e.target.value = ""; }} />
        </label>
        {file && (
          <span className="inline-flex items-center gap-2 rounded-xl bg-white/[0.06] px-2 py-1 text-xs text-slate-300">
            {file.mime.startsWith("image/") ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={`data:${file.mime};base64,${file.base64}`} alt="Ảnh đã chọn" className="h-10 w-auto rounded" />
            ) : <span>📄</span>}
            <span className="max-w-40 truncate">{file.name}</span>
            <button type="button" onClick={() => setFile(null)} aria-label="Bỏ ảnh / file" className="rounded p-0.5 hover:bg-white/10"><X size={13} /></button>
          </span>
        )}
        {doc && (
          <span className="inline-flex items-center gap-2 rounded-xl bg-white/[0.06] px-2 py-1 text-xs text-slate-300">
            <span>📄</span><span className="max-w-48 truncate">{doc.name}</span>
            <button type="button" onClick={() => setDoc(null)} aria-label="Bỏ file" className="rounded p-0.5 hover:bg-white/10"><X size={13} /></button>
          </span>
        )}
        <Button className="ml-auto" disabled={busy || (!text.trim() && !file && !doc)}
          onClick={() => onSubmit({ text: doc ? `${text.trim()}\n\n[Nội dung file ${doc.name}]\n${doc.text}`.trim() : text, file })}>
          <Sparkles size={15} className={busy ? "motion-safe:animate-pulse" : undefined} aria-hidden /> {busy ? "AI đang đọc…" : submitLabel}
        </Button>
      </div>
      <ErrorText>{err}</ErrorText>
      <p className="text-xs text-slate-400">
        Nội dung được gửi tới Gemini (Google) để đọc. Đừng gửi ảnh có họ tên / MSSV sinh viên. AI có thể đọc sai: luôn xem lại trước khi lưu.
      </p>
    </div>
  );
}
