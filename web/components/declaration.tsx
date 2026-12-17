"use client";
// Trang /viec/ke-khai (0029): đợt kê khai theo BM01-QTGLV. Mỗi phần một danh sách dòng; dòng phần III, IV chọn từ danh mục định mức
// (số lượng × định mức), phần I, II nhập giờ tay. Gắn minh chứng trong Kho vào từng dòng; xuất Excel bản nháp BM01 và ZIP minh chứng.
import { ChevronLeft, ClipboardList, GraduationCap, Download, FileSpreadsheet, Pencil, Plus, Trash2 } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  addLine, addLines, alreadyListed, catalogOf, classLine, createDeclaration, deleteDeclaration, deleteLine, evidenceText, fetchDeclarations, fetchLines, fetchTaughtClasses, guessSection, lineHours,
  SECTIONS, sectionOf, thisYearPeriod, totals, unattached, updateDeclaration, updateLine, type Declaration, type Line, type LineInput, type Section, type TaughtClass,
} from "@/lib/declaration";
import { downloadDeclarationExcel } from "@/lib/declaration-export";
import { categoryLabel, fetchEvidence, isMine, type Evidence } from "@/lib/evidence";
import { downloadZip } from "@/lib/evidence-export";
import { viError } from "@/lib/supabase/client";
import { isMissingObject } from "@/lib/system-status";
import { useAuth } from "./auth";
import { Badge, Button, Dialog, ErrorText, Field, Input, Select, Spinner, Textarea } from "./ui";

const NEED_SQL = "Kê khai cần chạy file SQL 2026-12-17-dot-ke-khai.sql (Quản trị → Tình trạng hệ thống).";
const vnDay = (d: string | null) => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}` : "");
const fmt = (n: number) => n.toLocaleString("vi-VN", { maximumFractionDigits: 3 });
const num = (v: string) => (v.trim() === "" ? null : Number(v.replace(",", ".")));

export function DeclarationPage() {
  const [list, setList] = useState<Declaration[] | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [err, setErr] = useState("");
  const [missing, setMissing] = useState(false);

  const load = useCallback(async () => {
    try {
      setList(await fetchDeclarations());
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

  async function create() {
    try {
      setOpen(await createDeclaration(thisYearPeriod()));
      load();
    } catch (e) {
      setErr(viError(e));
    }
  }

  if (missing) return <p className="rounded-xl bg-amber-400/10 p-3 text-sm text-amber-100 ring-1 ring-amber-300/30">{NEED_SQL}</p>;
  if (!list) return <Spinner label="Đang tải…" />;
  const cur = list.find((d) => d.id === open);
  if (cur) return <Editor d={cur} onBack={() => { setOpen(null); load(); }} onChanged={load} />;
  return (
    <div className="space-y-3">
      <p className="text-sm text-slate-300">
        Lập bản kê khai cuối năm theo BM01 (giờ giảng, NCKH, hướng dẫn, giờ hành chính), gắn minh chứng từ Kho, rồi xuất Excel và ZIP để nộp.
        App chỉ tính tham khảo; số chốt do Khoa xác nhận.
      </p>
      <div className="flex flex-wrap gap-2">
        <Button onClick={create}><Plus size={15} aria-hidden /> Tạo đợt kê khai năm nay</Button>
      </div>
      <ErrorText>{err}</ErrorText>
      {list.length === 0 ? <p className="text-sm text-slate-400">Chưa có đợt kê khai nào.</p> : (
        <ul className="divide-y divide-white/10">
          {list.map((d) => (
            <li key={d.id}>
              <button type="button" onClick={() => setOpen(d.id)} className="flex w-full items-center gap-3 py-3 text-left hover:bg-white/[0.03]">
                <ClipboardList size={18} className="text-cyan-300" aria-hidden />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{d.title}</span>
                  <span className="text-xs text-slate-400">{vnDay(d.from_date)} – {vnDay(d.to_date)}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Editor({ d, onBack, onChanged }: { d: Declaration; onBack: () => void; onChanged: () => void }) {
  const { profile } = useAuth();
  const [lines, setLines] = useState<Line[] | null>(null);
  const [evidence, setEvidence] = useState<Evidence[]>([]);
  const [err, setErr] = useState("");
  const [info, setInfo] = useState("");
  const [editing, setEditing] = useState<{ line: Line | null; section: Section; seed?: Evidence } | null>(null);
  const [head, setHead] = useState({ title: d.title, from: d.from_date, to: d.to_date });
  const [busy, setBusy] = useState("");
  const [picking, setPicking] = useState(false);
  const [evLoaded, setEvLoaded] = useState(false);
  const uid = profile?.id ?? "";

  const load = useCallback(async () => {
    try {
      setLines(await fetchLines(d.id));
    } catch (e) {
      setErr(viError(e));
      setLines([]);
    }
  }, [d.id]);
  useEffect(() => {
    Promise.resolve().then(load);
  }, [load]);
  useEffect(() => {
    if (!uid) return;
    // Chỉ minh chứng của mình (tự tải lên hoặc đã xác nhận thẻ), không lấy minh chứng việc bộ môn của người khác.
    fetchEvidence().then((l) => setEvidence(l.filter((e) => isMine(e, uid))), () => setEvidence([])).finally(() => setEvLoaded(true));
  }, [uid]);

  const t = useMemo(() => totals(lines ?? []), [lines]);
  const byId = useMemo(() => new Map(evidence.map((e) => [e.id, e])), [evidence]);
  const loose = useMemo(() => unattached(evidence, lines ?? [], { from_date: head.from, to_date: head.to }), [evidence, lines, head.from, head.to]);
  // Minh chứng đã xoá khỏi Kho thì không tính (id cũ còn nằm trong dòng). Chưa tải xong thì tin số đã lưu.
  const live = (l: Line) => (evLoaded ? l.evidence_ids.filter((id) => byId.has(id)).length : l.evidence_ids.length);
  const attached = useMemo(() => [...new Set((lines ?? []).flatMap((l) => l.evidence_ids))].map((id) => byId.get(id)).filter(Boolean) as Evidence[], [lines, byId]);

  async function saveHead() {
    if (!head.title.trim() || !head.from || !head.to || head.to < head.from) return setErr("Nhập tên đợt và khoảng ngày hợp lệ.");
    try {
      await updateDeclaration(d.id, { title: head.title.trim(), from_date: head.from, to_date: head.to });
      setErr("");
      onChanged();
    } catch (e) {
      setErr(viError(e));
    }
  }
  async function remove() {
    if (!confirm(`Xoá đợt “${d.title}” và mọi dòng kê khai trong đó? Minh chứng trong Kho vẫn giữ nguyên.`)) return;
    try {
      await deleteDeclaration(d.id);
      onBack();
    } catch (e) {
      setErr(viError(e));
    }
  }
  async function excel() {
    try {
      await downloadDeclarationExcel({ ...d, title: head.title, from_date: head.from, to_date: head.to }, lines ?? [], attached, profile?.full_name ?? "");
    } catch (e) {
      setErr(viError(e));
    }
  }
  async function zip() {
    setBusy("Đang chuẩn bị…");
    setInfo("");
    try {
      const failed = await downloadZip(`Minh chung ${head.title}.zip`, attached, (a, b) => setBusy(`Đang tải ${a}/${b} file…`));
      setInfo(failed ? `Đã tải ZIP; ${failed} file không tải được.` : "Đã tải ZIP. Số thứ tự file trùng cột “MC” trong Excel.");
    } catch (e) {
      setErr(viError(e));
    } finally {
      setBusy("");
    }
  }

  if (!lines) return <Spinner label="Đang tải bản kê khai…" />;
  return (
    <div className="space-y-4">
      <button type="button" onClick={onBack} className="inline-flex items-center gap-1 text-sm text-cyan-300 hover:underline"><ChevronLeft size={15} aria-hidden /> Các đợt kê khai</button>
      <div className="grid gap-2 sm:grid-cols-[1fr_auto_auto_auto]">
        <Input value={head.title} onChange={(e) => setHead({ ...head, title: e.target.value })} onBlur={saveHead} aria-label="Tên đợt kê khai" />
        <Input type="date" value={head.from} onChange={(e) => setHead({ ...head, from: e.target.value })} onBlur={saveHead} aria-label="Từ ngày" />
        <Input type="date" value={head.to} onChange={(e) => setHead({ ...head, to: e.target.value })} onBlur={saveHead} aria-label="Đến ngày" />
        <Button variant="ghost" onClick={remove} aria-label="Xoá đợt kê khai"><Trash2 size={15} aria-hidden /></Button>
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-5" aria-label="Tổng giờ">
        <Stat label="I. Giảng dạy" value={fmt(t.giang_day)} />
        <Stat label="II. NCKH" value={`${fmt(t.nckh)} → ${fmt(t.nckh_chuan)}`} />
        <Stat label="III. Hướng dẫn" value={fmt(t.huong_dan)} />
        <Stat label="IV. Hành chính" value={`${fmt(t.hanh_chinh)} → ${fmt(t.hanh_chinh_chuan)}`} />
        <Stat label="Tổng giờ chuẩn" value={fmt(t.tong)} strong />
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button variant="secondary" onClick={excel}><FileSpreadsheet size={14} aria-hidden /> Xuất Excel bản nháp BM01</Button>
        <Button variant="secondary" onClick={zip} disabled={!!busy || attached.length === 0}><Download size={14} aria-hidden /> {busy || `Tải ZIP minh chứng (${attached.length})`}</Button>
      </div>
      {info && <p className="text-sm text-emerald-300" role="status">{info}</p>}
      <ErrorText>{err}</ErrorText>

      {SECTIONS.map((s) => {
        const ls = lines.filter((l) => l.section === s.v);
        return (
          <section key={s.v} className="space-y-2 rounded-xl bg-white/[0.03] p-3 ring-1 ring-white/10">
            <div className="flex items-center gap-2">
              <h2 className="flex-1 font-medium">{s.roman}. {s.label} <span className="text-sm font-normal text-slate-400">({s.unit})</span></h2>
              {s.v === "giang_day" && <Button variant="secondary" onClick={() => setPicking(true)}><GraduationCap size={14} aria-hidden /> Lấy lớp đã dạy</Button>}
              <Button variant="secondary" onClick={() => setEditing({ line: null, section: s.v })}><Plus size={14} aria-hidden /> Thêm dòng</Button>
            </div>
            {ls.length === 0 ? <p className="text-xs text-slate-400">{s.hint}</p> : (
              <ul className="divide-y divide-white/10">
                {ls.map((l) => (
                  <li key={l.id} className="flex items-start gap-2 py-2 text-sm">
                    <span className="min-w-0 flex-1">
                      <span className="block">{l.code ? <span className="text-slate-400">{l.code} </span> : null}{l.content}</span>
                      <span className="text-xs text-slate-400">
                        {l.quantity != null && l.rate != null ? `${fmt(l.quantity)} ${l.unit ?? ""} × ${fmt(l.rate)} = ` : ""}<b className="text-slate-200">{fmt(l.hours)}</b> {s.unit}
                        {live(l) > 0 && <> · <Badge tone="emerald">{live(l)} minh chứng</Badge></>}
                        {live(l) === 0 && !l.evidence_note && <> · <span className="text-amber-300">chưa có minh chứng</span></>}
                      </span>
                    </span>
                    <button type="button" onClick={() => setEditing({ line: l, section: l.section })} className="grid h-8 w-8 place-items-center rounded-lg text-slate-400 hover:bg-white/10 hover:text-white" aria-label={`Sửa dòng: ${l.content}`}><Pencil size={14} aria-hidden /></button>
                    <button type="button" onClick={async () => { if (confirm("Xoá dòng này?")) { try { await deleteLine(l.id); load(); } catch (e) { setErr(viError(e)); } } }}
                      className="grid h-8 w-8 place-items-center rounded-lg text-slate-400 hover:bg-rose-500/20 hover:text-rose-200" aria-label={`Xoá dòng: ${l.content}`}><Trash2 size={14} aria-hidden /></button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        );
      })}

      {loose.length > 0 && (
        <section className="space-y-2 rounded-xl bg-amber-400/5 p-3 ring-1 ring-amber-300/20">
          <h2 className="font-medium text-amber-100">Minh chứng trong kỳ chưa đưa vào dòng nào ({loose.length})</h2>
          <ul className="divide-y divide-white/10">
            {loose.slice(0, 30).map((e) => (
              <li key={e.id} className="flex items-center gap-2 py-2 text-sm">
                <span className="min-w-0 flex-1 truncate">{e.title} <span className="text-xs text-slate-400">· {categoryLabel(e.category)}{e.happened_on ? ` · ${vnDay(e.happened_on)}` : ""}</span></span>
                <Button variant="secondary" onClick={() => setEditing({ line: null, section: guessSection(e.category), seed: e })}><Plus size={14} aria-hidden /> Kê khai</Button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {picking && profile && (
        <ClassPicker uid={profile.id} period={{ from: head.from, to: head.to }} lines={lines} onClose={() => setPicking(false)}
          onAdd={async (cs) => {
            await addLines(d.id, cs.map(classLine), lines.filter((l) => l.section === "giang_day").length);
            setPicking(false);
            setInfo(`Đã thêm ${cs.length} lớp vào mục I, hệ số 1. Sửa hệ số từng dòng nếu lớp đông hay dạy ngoài giờ.`);
            load();
          }} />
      )}

      {editing && (
        <LineDialog key={editing.line?.id ?? `new-${editing.section}-${editing.seed?.id ?? ""}`} init={editing} evidence={evidence} period={{ from: head.from, to: head.to }}
          onClose={() => setEditing(null)}
          onSave={async (input) => {
            if (editing.line) await updateLine(editing.line.id, input);
            else await addLine(d.id, input, lines.filter((l) => l.section === input.section).length);
            setEditing(null);
            load();
          }} />
      )}
    </div>
  );
}

function Stat({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className={`rounded-xl p-2 ring-1 ${strong ? "bg-cyan-400/10 ring-cyan-300/30" : "bg-white/[0.03] ring-white/10"}`}>
      <div className="text-xs text-slate-400">{label}</div>
      <div className={strong ? "text-lg font-semibold text-cyan-100" : "font-medium"}>{value}</div>
    </div>
  );
}

function ClassPicker({ uid, period, lines, onClose, onAdd }: {
  uid: string; period: { from: string; to: string }; lines: Line[]; onClose: () => void; onAdd: (cs: TaughtClass[]) => Promise<void>;
}) {
  const [list, setList] = useState<TaughtClass[] | null>(null);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    fetchTaughtClasses(uid, period.from, period.to).then((cs) => {
      setList(cs);
      setSel(new Set(cs.filter((c) => !alreadyListed(c, lines)).map((c) => c.id)));
    }, (e) => { setErr(viError(e)); setList([]); });
  }, [uid, period.from, period.to, lines]);
  async function add() {
    setBusy(true);
    try {
      await onAdd((list ?? []).filter((c) => sel.has(c.id)));
    } catch (e) {
      setErr(viError(e));
      setBusy(false);
    }
  }
  return (
    <Dialog open onClose={onClose} title="Lấy lớp đã dạy trong kỳ">
      <div className="space-y-3">
        <p className="text-sm text-slate-400">Các lớp trong Sổ lớp có ngày học giao với kỳ {vnDay(period.from)}–{vnDay(period.to)}. Bỏ chọn lớp thỉnh giảng hay lớp không tính giờ ở trường này.</p>
        {!list ? <Spinner label="Đang tải lớp…" /> : list.length === 0 ? <p className="text-sm text-slate-400">Không có lớp nào trong kỳ này.</p> : (
          <ul className="max-h-80 divide-y divide-white/10 overflow-y-auto">
            {list.map((c) => {
              const dup = alreadyListed(c, lines);
              return (
                <li key={c.id}>
                  <label className="flex items-start gap-2 py-2 text-sm">
                    <input type="checkbox" className="mt-1" checked={sel.has(c.id)}
                      onChange={(x) => setSel((v) => { const n = new Set(v); if (x.target.checked) n.add(c.id); else n.delete(c.id); return n; })} />
                    <span className="min-w-0 flex-1">
                      <span className="block">{c.course_name} <span className="text-slate-400">· {c.section_code}</span></span>
                      <span className="text-xs text-slate-400">
                        {c.school ?? "Chưa ghi trường"} · {c.students} SV · {c.periods != null ? `${c.periods} tiết` : "chưa rõ số tiết"}
                        {dup && <> · <span className="text-amber-300">đã có trong mục I</span></>}
                      </span>
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
        )}
        <div className="flex items-center justify-end gap-2">
          <ErrorText>{err}</ErrorText>
          <Button variant="ghost" onClick={onClose}>Huỷ</Button>
          <Button onClick={add} disabled={busy || sel.size === 0}>Thêm {sel.size} lớp</Button>
        </div>
      </div>
    </Dialog>
  );
}

function LineDialog({ init, evidence, period, onClose, onSave }: {
  init: { line: Line | null; section: Section; seed?: Evidence }; evidence: Evidence[]; period: { from: string; to: string };
  onClose: () => void; onSave: (l: LineInput) => Promise<void>;
}) {
  const l = init.line;
  const [section, setSection] = useState<Section>(l?.section ?? init.section);
  const [code, setCode] = useState(l?.code ?? "");
  const [content, setContent] = useState(l?.content ?? init.seed?.title ?? "");
  const [unit, setUnit] = useState(l?.unit ?? "");
  const [qty, setQty] = useState(l?.quantity != null ? String(l.quantity) : "");
  const [rate, setRate] = useState(l?.rate != null ? String(l.rate) : "");
  const [hours, setHours] = useState(l ? String(l.hours) : "");
  const [ids, setIds] = useState<string[]>(l?.evidence_ids ?? (init.seed ? [init.seed.id] : []));
  const [note, setNote] = useState(l?.evidence_note ?? "");
  const [q, setQ] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const cat = catalogOf(section);
  const computed = num(qty) != null && num(rate) != null;
  const h = lineHours({ quantity: num(qty), rate: num(rate), hours: num(hours) ?? 0 });
  const pick = useMemo(() => {
    const f = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/gi, "d").toLowerCase();
    const needle = f(q);
    return evidence.filter((e) => ids.includes(e.id) || ((!e.happened_on || (e.happened_on >= period.from && e.happened_on <= period.to)) && (!needle || f(`${e.title} ${e.note ?? ""}`).includes(needle))));
  }, [evidence, ids, q, period]);

  function choose(c: string) {
    const it = cat.find((x) => x.code === c);
    setCode(c);
    if (!it) return;
    if (!content.trim() || cat.some((x) => x.label === content)) setContent(it.label);
    setUnit(it.unit);
    setRate(it.rate != null ? String(it.rate) : "");
  }
  async function save() {
    if (!content.trim()) return setErr("Nhập nội dung.");
    if ([qty, rate, hours].some((v) => v.trim() && !Number.isFinite(num(v)))) return setErr("Số lượng, định mức, số giờ phải là số.");
    setBusy(true);
    try {
      const chosen = evidence.filter((e) => ids.includes(e.id));
      await onSave({
        section, code: code || null, content: content.trim(), unit: unit.trim() || null, quantity: num(qty), rate: num(rate), hours: h,
        evidence_ids: ids, evidence_note: note.trim() || (chosen.length ? evidenceText(chosen) : null),
      });
    } catch (e) {
      setErr(viError(e));
      setBusy(false);
    }
  }
  return (
    <Dialog open onClose={onClose} title={l ? "Sửa dòng kê khai" : "Thêm dòng kê khai"}>
      <div className="space-y-3">
        <Field label="Phần">
          <Select value={section} onChange={(e) => { setSection(e.target.value as Section); setCode(""); }}>
            {SECTIONS.map((s) => <option key={s.v} value={s.v}>{s.roman}. {s.label}</option>)}
          </Select>
        </Field>
        {cat.length > 0 && (
          <Field label="Mục theo định mức">
            <Select value={code} onChange={(e) => choose(e.target.value)}>
              <option value="">(Tự nhập)</option>
              {cat.map((x) => <option key={x.code} value={x.code}>{x.code}. {x.label}{x.rate != null ? ` (${fmt(x.rate)}/${x.unit})` : ""}</option>)}
            </Select>
          </Field>
        )}
        <Field label="Nội dung"><Textarea rows={2} value={content} onChange={(e) => setContent(e.target.value)} placeholder="Vd: Hướng dẫn BCTT HP 2611702901, HK I 2026-2027: 9 SV" /></Field>
        <div className="grid grid-cols-3 gap-2">
          <Field label="Số lượng"><Input inputMode="decimal" value={qty} onChange={(e) => setQty(e.target.value)} /></Field>
          <Field label="Định mức"><Input inputMode="decimal" value={rate} onChange={(e) => setRate(e.target.value)} /></Field>
          <Field label={`Số ${sectionOf(section).unit}`}>
            {computed ? <p className="py-2 font-medium">{fmt(h)}</p> : <Input inputMode="decimal" value={hours} onChange={(e) => setHours(e.target.value)} />}
          </Field>
        </div>
        <Field label={`Minh chứng trong Kho (${ids.length} đã chọn)`}>
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tìm minh chứng trong kỳ…" className="mb-1 py-1.5" aria-label="Tìm minh chứng" />
          <div className="max-h-48 space-y-1 overflow-y-auto rounded-lg bg-white/[0.03] p-2">
            {pick.length === 0 ? <p className="text-xs text-slate-400">Không có minh chứng trong kỳ. Thêm ở Kho minh chứng.</p> : pick.slice(0, 80).map((e) => (
              <label key={e.id} className="flex items-start gap-2 text-sm">
                <input type="checkbox" className="mt-1" checked={ids.includes(e.id)} onChange={(x) => setIds((v) => (x.target.checked ? [...v, e.id] : v.filter((i) => i !== e.id)))} />
                <span>{e.title} <span className="text-xs text-slate-400">{e.happened_on ? vnDay(e.happened_on) : ""}</span></span>
              </label>
            ))}
          </div>
        </Field>
        <Field label="Thông tin minh chứng (cột 7 của BM01)">
          <Textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Để trống thì lấy tên và ghi chú của các minh chứng đã chọn" />
        </Field>
        <div className="flex items-center justify-end gap-2">
          <ErrorText>{err}</ErrorText>
          <Button variant="ghost" onClick={onClose}>Huỷ</Button>
          <Button onClick={save} disabled={busy}>Lưu dòng</Button>
        </div>
      </div>
    </Dialog>
  );
}
