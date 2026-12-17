"use client";
// "Soạn thông báo (AI)": giảng viên gõ 1 câu (vd "dời buổi 15 sang thứ 6") → AI viết thông báo đầy đủ theo đúng lịch lớp
// → giảng viên sửa, bấm Chép rồi tự dán vào nhóm Zalo / Messenger của lớp. App không tự gửi.
import { Check, Copy, Megaphone, Send } from "lucide-react";
import { useEffect, useState } from "react";
import { aiEnabled, postAi, type AiFile } from "@/lib/ai-client";
import { addPost } from "@/lib/posts";
import { sb, viError } from "@/lib/supabase/client";
import { copyText } from "@/lib/zalo";
import { AiCapture } from "./ai-capture";
import { Button, Dialog, ErrorText, Field, Select, Textarea } from "./ui";

export function NoticeAiButton({ classId, label = "Soạn thông báo (AI)", onPosted }: { classId?: string; label?: string; onPosted?: () => void }) {
  const [on, setOn] = useState(false);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    aiEnabled().then(setOn);
  }, []);
  if (!on) return null;
  return (
    <>
      <Button variant="secondary" onClick={() => setOpen(true)} aria-label={label}>
        <Megaphone size={15} aria-hidden />{label}
      </Button>
      {open && <NoticeAiDialog classId={classId} onClose={() => setOpen(false)} onPosted={onPosted} />}
    </>
  );
}

type Opt = { id: string; label: string };

export function NoticeAiDialog({ classId, initialText = "", onClose, onPosted }: { classId?: string; initialText?: string; onClose: () => void; onPosted?: () => void }) {
  const [classes, setClasses] = useState<Opt[] | null>(classId ? [] : null);
  const [cid, setCid] = useState(classId ?? "");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState("");
  const [copied, setCopied] = useState(false);
  const [posted, setPosted] = useState(false);

  useEffect(() => {
    if (classId) return;
    let alive = true;
    (async () => {
      const uid = (await sb().auth.getUser()).data.user?.id ?? "";
      const since = new Date(Date.now() - 30 * 86400e3).toISOString().slice(0, 10);
      const { data } = await sb().from("classes").select("id, section_code, courses(name), semesters!inner(teacher_id)")
        .eq("semesters.teacher_id", uid).or(`end_date.is.null,end_date.gte.${since}`).order("section_code");
      type Row = { id: string; section_code: string; courses: { name: string } | null };
      const list = ((data ?? []) as unknown as Row[]).map((r) => ({ id: r.id, label: `${r.section_code} · ${r.courses?.name ?? ""}` }));
      if (!alive) return;
      setClasses(list);
      if (list.length === 1) setCid(list[0].id);
    })();
    return () => {
      alive = false;
    };
  }, [classId]);

  async function write(input: { text: string; file: AiFile | null }) {
    if (!cid) return setErr("Chọn lớp trước.");
    setBusy(true);
    setErr("");
    setCopied(false);
    setPosted(false);
    try {
      const r = await postAi<{ message: string }>("/api/ai/notice", { class_id: cid, text: input.text, file: input.file && { mime: input.file.mime, base64: input.file.base64 } });
      setMsg(r.message);
    } catch (e) {
      setErr(viError(e));
    } finally {
      setBusy(false);
    }
  }

  async function copy() {
    if (await copyText(msg)) setCopied(true);
    else setErr("Trình duyệt không cho chép tự động: bôi đen nội dung ở ô trên rồi chép tay.");
  }

  const [posting, setPosting] = useState(false);
  async function post() {
    if (posting) return;
    setErr("");
    setPosting(true);
    try {
      await addPost(cid, msg);
      setPosted(true);
      onPosted?.();
    } catch (e) {
      setErr(viError(e));
    } finally {
      setPosting(false);
    }
  }

  return (
    <Dialog open wide onClose={onClose} title="Soạn thông báo cho lớp (AI)">
      <div className="space-y-3">
        {!classId && (
          <Field label="Lớp">
            <Select value={cid} onChange={(e) => setCid(e.target.value)} aria-label="Lớp nhận thông báo">
              <option value="">{classes === null ? "Đang tải…" : classes.length ? "— Chọn lớp —" : "Chưa có lớp nào"}</option>
              {(classes ?? []).map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
            </Select>
          </Field>
        )}
        <AiCapture key={initialText} rows={3} busy={busy} onSubmit={write} submitLabel={msg ? "Viết lại" : "Viết thông báo"} initialText={initialText}
          placeholder={"Gõ ngắn điều cần báo, vd: “dời buổi 15 sang thứ 6 cùng giờ, phòng A.203”, “tuần sau thuyết trình nhóm 1–4, nộp slide trước 1 ngày”.\nAI lấy ngày, giờ, phòng theo đúng lịch của lớp."} />
        {msg && (
          <div className="space-y-2">
            <Textarea rows={8} value={msg} onChange={(e) => { setMsg(e.target.value); setCopied(false); setPosted(false); }} aria-label="Thông báo AI soạn (sửa được)" />
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-xs text-slate-400">Xem lại ngày giờ cho đúng, sửa nếu cần. Chép rồi dán vào nhóm Zalo / Messenger (app không tự gửi), và/hoặc đăng lên Bảng tin trên Cổng sinh viên.</p>
              <Button variant="secondary" className="ml-auto" onClick={post} disabled={posted || posting || !cid}>{posted ? <Check size={15} /> : <Send size={15} />} {posted ? "Đã đăng" : "Đăng lên Bảng tin"}</Button>
              <Button onClick={copy}>{copied ? <Check size={15} /> : <Copy size={15} />} {copied ? "Đã chép" : "Chép thông báo"}</Button>
            </div>
          </div>
        )}
        <ErrorText>{err}</ErrorText>
        <div className="flex justify-end"><Button variant="ghost" onClick={onClose}>Đóng</Button></div>
      </div>
    </Dialog>
  );
}
