"use client";
// Minh chứng (0027): khung "Minh chứng" trong một việc (Việc của tôi, công việc bộ môn) và trang Kho minh chứng.
// Chụp ảnh / chọn file / gắn link → chọn loại + ngày diễn ra → lưu. Người tải lên sửa / xoá được;
// trưởng / phó bộ môn chỉ xem minh chứng của công việc bộ môn.
import { Camera, Check, Download, ExternalLink, FileSpreadsheet, FileText, ImageIcon, Link2, Pencil, Search, ShieldCheck, Trash2, Upload, Users } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { normalizeUrl } from "@/lib/dept";
import { downloadExcel, downloadZip, exportRows } from "@/lib/evidence-export";
import {
  addEvidenceFile, addEvidenceLink, CATEGORIES, categoryLabel, colleagueName, deleteEvidence, fetchColleagues, fetchEvidence, filterEvidence,
  guessCategory, inPeriod, openEvidence, roleLabel, tagSummary, todayVN, updateEvidence, type Category, type Evidence, type Target,
} from "@/lib/evidence";
import { viError } from "@/lib/supabase/client";
import { isMissingObject } from "@/lib/system-status";
import { mb } from "./assignments-tab";
import { useAuth } from "./auth";
import { EvidenceAiButton } from "./evidence-ai";
import { PendingTags, TagDialog } from "./evidence-tags";
import { Badge, Button, cx, Dialog, ErrorText, Field, Input, Select, Spinner, Textarea } from "./ui";
import { Xh } from "./xh";
import { xhWord } from "@/lib/xung-ho";

export const NEED_SQL = "Kho minh chứng cần chạy file SQL 2026-12-17-kho-minh-chung.sql (Quản trị → Tình trạng hệ thống).";

const vnDay = (d: string | null) => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}` : "");

function errText(e: unknown) {
  return isMissingObject(e as { message?: string; code?: string }) ? NEED_SQL : viError(e);
}

/** Ô chọn loại + ngày + 3 cách thêm (chụp ảnh, chọn file, gắn link). Dùng trong khung của một việc và ở trang kho. */
function AddEvidence({ uid, target, onAdded }: { uid: string; target: Target; onAdded: () => void }) {
  const [category, setCategory] = useState<Category | "">("");
  const [day, setDay] = useState(todayVN());
  const [link, setLink] = useState("");
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const camRef = useRef<HTMLInputElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  async function upload(files: File[]) {
    setErr("");
    for (const f of files) {
      setBusy(`Đang tải ${f.name}…`);
      try {
        await addEvidenceFile(uid, f, target, { category: category || guessCategory(f), happened_on: day || null },
          (pct) => setBusy(`Đang tải ${f.name}… ${pct}%`));
      } catch (e) {
        setErr(errText(e));
      }
    }
    setBusy("");
    onAdded();
  }
  async function addLink() {
    const u = normalizeUrl(link);
    if (!u) return setErr("Link không hợp lệ. Dán link bắt đầu bằng https://");
    setErr("");
    try {
      await addEvidenceLink(u, "", target, { category: category || "khac", happened_on: day || null });
      setLink("");
      onAdded();
    } catch (e) {
      setErr(errText(e));
    }
  }

  return (
    <div className="space-y-2">
      <div className="grid gap-2 sm:grid-cols-2">
        <Select value={category} onChange={(e) => setCategory(e.target.value as Category | "")} aria-label="Loại minh chứng">
          <option value="">Loại: tự đoán (ảnh → Ảnh hoạt động)</option>
          {CATEGORIES.map((c) => <option key={c.v} value={c.v}>{c.label}</option>)}
        </Select>
        <Input type="date" value={day} onChange={(e) => setDay(e.target.value)} aria-label="Ngày diễn ra" title="Ngày diễn ra" />
      </div>
      <div className="flex flex-wrap gap-2">
        <input ref={camRef} type="file" accept="image/*" capture="environment" className="sr-only" aria-label="Chụp ảnh minh chứng"
          onChange={(e) => { upload(Array.from(e.target.files ?? [])); e.target.value = ""; }} />
        <input ref={fileRef} type="file" multiple className="sr-only" aria-label="Chọn file minh chứng"
          onChange={(e) => { upload(Array.from(e.target.files ?? [])); e.target.value = ""; }} />
        <Button type="button" variant="secondary" onClick={() => camRef.current?.click()} disabled={!!busy}><Camera size={14} aria-hidden /> Chụp ảnh</Button>
        <Button type="button" variant="secondary" onClick={() => fileRef.current?.click()} disabled={!!busy}><Upload size={14} aria-hidden /> {busy || "Chọn file"}</Button>
        <EvidenceAiButton uid={uid} target={target} onAdded={onAdded} onError={setErr} />
      </div>
      <div className="flex gap-2">
        <Input value={link} onChange={(e) => setLink(e.target.value)} placeholder="hoặc dán link Drive, bài báo…" className="min-w-0 flex-1 py-1.5" inputMode="url"
          aria-label="Link minh chứng" onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addLink(); } }} />
        <Button type="button" variant="secondary" onClick={addLink} disabled={!link.trim()}><Link2 size={14} aria-hidden /> Gắn link</Button>
      </div>
      <ErrorText>{err}</ErrorText>
    </div>
  );
}

function EvidenceIcon({ e }: { e: Evidence }) {
  if (e.kind === "link") return <ExternalLink size={15} className="shrink-0 text-cyan-300" aria-hidden />;
  if (e.mime?.startsWith("image/") || e.category === "anh") return <ImageIcon size={15} className="shrink-0 text-emerald-300" aria-hidden />;
  return <FileText size={15} className="shrink-0 text-violet-300" aria-hidden />;
}

function EvidenceRow({ e, uid, showTarget, nameOf, onEdit, onTag, onChanged, onError }: {
  e: Evidence; uid: string; showTarget?: boolean; nameOf?: (id: string) => string | undefined;
  onEdit: (e: Evidence) => void; onTag?: (e: Evidence) => void; onChanged: () => void; onError: (m: string) => void;
}) {
  const tags = mineTags(e, uid);
  const mine = e.owner_id === uid;
  const target = e.my_items?.title ?? e.dept_tasks?.title;
  return (
    <li className="flex items-start gap-2 py-2">
      <span className="grid h-7 w-6 place-items-center"><EvidenceIcon e={e} /></span>
      <div className="min-w-0 flex-1">
        <button type="button" onClick={() => openEvidence(e).catch((x) => onError(viError(x)))}
          className="block max-w-full text-left text-sm font-medium break-words text-slate-50 hover:underline">{e.title}</button>
        <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-400">
          <Badge tone="slate">{categoryLabel(e.category)}</Badge>
          {e.happened_on && <span className="tabular-nums">{vnDay(e.happened_on)}</span>}
          {e.size_bytes ? <span>{mb(e.size_bytes)}</span> : null}
          {showTarget && (target ? <span className="min-w-0 break-words">Việc: {target}</span> : <span>Chưa gắn việc</span>)}
          {!mine && <span>Người tải lên: {nameOf?.(e.owner_id) ?? "đồng nghiệp"}</span>}
          {mine && e.owner_role && <span>Vai trò: {roleLabel(e.owner_role)}</span>}
          {tags && <span>{tags}</span>}
        </div>
        {e.note && <p className="mt-0.5 line-clamp-2 text-xs whitespace-pre-wrap text-slate-400">{e.note}</p>}
      </div>
      {mine && (
        <>
          {onTag && e.evidence_tags && (
            <button type="button" onClick={() => onTag(e)} className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-slate-400 hover:bg-white/10 hover:text-white" aria-label={`Gắn thẻ người cùng làm: ${e.title}`} title="Gắn thẻ người cùng làm">
              <Users size={14} aria-hidden />
            </button>
          )}
          <button type="button" onClick={() => onEdit(e)} className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-slate-400 hover:bg-white/10 hover:text-white" aria-label={`Sửa ${e.title}`}>
            <Pencil size={14} aria-hidden />
          </button>
          <button type="button" aria-label={`Xoá ${e.title}`} className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-slate-400 hover:bg-white/10 hover:text-rose-300"
            onClick={() => confirm(`Xoá minh chứng “${e.title}”? File bị xoá hẳn.`) && deleteEvidence(e).then(onChanged, (x) => onError(viError(x)))}>
            <Trash2 size={14} aria-hidden />
          </button>
        </>
      )}
    </li>
  );
}

/** Dòng tóm tắt thẻ của minh chứng tôi tải lên (chưa chạy 0028 thì không có). */
function mineTags(e: Evidence, uid: string) {
  return e.owner_id === uid ? tagSummary(e.evidence_tags) : "";
}

function EditDialog({ e, onClose, onSaved }: { e: Evidence | null; onClose: () => void; onSaved: () => void }) {
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState<Category>("khac");
  const [day, setDay] = useState("");
  const [note, setNote] = useState("");
  const [err, setErr] = useState("");
  const [seen, setSeen] = useState<Evidence | null>(null);
  if (seen !== e) {
    setSeen(e);
    setTitle(e?.title ?? "");
    setCategory(e?.category ?? "khac");
    setDay(e?.happened_on ?? "");
    setNote(e?.note ?? "");
    setErr("");
  }
  async function save() {
    if (!e) return;
    if (!title.trim()) return setErr("Nhập tên minh chứng.");
    try {
      await updateEvidence(e.id, { title: title.trim(), category, happened_on: day || null, note: note.trim() || null });
      onSaved();
    } catch (x) {
      setErr(viError(x));
    }
  }
  return (
    <Dialog open={e != null} onClose={onClose} title="Sửa minh chứng">
      <div className="space-y-3">
        <Field label="Tên"><Input value={title} onChange={(x) => setTitle(x.target.value)} /></Field>
        <div className="grid gap-2 sm:grid-cols-2">
          <Field label="Loại">
            <Select value={category} onChange={(x) => setCategory(x.target.value as Category)}>
              {CATEGORIES.map((c) => <option key={c.v} value={c.v}>{c.label}</option>)}
            </Select>
          </Field>
          <Field label="Ngày diễn ra"><Input type="date" value={day} onChange={(x) => setDay(x.target.value)} /></Field>
        </div>
        <Field label="Ghi chú"><Textarea rows={2} value={note} onChange={(x) => setNote(x.target.value)} placeholder="Ví dụ: số quyết định, tên hội thảo, trang có tên mình" /></Field>
        <div className="flex items-center justify-end gap-2">
          <ErrorText>{err}</ErrorText>
          <Button variant="ghost" onClick={onClose}>Huỷ</Button>
          <Button onClick={save}><Check size={15} aria-hidden /> Lưu</Button>
        </div>
      </div>
    </Dialog>
  );
}

/** Khung "Minh chứng" trong một việc. `shared`: việc bộ môn (ghi rõ ai xem được). */
export function EvidencePanel({ uid, target, shared, nameOf, onCount }: {
  uid: string; target: Target; shared?: boolean; nameOf?: (id: string) => string | undefined; onCount?: (n: number) => void;
}) {
  const [list, setList] = useState<Evidence[] | null>(null);
  const [err, setErr] = useState("");
  const [missing, setMissing] = useState(false);
  const [editing, setEditing] = useState<Evidence | null>(null);
  const [tagging, setTagging] = useState<Evidence[] | null>(null);
  const { itemId, taskId } = target;

  const load = useCallback(async () => {
    try {
      const l = await fetchEvidence({ itemId, taskId });
      setList(l);
      onCount?.(l.length);
    } catch (e) {
      if (isMissingObject(e as { message?: string; code?: string })) setMissing(true);
      else setErr(viError(e));
      setList([]);
    }
  }, [itemId, taskId, onCount]);
  useEffect(() => {
    Promise.resolve().then(load);
  }, [load]);

  return (
    <section className="space-y-2 border-t border-white/10 pt-3">
      <div className="flex items-center gap-2">
        <h3 className="flex flex-1 items-center gap-1.5 text-sm font-medium text-slate-200"><ShieldCheck size={14} aria-hidden /> Minh chứng {list && list.length > 0 && <Badge tone="emerald">{list.length}</Badge>}</h3>
        {mineList(list, uid).length > 1 && mineList(list, uid)[0].evidence_tags && (
          <button type="button" onClick={() => setTagging(mineList(list, uid))} className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-cyan-300 hover:bg-white/5">
            <Users size={13} aria-hidden /> Gắn thẻ cả việc
          </button>
        )}
      </div>
      {missing ? (
        <p className="text-xs text-amber-200">{NEED_SQL}</p>
      ) : (
        <>
          <p className="text-xs text-slate-400">
            {shared
              ? "Người tải lên, trưởng / phó bộ môn và người được gắn thẻ đã xác nhận xem được. Tài liệu cho cả bộ môn thì để ở Tài liệu đính kèm."
              : `Chỉ ${xhWord()} và người được gắn thẻ đã xác nhận xem được. File được giữ trong Kho minh chứng kể cả khi xoá việc.`}
          </p>
          {list === null ? <Spinner lines={1} /> : list.length > 0 && (
            <ul className="divide-y divide-white/10">
              {list.map((e) => <EvidenceRow key={e.id} e={e} uid={uid} nameOf={nameOf} onEdit={setEditing} onTag={(x) => setTagging([x])} onChanged={load} onError={setErr} />)}
            </ul>
          )}
          <AddEvidence uid={uid} target={target} onAdded={load} />
          <ErrorText>{err}</ErrorText>
        </>
      )}
      <EditDialog e={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); load(); }} />
      <TagDialog items={tagging} onClose={() => setTagging(null)} onSaved={load} />
    </section>
  );
}

const mineList = (list: Evidence[] | null, uid: string) => (list ?? []).filter((e) => e.owner_id === uid);

/** Trang Kho minh chứng: mọi minh chứng thầy/cô xem được, lọc theo loại, tìm theo chữ. */
export function EvidenceStore({ uid }: { uid: string }) {
  const [list, setList] = useState<Evidence[] | null>(null);
  const [err, setErr] = useState("");
  const [missing, setMissing] = useState(false);
  const [cat, setCat] = useState("");
  const [q, setQ] = useState("");
  const [onlyMine, setOnlyMine] = useState(false);
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<Evidence | null>(null);
  const [tagging, setTagging] = useState<Evidence[] | null>(null);
  const [names, setNames] = useState<Map<string, string>>(new Map());
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [exporting, setExporting] = useState("");
  const [info, setInfo] = useState("");

  useEffect(() => {
    fetchColleagues().then((l) => setNames(new Map(l.map((c) => [c.user_id, colleagueName(c)]))), () => {});
  }, []);

  const load = useCallback(async () => {
    try {
      setList(await fetchEvidence());
      setErr("");
    } catch (e) {
      if (isMissingObject(e as { message?: string; code?: string })) setMissing(true);
      else setErr(viError(e));
      setList([]);
    }
  }, []);
  useEffect(() => {
    Promise.resolve().then(load);
  }, [load]);

  const hasOthers = (list ?? []).some((e) => e.owner_id !== uid);
  const base = useMemo(() => (list ?? []).filter((e) => (!onlyMine || e.owner_id === uid)
    && inPeriod(e, from, to)), [list, onlyMine, uid, from, to]);
  const byOwner = useMemo(() => {
    const m = new Map<string, number>();
    for (const e of base) if (e.owner_id !== uid) m.set(e.owner_id, (m.get(e.owner_id) ?? 0) + 1);
    return [...m].sort((a, b) => b[1] - a[1]);
  }, [base, uid]);
  const shown = useMemo(() => filterEvidence(base, cat, q), [base, cat, q]);
  const counts = useMemo(() => {
    const m = new Map<string, number>();
    for (const e of filterEvidence(base, "", q)) m.set(e.category, (m.get(e.category) ?? 0) + 1);
    return m;
  }, [base, q]);

  const stamp = () => new Date().toLocaleString("sv-SE", { timeZone: "Asia/Ho_Chi_Minh" }).slice(0, 10);
  async function exportExcel() {
    setInfo("");
    try {
      await downloadExcel(`Bang ke minh chung ${stamp()}.xlsx`, exportRows(shown, uid, (id) => names.get(id)));
    } catch (e) {
      setErr(viError(e));
    }
  }
  async function exportZip() {
    setInfo("");
    const bytes = shown.reduce((a, e) => a + (e.size_bytes ?? 0), 0);
    if (bytes > 300 * 1048576 && !confirm(`Các file đang lọc nặng khoảng ${mb(bytes)}. Tải ZIP có thể lâu và tốn dung lượng điện thoại. Tiếp tục?`)) return;
    setExporting("Đang chuẩn bị…");
    try {
      const failed = await downloadZip(`Minh chung ${stamp()}.zip`, shown, (d, t) => setExporting(`Đang tải ${d}/${t} file…`));
      setInfo(failed ? `Đã tải ZIP; ${failed} file không tải được (thử mở riêng từng file).` : "Đã tải ZIP. Số thứ tự tên file trùng cột STT của bảng kê Excel.");
    } catch (e) {
      setErr(viError(e));
    } finally {
      setExporting("");
    }
  }
  if (missing) return <p className="rounded-xl bg-amber-400/10 p-3 text-sm text-amber-100 ring-1 ring-amber-300/30">{NEED_SQL}</p>;
  if (!list) return <Spinner label="Đang tải kho minh chứng…" />;
  return (
    <div className="space-y-3">
      <p className="text-sm text-slate-300">
        Minh chứng thêm trong từng việc (Việc của tôi, Công việc bộ môn) đều nằm ở đây. Xoá việc không xoá minh chứng.
        {hasOthers && ` Phần của người khác là minh chứng ${xhWord()} đã xác nhận cùng làm, hoặc minh chứng công việc bộ môn (trưởng / phó bộ môn xem được).`}
      </p>
      <PendingTags onChanged={load} />
      <div className="flex flex-wrap items-center gap-2">
        <Button onClick={() => setAdding((v) => !v)}><Upload size={15} aria-hidden /> Thêm minh chứng riêng</Button>
        <label className="relative min-w-[min(100%,16rem)] flex-1">
          <Search size={15} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-slate-400" aria-hidden />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tìm theo tên, ghi chú, tên việc…" className="pl-9" aria-label="Tìm minh chứng" />
        </label>
        {hasOthers && (
          <label className="flex items-center gap-2 text-sm text-slate-300">
            <input type="checkbox" className="h-5 w-5 accent-cyan-400" checked={onlyMine} onChange={(e) => setOnlyMine(e.target.checked)} /> Chỉ của tôi
          </label>
        )}
      </div>
      {adding && (
        <div className="rounded-xl border border-white/10 p-3">
          <p className="mb-2 text-xs text-slate-400">Minh chứng chưa thuộc việc nào (ví dụ bìa kỷ yếu cũ). Chỉ <Xh /> xem được.</p>
          <AddEvidence uid={uid} target={{}} onAdded={load} />
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2 text-sm text-slate-300">
        <span>Ngày diễn ra từ</span>
        <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="w-auto py-1.5" aria-label="Từ ngày" />
        <span>đến</span>
        <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="w-auto py-1.5" aria-label="Đến ngày" />
        {(from || to) && <button type="button" className="text-xs text-cyan-300 hover:underline" onClick={() => { setFrom(""); setTo(""); }}>Bỏ lọc ngày</button>}
      </div>
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Lọc theo loại">
        <Chip on={!cat} onClick={() => setCat("")}>Tất cả <span className="text-slate-400">{filterEvidence(base, "", q).length}</span></Chip>
        {CATEGORIES.filter((c) => counts.get(c.v)).map((c) => (
          <Chip key={c.v} on={cat === c.v} onClick={() => setCat(cat === c.v ? "" : c.v)}>{c.label} <span className="text-slate-400">{counts.get(c.v)}</span></Chip>
        ))}
      </div>
      {shown.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" onClick={exportExcel} disabled={!!exporting}><FileSpreadsheet size={14} aria-hidden /> Xuất bảng kê Excel ({shown.length})</Button>
          <Button variant="secondary" onClick={exportZip} disabled={!!exporting}><Download size={14} aria-hidden /> {exporting || `Tải ZIP các file (${shown.filter((e) => e.kind === "file").length})`}</Button>
          <span className="text-xs text-slate-400">Theo bộ lọc đang chọn. Dùng để nộp kèm bản kê khai.</span>
        </div>
      )}
      {info && <p className="text-sm text-emerald-300" role="status">{info}</p>}
      {byOwner.length > 0 && !onlyMine && (
        <details className="rounded-xl bg-white/[0.03] p-3 text-sm ring-1 ring-white/10">
          <summary className="cursor-pointer text-slate-200">Tổng hợp theo người tải lên ({byOwner.length} người)</summary>
          <ul className="mt-2 grid gap-1 sm:grid-cols-2">
            {byOwner.map(([id, n]) => <li key={id} className="flex justify-between gap-2 text-slate-300"><span className="truncate">{names.get(id) ?? "Đồng nghiệp"}</span><span>{n}</span></li>)}
          </ul>
        </details>
      )}
      <ErrorText>{err}</ErrorText>
      {shown.length === 0 ? (
        <p className="text-sm text-slate-400">{list.length === 0 ? "Chưa có minh chứng nào. Mở một việc và bấm Chụp ảnh / Chọn file, hoặc thêm minh chứng riêng ở trên." : "Không có minh chứng khớp bộ lọc."}</p>
      ) : (
        <ul className="divide-y divide-white/10">
          {shown.map((e) => <EvidenceRow key={e.id} e={e} uid={uid} showTarget nameOf={(id) => names.get(id)} onEdit={setEditing} onTag={(x) => setTagging([x])} onChanged={load} onError={setErr} />)}
        </ul>
      )}
      <EditDialog e={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); load(); }} />
      <TagDialog items={tagging} onClose={() => setTagging(null)} onSaved={load} />
    </div>
  );
}

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" onClick={onClick} aria-pressed={on}
      className={cx("inline-flex min-h-9 items-center gap-1 rounded-full px-3 text-sm ring-1", on ? "bg-cyan-400/15 text-cyan-100 ring-cyan-300/50" : "text-slate-300 ring-white/15 hover:bg-white/5")}>
      {children}
    </button>
  );
}

/** Trang /viec/minh-chung: lấy người đang đăng nhập rồi mở kho. */
export function EvidenceStorePage() {
  const { session } = useAuth();
  const uid = session?.user.id;
  return uid ? <EvidenceStore uid={uid} /> : <Spinner label="Đang tải…" />;
}
