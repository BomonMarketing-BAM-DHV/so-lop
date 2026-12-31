"use client";
// Điểm danh theo mẫu riêng của lớp (0035 classes.tracker + tracker_marks; gộp vào tab Điểm danh 22/12/2026).
// Mỗi buổi lặp lại các cột giảng viên tự đặt: điểm danh nhiều trạng thái, mức hoạt động theo màu, ghi chú.
// Cột điểm danh (att) ghi kèm bảng attendance (có mặt / vắng) → điểm chuyên cần tính như cũ.
// Bấm ô để đổi lần lượt các lựa chọn (bấm tiếp sau lựa chọn cuối = bỏ trống). Lưu ngay, lỗi thì trả lại.
import { ArrowDown, ArrowUp, CheckCheck, Copy, Download, Plus, QrCode, Settings2, Star, Trash2 } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { fetchTemplates, MAX_TEMPLATES, saveTemplates, upsertTemplate, type AttTemplate } from "@/lib/att-templates";
import { dmy, todayVN } from "@/lib/schedule";
import { sb, viError } from "@/lib/supabase/client";
import { fetchAllRows } from "@/lib/supabase/fetch-all";
import {
  attCols, attendanceToMark, cleanTracker, COLOR_CLS, presentOption, standardAttColor, cycleValue, derivePresent, markKey, MAX_COLS, MAX_OPTIONS, nextId, NOTE_MAX, optionOf, setAttCount, shortLabel,
  TRACKER_COLORS, TRACKER_PRESETS, trackerSheet, type MarkMap, type TrackerCol, type TrackerColor, type TrackerConfig, type TrackerKind,
} from "@/lib/tracker";
import type { ClassRow, Enrollment } from "@/lib/types";
import type { SessionRow } from "./attendance-tab";
import { reqKindOfLabel } from "@/lib/att-requests";
import { markFromRequest, syncRequestsFromMarks } from "@/lib/att-requests-db";
import { SessionSheet, type SessionReq } from "./att-session";
import { QrProjector } from "./qr-projector";
import { Badge, Button, Card, cx, Dialog, ErrorText, Input, Select, Spinner } from "./ui";
import { Xh } from "./xh";
import { xhWord } from "@/lib/xung-ho";

type Row = { session_id: string; enrollment_id: string; col: string; value: string };
type Att = { session_id: string; enrollment_id: string; present: boolean; source: string };

/** Lưu mẫu của lớp (null = về điểm danh Có mặt / Vắng). Trả lỗi bằng chữ, "" = đã lưu. */
export async function saveClassTracker(classId: string, next: TrackerConfig | null): Promise<string> {
  const clean = next ? cleanTracker(next) : null;
  const { error } = await sb().from("classes").update({ tracker: clean }).eq("id", classId);
  return error ? viError(error) : "";
}

export function TrackerTab({ cls, enrollments, cfg, onConfig, onChanged, onPortal }: {
  cls: ClassRow;
  enrollments: Enrollment[];
  cfg: TrackerConfig;
  onConfig: (c: TrackerConfig | null) => void;
  onChanged: () => void;
  onPortal: (patch: Record<string, unknown>) => Promise<boolean>;
}) {
  const [sessions, setSessions] = useState<SessionRow[]>([]);
  const [marks, setMarksState] = useState<MarkMap>(new Map());
  const marksRef = useRef<MarkMap>(new Map());
  const setMarks = (m: MarkMap) => { marksRef.current = m; setMarksState(m); };
  const [qrSrc, setQrSrc] = useState<Set<string>>(new Set()); // session|enrollment điểm danh bằng QR
  const [sel, setSel] = useState<string>("");
  const [err, setErr] = useState("");
  const [loading, setLoading] = useState(true);
  const [edit, setEdit] = useState(false);
  const [qr, setQr] = useState(false);
  const att = useMemo(() => attCols(cfg), [cfg]);
  const [reqs, setReqs] = useState<(SessionReq & { for_date: string })[]>([]); // đơn trễ / sớm / xin phép còn hiệu lực

  const loadReqs = useCallback(async () => {
    const { data, error } = await sb().from("requests").select("id, enrollment_id, type, status, reason, for_date")
      .eq("class_id", cls.id).in("type", ["leave", "late", "early"]).in("status", ["pending", "approved"]).not("for_date", "is", null);
    if (!error) setReqs(data as (SessionReq & { for_date: string })[]);
  }, [cls.id]);
  useEffect(() => { Promise.resolve().then(loadReqs); }, [loadReqs]);

  const load = useCallback(async () => {
    const { data: ss, error: e2 } = await sb().from("sessions").select("id, no, date, counted, room").eq("class_id", cls.id).order("no");
    if (e2) return setErr(viError(e2));
    const list = ss as SessionRow[];
    setSessions(list);
    const m: MarkMap = new Map();
    const q = new Set<string>();
    if (list.length) {
      const ids = list.map((s) => s.id);
      const [r1, r2] = await Promise.all([
        fetchAllRows<Row>(() => sb().from("tracker_marks").select("session_id, enrollment_id, col, value").in("session_id", ids).order("session_id").order("enrollment_id").order("col")),
        fetchAllRows<Att>(() => sb().from("attendance").select("session_id, enrollment_id, present, source").in("session_id", ids).order("session_id").order("enrollment_id")),
      ]);
      if (r1.error || r2.error) return setErr(viError((r1.error ?? r2.error)!));
      for (const r of r1.data as Row[]) m.set(markKey(r.session_id, r.enrollment_id, r.col), r.value);
      // Điểm danh có sẵn (QR, lớp trưởng, cách cũ) mà sổ chưa ghi cột điểm danh nào → hiện ở cột điểm danh đầu.
      for (const a of r2.data as Att[]) {
        if (a.source === "qr") q.add(`${a.session_id}|${a.enrollment_id}`);
        if (att.some((c) => m.has(markKey(a.session_id, a.enrollment_id, c.id)))) continue;
        const v = attendanceToMark(cfg, a.present);
        if (v) m.set(markKey(a.session_id, a.enrollment_id, v.col), v.v);
      }
    }
    setMarks(m);
    setQrSrc(q);
    setSel((cur) => {
      if (cur && (cur === "all" || list.some((s) => s.id === cur))) return cur;
      const today = todayVN();
      const exact = list.find((s) => s.date === today);
      const past = [...list].reverse().find((s) => s.date && s.date <= today);
      return (exact ?? past ?? list[0])?.id ?? "all";
    });
  }, [cls.id, cfg, att]);
  useEffect(() => { Promise.resolve().then(load).finally(() => setLoading(false)); }, [load]);

  async function save(cells: { s: string; e: string; c: string; v: string | null }[]) {
    if (!cells.length) return;
    setErr("");
    const prev = marksRef.current;
    const next = new Map(prev);
    for (const x of cells) {
      if (x.v) next.set(markKey(x.s, x.e, x.c), x.v);
      else next.delete(markKey(x.s, x.e, x.c));
    }
    // Ô điểm danh đang hiện từ bảng attendance (chưa có trong sổ) cũng ghi vào sổ, để lần sau không mất.
    const pairs = new Map<string, { s: string; e: string }>();
    for (const x of cells) if (att.some((c) => c.id === x.c)) pairs.set(`${x.s}|${x.e}`, { s: x.s, e: x.e });
    const all = [...cells];
    for (const { s, e } of pairs.values())
      for (const c of att) {
        const v = next.get(markKey(s, e, c.id));
        if (v && !cells.some((x) => x.s === s && x.e === e && x.c === c.id)) all.push({ s, e, c: c.id, v });
      }
    setMarks(next); // ghi lạc quan, lỗi thì trả lại
    const put = all.filter((x) => x.v);
    const del = all.filter((x) => !x.v);
    const now = new Date().toISOString();
    let { error } = put.length
      ? await sb().from("tracker_marks").upsert(put.map((x) => ({ session_id: x.s, enrollment_id: x.e, col: x.c, value: x.v, updated_at: now })))
      : { error: null };
    for (const x of del) {
      if (error) break;
      ({ error } = await sb().from("tracker_marks").delete().eq("session_id", x.s).eq("enrollment_id", x.e).eq("col", x.c));
    }
    // Đồng bộ bảng attendance cho các bạn vừa đổi cột điểm danh
    if (!error && pairs.size) {
      const up: { session_id: string; enrollment_id: string; present: boolean; source: string; marked_at: string }[] = [];
      const clear: { s: string; e: string }[] = [];
      for (const { s, e } of pairs.values()) {
        const p = derivePresent(cfg, s, e, next);
        if (p === null) clear.push({ s, e });
        else up.push({ session_id: s, enrollment_id: e, present: p, source: "teacher", marked_at: now });
      }
      if (up.length) ({ error } = await sb().from("attendance").upsert(up));
      for (const x of clear) {
        if (error) break;
        ({ error } = await sb().from("attendance").delete().eq("session_id", x.s).eq("enrollment_id", x.e));
      }
      if (!error) {
        setQrSrc((cur) => { const n = new Set(cur); for (const k of pairs.keys()) n.delete(k); return n; });
        // Ô "Vắng có phép" / "Vào trễ" / "Về sớm" → ghi kèm đơn đã duyệt, để điểm chuyên cần tính đúng loại.
        const dateOf = new Map(sessions.map((x) => [x.id, x.date]));
        const r = await syncRequestsFromMarks(cls.id, cfg, [...pairs.values()].map((p) => ({ ...p, date: dateOf.get(p.s) ?? null })), next);
        if (r.error) setErr(`Đã lưu điểm danh nhưng chưa ghi được đơn tương ứng: ${r.error}`);
        if (r.changed) loadReqs();
        onChanged();
      }
    }
    if (error) {
      // trả lại đúng những ô vừa bấm
      const m = new Map(marksRef.current);
      for (const x of all) {
        const k = markKey(x.s, x.e, x.c);
        const v = prev.get(k);
        if (v) m.set(k, v);
        else m.delete(k);
      }
      setMarks(m);
      setErr(viError(error));
    }
  }

  const session = sessions.find((s) => s.id === sel);

  async function approve(r: SessionReq & { for_date?: string }) {
    setErr("");
    const { error } = await sb().rpc("decide_request", { p_id: r.id, p_status: "approved" });
    if (error) return setErr(viError(error));
    const full = reqs.find((x) => x.id === r.id);
    if (full) {
      const e = await markFromRequest(cls.id, full, true);
      if (e) setErr(`Đã duyệt đơn nhưng chưa cập nhật được điểm danh: ${e}`);
    }
    await Promise.all([load(), loadReqs()]);
    onChanged();
  }

  async function saveSession(patch: Partial<SessionRow>) {
    if (!session) return;
    const before = sessions;
    setSessions((l) => l.map((s) => (s.id === session.id ? { ...s, ...patch } : s)));
    const { error } = await sb().from("sessions").update(patch).eq("id", session.id);
    if (error) {
      setSessions(before);
      setErr(viError(error));
    } else onChanged();
  }

  async function saveConfig(next: TrackerConfig | null) {
    const e = await saveClassTracker(cls.id, next);
    if (!e) onConfig(next ? cleanTracker(next) : null);
    return e;
  }

  // Số buổi vắng: buổi có tính, đã có người có mặt, mà bạn không có mặt (giống công thức điểm).
  const absences = useMemo(() => {
    if (!att.length) return new Map<string, number>();
    const held = sessions.filter((s) => s.counted && enrollments.some((e) => derivePresent(cfg, s.id, e.id, marks) === true));
    return new Map(enrollments.map((e) => [e.id, held.filter((s) => derivePresent(cfg, s.id, e.id, marks) !== true).length]));
  }, [att, sessions, enrollments, cfg, marks]);

  async function exportXlsx() {
    const XLSX = await import("xlsx");
    const { header, rows } = trackerSheet(cfg, sessions,
      enrollments.map((e) => ({ id: e.id, code: e.students.student_code, name: e.students.full_name })), marks);
    if (att.length) {
      header.push("Số buổi vắng");
      enrollments.forEach((e, i) => rows[i].push(absences.get(e.id) ?? 0));
    }
    const ws = XLSX.utils.aoa_to_sheet([header, ...rows]);
    ws["!cols"] = header.map((h, i) => ({ wch: i === 2 ? 26 : i < 2 ? 12 : Math.min(22, Math.max(10, h.length)) }));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Diem danh");
    XLSX.writeFile(wb, `Diem-danh-${cls.section_code}.xlsx`);
  }

  if (loading) return <Spinner />;
  if (err && !sessions.length) return <ErrorText>{err}</ErrorText>;

  const shownSessions = sel === "all" ? sessions : sessions.filter((s) => s.id === sel);
  const hasReqOpt = att.some((c) => c.options?.some((o) => reqKindOfLabel(o.label)));
  const firstPresent = (c: TrackerCol) => presentOption(c) ?? c.options![0];

  return (
    <div className="space-y-3">
      <Card className="flex flex-wrap items-center gap-2 p-3">
        <span className="text-sm text-slate-300">Buổi:</span>
        <div className="flex flex-wrap gap-1">
          {[...sessions.map((s) => ({ id: s.id, label: `B${s.no}${s.date ? ` · ${dmy(s.date).slice(0, 5)}` : ""}` })), { id: "all", label: "Cả học kỳ" }].map((b) => (
            <button key={b.id} onClick={() => setSel(b.id)} aria-current={sel === b.id ? "true" : undefined}
              className={cx("rounded-lg px-2.5 py-1 text-xs font-medium ring-1 ring-inset",
                sel === b.id ? "bg-violet-500/25 text-violet-50 ring-violet-300/40" : "text-slate-300 ring-white/15 hover:bg-white/[0.06]")}>
              {b.label}
            </button>
          ))}
        </div>
        <div className="ml-auto flex flex-wrap gap-2">
          <Button variant="secondary" onClick={exportXlsx}><Download size={16} /> Xuất Excel</Button>
          <Button variant="secondary" onClick={() => setEdit(true)}><Settings2 size={16} /> Mẫu điểm danh</Button>
        </div>
      </Card>

      {session && (
        <Card className="flex flex-wrap items-end gap-3 p-3">
          <div>
            <div className="text-xs text-slate-400">Đang điểm danh</div>
            <div className="text-lg font-semibold">Buổi {session.no}</div>
          </div>
          <label className="text-xs text-slate-300">
            Ngày học
            <Input key={session.id + (session.date ?? "")} type="date" defaultValue={session.date ?? ""} className="w-40"
              onChange={(e) => { const v = e.target.value; if (/^\d{4}-\d{2}-\d{2}$/.test(v) && v >= "2000" && v !== session.date) saveSession({ date: v }); }}
              onBlur={(e) => { if (!e.target.value && session.date) saveSession({ date: null }); }} />
          </label>
          {att.length > 0 && (
            <>
              <label className="flex items-center gap-2 pb-2 text-sm text-slate-200">
                <input type="checkbox" checked={session.counted} onChange={(e) => saveSession({ counted: e.target.checked })} className="h-4 w-4 accent-cyan-400" />
                Tính điểm danh buổi này
              </label>
              <Button className="ml-auto" onClick={() => setQr(true)}><QrCode size={16} /> Chiếu mã QR</Button>
            </>
          )}
        </Card>
      )}

      {!session && <Legend cfg={cfg} />}
      <ErrorText>{err}</ErrorText>

      {sessions.length === 0 ? (
        <Card className="p-6 text-sm text-slate-300">Lớp chưa có buổi học nào. Vào tab <b>Cài đặt</b> để đặt số buổi.</Card>
      ) : session ? (
        <SessionSheet cfg={cfg} session={session} enrollments={enrollments} marks={marks} qrSrc={qrSrc} absences={absences}
          reqs={reqs.filter((r) => r.for_date === session.date)} onSave={save} onApprove={approve} />
      ) : (
        <Card dense className="overflow-hidden">
          <div className="max-h-[70dvh] overflow-auto">
            <table className="w-max text-sm">
              <thead className="sticky top-0 z-10 bg-galaxy-panel text-xs text-slate-300">
                <tr>
                  <th rowSpan={2} className="sticky left-0 z-20 w-10 min-w-10 bg-galaxy-panel px-2 py-2 text-left">#</th>
                  <th rowSpan={2} className="sticky left-10 z-20 w-56 min-w-56 bg-galaxy-panel px-2 py-2 text-left">Sinh viên</th>
                  {shownSessions.map((s) => (
                    <th key={s.id} colSpan={cfg.cols.length} className="border-l border-white/10 px-2 py-1 text-center">
                      Buổi {s.no}{s.date ? <span className="ml-1 font-normal text-slate-400">{dmy(s.date)}</span> : null}
                      {!s.counted && att.length > 0 && <span className="ml-1 font-normal text-slate-500">(không tính)</span>}
                    </th>
                  ))}
                  {att.length > 0 && <th rowSpan={2} className="border-l border-white/10 px-2 py-2 text-right">Đã vắng</th>}
                </tr>
                <tr>
                  {shownSessions.map((s) => cfg.cols.map((c, ci) => (
                    <th key={s.id + c.id} className={cx("px-1 py-1 text-center font-medium", ci === 0 && "border-l border-white/10")}>
                      <div className="truncate" title={c.label}>{c.label}</div>
                      {c.kind === "state" && (
                        <button className="mt-0.5 inline-flex items-center gap-0.5 text-[10px] font-normal text-cyan-300 hover:underline"
                          onClick={() => save(enrollments.filter((e) => !marks.has(markKey(s.id, e.id, c.id))).map((e) => ({ s: s.id, e: e.id, c: c.id, v: firstPresent(c).v })))}
                          title={`Các bạn chưa đánh dấu: ${firstPresent(c).label}`}>
                          <CheckCheck size={11} /> còn lại {firstPresent(c).label.toLowerCase()}
                        </button>
                      )}
                    </th>
                  )))}
                </tr>
              </thead>
              <tbody>
                {enrollments.map((e, i) => {
                  const abs = absences.get(e.id) ?? 0;
                  return (
                    <tr key={e.id} className="border-t border-white/[0.06]">
                      <td className="sticky left-0 w-10 min-w-10 bg-galaxy-panel px-2 py-1 tabular-nums text-slate-400">{i + 1}</td>
                      <td className="sticky left-10 w-56 min-w-56 bg-galaxy-panel px-2 py-1">
                        <div className="max-w-[200px] truncate font-medium">{e.students.full_name}</div>
                        <div className="font-mono text-[11px] text-slate-400">{e.students.student_code}</div>
                      </td>
                      {shownSessions.map((s) => cfg.cols.map((c, ci) => (
                        <td key={s.id + c.id} className={cx("px-1 py-1 text-center", ci === 0 && "border-l border-white/10")}>
                          <Cell col={c} value={marks.get(markKey(s.id, e.id, c.id))} who={e.students.full_name} sessionNo={s.no}
                            qr={c.id === att[0]?.id && qrSrc.has(`${s.id}|${e.id}`)}
                            onSet={(v) => save([{ s: s.id, e: e.id, c: c.id, v }])} />
                        </td>
                      )))}
                      {att.length > 0 && <td className={cx("border-l border-white/10 px-2 py-1 text-right tabular-nums", abs ? "text-amber-200" : "text-slate-400")}>{abs}</td>}
                    </tr>
                  );
                })}
                {enrollments.length === 0 && (
                  <tr><td colSpan={3 + shownSessions.length * cfg.cols.length} className="p-6 text-center text-slate-400">Lớp chưa có sinh viên.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </Card>
      )}
      <p className="text-xs text-slate-400">
        {session ? "Bấm nút để chọn; bấm lại nút đang chọn thì bỏ trống. Ghi chú tự lưu khi rời ô." : "Bấm ô để đổi lần lượt; bấm tiếp ở lựa chọn cuối thì ô trống lại. Ghi chú tự lưu khi rời ô."}
        {hasReqOpt && " Chọn vắng có phép / vào trễ / về sớm thì app ghi kèm đơn đã duyệt (thấy ở tab Đơn từ) để điểm chuyên cần tính đúng."}
        {att.length > 1 && ` Cột điểm danh tự vào điểm chuyên cần: ${cfg.rule === "any" ? "có mặt ít nhất 1 lần là có mặt cả buổi" : "vắng 1 lần là tính vắng cả buổi"}.`}
        {att.length === 1 && " Cột điểm danh tự vào điểm chuyên cần như trước."}
        {att.length === 0 && " Mẫu này chưa có cột điểm danh nên chưa vào điểm chuyên cần. Bật ở Mẫu điểm danh."}
      </p>

      {edit && <ConfigDialog open initial={cfg} onClose={() => setEdit(false)} onSave={saveConfig} />}
      {qr && session && (
        <QrProjector cls={cls} session={session} total={enrollments.length} onPortal={onPortal}
          onClose={() => { setQr(false); load(); onChanged(); }} />
      )}
    </div>
  );
}

function Cell({ col, value, who, sessionNo, qr, onSet }: { col: TrackerCol; value: string | undefined; who: string; sessionNo: number; qr?: boolean; onSet: (v: string | null) => void }) {
  if (col.kind === "note")
    return (
      <Input key={value ?? ""} defaultValue={value ?? ""} maxLength={NOTE_MAX} aria-label={`${col.label} buổi ${sessionNo}: ${who}`}
        className="h-8 w-36 px-2 py-1 text-xs"
        onBlur={(ev) => { const v = ev.target.value.trim(); if (v !== (value ?? "")) onSet(v || null); }} />
    );
  const o = optionOf(col, value);
  return (
    <button onClick={() => onSet(cycleValue(col, value))} aria-label={`${col.label} buổi ${sessionNo}: ${who}: ${o?.label ?? "trống"}${qr ? " (QR)" : ""}`}
      title={o ? `${o.label}${qr ? " · tự quét QR" : ""}` : "Trống"}
      className={cx("h-8 min-w-[3.5rem] rounded-lg px-1.5 text-[11px] font-medium ring-1 ring-inset",
        o ? cx(COLOR_CLS[o.color], "ring-transparent") : "text-slate-400 ring-white/25 hover:bg-white/[0.06] hover:ring-[#0f766e]/55")}>
      {o ? (col.kind === "level" ? "●" : shortLabel(o.label)) : "–"}
      {qr && o && <span className="ml-0.5 text-[9px] opacity-80">QR</span>}
      {o && col.kind === "level" && <span className="sr-only">{o.label}</span>}
    </button>
  );
}


function Legend({ cfg }: { cfg: TrackerConfig }) {
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-300">
      {cfg.cols.filter((c) => c.kind !== "note").map((c) => (
        <span key={c.id} className="flex flex-wrap items-center gap-1">
          <b className="font-medium">{c.label}:</b>
          {c.options!.map((o) => (
            <span key={o.v} className="inline-flex items-center gap-1">
              <span className={cx("inline-block rounded px-1 text-[10px] font-medium", COLOR_CLS[o.color])}>{c.kind === "level" ? "●" : shortLabel(o.label)}</span>{o.label}
            </span>
          ))}
        </span>
      ))}
    </div>
  );
}

/** Chọn mẫu cho lớp: mẫu của tôi (mặc định trước), mẫu có sẵn, chép từ lớp khác. */
export function TemplatePicker({ cls, onPick, onCustom }: { cls: ClassRow; onPick: (c: TrackerConfig) => void; onCustom: () => void }) {
  const [mine, setMine] = useState<AttTemplate[]>([]);
  const [others, setOthers] = useState<{ id: string; name: string; cfg: TrackerConfig }[]>([]);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    fetchTemplates().then((l) => setMine([...l].sort((a, b) => Number(!!b.def) - Number(!!a.def)))).catch(() => setMine([]));
    sb().from("classes").select("id, section_code, tracker, courses(name)").not("tracker", "is", null).neq("id", cls.id).limit(50)
      .then(({ data }) => setOthers(((data ?? []) as unknown as { id: string; section_code: string; tracker: unknown; courses: { name: string } | null }[])
        .map((r) => ({ id: r.id, name: `${r.courses?.name ?? ""} · ${r.section_code}`, cfg: cleanTracker(r.tracker)! })).filter((r) => r.cfg)));
  }, [cls.id]);
  const def = mine.find((t) => t.def);

  async function applyAll(t: AttTemplate) {
    // Các lớp của tôi cùng học kỳ chưa có mẫu (RLS chỉ cho sửa lớp của mình)
    setBusy(true);
    const { data, error } = await sb().from("classes").update({ tracker: t.config }).eq("semester_id", cls.semester_id).is("tracker", null).select("id");
    setBusy(false);
    if (error) return setNote(viError(error));
    setNote(`Đã dùng mẫu "${t.name}" cho ${data?.length ?? 0} lớp cùng học kỳ.`);
    onPick(t.config);
  }

  return (
    <div className="space-y-3">
      {mine.length > 0 && (
        <div className="space-y-1.5">
          <div className="text-sm font-medium text-slate-200">Mẫu của tôi</div>
          <div className="grid gap-2 sm:grid-cols-2">
            {mine.map((t) => (
              <button key={t.name} onClick={() => onPick(t.config)} className="rounded-xl p-3 text-left ring-1 ring-inset ring-cyan-300/30 hover:bg-white/[0.06]">
                <div className="flex items-center gap-1.5 font-medium">{t.def && <Star size={14} className="text-amber-300" aria-label="Mẫu mặc định" />}{t.name}</div>
                <div className="text-xs text-slate-400">{t.config.cols.map((c) => c.label).join(" · ")}</div>
              </button>
            ))}
          </div>
          {def && (
            <Button variant="secondary" disabled={busy} onClick={() => applyAll(def)}>
              <Star size={14} /> Dùng mẫu &quot;{def.name}&quot; cho mọi lớp học kỳ này chưa có mẫu
            </Button>
          )}
        </div>
      )}
      <div className="space-y-1.5">
        <div className="text-sm font-medium text-slate-200">Mẫu có sẵn</div>
        <div className="grid gap-2 sm:grid-cols-2">
          {TRACKER_PRESETS.map((p) => (
            <button key={p.key} onClick={() => onPick(p.config)} className="rounded-xl p-3 text-left ring-1 ring-inset ring-white/15 hover:bg-white/[0.06]">
              <div className="font-medium">{p.name}</div>
              <div className="text-xs text-slate-400">{p.hint}</div>
            </button>
          ))}
        </div>
      </div>
      {others.length > 0 && (
        <div className="space-y-1">
          <div className="text-sm text-slate-300">Hoặc chép từ lớp khác của <Xh />:</div>
          <div className="flex flex-wrap gap-1.5">
            {others.map((o) => (
              <Button key={o.id} variant="secondary" onClick={() => onPick(o.cfg)}><Copy size={14} /> {o.name}</Button>
            ))}
          </div>
        </div>
      )}
      <Button variant="ghost" onClick={onCustom}><Settings2 size={16} /> Tự thiết lập từ đầu</Button>
      {note && <p className="text-sm text-cyan-200">{note}</p>}
    </div>
  );
}

const KIND_LABEL: Record<TrackerKind, string> = { state: "Trạng thái (chữ)", level: "Mức theo màu", note: "Ghi chú" };

export function ConfigDialog({ open, initial, onClose, onSave }: { open: boolean; initial: TrackerConfig; onClose: () => void; onSave: (c: TrackerConfig | null) => Promise<string> }) {
  // Chỉ dựng khi mở (xem nơi gọi), nên lấy bản sao cấu hình hiện tại ngay lúc khởi tạo.
  const [cols, setCols] = useState<TrackerCol[]>(() => structuredClone(initial.cols));
  const [rule, setRule] = useState<"all" | "any">(initial.rule === "any" ? "any" : "all");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [tplName, setTplName] = useState("");
  const [tplDef, setTplDef] = useState(true);
  const [tplMsg, setTplMsg] = useState("");
  const ids = useMemo(() => new Set(cols.map((c) => c.id)), [cols]);
  const nAtt = cols.filter((c) => c.kind === "state" && c.att).length;

  const patch = (i: number, p: Partial<TrackerCol>) => setCols((l) => l.map((c, j) => (j === i ? { ...c, ...p } : c)));
  const move = (i: number, d: number) => setCols((l) => { const n = [...l]; const j = i + d; if (j < 0 || j >= n.length) return l; [n[i], n[j]] = [n[j], n[i]]; return n; });

  async function submit(next: TrackerConfig | null) {
    setBusy(true);
    const e = await onSave(next);
    setBusy(false);
    if (e) setErr(e);
    else onClose();
  }

  async function saveTpl() {
    const name = tplName.trim();
    const config = cleanTracker({ cols, rule });
    if (!name || !config) return setTplMsg("Đặt tên mẫu trước khi lưu.");
    setBusy(true);
    try {
      const list = await fetchTemplates();
      const e = await saveTemplates(upsertTemplate(list, { name, config, def: tplDef || undefined }));
      setTplMsg(e || `Đã lưu mẫu "${name}". Mẫu này hiện ở mọi lớp của ${xhWord()}${list.length >= MAX_TEMPLATES ? ` (giữ ${MAX_TEMPLATES} mẫu mới nhất)` : ""}.`);
    } catch (e) {
      setTplMsg(viError(e as Error));
    }
    setBusy(false);
  }

  return (
    <Dialog open={open} onClose={onClose} title="Mẫu điểm danh của lớp" wide>
      <div className="space-y-3">
        <p className="text-xs text-slate-400">Các cột dưới đây lặp lại ở mỗi buổi. Đánh dấu &quot;Cột điểm danh&quot; để cột đó tự vào điểm chuyên cần. Xoá cột không xoá dữ liệu đã ghi: thêm lại cột cùng mã thì hiện lại.</p>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl p-3 text-sm ring-1 ring-inset ring-cyan-300/25" role="radiogroup" aria-label="Số lần điểm danh mỗi buổi">
          <span className="font-medium">Số lần điểm danh mỗi buổi:</span>
          {([1, 2] as const).map((n) => (
            <label key={n} className="flex items-center gap-1.5 text-slate-200">
              <input type="radio" name="att-count" checked={nAtt === n} onChange={() => setCols((l) => setAttCount(l, n))} className="h-4 w-4 accent-cyan-400" />
              {n === 1 ? "1 lần" : "2 lần (vd đầu giờ và cuối giờ)"}
            </label>
          ))}
        </div>
        {cols.map((c, i) => (
          <div key={c.id} className="space-y-2 rounded-xl p-3 ring-1 ring-inset ring-white/10">
            <div className="flex flex-wrap items-center gap-2">
              <Input value={c.label} maxLength={40} onChange={(e) => patch(i, { label: e.target.value })} aria-label="Tên cột" className="w-48" />
              <Select value={c.kind} aria-label="Loại cột" className="w-44"
                onChange={(e) => { const k = e.target.value as TrackerKind; patch(i, { kind: k, att: k === "state" ? c.att : undefined, options: k === "note" ? undefined : c.options?.length ? c.options : [{ v: "o1", label: "Lựa chọn 1", color: "emerald" }] }); }}>
                {(Object.keys(KIND_LABEL) as TrackerKind[]).map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}
              </Select>
              {c.kind === "state" && (
                <label className="flex items-center gap-1.5 text-sm text-slate-200">
                  <input type="checkbox" checked={!!c.att} className="h-4 w-4 accent-cyan-400"
                    onChange={(e) => patch(i, { att: e.target.checked || undefined, options: c.options?.map((o, k) => ({ ...o, present: e.target.checked ? (o.present ?? k === 0) : undefined })) })} />
                  Cột điểm danh
                </label>
              )}
              <span className="font-mono text-[11px] text-slate-500">mã {c.id}</span>
              <div className="ml-auto flex gap-1">
                <Button variant="ghost" onClick={() => move(i, -1)} aria-label="Lên"><ArrowUp size={14} /></Button>
                <Button variant="ghost" onClick={() => move(i, 1)} aria-label="Xuống"><ArrowDown size={14} /></Button>
                <Button variant="ghost" onClick={() => setCols((l) => l.filter((_, j) => j !== i))} aria-label={`Xoá cột ${c.label}`}><Trash2 size={14} /></Button>
              </div>
            </div>
            {c.kind !== "note" && (
              <div className="space-y-1.5 pl-2">
                {(c.options ?? []).map((o, k) => {
                  // Trạng thái điểm danh quen thuộc (Có mặt, trễ / sớm, có phép, không phép) luôn theo màu chuẩn.
                  const std = c.att ? standardAttColor(o.label) : null;
                  return (
                  <div key={o.v} className="flex flex-wrap items-center gap-2">
                    <span className={cx("inline-block w-10 rounded text-center text-[11px] font-medium", COLOR_CLS[std ?? o.color])}>{c.kind === "level" ? "●" : shortLabel(o.label)}</span>
                    <Input value={o.label} maxLength={30} aria-label="Tên lựa chọn" className="w-44"
                      onChange={(e) => patch(i, { options: c.options!.map((x, j) => (j === k ? { ...x, label: e.target.value } : x)) })} />
                    <Select value={std ?? o.color} aria-label="Màu" className="w-36" disabled={!!std} title={std ? "Màu chuẩn của trạng thái điểm danh này" : undefined}
                      onChange={(e) => patch(i, { options: c.options!.map((x, j) => (j === k ? { ...x, color: e.target.value as TrackerColor } : x)) })}>
                      {TRACKER_COLORS.map((t) => <option key={t.v} value={t.v}>{t.label}</option>)}
                    </Select>
                    {c.att && (
                      <label className="flex items-center gap-1 text-xs text-slate-300">
                        <input type="checkbox" checked={!!o.present} className="h-4 w-4 accent-emerald-400"
                          onChange={(e) => patch(i, { options: c.options!.map((x, j) => (j === k ? { ...x, present: e.target.checked } : x)) })} />
                        tính có mặt
                      </label>
                    )}
                    <Button variant="ghost" disabled={c.options!.length <= 1} onClick={() => patch(i, { options: c.options!.filter((_, j) => j !== k) })} aria-label={`Xoá lựa chọn ${o.label}`}><Trash2 size={14} /></Button>
                  </div>
                  );
                })}
                {(c.options?.length ?? 0) < MAX_OPTIONS && (
                  <Button variant="ghost" onClick={() => { const used = new Set((c.options ?? []).map((x) => x.v)); patch(i, { options: [...(c.options ?? []), { v: nextId(used, "o"), label: `Lựa chọn ${(c.options?.length ?? 0) + 1}`, color: "slate", ...(c.att ? { present: false } : {}) }] }); }}>
                    <Plus size={14} /> Thêm lựa chọn
                  </Button>
                )}
              </div>
            )}
          </div>
        ))}
        {nAtt > 1 && (
          <label className="flex flex-wrap items-center gap-2 text-sm text-slate-200">
            Có {nAtt} cột điểm danh, tính có mặt cả buổi khi
            <Select value={rule} onChange={(e) => setRule(e.target.value as "all" | "any")} aria-label="Cách tính có mặt" className="w-64">
              <option value="all">không lần nào vắng</option>
              <option value="any">có mặt ít nhất 1 lần</option>
            </Select>
          </label>
        )}
        <div className="flex flex-wrap gap-2">
          {cols.length < MAX_COLS && (
            <Button variant="secondary" onClick={() => setCols((l) => [...l, { id: nextId(ids), label: `Cột ${l.length + 1}`, kind: "state", options: [{ v: "o1", label: "Có", color: "emerald" }, { v: "o2", label: "Không", color: "rose" }] }])}>
              <Plus size={16} /> Thêm cột
            </Button>
          )}
          {TRACKER_PRESETS.map((p) => (
            <Button key={p.key} variant="ghost" onClick={() => { setCols(structuredClone(p.config.cols)); setRule(p.config.rule ?? "all"); }}>Dùng mẫu: {p.name}</Button>
          ))}
        </div>

        <div className="space-y-2 rounded-xl p-3 ring-1 ring-inset ring-cyan-300/20">
          <div className="text-sm font-medium">Lưu thành mẫu của tôi</div>
          <div className="flex flex-wrap items-center gap-2">
            <Input value={tplName} onChange={(e) => setTplName(e.target.value)} maxLength={60} placeholder="Tên mẫu, vd Kỹ năng 5 buổi" aria-label="Tên mẫu" className="w-64" />
            <label className="flex items-center gap-1.5 text-sm text-slate-200">
              <input type="checkbox" checked={tplDef} onChange={(e) => setTplDef(e.target.checked)} className="h-4 w-4 accent-amber-400" /> Mẫu mặc định cho lớp mới
            </label>
            <Button variant="secondary" disabled={busy} onClick={saveTpl}><Star size={14} /> Lưu mẫu</Button>
          </div>
          {tplMsg && <p className="text-xs text-cyan-200">{tplMsg}</p>}
        </div>

        <ErrorText>{err}</ErrorText>
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="danger" disabled={busy} onClick={() => submit(null)} title="Lớp về điểm danh Có mặt / Vắng; dữ liệu đã ghi vẫn giữ">Bỏ mẫu, về Có mặt / Vắng</Button>
          <Button disabled={busy || !cols.length} onClick={() => submit({ cols, rule })}>Lưu cho lớp này</Button>
        </div>
        <Badge tone="slate">{cols.length}/{MAX_COLS} cột</Badge>
      </div>
    </Dialog>
  );
}
