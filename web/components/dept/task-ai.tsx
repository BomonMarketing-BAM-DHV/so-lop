"use client";
// "Tạo việc từ ảnh (AI)": dán / chọn ảnh chụp tin nhắn Zalo, email giao việc → AI ghi thành việc nháp
// (tên, người giao, hạn, các bước) → mở hộp "Thêm việc" đã điền sẵn để kiểm tra rồi mới lưu.
import { Sparkles } from "lucide-react";
import { useEffect, useState } from "react";
import { aiEnabled, postAi, type AiFile } from "@/lib/ai-client";
import { viError } from "@/lib/supabase/client";
import type { Priority } from "@/lib/dept";
import { AiCapture } from "../ai-capture";
import { Button, Dialog, ErrorText } from "../ui";
import type { TaskDraft } from "./tasks";
import { Xh } from "../xh";

type AiTask = { title: string; giver: string | null; due_date: string | null; due_time: string | null; priority: Priority; description: string | null; checklist: string[] };

export function TaskAiButton({ onDraft }: { onDraft: (d: TaskDraft) => void }) {
  const [on, setOn] = useState(false);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  useEffect(() => {
    aiEnabled().then(setOn);
  }, []);
  if (!on) return null;

  async function read(input: { text: string; file: AiFile | null }) {
    setBusy(true);
    setErr("");
    try {
      const { task: t } = await postAi<{ task: AiTask }>("/api/ai/task", { text: input.text, file: input.file && { mime: input.file.mime, base64: input.file.base64 } });
      const desc = [t.giver ? `Người giao: ${t.giver}` : null, t.description].filter(Boolean).join("\n");
      setOpen(false);
      onDraft({
        title: t.title, description: desc || null, priority: t.priority, checklist: t.checklist,
        due: t.due_date ? `${t.due_date}T${t.due_time ?? "17:00"}` : "",
      });
    } catch (e) {
      setErr(viError(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Button variant="secondary" onClick={() => setOpen(true)}><Sparkles size={16} aria-hidden /><span className="hidden lg:inline">Từ ảnh chụp (AI)</span></Button>
      {open && (
        <Dialog open onClose={() => setOpen(false)} title="Tạo việc từ ảnh chụp / tin nhắn">
          <div className="space-y-3">
            <AiCapture busy={busy} onSubmit={read} submitLabel="Đọc và tạo việc"
              placeholder="Dán ảnh chụp tin nhắn Zalo / email giao việc (Ctrl/⌘+V), hoặc dán nội dung tin nhắn." />
            <ErrorText>{err}</ErrorText>
            <p className="text-xs text-slate-400">AI điền sẵn tên việc, người giao, hạn chót (không ghi giờ thì lấy 17:00) và các bước; <Xh /> kiểm tra rồi bấm “Thêm việc”. App nhắc trước hạn 24 giờ.</p>
          </div>
        </Dialog>
      )}
    </>
  );
}
