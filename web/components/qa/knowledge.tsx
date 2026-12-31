"use client";
// Câu hỏi thường gặp (sinh viên xem + máy dựa vào) và tài liệu nguồn (chỉ máy đọc) của một trang hỏi đáp.
import { Download, Eye, EyeOff, FileUp, Pencil, Plus, Search, Trash2 } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { filterFaqs } from "@/lib/qa";
import { sb, viError } from "@/lib/supabase/client";
import { Badge, Button, Card, Dialog, ErrorText, Field, Input, LoadError, Notice, Spinner, Textarea } from "../ui";
import type { QaChannel } from "./hub";
import { XhWord } from "@/lib/xung-ho";

type Faq = { id: string; question: string; answer: string; topic: string | null; published: boolean; source: string; hits: number; updated_at: string };
type Source = { id: string; title: string; content: string; published: boolean; updated_at: string };

export function QaKnowledge({ channel, kind }: { channel: QaChannel; kind: "faq" | "source" }) {
  return kind === "faq" ? <Faqs channel={channel} /> : <Sources channel={channel} />;
}

// ===================== Câu hỏi thường gặp =====================
function Faqs({ channel }: { channel: QaChannel }) {
  const [rows, setRows] = useState<Faq[] | null>(null);
  const [err, setErr] = useState("");
  const [ok, setOk] = useState("");
  const [find, setFind] = useState("");
  const [edit, setEdit] = useState<Partial<Faq> | null>(null);

  const load = useCallback(async () => {
    const { data, error } = await sb().from("qa_faqs")
      .select("id, question, answer, topic, published, source, hits, updated_at")
      .eq("channel_id", channel.id).order("hits", { ascending: false }).order("created_at");
    if (error) return setErr(viError(error));
    setRows((data ?? []) as Faq[]);
  }, [channel.id]);
  useEffect(() => {
    Promise.resolve().then(load);
  }, [load]);

  const shown = useMemo(() => filterFaqs(find, rows ?? []), [find, rows]);

  async function toggle(f: Faq) {
    const { error } = await sb().from("qa_faqs").update({ published: !f.published }).eq("id", f.id);
    if (error) return setErr(viError(error));
    load();
  }
  async function remove(f: Faq) {
    if (!confirm(`Xoá câu hỏi thường gặp “${f.question}”?`)) return;
    const { error } = await sb().from("qa_faqs").delete().eq("id", f.id);
    if (error) return setErr(viError(error));
    load();
  }

  async function importFile(file: File) {
    setErr("");
    setOk("");
    try {
      const XLSX = await import("xlsx");
      const wb = XLSX.read(await file.arrayBuffer());
      const rowsIn = XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets[wb.SheetNames[0]], { defval: "" });
      const pick = (r: Record<string, unknown>, re: RegExp) => {
        const k = Object.keys(r).find((x) => re.test(x.normalize("NFC").toLowerCase()));
        return k ? String(r[k] ?? "").trim() : "";
      };
      const items = rowsIn
        .map((r) => ({ question: pick(r, /câu hỏi|hỏi|question/), answer: pick(r, /trả lời|đáp|answer/), topic: pick(r, /chủ đề|nhóm|topic/) || null }))
        .filter((r) => r.question.length >= 3 && r.answer.length >= 1)
        .map((r) => ({ channel_id: channel.id, question: r.question.slice(0, 500), answer: r.answer.slice(0, 4000), topic: r.topic?.slice(0, 80) ?? null, source: "import" }));
      if (!items.length) return setErr("Không đọc được dòng nào. File cần cột “Câu hỏi” và “Trả lời” (cột “Chủ đề” không bắt buộc).");
      const { error } = await sb().from("qa_faqs").insert(items);
      if (error) return setErr(viError(error));
      setOk(`Đã thêm ${items.length} câu hỏi thường gặp.`);
      load();
    } catch {
      setErr("Không đọc được file. Dùng file Excel (.xlsx) hoặc .csv theo mẫu.");
    }
  }

  async function template() {
    const XLSX = await import("xlsx");
    const ws = XLSX.utils.aoa_to_sheet([
      ["Câu hỏi", "Trả lời", "Chủ đề"],
      ["(Ví dụ) Em xem lịch học ở đâu?", `(${XhWord()} ghi câu trả lời theo quy định của trường)`, "Lịch học"],
    ]);
    ws["!cols"] = [{ wch: 50 }, { wch: 80 }, { wch: 18 }];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Hỏi đáp");
    XLSX.writeFile(wb, "Mau-cau-hoi-thuong-gap.xlsx");
  }

  if (!rows) return err ? <LoadError>{err}</LoadError> : <Spinner />;
  return (
    <div className="space-y-3">
      <Card className="space-y-2 p-3 text-sm text-slate-300">
        <p>Sinh viên thấy các câu đang <b className="text-slate-100">hiện</b>, và máy chỉ trả lời dựa trên các câu này cùng tài liệu nguồn. Câu đang ẩn thì cả hai đều không thấy.</p>
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => setEdit({ question: "", answer: "", topic: "", published: true })}><Plus size={16} aria-hidden /> Thêm câu hỏi</Button>
          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl px-3 py-2 text-sm text-slate-200 ring-1 ring-white/15 hover:bg-white/10">
            <FileUp size={16} aria-hidden /> Nhập từ Excel
            <input type="file" accept=".xlsx,.xls,.csv" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) importFile(f); }} />
          </label>
          <Button variant="ghost" onClick={template}><Download size={16} aria-hidden /> File mẫu</Button>
        </div>
      </Card>
      <ErrorText>{err}</ErrorText>
      <Notice>{ok}</Notice>
      {rows.length > 5 && (
        <label className="relative block">
          <span className="sr-only">Tìm câu hỏi thường gặp</span>
          <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden />
          <Input value={find} onChange={(e) => setFind(e.target.value)} placeholder="Tìm…" className="pl-9" />
        </label>
      )}
      {!rows.length && <p className="px-1 text-sm text-slate-400">Chưa có câu hỏi thường gặp nào. Thêm vài câu sinh viên hay hỏi, hoặc dán quy chế vào tab Tài liệu nguồn.</p>}
      {shown.map((f) => (
        <Card key={f.id} className="space-y-1.5 p-3 text-sm">
          <div className="flex flex-wrap items-center gap-2">
            {!f.published && <Badge tone="slate"><EyeOff size={12} aria-hidden /> Đang ẩn</Badge>}
            {f.topic && <Badge tone="cyan">{f.topic}</Badge>}
            {f.source === "answer" && <Badge tone="emerald">Từ câu trả lời</Badge>}
            {f.hits > 0 && <span className="text-xs text-slate-400">Máy đã dùng {f.hits} lần</span>}
          </div>
          <p className="font-medium text-slate-100">{f.question}</p>
          <p className="whitespace-pre-line text-slate-300">{f.answer}</p>
          <div className="flex flex-wrap gap-1">
            <Button variant="ghost" onClick={() => setEdit(f)}><Pencil size={14} aria-hidden /> Sửa</Button>
            <Button variant="ghost" onClick={() => toggle(f)}>{f.published ? <><EyeOff size={14} aria-hidden /> Ẩn</> : <><Eye size={14} aria-hidden /> Hiện</>}</Button>
            <Button variant="ghost" onClick={() => remove(f)} aria-label={`Xoá câu hỏi ${f.question}`}><Trash2 size={14} aria-hidden /> Xoá</Button>
          </div>
        </Card>
      ))}
      {edit && <FaqDialog channel={channel} f={edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); load(); }} />}
    </div>
  );
}

function FaqDialog({ channel, f, onClose, onSaved }: { channel: QaChannel; f: Partial<Faq>; onClose: () => void; onSaved: () => void }) {
  const [question, setQuestion] = useState(f.question ?? "");
  const [answer, setAnswer] = useState(f.answer ?? "");
  const [topic, setTopic] = useState(f.topic ?? "");
  const [published, setPublished] = useState(f.published ?? true);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const row = { question: question.trim(), answer: answer.trim(), topic: topic.trim() || null, published };
    const { error } = f.id
      ? await sb().from("qa_faqs").update(row).eq("id", f.id)
      : await sb().from("qa_faqs").insert({ ...row, channel_id: channel.id });
    setBusy(false);
    if (error) return setErr(viError(error));
    onSaved();
  }

  return (
    <Dialog open onClose={onClose} title={f.id ? "Sửa câu hỏi thường gặp" : "Thêm câu hỏi thường gặp"}>
      <form onSubmit={save} className="space-y-3">
        <Field label="Câu hỏi"><Input value={question} onChange={(e) => setQuestion(e.target.value)} maxLength={500} required minLength={3} /></Field>
        <Field label="Trả lời" hint="Viết chung cho mọi sinh viên; không ghi tên, MSSV hay điểm của ai.">
          <Textarea value={answer} onChange={(e) => setAnswer(e.target.value)} rows={6} maxLength={4000} required />
        </Field>
        <Field label="Chủ đề (không bắt buộc)"><Input value={topic} onChange={(e) => setTopic(e.target.value)} maxLength={80} placeholder="Học phí, tốt nghiệp, đăng ký môn…" /></Field>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={published} onChange={(e) => setPublished(e.target.checked)} /> Hiện cho sinh viên và cho máy dùng</label>
        <ErrorText>{err}</ErrorText>
        <div className="flex gap-2">
          <Button type="submit" disabled={busy}>Lưu</Button>
          <Button type="button" variant="ghost" onClick={onClose}>Huỷ</Button>
        </div>
      </form>
    </Dialog>
  );
}

// ===================== Tài liệu nguồn =====================
async function fileToText(f: File): Promise<string> {
  if (/\.docx$/i.test(f.name)) {
    const mammoth = await import("mammoth");
    return (await mammoth.extractRawText({ arrayBuffer: await f.arrayBuffer() })).value;
  }
  return await f.text();
}

function Sources({ channel }: { channel: QaChannel }) {
  const [rows, setRows] = useState<Source[] | null>(null);
  const [err, setErr] = useState("");
  const [edit, setEdit] = useState<Partial<Source> | null>(null);

  const load = useCallback(async () => {
    const { data, error } = await sb().from("qa_sources").select("id, title, content, published, updated_at")
      .eq("channel_id", channel.id).order("created_at");
    if (error) return setErr(viError(error));
    setRows((data ?? []) as Source[]);
  }, [channel.id]);
  useEffect(() => {
    Promise.resolve().then(load);
  }, [load]);

  async function remove(s: Source) {
    if (!confirm(`Xoá tài liệu “${s.title}”?`)) return;
    const { error } = await sb().from("qa_sources").delete().eq("id", s.id);
    if (error) return setErr(viError(error));
    load();
  }
  async function toggle(s: Source) {
    const { error } = await sb().from("qa_sources").update({ published: !s.published }).eq("id", s.id);
    if (error) return setErr(viError(error));
    load();
  }

  if (!rows) return err ? <LoadError>{err}</LoadError> : <Spinner />;
  return (
    <div className="space-y-3">
      <Card className="space-y-2 p-3 text-sm text-slate-300">
        <p>Dán nội dung quy chế đào tạo, sổ tay sinh viên, thông báo của khoa… Máy đọc các tài liệu này để trả lời; sinh viên không thấy danh sách tài liệu nhưng có thể nhận câu trả lời trích từ đó.</p>
        <p className="text-amber-200/90">Chỉ đưa tài liệu công khai cho sinh viên. Không dán danh sách lớp, điểm, số điện thoại hay thông tin cá nhân.</p>
        <Button onClick={() => setEdit({ title: "", content: "", published: true })}><Plus size={16} aria-hidden /> Thêm tài liệu</Button>
      </Card>
      <ErrorText>{err}</ErrorText>
      {!rows.length && <p className="px-1 text-sm text-slate-400">Chưa có tài liệu nào.</p>}
      {rows.map((s) => (
        <Card key={s.id} className="space-y-1.5 p-3 text-sm">
          <div className="flex flex-wrap items-center gap-2">
            <p className="font-medium text-slate-100">{s.title}</p>
            {!s.published && <Badge tone="slate"><EyeOff size={12} aria-hidden /> Máy không dùng</Badge>}
            <span className="text-xs text-slate-400">{s.content.length.toLocaleString("vi-VN")} ký tự</span>
          </div>
          <p className="line-clamp-3 whitespace-pre-line text-slate-400">{s.content}</p>
          <div className="flex flex-wrap gap-1">
            <Button variant="ghost" onClick={() => setEdit(s)}><Pencil size={14} aria-hidden /> Sửa</Button>
            <Button variant="ghost" onClick={() => toggle(s)}>{s.published ? <><EyeOff size={14} aria-hidden /> Tạm không dùng</> : <><Eye size={14} aria-hidden /> Dùng lại</>}</Button>
            <Button variant="ghost" onClick={() => remove(s)} aria-label={`Xoá tài liệu ${s.title}`}><Trash2 size={14} aria-hidden /> Xoá</Button>
          </div>
        </Card>
      ))}
      {edit && <SourceDialog channel={channel} s={edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); load(); }} />}
    </div>
  );
}

function SourceDialog({ channel, s, onClose, onSaved }: { channel: QaChannel; s: Partial<Source>; onClose: () => void; onSaved: () => void }) {
  const [title, setTitle] = useState(s.title ?? "");
  const [content, setContent] = useState(s.content ?? "");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  async function readFile(f: File) {
    setErr("");
    try {
      const t = (await fileToText(f)).trim();
      if (!t) return setErr(`File không có chữ (có thể là ảnh scan). ${XhWord()} dán nội dung vào ô bên dưới.`);
      setContent(t.slice(0, 60000));
      if (!title) setTitle(f.name.replace(/\.[^.]+$/, ""));
      if (t.length > 60000) setErr("Tài liệu dài quá 60.000 ký tự, đã cắt bớt phần cuối. Nên tách thành nhiều tài liệu.");
    } catch {
      setErr("Không đọc được file. Dùng file Word (.docx) hoặc .txt, hoặc dán nội dung.");
    }
  }
  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const row = { title: title.trim(), content: content.trim() };
    const { error } = s.id
      ? await sb().from("qa_sources").update(row).eq("id", s.id)
      : await sb().from("qa_sources").insert({ ...row, channel_id: channel.id });
    setBusy(false);
    if (error) return setErr(viError(error));
    onSaved();
  }

  return (
    <Dialog open onClose={onClose} title={s.id ? "Sửa tài liệu nguồn" : "Thêm tài liệu nguồn"} wide>
      <form onSubmit={save} className="space-y-3">
        <Field label="Tên tài liệu"><Input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} required placeholder="Quy chế đào tạo đại học 2025" /></Field>
        <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl px-3 py-2 text-sm text-slate-200 ring-1 ring-white/15 hover:bg-white/10">
          <FileUp size={16} aria-hidden /> Lấy chữ từ file Word / .txt
          <input type="file" accept=".docx,.txt,.md" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) readFile(f); }} />
        </label>
        <Field label="Nội dung" hint={`${content.length.toLocaleString("vi-VN")} / 60.000 ký tự`}>
          <Textarea value={content} onChange={(e) => setContent(e.target.value)} rows={12} maxLength={60000} required />
        </Field>
        <ErrorText>{err}</ErrorText>
        <div className="flex gap-2">
          <Button type="submit" disabled={busy || !title.trim() || !content.trim()}>Lưu</Button>
          <Button type="button" variant="ghost" onClick={onClose}>Huỷ</Button>
        </div>
      </form>
    </Dialog>
  );
}
