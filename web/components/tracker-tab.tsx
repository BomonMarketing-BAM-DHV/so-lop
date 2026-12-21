"use client";
// Tab Sổ theo dõi (0035): cột tuỳ chỉnh lặp lại ở mỗi buổi (điểm danh nhiều trạng thái, mức hoạt động theo màu, ghi chú).
// Bấm ô để đổi lần lượt các lựa chọn (bấm tiếp sau lựa chọn cuối = bỏ trống). Lưu ngay, lỗi thì trả lại.
// Không đụng tab Điểm danh và công thức điểm.
import { ArrowDown, ArrowUp, CheckCheck, Copy, Download, Plus, Settings2, Trash2 } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { dmy } from "@/lib/schedule";
import { sb, viError } from "@/lib/supabase/client";
import { fetchAllRows } from "@/lib/supabase/fetch-all";
import { isMissingObject } from "@/lib/system-status";
import {
  cleanTracker, COLOR_CLS, cycleValue, markKey, MAX_COLS, MAX_OPTIONS, nextId, NOTE_MAX, optionOf,
  TRACKER_COLORS, TRACKER_PRESETS, trackerSheet, type MarkMap, type TrackerCol, type TrackerColor, type TrackerConfig, type TrackerKind,
} from "@/lib/tracker";
import type { ClassRow, Enrollment } from "@/lib/types";
import { Badge, Button, Card, cx, Dialog, ErrorText, Input, Select, Spinner } from "./ui";

type Sess = { id: string; no: number; date: string | null };
type Row = { session_id: string; enrollment_id: string; col: string; value: string };

export function TrackerTab({ cls, enrollments }: { cls: ClassRow; enrollments: Enrollment[] }) {
  const [cfg, setCfg] = useState<TrackerConfig | null | undefined>(undefined);
  const [missing, setMissing] = useState(false);
  const [sessions, setSessions] = useState<Sess[]>([]);
  const [marks, setMarks] = useState<MarkMap>(new Map());
  const [sel, setSel] = useState<string>("all");
  const [err, setErr] = useState("");
  const [edit, setEdit] = useState(false);

  const load = useCallback(async () => {
    const { data: c, error } = await sb().from("classes").select("tracker").eq("id", cls.id).maybeSingle();
    if (error) {
      if (isMissingObject(error)) return setMissing(true);
      return setErr(viError(error));
    }
    const conf = cleanTracker((c as { tracker: unknown } | null)?.tracker);
    const { data: ss, error: e2 } = await sb().from("sessions").select("id, no, date").eq("class_id", cls.id).order("no");
    if (e2) return setErr(viError(e2));
    const list = ss as Sess[];
    setSessions(list);
    const m: MarkMap = new Map();
    if (list.length) {
      const { data: at, error: e3 } = await fetchAllRows<Row>(() =>
        sb().from("tracker_marks").select("session_id, enrollment_id, col, value").in("session_id", list.map((s) => s.id))
          .order("session_id").order("enrollment_id").order("col"),
      );
      if (e3) return setErr(viError(e3));
      for (const r of at as Row[]) m.set(markKey(r.session_id, r.enrollment_id, r.col), r.value);
    }
    setMarks(m);
    // Đặt cấu hình sau cùng: trước đó lưới đang dựng sẽ báo nhầm "Lớp chưa có buổi học nào".
    setCfg(conf);
  }, [cls.id]);
  useEffect(() => { Promise.resolve().then(load); }, [load]);

  async function save(cells: { s: string; e: string; c: string; v: string | null }[]) {
    if (!cells.length) return;
    setErr("");
    const before = new Map(cells.map((x) => [markKey(x.s, x.e, x.c), marks.get(markKey(x.s, x.e, x.c))]));
    setMarks((cur) => {
      const m = new Map(cur);
      for (const x of cells) {
        if (x.v) m.set(markKey(x.s, x.e, x.c), x.v);
        else m.delete(markKey(x.s, x.e, x.c));
      }
      return m;
    });
    const put = cells.filter((x) => x.v);
    const del = cells.filter((x) => !x.v);
    const now = new Date().toISOString();
    const r1 = put.length
      ? await sb().from("tracker_marks").upsert(put.map((x) => ({ session_id: x.s, enrollment_id: x.e, col: x.c, value: x.v, updated_at: now })))
      : { error: null };
    let error = r1.error;
    for (const x of del) {
      if (error) break;
      ({ error } = await sb().from("tracker_marks").delete().eq("session_id", x.s).eq("enrollment_id", x.e).eq("col", x.c));
    }
    if (error) {
      setMarks((cur) => {
        const m = new Map(cur);
        for (const [k, v] of before) {
          if (v) m.set(k, v);
          else m.delete(k);
        }
        return m;
      });
      setErr(viError(error));
    }
  }

  async function saveConfig(next: TrackerConfig | null) {
    const clean = next ? cleanTracker(next) : null;
    const { error } = await sb().from("classes").update({ tracker: clean }).eq("id", cls.id);
    if (error) return viError(error);
    setCfg(clean);
    return "";
  }

  async function exportXlsx() {
    if (!cfg) return;
    const XLSX = await import("xlsx");
    const { header, rows } = trackerSheet(cfg, sessions,
      enrollments.map((e) => ({ id: e.id, code: e.students.student_code, name: e.students.full_name })), marks);
    const ws = XLSX.utils.aoa_to_sheet([header, ...rows]);
    ws["!cols"] = header.map((h, i) => ({ wch: i === 2 ? 26 : i < 2 ? 12 : Math.min(22, Math.max(10, h.length)) }));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "So theo doi");
    XLSX.writeFile(wb, `So-theo-doi-${cls.section_code}.xlsx`);
  }

  if (missing)
    return <Card dense className="p-4 text-sm text-slate-300">Sổ theo dõi cần database bản 35. Thầy/cô chạy file nâng cấp mới nhất (2026-12-21-so-theo-doi-chuyen-lop.sql) rồi tải lại trang.</Card>;
  if (cfg === undefined) return err ? <ErrorText>{err}</ErrorText> : <Spinner />;

  if (!cfg)
    return (
      <>
        <Setup classId={cls.id} onPick={async (c) => { const e = await saveConfig(c); if (e) setErr(e); }} onCustom={() => setEdit(true)} />
        <ErrorText>{err}</ErrorText>
        {edit && <ConfigDialog open initial={TRACKER_PRESETS[0].config} onClose={() => setEdit(false)} onSave={saveConfig} />}
      </>
    );

  const shownSessions = sel === "all" ? sessions : sessions.filter((s) => s.id === sel);

  return (
    <div className="space-y-3">
      <Card className="flex flex-wrap items-center gap-2 p-3">
        <span className="text-sm text-slate-300">Buổi:</span>
        <div className="flex flex-wrap gap-1">
          {[{ id: "all", label: "Tất cả" }, ...sessions.map((s) => ({ id: s.id, label: `B${s.no}${s.date ? ` · ${dmy(s.date).slice(0, 5)}` : ""}` }))].map((b) => (
            <button key={b.id} onClick={() => setSel(b.id)} aria-current={sel === b.id ? "true" : undefined}
              className={cx("rounded-lg px-2.5 py-1 text-xs font-medium ring-1 ring-inset",
                sel === b.id ? "bg-violet-500/25 text-violet-50 ring-violet-300/40" : "text-slate-300 ring-white/15 hover:bg-white/[0.06]")}>
              {b.label}
            </button>
          ))}
        </div>
        <div className="ml-auto flex flex-wrap gap-2">
          <Button variant="secondary" onClick={exportXlsx}><Download size={16} /> Xuất Excel</Button>
          <Button variant="secondary" onClick={() => setEdit(true)}><Settings2 size={16} /> Thiết lập cột</Button>
        </div>
      </Card>

      <Legend cfg={cfg} />
      <ErrorText>{err}</ErrorText>

      {sessions.length === 0 ? (
        <Card className="p-6 text-sm text-slate-300">Lớp chưa có buổi học nào. Vào tab <b>Cài đặt</b> để đặt số buổi.</Card>
      ) : (
        <Card dense className="overflow-hidden">
          <div className="max-h-[70dvh] overflow-auto">
            <table className="w-max min-w-full text-sm">
              <thead className="sticky top-0 z-10 bg-galaxy-panel text-xs text-slate-300">
                <tr>
                  <th rowSpan={2} className="sticky left-0 z-20 bg-galaxy-panel px-2 py-2 text-left">#</th>
                  <th rowSpan={2} className="sticky left-8 z-20 min-w-[180px] bg-galaxy-panel px-2 py-2 text-left">Sinh viên</th>
                  {shownSessions.map((s) => (
                    <th key={s.id} colSpan={cfg.cols.length} className="border-l border-white/10 px-2 py-1 text-center">
                      Buổi {s.no}{s.date ? <span className="ml-1 font-normal text-slate-400">{dmy(s.date)}</span> : null}
                    </th>
                  ))}
                </tr>
                <tr>
                  {shownSessions.map((s) => cfg.cols.map((c, ci) => (
                    <th key={s.id + c.id} className={cx("px-1 py-1 text-center font-medium", ci === 0 && "border-l border-white/10")}>
                      <div className="truncate" title={c.label}>{c.label}</div>
                      {c.kind === "state" && (
                        <button className="mt-0.5 inline-flex items-center gap-0.5 text-[10px] font-normal text-cyan-300 hover:underline"
                          onClick={() => save(enrollments.filter((e) => !marks.has(markKey(s.id, e.id, c.id))).map((e) => ({ s: s.id, e: e.id, c: c.id, v: c.options![0].v })))}
                          title={`Các bạn chưa đánh dấu: ${c.options![0].label}`}>
                          <CheckCheck size={11} /> còn lại {c.options![0].label.toLowerCase()}
                        </button>
                      )}
                    </th>
                  )))}
                </tr>
              </thead>
              <tbody>
                {enrollments.map((e, i) => (
                  <tr key={e.id} className="border-t border-white/[0.06]">
                    <td className="sticky left-0 bg-galaxy-panel px-2 py-1 tabular-nums text-slate-400">{i + 1}</td>
                    <td className="sticky left-8 bg-galaxy-panel px-2 py-1">
                      <div className="truncate font-medium">{e.students.full_name}</div>
                      <div className="font-mono text-[11px] text-slate-400">{e.students.student_code}</div>
                    </td>
                    {shownSessions.map((s) => cfg.cols.map((c, ci) => (
                      <td key={s.id + c.id} className={cx("px-1 py-1 text-center", ci === 0 && "border-l border-white/10")}>
                        <Cell col={c} value={marks.get(markKey(s.id, e.id, c.id))} who={e.students.full_name} sessionNo={s.no}
                          onSet={(v) => save([{ s: s.id, e: e.id, c: c.id, v }])} />
                      </td>
                    )))}
                  </tr>
                ))}
                {enrollments.length === 0 && (
                  <tr><td colSpan={2 + shownSessions.length * cfg.cols.length} className="p-6 text-center text-slate-400">Lớp chưa có sinh viên.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </Card>
      )}
      <p className="text-xs text-slate-400">Bấm ô để đổi lần lượt; bấm tiếp ở lựa chọn cuối thì ô trống lại. Ghi chú tự lưu khi rời ô. Sổ này riêng, không thay tab Điểm danh và không tính vào điểm.</p>

      {edit && <ConfigDialog open initial={cfg} onClose={() => setEdit(false)} onSave={saveConfig} />}
    </div>
  );
}

function Cell({ col, value, who, sessionNo, onSet }: { col: TrackerCol; value: string | undefined; who: string; sessionNo: number; onSet: (v: string | null) => void }) {
  if (col.kind === "note")
    return (
      <Input key={value ?? ""} defaultValue={value ?? ""} maxLength={NOTE_MAX} aria-label={`${col.label} buổi ${sessionNo}: ${who}`}
        className="h-8 w-36 px-2 py-1 text-xs"
        onBlur={(ev) => { const v = ev.target.value.trim(); if (v !== (value ?? "")) onSet(v || null); }} />
    );
  const o = optionOf(col, value);
  return (
    <button onClick={() => onSet(cycleValue(col, value))} aria-label={`${col.label} buổi ${sessionNo}: ${who}: ${o?.label ?? "trống"}`}
      title={o?.label ?? "Trống"}
      className={cx("h-8 min-w-[3.5rem] rounded-lg px-1.5 text-[11px] font-medium ring-1 ring-inset",
        o ? cx(COLOR_CLS[o.color], "ring-transparent") : "text-slate-500 ring-white/15 hover:bg-white/[0.06]")}>
      {o ? (col.kind === "level" ? "●" : short(o.label)) : "–"}
      {o && col.kind === "level" && <span className="sr-only">{o.label}</span>}
    </button>
  );
}

/** Nhãn ngắn trong ô: "Nghỉ có phép" → "NCP", "Có mặt" → "CM"; nhãn ≤ 4 ký tự giữ nguyên. */
export function short(label: string) {
  if (label.length <= 4) return label;
  return label.split(/\s+/).map((w) => w[0]?.toUpperCase() ?? "").join("").slice(0, 4);
}

function Legend({ cfg }: { cfg: TrackerConfig }) {
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-300">
      {cfg.cols.filter((c) => c.kind !== "note").map((c) => (
        <span key={c.id} className="flex flex-wrap items-center gap-1">
          <b className="font-medium">{c.label}:</b>
          {c.options!.map((o) => (
            <span key={o.v} className="inline-flex items-center gap-1">
              <span className={cx("inline-block rounded px-1 text-[10px] font-medium", COLOR_CLS[o.color])}>{c.kind === "level" ? "●" : short(o.label)}</span>{o.label}
            </span>
          ))}
        </span>
      ))}
    </div>
  );
}

function Setup({ classId, onPick, onCustom }: { classId: string; onPick: (c: TrackerConfig) => void; onCustom: () => void }) {
  const [others, setOthers] = useState<{ id: string; name: string; cfg: TrackerConfig }[]>([]);
  useEffect(() => {
    // Lớp khác của tôi đã có sổ theo dõi → chép cấu hình
    sb().from("classes").select("id, section_code, tracker, courses(name)").not("tracker", "is", null).neq("id", classId).limit(50)
      .then(({ data }) => setOthers(((data ?? []) as unknown as { id: string; section_code: string; tracker: unknown; courses: { name: string } | null }[])
        .map((r) => ({ id: r.id, name: `${r.courses?.name ?? ""} · ${r.section_code}`, cfg: cleanTracker(r.tracker)! })).filter((r) => r.cfg)));
  }, [classId]);
  return (
    <Card className="space-y-3 p-4">
      <div>
        <h3 className="font-semibold">Sổ theo dõi buổi học</h3>
        <p className="text-sm text-slate-300">Tự đặt các cột ghi ở mỗi buổi (điểm danh nhiều trạng thái, mức hoạt động theo màu, ghi chú). Chọn một mẫu rồi sửa tên, màu, số cột tuỳ ý.</p>
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        {TRACKER_PRESETS.map((p) => (
          <button key={p.key} onClick={() => onPick(p.config)} className="rounded-xl p-3 text-left ring-1 ring-inset ring-white/15 hover:bg-white/[0.06]">
            <div className="font-medium">{p.name}</div>
            <div className="text-xs text-slate-400">{p.hint}</div>
          </button>
        ))}
      </div>
      {others.length > 0 && (
        <div className="space-y-1">
          <div className="text-sm text-slate-300">Hoặc chép từ lớp khác của thầy/cô:</div>
          <div className="flex flex-wrap gap-1.5">
            {others.map((o) => (
              <Button key={o.id} variant="secondary" onClick={() => onPick(o.cfg)}><Copy size={14} /> {o.name}</Button>
            ))}
          </div>
        </div>
      )}
      <Button variant="ghost" onClick={onCustom}><Settings2 size={16} /> Tự thiết lập từ đầu</Button>
    </Card>
  );
}

const KIND_LABEL: Record<TrackerKind, string> = { state: "Trạng thái (chữ)", level: "Mức theo màu", note: "Ghi chú" };

function ConfigDialog({ open, initial, onClose, onSave }: { open: boolean; initial: TrackerConfig; onClose: () => void; onSave: (c: TrackerConfig | null) => Promise<string> }) {
  // Chỉ dựng khi mở (xem nơi gọi), nên lấy bản sao cấu hình hiện tại ngay lúc khởi tạo.
  const [cols, setCols] = useState<TrackerCol[]>(() => structuredClone(initial.cols));
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const ids = useMemo(() => new Set(cols.map((c) => c.id)), [cols]);

  const patch = (i: number, p: Partial<TrackerCol>) => setCols((l) => l.map((c, j) => (j === i ? { ...c, ...p } : c)));
  const move = (i: number, d: number) => setCols((l) => { const n = [...l]; const j = i + d; if (j < 0 || j >= n.length) return l; [n[i], n[j]] = [n[j], n[i]]; return n; });

  async function submit(next: TrackerConfig | null) {
    setBusy(true);
    const e = await onSave(next);
    setBusy(false);
    if (e) setErr(e);
    else onClose();
  }

  return (
    <Dialog open={open} onClose={onClose} title="Thiết lập cột sổ theo dõi" wide>
      <div className="space-y-3">
        <p className="text-xs text-slate-400">Các cột dưới đây lặp lại ở mỗi buổi. Xoá cột không xoá dữ liệu đã ghi: thêm lại cột cùng mã thì hiện lại.</p>
        {cols.map((c, i) => (
          <div key={c.id} className="space-y-2 rounded-xl p-3 ring-1 ring-inset ring-white/10">
            <div className="flex flex-wrap items-center gap-2">
              <Input value={c.label} maxLength={40} onChange={(e) => patch(i, { label: e.target.value })} aria-label="Tên cột" className="w-48" />
              <Select value={c.kind} aria-label="Loại cột" className="w-44"
                onChange={(e) => { const k = e.target.value as TrackerKind; patch(i, { kind: k, options: k === "note" ? undefined : c.options?.length ? c.options : [{ v: "o1", label: "Lựa chọn 1", color: "emerald" }] }); }}>
                {(Object.keys(KIND_LABEL) as TrackerKind[]).map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}
              </Select>
              <span className="font-mono text-[11px] text-slate-500">mã {c.id}</span>
              <div className="ml-auto flex gap-1">
                <Button variant="ghost" onClick={() => move(i, -1)} aria-label="Lên"><ArrowUp size={14} /></Button>
                <Button variant="ghost" onClick={() => move(i, 1)} aria-label="Xuống"><ArrowDown size={14} /></Button>
                <Button variant="ghost" onClick={() => setCols((l) => l.filter((_, j) => j !== i))} aria-label={`Xoá cột ${c.label}`}><Trash2 size={14} /></Button>
              </div>
            </div>
            {c.kind !== "note" && (
              <div className="space-y-1.5 pl-2">
                {(c.options ?? []).map((o, k) => (
                  <div key={o.v} className="flex flex-wrap items-center gap-2">
                    <span className={cx("inline-block w-10 rounded text-center text-[11px] font-medium", COLOR_CLS[o.color])}>{c.kind === "level" ? "●" : short(o.label)}</span>
                    <Input value={o.label} maxLength={30} aria-label="Tên lựa chọn" className="w-44"
                      onChange={(e) => patch(i, { options: c.options!.map((x, j) => (j === k ? { ...x, label: e.target.value } : x)) })} />
                    <Select value={o.color} aria-label="Màu" className="w-36"
                      onChange={(e) => patch(i, { options: c.options!.map((x, j) => (j === k ? { ...x, color: e.target.value as TrackerColor } : x)) })}>
                      {TRACKER_COLORS.map((t) => <option key={t.v} value={t.v}>{t.label}</option>)}
                    </Select>
                    <Button variant="ghost" disabled={c.options!.length <= 1} onClick={() => patch(i, { options: c.options!.filter((_, j) => j !== k) })} aria-label={`Xoá lựa chọn ${o.label}`}><Trash2 size={14} /></Button>
                  </div>
                ))}
                {(c.options?.length ?? 0) < MAX_OPTIONS && (
                  <Button variant="ghost" onClick={() => { const used = new Set((c.options ?? []).map((x) => x.v)); patch(i, { options: [...(c.options ?? []), { v: nextId(used, "o"), label: `Lựa chọn ${(c.options?.length ?? 0) + 1}`, color: "slate" }] }); }}>
                    <Plus size={14} /> Thêm lựa chọn
                  </Button>
                )}
              </div>
            )}
          </div>
        ))}
        <div className="flex flex-wrap gap-2">
          {cols.length < MAX_COLS && (
            <Button variant="secondary" onClick={() => setCols((l) => [...l, { id: nextId(ids), label: `Cột ${l.length + 1}`, kind: "state", options: [{ v: "o1", label: "Có", color: "emerald" }, { v: "o2", label: "Không", color: "rose" }] }])}>
              <Plus size={16} /> Thêm cột
            </Button>
          )}
          {TRACKER_PRESETS.map((p) => (
            <Button key={p.key} variant="ghost" onClick={() => setCols(structuredClone(p.config.cols))}>Dùng mẫu: {p.name}</Button>
          ))}
        </div>
        <ErrorText>{err}</ErrorText>
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="danger" disabled={busy} onClick={() => submit(null)} title="Ẩn sổ theo dõi của lớp này; dữ liệu đã ghi vẫn giữ">Tắt sổ theo dõi</Button>
          <Button disabled={busy || !cols.length} onClick={() => submit({ cols })}>Lưu</Button>
        </div>
        <Badge tone="slate">{cols.length}/{MAX_COLS} cột</Badge>
      </div>
    </Dialog>
  );
}
