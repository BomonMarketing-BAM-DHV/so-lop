"use client";
// Lịch nghỉ / bù (0043). Trang /lich/nghi-bu: các buổi đã báo nghỉ, dạy bù, đổi phòng, đổi giờ (bằng AI hoặc tự nhập).
// Xếp / sửa lịch bù, bỏ lịch bù (về "chờ bù"), huỷ báo nghỉ (buổi về đúng như cũ), báo nghỉ thủ công.
import { CalendarX2, Pencil, Plus, RotateCcw, Undo2 } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { shortDate, slotText, todayVN } from "@/lib/schedule";
import type { Cls } from "@/lib/schedule-ai";
import {
  applyMove, fetchMoves, moveStatus, noteBu, noteNghi, STATUS_LABEL, undoMove,
  type MoveKind, type MovePatch, type MoveStatus, type SessionMove,
} from "@/lib/session-moves";
import { viError } from "@/lib/supabase/client";
import { fetchMyClasses, ScheduleAiButton } from "./schedule-ai";
import { Badge, Button, Card, cx, Dialog, ErrorText, Field, Input, Notice, Select, Spinner, type Tone } from "./ui";
import { Kbd } from "./hotkeys";

const TONE: Record<MoveStatus, Tone> = { cho_bu: "amber", da_bu: "emerald", doi_phong: "slate", doi_gio: "cyan" };
const hm = (t: string | null) => (t ? t.slice(0, 5) : "");
const slotOf = (m: SessionMove, pre: "orig" | "new") =>
  slotText({
    start_time: hm(m[`${pre}_start_time`]) || null, end_time: hm(m[`${pre}_end_time`]) || null,
    period_from: m[`${pre}_period_from`], period_to: m[`${pre}_period_to`], room: m[`${pre}_room`],
  });

export function NghiBu() {
  const params = useSearchParams();
  const focus = params.get("id");
  const [moves, setMoves] = useState<SessionMove[] | null | undefined>(undefined);
  const [err, setErr] = useState("");
  const [edit, setEdit] = useState<SessionMove | null>(null);
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState("");
  const [showPast, setShowPast] = useState(false);

  const load = useCallback(() => {
    fetchMoves(null, null).then(setMoves, (e) => setErr(viError(e)));
  }, []);
  useEffect(() => {
    Promise.resolve().then(load);
  }, [load]);

  const today = todayVN();
  const groups = useMemo(() => {
    const xs = moves ?? [];
    const st = (m: SessionMove) => moveStatus(m);
    const last = (m: SessionMove) => m.new_date ?? m.orig_date ?? "";
    return {
      wait: xs.filter((m) => st(m) === "cho_bu"),
      next: xs.filter((m) => st(m) !== "cho_bu" && last(m) >= today).sort((a, b) => last(a).localeCompare(last(b))),
      past: xs.filter((m) => st(m) !== "cho_bu" && last(m) < today).sort((a, b) => last(b).localeCompare(last(a))),
    };
  }, [moves, today]);

  async function run(id: string, f: () => Promise<void>) {
    setBusy(id);
    setErr("");
    try {
      await f();
      load();
    } catch (e) {
      setErr(viError(e as Error));
    } finally {
      setBusy("");
    }
  }
  const undo = (m: SessionMove) => {
    const what = moveStatus(m) === "doi_phong" ? "đổi phòng" : moveStatus(m) === "doi_gio" ? "đổi giờ" : "báo nghỉ";
    if (!confirm(`Huỷ ${what} buổi ${m.session_no} lớp ${m.section_code}? Buổi trở lại đúng như cũ${m.orig_date ? ` (${shortDate(m.orig_date)})` : ""}.`)) return;
    run(m.id, () => undoMove(m.id));
  };
  const dropMakeup = (m: SessionMove) => {
    if (!confirm(`Bỏ lịch bù ${shortDate(m.new_date)} của buổi ${m.session_no} lớp ${m.section_code}? Buổi quay về "chờ bù".`)) return;
    run(m.id, () => applyMove(m.session_id, "nghi", { date: null, start_time: null, end_time: null, period_from: null, period_to: null, note: noteNghi(m.orig_date) }, null));
  };

  if (moves === undefined && !err) return <Spinner />;
  if (moves === null) return <Notice>Cần database bản 43. Chạy file nâng cấp 2026-12-24-lich-nghi-bu.sql (Quản trị → Tình trạng hệ thống) rồi tải lại trang.</Notice>;

  const row = (m: SessionMove) => (
    <MoveRow key={m.id} m={m} focus={m.id === focus} busy={busy === m.id}
      onEdit={() => setEdit(m)} onUndo={() => undo(m)} onDrop={() => dropMakeup(m)} />
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Button onClick={() => setAdding(true)} data-hotkey="n"><Plus size={15} aria-hidden /> Báo nghỉ / đổi lịch<Kbd k="N" /></Button>
        <ScheduleAiButton onDone={load} />
        <Link href="/lich" className="ml-auto text-sm text-cyan-300 hover:underline">← Thời khoá biểu</Link>
      </div>
      <p className="text-xs text-slate-400">Mỗi buổi báo nghỉ tự có một tin trên Bảng tin của lớp đó (Cổng sinh viên): xếp hoặc đổi lịch bù thì tin tự sửa, huỷ báo nghỉ thì tin tự gỡ. Tin không ghi lý do nghỉ.</p>
      <ErrorText>{err}</ErrorText>

      <section className="space-y-2">
        <h2 className="flex items-center gap-2 font-semibold"><CalendarX2 size={18} className="text-amber-300" aria-hidden /> Đang chờ dạy bù ({groups.wait.length})</h2>
        {!groups.wait.length && <p className="text-sm text-slate-400">Không có buổi nào đang chờ bù.</p>}
        <ul className="space-y-2">{groups.wait.map(row)}</ul>
      </section>

      <section className="space-y-2">
        <h2 className="font-semibold">Sắp tới ({groups.next.length})</h2>
        {!groups.next.length && <p className="text-sm text-slate-400">Chưa có lịch bù hay đổi phòng / giờ nào sắp tới.</p>}
        <ul className="space-y-2">{groups.next.map(row)}</ul>
      </section>

      {groups.past.length > 0 && (
        <section className="space-y-2">
          <button type="button" className="text-sm text-slate-300 hover:text-white" onClick={() => setShowPast((v) => !v)}>
            {showPast ? "▾" : "▸"} Đã qua ({groups.past.length})
          </button>
          {showPast && <ul className="space-y-2">{groups.past.map(row)}</ul>}
        </section>
      )}

      {edit && <EditDialog m={edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); load(); }} />}
      {adding && <AddDialog taken={new Set((moves ?? []).map((m) => m.session_id))} onClose={() => setAdding(false)} onSaved={() => { setAdding(false); load(); }} />}
    </div>
  );
}

function MoveRow({ m, focus, busy, onEdit, onUndo, onDrop }: { m: SessionMove; focus: boolean; busy: boolean; onEdit: () => void; onUndo: () => void; onDrop: () => void }) {
  const st = moveStatus(m);
  const nghi = st === "cho_bu" || st === "da_bu";
  return (
    <li>
      <Card dense className={cx("space-y-1.5 p-3", focus && "ring-2 ring-amber-300/60")}>
        <div className="flex flex-wrap items-center gap-1.5">
          <Link href={`/lop/${m.class_id}?tab=buoi`} className="font-mono text-cyan-100 hover:underline">{m.section_code}</Link>
          <span className="text-sm text-slate-300">{m.course_name}</span>
          <span className="text-sm text-slate-400">· Buổi {m.session_no}</span>
          <Badge tone={TONE[st]}>{STATUS_LABEL[st]}</Badge>
          {m.source === "ai" && <span className="text-xs text-slate-500">báo bằng AI</span>}
        </div>
        <div className="grid gap-1 text-sm tabular-nums sm:grid-cols-2">
          <div>
            <span className="text-slate-400">{nghi ? "Nghỉ: " : "Lịch cũ: "}</span>
            <span className={cx(nghi && "line-through decoration-amber-300/70")}>{m.orig_date ? shortDate(m.orig_date) : "chưa có ngày"}</span>
            {slotOf(m, "orig") && <span className="text-slate-400"> · {slotOf(m, "orig")}</span>}
          </div>
          <div>
            <span className="text-slate-400">{nghi ? "Dạy bù: " : "Lịch mới: "}</span>
            {m.new_date ? <b className="text-emerald-100">{shortDate(m.new_date)}</b> : <span className="text-amber-200">chưa có lịch bù</span>}
            {m.new_date && slotOf(m, "new") && <span className="text-slate-300"> · {slotOf(m, "new")}</span>}
          </div>
        </div>
        {m.reason && <p className="text-xs text-slate-400">Lý do: {m.reason}</p>}
        {nghi && m.attendance_n > 0 && (
          <p className="text-xs text-amber-200">Buổi này đã có {m.attendance_n} lượt điểm danh. Nếu lớp vẫn học ngày đó, bấm “Huỷ báo nghỉ”.</p>
        )}
        <div className="flex flex-wrap gap-2 pt-1">
          <Button variant="secondary" disabled={busy} onClick={onEdit}><Pencil size={14} aria-hidden /> {st === "cho_bu" ? "Xếp lịch bù" : "Sửa"}</Button>
          {st === "da_bu" && <Button variant="ghost" disabled={busy} onClick={onDrop}><RotateCcw size={14} aria-hidden /> Bỏ lịch bù</Button>}
          <Button variant="ghost" disabled={busy} onClick={onUndo}><Undo2 size={14} aria-hidden /> {nghi ? "Huỷ báo nghỉ" : "Huỷ thay đổi"}</Button>
        </div>
      </Card>
    </li>
  );
}

type Form = { date: string; start: string; end: string; pf: string; pt: string; room: string; reason: string };
const toPatch = (f: Form, withDate: boolean, orig: string | null): MovePatch => {
  const p: MovePatch = {
    start_time: f.start || null, end_time: f.end || null,
    period_from: f.pf ? Number(f.pf) : null, period_to: f.pt ? Number(f.pt) : f.pf ? Number(f.pf) : null,
    room: f.room.trim() || null,
  };
  if (withDate) {
    p.date = f.date || null;
    p.note = f.date ? noteBu(orig) : noteNghi(orig);
    if (!f.date) Object.assign(p, { start_time: null, end_time: null, period_from: null, period_to: null });
  }
  return p;
};

function TimeFields({ f, set, dateLabel }: { f: Form; set: (p: Partial<Form>) => void; dateLabel?: string }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {dateLabel && (
        <Field label={dateLabel} hint="Để trống nếu chưa có lịch bù.">
          <Input type="date" value={f.date} onChange={(e) => set({ date: e.target.value })} />
        </Field>
      )}
      <Field label="Phòng">
        <Input value={f.room} onChange={(e) => set({ room: e.target.value })} placeholder="VD: Cơ sở Nguyễn Trãi - Phòng 502" />
      </Field>
      <Field label="Giờ bắt đầu – kết thúc">
        <div className="flex gap-2">
          <Input type="time" value={f.start} onChange={(e) => set({ start: e.target.value })} aria-label="Giờ bắt đầu" />
          <Input type="time" value={f.end} onChange={(e) => set({ end: e.target.value })} aria-label="Giờ kết thúc" />
        </div>
      </Field>
      <Field label="Tiết (tuỳ chọn)">
        <div className="flex gap-2">
          <Input type="number" min={1} max={20} value={f.pf} onChange={(e) => set({ pf: e.target.value })} aria-label="Tiết từ" placeholder="từ" />
          <Input type="number" min={1} max={20} value={f.pt} onChange={(e) => set({ pt: e.target.value })} aria-label="Tiết đến" placeholder="đến" />
        </div>
      </Field>
    </div>
  );
}

function EditDialog({ m, onClose, onSaved }: { m: SessionMove; onClose: () => void; onSaved: () => void }) {
  const nghi = m.kind === "nghi";
  const [f, setF] = useState<Form>({
    date: m.new_date ?? "", start: hm(m.new_start_time), end: hm(m.new_end_time),
    pf: m.new_period_from?.toString() ?? "", pt: m.new_period_to?.toString() ?? "", room: m.new_room ?? "", reason: m.reason ?? "",
  });
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState("");
  const set = (p: Partial<Form>) => setF((x) => ({ ...x, ...p }));
  async function save() {
    if (f.date && m.orig_date && f.date === m.orig_date && nghi) return setErr("Ngày dạy bù trùng ngày nghỉ. Muốn học lại đúng ngày cũ thì bấm “Huỷ báo nghỉ”.");
    setSaving(true);
    setErr("");
    try {
      await applyMove(m.session_id, m.kind, toPatch(f, nghi, m.orig_date), f.reason.trim() || null);
      onSaved();
    } catch (e) {
      setErr(viError(e as Error));
      setSaving(false);
    }
  }
  return (
    <Dialog open onClose={onClose} title={`${m.section_code} · Buổi ${m.session_no}${m.orig_date ? ` (${nghi ? "nghỉ " : ""}${shortDate(m.orig_date)})` : ""}`}>
      <div className="space-y-3">
        <TimeFields f={f} set={set} dateLabel={nghi ? "Ngày dạy bù" : undefined} />
        <Field label="Lý do / ghi chú">
          <Input value={f.reason} onChange={(e) => set({ reason: e.target.value })} maxLength={300} />
        </Field>
        <ErrorText>{err}</ErrorText>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>Đóng</Button>
          <Button onClick={save} disabled={saving}>{saving ? "Đang lưu…" : "Lưu"}</Button>
        </div>
      </div>
    </Dialog>
  );
}

type Act = "nghi" | "doi_phong" | "doi_gio";
function AddDialog({ taken, onClose, onSaved }: { taken: Set<string>; onClose: () => void; onSaved: () => void }) {
  const [classes, setClasses] = useState<Cls[] | null>(null);
  const [cid, setCid] = useState("");
  const [sid, setSid] = useState("");
  const [act, setAct] = useState<Act>("nghi");
  const [f, setF] = useState<Form>({ date: "", start: "", end: "", pf: "", pt: "", room: "", reason: "" });
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState("");
  const set = (p: Partial<Form>) => setF((x) => ({ ...x, ...p }));
  useEffect(() => {
    fetchMyClasses().then(
      (xs) => setClasses(xs.filter((c) => c.sessions.some((s) => s.date)).sort((a, b) => a.section_code.localeCompare(b.section_code))),
      (e) => setErr(viError(e)),
    );
  }, []);
  const cls = classes?.find((c) => c.id === cid);
  const sessions = (cls?.sessions ?? []).filter((s) => s.date && !taken.has(s.id)).sort((a, b) => a.no - b.no);
  const sess = sessions.find((s) => s.id === sid);

  async function save() {
    if (!sess) return setErr("Chọn lớp và buổi.");
    if (act !== "nghi" && !f.room.trim() && !f.start && !f.pf) return setErr("Nhập phòng hoặc giờ mới.");
    setSaving(true);
    setErr("");
    try {
      const patch: MovePatch = act === "nghi"
        ? toPatch(f, true, sess.date)
        : { ...toPatch(f, false, null), note: `${act === "doi_phong" ? "Đổi phòng" : "Đổi giờ"} ${sess.date!.slice(8, 10)}/${sess.date!.slice(5, 7)}` };
      if (act !== "nghi") {
        // chỉ ghi trường có nhập, giữ nguyên phần còn lại của buổi
        for (const k of ["room", "start_time", "end_time", "period_from", "period_to"] as const) if (patch[k] == null) delete patch[k];
      }
      await applyMove(sess.id, act as MoveKind, patch, f.reason.trim() || null);
      onSaved();
    } catch (e) {
      setErr(viError(e as Error));
      setSaving(false);
    }
  }

  return (
    <Dialog open onClose={onClose} title="Báo nghỉ / đổi lịch một buổi">
      <div className="space-y-3">
        {!classes && !err && <Spinner lines={2} />}
        {classes && (
          <>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Lớp">
                <Select value={cid} onChange={(e) => { setCid(e.target.value); setSid(""); }}>
                  <option value="">Chọn lớp…</option>
                  {classes.map((c) => <option key={c.id} value={c.id}>{c.section_code} · {c.course_name}</option>)}
                </Select>
              </Field>
              <Field label="Buổi">
                <Select value={sid} onChange={(e) => setSid(e.target.value)} disabled={!cls}>
                  <option value="">Chọn buổi…</option>
                  {sessions.map((s) => <option key={s.id} value={s.id}>Buổi {s.no} · {shortDate(s.date)}</option>)}
                </Select>
              </Field>
            </div>
            <div className="flex flex-wrap gap-3 text-sm">
              {([["nghi", "Nghỉ (có thể kèm ngày bù)"], ["doi_phong", "Đổi phòng"], ["doi_gio", "Đổi giờ"]] as const).map(([v, l]) => (
                <label key={v} className="flex items-center gap-1.5">
                  <input type="radio" name="act" className="h-4 w-4 accent-cyan-400" checked={act === v} onChange={() => setAct(v)} /> {l}
                </label>
              ))}
            </div>
            <TimeFields f={f} set={set} dateLabel={act === "nghi" ? "Ngày dạy bù" : undefined} />
            {act === "nghi" && <p className="text-xs text-slate-400">Giờ / phòng để trống thì buổi bù dùng giờ, phòng của lịch cố định.</p>}
            <Field label="Lý do / ghi chú">
              <Input value={f.reason} onChange={(e) => set({ reason: e.target.value })} maxLength={300} placeholder="VD: Đi công tác, trường báo nghỉ lễ" />
            </Field>
          </>
        )}
        <ErrorText>{err}</ErrorText>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>Đóng</Button>
          <Button onClick={save} disabled={saving || !sess}>{saving ? "Đang lưu…" : "Lưu"}</Button>
        </div>
      </div>
    </Dialog>
  );
}
