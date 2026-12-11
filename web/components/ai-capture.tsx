"use client";
// Ô nhập cho các tính năng AI: dán tin nhắn, dán ảnh chụp màn hình (Ctrl/⌘+V), hoặc chọn ảnh / PDF.
import { ImagePlus, Sparkles, X } from "lucide-react";
import { useState } from "react";
import { prepareFile, type AiFile } from "@/lib/ai-client";
import { Button, ErrorText, Textarea } from "./ui";

export function AiCapture({ placeholder, busy, onSubmit, submitLabel }: {
  placeholder: string; busy: boolean; submitLabel: string;
  onSubmit: (input: { text: string; file: AiFile | null }) => void;
}) {
  const [text, setText] = useState("");
  const [file, setFile] = useState<AiFile | null>(null);
  const [err, setErr] = useState("");

  async function take(f: File | undefined | null) {
    if (!f) return;
    setErr("");
    try {
      setFile(await prepareFile(f));
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    }
  }

  return (
    <div className="space-y-2">
      <Textarea
        rows={5} value={text} onChange={(e) => setText(e.target.value)} placeholder={placeholder} aria-label="Nội dung cho AI đọc"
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
          <ImagePlus size={15} aria-hidden /> Chọn ảnh / PDF
          <input type="file" accept="image/*,application/pdf" className="sr-only" onChange={(e) => take(e.target.files?.[0])} />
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
        <Button className="ml-auto" disabled={busy || (!text.trim() && !file)} onClick={() => onSubmit({ text, file })}>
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
