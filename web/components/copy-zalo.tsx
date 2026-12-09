"use client";
import { Check, MessageCircle } from "lucide-react";
import { useState } from "react";
import { copyText } from "@/lib/zalo";
import { Button } from "./ui";

/** Nút "Copy cho nhóm Zalo": soạn tin khi bấm, copy, báo "Đã copy" 2 giây. Copy lỗi thì hiện hộp chữ để tự chép. */
export function CopyZaloButton({ text, label = "Copy cho nhóm Zalo", className }: { text: () => string; label?: string; className?: string }) {
  const [done, setDone] = useState(false);
  const [manual, setManual] = useState<string | null>(null);
  async function click() {
    const t = text();
    if (await copyText(t)) {
      setDone(true);
      setTimeout(() => setDone(false), 2000);
    } else setManual(t);
  }
  return (
    <>
      <Button type="button" variant="secondary" onClick={click} className={className} aria-live="polite">
        {done ? <Check size={15} className="text-emerald-300" aria-hidden /> : <MessageCircle size={15} aria-hidden />}
        {done ? "Đã copy — dán vào Zalo" : label}
      </Button>
      {manual != null && (
        <textarea
          readOnly
          value={manual}
          rows={6}
          onFocus={(e) => e.target.select()}
          aria-label="Nội dung để dán vào Zalo"
          className="mt-2 w-full rounded-xl border border-white/15 bg-black/30 p-2 text-xs text-slate-200"
        />
      )}
    </>
  );
}
