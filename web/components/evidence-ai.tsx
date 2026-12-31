"use client";
// "Ghi nhanh (AI)": chụp / chọn ảnh hoặc PDF minh chứng → AI gợi ý tên, loại, ngày, thông tin kê khai và người có tên trên giấy
// → thầy/cô xem lại, sửa, chọn người để gắn thẻ → bấm Lưu mới tải file lên và ghi vào kho. Không tự lưu.
import { Camera, Check, FileText, Sparkles, Upload } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { aiEnabled, postAi, prepareFile, type AiFile } from "@/lib/ai-client";
import {
  addEvidenceFile, addTags, CATEGORIES, colleagueName, fetchColleagues, guessCategory, matchPeople, titleFromFile, todayVN,
  type Category, type Colleague, type NewTag, type Target,
} from "@/lib/evidence";
import { viError } from "@/lib/supabase/client";
import { useAuth } from "./auth";
import { Button, Dialog, ErrorText, Field, Input, Select, Textarea } from "./ui";
import { Xh } from "./xh";
import { XhWord, xhWord } from "@/lib/xung-ho";

type AiEvidence = { title: string; category: Category; happened_on: string | null; note: string | null; people: string[] };

export function EvidenceAiButton({ uid, target, onAdded, onError }: {
  uid: string; target: Target; onAdded: () => void; onError: (m: string) => void;
}) {
  const [on, setOn] = useState(false);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    aiEnabled().then(setOn);
  }, []);
  if (!on) return null;
  return (
    <>
      <Button type="button" variant="secondary" onClick={() => setOpen(true)} title={`Chụp hoặc chọn ảnh / PDF, AI điền sẵn để ${xhWord()} xem lại rồi lưu`}>
        <Sparkles size={14} aria-hidden /> Ghi nhanh (AI)
      </Button>
      {open && <QuickDialog uid={uid} target={target} onClose={() => setOpen(false)} onSaved={() => { setOpen(false); onAdded(); }} onError={onError} />}
    </>
  );
}

function QuickDialog({ uid, target, onClose, onSaved, onError }: {
  uid: string; target: Target; onClose: () => void; onSaved: () => void; onError: (m: string) => void;
}) {
  const { profile } = useAuth();
  const camRef = useRef<HTMLInputElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<AiFile | null>(null);
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const [draft, setDraft] = useState<{ title: string; category: Category; day: string; note: string } | null>(null);
  const [colleagues, setColleagues] = useState<Colleague[]>([]);
  const [people, setPeople] = useState<{ key: string; label: string; tag: NewTag; on: boolean }[]>([]);

  useEffect(() => {
    fetchColleagues().then(setColleagues, () => setColleagues([]));
  }, []);

  async function read(f: File | undefined) {
    if (!f) return;
    setErr("");
    setFile(f);
    setDraft(null);
    setPeople([]);
    let ai: AiFile;
    try {
      ai = await prepareFile(f);
    } catch (e) {
      setPreview(null);
      return setErr(`${e instanceof Error ? e.message : String(e)} ${XhWord()} vẫn có thể dùng nút “Chọn file” để lưu thường.`);
    }
    setPreview(ai);
    setBusy("AI đang đọc…");
    try {
      const { evidence: r } = await postAi<{ evidence: AiEvidence }>("/api/ai/evidence", { file: { mime: ai.mime, base64: ai.base64 } });
      setDraft({ title: r.title, category: r.category, day: r.happened_on ?? todayVN(), note: r.note ?? "" });
      const { matched, others } = matchPeople(r.people, colleagues, profile?.full_name ? [profile.full_name] : []);
      setPeople([
        ...matched.map((c) => ({ key: c.user_id, label: colleagueName(c), tag: { user_id: c.user_id, role: "thanh_vien" as const }, on: true })),
        ...others.map((n) => ({ key: `n:${n}`, label: `${n} (ghi tên, không có tài khoản)`, tag: { name: n, role: "thanh_vien" as const }, on: false })),
      ]);
    } catch (e) {
      setErr(`${viError(e)} ${XhWord()} có thể tự điền rồi lưu.`);
      setDraft({ title: titleFromFile(f.name), category: guessCategory(f), day: todayVN(), note: "" });
    } finally {
      setBusy("");
    }
  }

  async function save() {
    if (!file || !draft) return;
    if (!draft.title.trim()) return setErr("Nhập tên minh chứng.");
    setErr("");
    setBusy("Đang lưu…");
    try {
      const id = await addEvidenceFile(uid, file, target, { title: draft.title.trim(), category: draft.category, happened_on: draft.day || null, note: draft.note.trim() || null },
        (pct) => setBusy(`Đang tải lên… ${pct}%`));
      const chosen = people.filter((p) => p.on).map((p) => p.tag);
      if (chosen.length) {
        try {
          await addTags([id], chosen);
        } catch (e) {
          onError(`Đã lưu minh chứng nhưng chưa gắn thẻ được: ${viError(e)}`);
        }
      }
      onSaved();
    } catch (e) {
      setErr(viError(e));
      setBusy("");
    }
  }

  const set = (p: Partial<NonNullable<typeof draft>>) => setDraft((d) => (d ? { ...d, ...p } : d));

  return (
    <Dialog open onClose={busy ? () => {} : onClose} title="Ghi nhanh minh chứng (AI)">
      <div className="space-y-3">
        <input ref={camRef} type="file" accept="image/*" capture="environment" className="sr-only" aria-label="Chụp ảnh minh chứng"
          onChange={(e) => { read(e.target.files?.[0]); e.target.value = ""; }} />
        <input ref={fileRef} type="file" accept="image/*,application/pdf" className="sr-only" aria-label="Chọn ảnh hoặc PDF minh chứng"
          onChange={(e) => { read(e.target.files?.[0]); e.target.value = ""; }} />
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" variant="secondary" onClick={() => camRef.current?.click()} disabled={!!busy}><Camera size={14} aria-hidden /> Chụp ảnh</Button>
          <Button type="button" variant="secondary" onClick={() => fileRef.current?.click()} disabled={!!busy}><Upload size={14} aria-hidden /> Chọn ảnh / PDF</Button>
          {file && (
            <span className="inline-flex items-center gap-2 rounded-xl bg-white/[0.06] px-2 py-1 text-xs text-slate-300">
              {preview?.mime.startsWith("image/")
                // eslint-disable-next-line @next/next/no-img-element
                ? <img src={`data:${preview.mime};base64,${preview.base64}`} alt="Ảnh đã chọn" className="h-10 w-auto rounded" />
                : <FileText size={14} aria-hidden />}
              <span className="max-w-40 truncate">{file.name}</span>
            </span>
          )}
        </div>
        {busy && <p className="text-sm text-cyan-300 motion-safe:animate-pulse" role="status">{busy}</p>}

        {draft && (
          <div className="space-y-3 rounded-xl bg-white/[0.03] p-3 ring-1 ring-white/10">
            <p className="text-xs text-amber-300">AI có thể đọc sai. <Xh cap /> xem lại rồi bấm Lưu; chưa bấm thì chưa có gì được lưu.</p>
            <Field label="Tên"><Input value={draft.title} onChange={(e) => set({ title: e.target.value })} /></Field>
            <div className="grid gap-2 sm:grid-cols-2">
              <Field label="Loại">
                <Select value={draft.category} onChange={(e) => set({ category: e.target.value as Category })}>
                  {CATEGORIES.map((c) => <option key={c.v} value={c.v}>{c.label}</option>)}
                </Select>
              </Field>
              <Field label="Ngày diễn ra"><Input type="date" value={draft.day} onChange={(e) => set({ day: e.target.value })} /></Field>
            </div>
            <Field label="Thông tin để kê khai"><Textarea rows={2} value={draft.note} onChange={(e) => set({ note: e.target.value })} placeholder="Số quyết định, tên hội thảo / tạp chí, NXB, ISBN, trang" /></Field>
            {people.length > 0 && (
              <fieldset className="space-y-1">
                <legend className="text-sm text-slate-300">Gắn thẻ người có tên trên giấy (họ nhận thông báo và xác nhận)</legend>
                {people.map((p, i) => (
                  <label key={p.key} className="flex items-center gap-2 text-sm text-slate-200">
                    <input type="checkbox" checked={p.on} onChange={(e) => setPeople((l) => l.map((x, j) => (j === i ? { ...x, on: e.target.checked } : x)))} />
                    {p.label}
                  </label>
                ))}
              </fieldset>
            )}
          </div>
        )}

        <div className="flex items-center justify-end gap-2">
          <ErrorText>{err}</ErrorText>
          <Button variant="ghost" onClick={onClose} disabled={!!busy}>Huỷ</Button>
          <Button onClick={save} disabled={!draft || !!busy}><Check size={15} aria-hidden /> Lưu minh chứng</Button>
        </div>
        <p className="text-xs text-slate-400">
          Ảnh / file được gửi tới Gemini (Google) để đọc. App không giữ số CCCD, số tài khoản hay số điện thoại AI đọc được. Ảnh lớn được thu nhỏ khi gửi AI; file lưu vào kho là file gốc.
        </p>
      </div>
    </Dialog>
  );
}
