"use client";
// Tab "Bảng tin" của lớp: giảng viên đăng thông báo (gõ tay hoặc AI soạn), ghim lên đầu; sinh viên xem ở Cổng sinh viên.
import { CalendarX2, Check, Copy, Pin, PinOff, Send, Trash2 } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { sb, viError } from "@/lib/supabase/client";
import { addPost, fetchPosts, postTime, type Post } from "@/lib/posts";
import type { ClassRow } from "@/lib/types";
import { copyText } from "@/lib/zalo";
import { NoticeAiButton } from "./notice-ai";
import { Badge, Button, Card, ErrorText, Notice, Spinner, Textarea } from "./ui";
import { XhWord } from "@/lib/xung-ho";

/** Mẫu tin hay dùng (01/01/2027): bấm là điền sẵn, sửa phần trong [ ] rồi đăng. Xưng hô theo Cài đặt → Xưng hô. */
const TEMPLATES: { label: string; text: () => string }[] = [
  { label: "Nhắc nộp bài", text: () => `${XhWord()} nhắc các em nộp bài [tên bài] trước [giờ, ngày] trên Cổng sinh viên.` },
  { label: "Đổi phòng", text: () => `Buổi [số] ngày [dd/mm] lớp học ở phòng [phòng mới] thay cho phòng cũ.` },
  { label: "Mang laptop", text: () => `Buổi tới các em mang laptop (hoặc máy tính bảng) để làm bài thực hành trên lớp.` },
  { label: "Chuẩn bị thuyết trình", text: () => `Các nhóm thuyết trình buổi [số] chuẩn bị slide và có mặt sớm 10 phút để kiểm tra máy chiếu.` },
];

export function PostsTab({ cls }: { cls: ClassRow }) {
  const [posts, setPosts] = useState<Post[] | null>(null);
  const [text, setText] = useState("");
  const [pin, setPin] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [copied, setCopied] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setPosts(await fetchPosts(cls.id));
    } catch (e) {
      setErr(viError(e));
      setPosts([]);
    }
  }, [cls.id]);
  useEffect(() => {
    Promise.resolve().then(load);
  }, [load]);

  async function post() {
    if (!text.trim()) return;
    setBusy(true);
    setErr("");
    try {
      await addPost(cls.id, text, pin);
      setText("");
      setPin(false);
      await load();
    } catch (e) {
      setErr(viError(e));
    } finally {
      setBusy(false);
    }
  }
  async function togglePin(p: Post) {
    const { error } = await sb().from("class_posts").update({ pinned: !p.pinned }).eq("id", p.id);
    if (error) return setErr(viError(error));
    load();
  }
  async function remove(p: Post) {
    if (!confirm("Xoá tin này khỏi bảng tin lớp?")) return;
    const { error } = await sb().from("class_posts").delete().eq("id", p.id);
    if (error) return setErr(viError(error));
    load();
  }
  async function copy(p: Post) {
    if (await copyText(p.body)) {
      setCopied(p.id);
      setTimeout(() => setCopied((c) => (c === p.id ? null : c)), 1500);
    }
  }

  const open = cls.portal?.open === true;
  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-[380px_minmax(0,1fr)]">
      <Card className="h-fit space-y-3 p-4">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="font-semibold">Đăng tin mới</h3>
          <div className="ml-auto"><NoticeAiButton classId={cls.id} onPosted={load} /></div>
        </div>
        <div className="flex flex-wrap gap-1.5" aria-label="Mẫu tin nhanh">
          {TEMPLATES.map((t) => (
            <button key={t.label} type="button" onClick={() => setText((x) => (x.trim() ? `${x.trimEnd()}\n${t.text()}` : t.text()))}
              className="tap rounded-full border border-white/15 px-2.5 py-1 text-xs text-slate-200 hover:border-[var(--accent-ring)] hover:bg-[var(--accent-soft)]">
              + {t.label}
            </button>
          ))}
        </div>
        <Textarea rows={6} value={text} onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey) && !busy && text.trim()) { e.preventDefault(); post(); } }}
          placeholder="Vd: Buổi 6 các em mang laptop để làm bài thực hành. (Báo nghỉ ở Lịch nghỉ / bù thì app tự đăng tin.)" aria-label="Nội dung tin" maxLength={4000} />
        <div className="-mt-2 flex justify-between text-[11px] text-slate-400">
          <span className="hidden sm:inline">Ctrl Enter để đăng</span>
          <span className={text.length > 3600 ? "text-amber-300" : ""}>{text.length}/4000</span>
        </div>
        <label className="flex min-h-10 items-center gap-2 text-sm text-slate-200">
          <input type="checkbox" className="h-5 w-5 accent-cyan-400" checked={pin} onChange={(e) => setPin(e.target.checked)} /> Ghim lên đầu
        </label>
        <Button onClick={post} disabled={busy || !text.trim()}><Send size={15} /> {busy ? "Đang đăng…" : "Đăng lên Cổng sinh viên"}</Button>
        {!open && <Notice>Cổng sinh viên của lớp đang tắt: sinh viên chưa xem được bảng tin. Bật ở Cài đặt → Cổng sinh viên.</Notice>}
        <p className="text-xs text-slate-400">App không tự gửi tin nhắn: muốn báo qua nhóm Zalo thì bấm “Chép” ở từng tin rồi dán vào nhóm.</p>
      </Card>
      <div className="space-y-2">
        <ErrorText>{err}</ErrorText>
        {!posts ? <Spinner /> : posts.length === 0 ? (
          <Card className="p-5 text-sm text-slate-400">Chưa có tin nào. Tin đăng ở đây hiện trên Cổng sinh viên của lớp.</Card>
        ) : posts.map((p) => (
          <Card key={p.id} className="p-4">
            <div className="mb-1 flex items-center gap-2 text-xs text-slate-400">
              {p.pinned && <Badge tone="violet"><Pin size={11} aria-hidden /> Đã ghim</Badge>}
              {p.move_id && <Badge tone="amber"><CalendarX2 size={11} aria-hidden /> Tự đăng khi báo nghỉ</Badge>}
              <span>{postTime(p.created_at)}</span>
              <div className="ml-auto flex gap-1">
                <Button variant="ghost" className="min-h-10 px-2" onClick={() => copy(p)} aria-label="Chép tin để gửi Zalo">{copied === p.id ? <Check size={15} /> : <Copy size={15} />}<span className="hidden sm:inline">{copied === p.id ? "Đã chép" : "Chép"}</span></Button>
                <Button variant="ghost" className="min-h-10 px-2" onClick={() => togglePin(p)} aria-label={p.pinned ? "Bỏ ghim" : "Ghim"}>{p.pinned ? <PinOff size={15} /> : <Pin size={15} />}</Button>
                <Button variant="ghost" className="min-h-10 px-2 text-rose-200" onClick={() => remove(p)} aria-label="Xoá tin"><Trash2 size={15} /></Button>
              </div>
            </div>
            <p className="whitespace-pre-wrap text-sm text-slate-100">{p.body}</p>
          </Card>
        ))}
      </div>
    </div>
  );
}
