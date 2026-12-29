"use client";
// Bài thuyết trình nhóm (0055): danh sách file / link của một nhóm, và khung nộp / sửa bài.
// Dùng ở Cổng sinh viên → Thuyết trình (nhóm mình nộp, xem bài các nhóm khác) và tab Thuyết trình của lớp (giảng viên).
import { ExternalLink, FileText, Link2, Presentation, Trash2, Upload } from "lucide-react";
import dynamic from "next/dynamic";
import { useState } from "react";
import {
  checkDeckFile, DECK_ACCEPT, DECK_EXTS, DECK_MAX_FILES, DECK_MAX_MB, deckFileUrl, fmtDue, isPdf, normalizeDeckUrl, openDeckFile, saveDeck,
  type Deck, type DeckFile,
} from "@/lib/group-decks";
import { Button, ErrorText, GlowDropzone, Input } from "./ui";

const SlideViewer = dynamic(() => import("./slide-viewer").then((m) => m.SlideViewer), { ssr: false });

const mb = (n: number) => `${(n / 1048576).toFixed(n < 10485760 ? 1 : 0).replace(".", ",")} MB`;

/** Các file + link của một nhóm. PDF xem ngay trên trang (trình chiếu), file khác mở / tải về. */
export function DeckFileList({ deck, compact = false }: { deck: Pick<Deck, "files" | "url" | "group_name">; compact?: boolean }) {
  const [show, setShow] = useState<DeckFile | null>(null);
  const [err, setErr] = useState("");
  if (!deck.files.length && !deck.url) return null;
  const btn = "tap inline-flex min-h-9 max-w-full items-center gap-1.5 rounded-lg border border-white/20 px-2.5 py-1 text-sm text-[#0f766e] hover:border-[#0f766e]/60 hover:bg-[#0f766e]/[0.06]";
  return (
    <div className="space-y-1">
      <div className="flex flex-wrap gap-1.5">
        {deck.files.map((f) => (
          <button key={f.path} type="button" className={btn} title={isPdf(f.name) ? "Xem ngay trên trang" : "Mở / tải về"}
            onClick={() => {
              setErr("");
              if (isPdf(f.name)) setShow(f);
              else openDeckFile(f).catch((e) => setErr(e instanceof Error ? e.message : "Không mở được file."));
            }}>
            {isPdf(f.name) ? <Presentation size={15} aria-hidden /> : <FileText size={15} aria-hidden />}
            <span className="truncate">{f.name}</span>
            {!compact && <span className="text-xs text-slate-400">{mb(f.size)}</span>}
          </button>
        ))}
        {deck.url && (
          <a className={btn} href={deck.url} target="_blank" rel="noopener noreferrer nofollow" title={deck.url}>
            <ExternalLink size={15} aria-hidden /> Mở link bài thuyết trình
          </a>
        )}
      </div>
      <ErrorText>{err}</ErrorText>
      {show && (
        <SlideViewer title={`${deck.group_name} · ${show.name.replace(/\.[^.]+$/, "")}`} getUrl={() => deckFileUrl(show)}
          onDownload={() => openDeckFile(show, true)} onClose={() => setShow(null)} />
      )}
    </div>
  );
}

/** Khung nộp / sửa bài của một nhóm. */
export function DeckEditor({ classId, deck, onSaved, byTeacher = false }: { classId: string; deck: Deck; onSaved: () => void; byTeacher?: boolean }) {
  const [keep, setKeep] = useState<DeckFile[]>(deck.files);
  const [add, setAdd] = useState<File[]>([]);
  const [url, setUrl] = useState(deck.url ?? "");
  const [busy, setBusy] = useState(false);
  const [pct, setPct] = useState(0);
  const [err, setErr] = useState("");
  const [ok, setOk] = useState("");
  const removed = deck.files.filter((f) => !keep.some((k) => k.path === f.path));
  const dirty = add.length > 0 || removed.length > 0 || (url.trim() || "") !== (deck.url ?? "");
  const has = deck.files.length > 0 || !!deck.url;

  function take(files: File[]) {
    setErr("");
    setOk("");
    const next = [...add];
    for (const f of files) {
      const bad = checkDeckFile(f, keep.length + next.length);
      if (bad) {
        setErr(bad);
        break;
      }
      next.push(f);
    }
    setAdd(next);
  }

  async function submit() {
    setErr("");
    setOk("");
    const u = normalizeDeckUrl(url);
    if (u === "bad") return setErr("Link chưa đúng. Dán đầy đủ link, bắt đầu bằng https://");
    if (!keep.length && !add.length && !u && !has) return setErr("Chọn file bài thuyết trình hoặc dán link trước khi nộp.");
    if (!keep.length && !add.length && !u && !confirm("Bỏ hết file và link nghĩa là huỷ bài đã nộp. Tiếp tục?")) return;
    setBusy(true);
    setPct(0);
    const e = await saveDeck({ classId, groupId: deck.group_id, keep, removed, add, url: u, onProgress: setPct });
    setBusy(false);
    if (e) return setErr(e);
    setAdd([]);
    setUrl(u);
    setOk(!keep.length && !add.length && !u ? "Đã huỷ bài nộp." : "Đã nộp. Các nhóm trong lớp xem được bài của nhóm.");
    onSaved();
  }

  return (
    <div className="space-y-3">
      {deck.due_at && (
        <p className="text-sm text-slate-300">
          Hạn nộp: <b className="text-slate-50">{fmtDue(deck.due_at)}</b> (3 ngày trước buổi thuyết trình). Nộp sau hạn vẫn được nhận nhưng ghi là nộp trễ.
        </p>
      )}
      {keep.length > 0 && (
        <ul className="space-y-1">
          {keep.map((f) => (
            <li key={f.path} className="flex items-center gap-2 rounded-xl border border-white/10 px-3 py-1.5 text-sm">
              <FileText size={15} className="shrink-0 text-slate-400" aria-hidden />
              <span className="min-w-0 flex-1 truncate text-slate-100">{f.name}</span>
              <span className="text-xs text-slate-400">{mb(f.size)}</span>
              <button type="button" aria-label={`Bỏ file ${f.name}`} className="tap rounded-lg p-1 text-rose-300 hover:bg-rose-400/10" disabled={busy}
                onClick={() => setKeep(keep.filter((k) => k.path !== f.path))}>
                <Trash2 size={15} aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}
      {add.length > 0 && (
        <ul className="space-y-1">
          {add.map((f, i) => (
            <li key={`${f.name}-${i}`} className="flex items-center gap-2 rounded-xl border border-dashed border-[#0f766e]/40 px-3 py-1.5 text-sm">
              <Upload size={15} className="shrink-0 text-[#0f766e]" aria-hidden />
              <span className="min-w-0 flex-1 truncate text-slate-100">{f.name}</span>
              <span className="text-xs text-slate-400">{mb(f.size)} · chưa nộp</span>
              <button type="button" aria-label={`Bỏ file ${f.name}`} className="tap rounded-lg p-1 text-rose-300 hover:bg-rose-400/10" disabled={busy}
                onClick={() => setAdd(add.filter((_, k) => k !== i))}>
                <Trash2 size={15} aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}
      {keep.length + add.length < DECK_MAX_FILES && (
        <GlowDropzone onFiles={take} accept={DECK_ACCEPT} multiple
          title="Thả file bài thuyết trình vào đây hoặc bấm để chọn"
          hint={`${DECK_EXTS.join(", ")} · tối đa ${DECK_MAX_FILES} file, ${DECK_MAX_MB} MB/file. Nên kèm bản PDF để cả lớp xem ngay trên điện thoại.`} />
      )}
      <label className="block space-y-1">
        <span className="flex items-center gap-1.5 text-sm font-medium text-slate-200"><Link2 size={15} aria-hidden /> Hoặc dán link (Canva, Google Slides…)</span>
        <Input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://…" inputMode="url" disabled={busy} />
        <span className="block text-xs text-slate-400">Nhớ để chế độ “ai có link cũng xem được” để các nhóm khác mở được.</span>
      </label>
      <div className="flex flex-wrap items-center gap-2">
        <Button onClick={submit} disabled={busy || !dirty}>
          <Upload size={16} aria-hidden /> {busy ? (add.length ? `Đang tải lên ${pct}%` : "Đang lưu…") : has ? "Lưu thay đổi" : byTeacher ? "Nộp hộ nhóm" : "Nộp bài"}
        </Button>
        {ok && <span className="text-sm text-teal-300">{ok}</span>}
      </div>
      <ErrorText>{err}</ErrorText>
    </div>
  );
}
