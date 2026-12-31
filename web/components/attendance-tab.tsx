"use client";
// Tab Điểm danh (một chỗ cho điểm danh + theo dõi buổi học, 22/12/2026):
// - Lớp có mẫu riêng (classes.tracker) → bảng theo mẫu (tracker-tab.tsx): nhiều lần điểm danh, mức hoạt động, ghi chú;
//   cột điểm danh tự ghi bảng attendance nên điểm chuyên cần tính như cũ.
// - Lớp chưa có mẫu → điểm danh Có mặt / Vắng như trước (SimpleAttendance), kèm nút chọn mẫu.
// Chung: chọn buổi, đổi ngày buổi học, bật/tắt "tính điểm danh", chiếu mã QR cho sinh viên tự quét.
import { CheckCheck, QrCode, Search, Settings2, UserCheck, UserX } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { dmy, todayVN, weekdayOf } from "@/lib/schedule";
import { sb, viError } from "@/lib/supabase/client";
import { fetchAllRows } from "@/lib/supabase/fetch-all";
import type { ClassRow, Enrollment } from "@/lib/types";
import { ATTEND_SIMPLE, cleanTracker, type TrackerConfig } from "@/lib/tracker";
import { QrProjector } from "./qr-projector";
import { ConfigDialog, saveClassTracker, TemplatePicker, TrackerTab } from "./tracker-tab";
import { Badge, Button, Card, cx, Dialog, ErrorText, Input, LoadError, Spinner } from "./ui";

export type SessionRow = { id: string; no: number; date: string | null; counted: boolean; room: string | null };
type Mark = { present: boolean; source: string };

type Props = {
  cls: ClassRow;
  enrollments: Enrollment[];
  onChanged: () => void;
  onPortal: (patch: Record<string, unknown>) => Promise<boolean>;
};

export function AttendanceTab(props: Props) {
  const { cls } = props;
  const [cfg, setCfg] = useState<TrackerConfig | null | undefined>(undefined);
  const [pick, setPick] = useState(false);
  const [custom, setCustom] = useState(false);
  const [err, setErr] = useState("");
  useEffect(() => {
    // Database chưa có cột tracker (trước 0035) → điểm danh như cũ.
    sb().from("classes").select("tracker").eq("id", cls.id).maybeSingle()
      .then(({ data, error }) => setCfg(error ? null : cleanTracker((data as { tracker: unknown } | null)?.tracker)));
  }, [cls.id]);

  async function save(c: TrackerConfig | null) {
    const e = await saveClassTracker(cls.id, c);
    if (!e) {
      setCfg(c ? cleanTracker(c) : null);
      setPick(false);
    }
    return e;
  }

  if (cfg === undefined) return <Spinner />;
  if (cfg) return <TrackerTab {...props} cfg={cfg} onConfig={setCfg} />;
  return (
    <div className="space-y-3">
      <Card className="flex flex-wrap items-center gap-3 p-3">
        <div className="min-w-0 flex-1">
          <div className="text-sm font-medium">Điểm danh theo mẫu riêng</div>
          <div className="text-xs text-slate-400">Nhiều lần điểm danh mỗi buổi, nghỉ có phép / không phép, mức hoạt động theo màu, ghi chú: tất cả trên một bảng, vẫn tự vào điểm chuyên cần.</div>
        </div>
        <Button variant="secondary" onClick={() => setPick(true)}><Settings2 size={16} /> Chọn mẫu</Button>
      </Card>
      <ErrorText>{err}</ErrorText>
      <SimpleAttendance {...props} />
      {pick && (
        <Dialog open onClose={() => setPick(false)} title="Chọn mẫu điểm danh cho lớp" wide>
          <TemplatePicker cls={cls} onPick={async (c) => { const e = await save(c); if (e) setErr(e); }} onCustom={() => { setPick(false); setCustom(true); }} />
        </Dialog>
      )}
      {custom && <ConfigDialog open initial={ATTEND_SIMPLE} onClose={() => setCustom(false)} onSave={save} />}
    </div>
  );
}

function SimpleAttendance({ cls, enrollments, onChanged, onPortal }: {
  cls: ClassRow;
  enrollments: Enrollment[];
  onChanged: () => void;
  onPortal: (patch: Record<string, unknown>) => Promise<boolean>;
}) {
  const [sessions, setSessions] = useState<SessionRow[]>([]);
  const [marks, setMarks] = useState<Map<string, Mark>>(new Map()); // key = session|enrollment
  const [sel, setSel] = useState<string>("");
  const [q, setQ] = useState("");
  const [err, setErr] = useState("");
  const [loading, setLoading] = useState(true);
  const [qr, setQr] = useState(false);
  const [onlyUnmarked, setOnlyUnmarked] = useState(false);

  const load = useCallback(async () => {
    const { data: ss, error } = await sb().from("sessions").select("id, no, date, counted, room").eq("class_id", cls.id).order("no");
    if (error) return setErr(viError(error));
    const list = ss as SessionRow[];
    setSessions(list);
    const ids = list.map((s) => s.id);
    const m = new Map<string, Mark>();
    if (ids.length) {
      // Lớp đông x nhiều buổi có thể quá 1000 dòng: đọc theo trang để không mất điểm danh các buổi sau.
      const { data: at, error: e2 } = await fetchAllRows<{ session_id: string; enrollment_id: string; present: boolean; source: string }>(() =>
        sb().from("attendance").select("session_id, enrollment_id, present, source").in("session_id", ids).order("session_id").order("enrollment_id"),
      );
      if (e2) return setErr(viError(e2));
      for (const a of at as { session_id: string; enrollment_id: string; present: boolean; source: string }[]) m.set(`${a.session_id}|${a.enrollment_id}`, a);
    }
    setMarks(m);
    setSel((cur) => {
      if (cur && list.some((s) => s.id === cur)) return cur;
      // mặc định: buổi hôm nay, nếu không có thì buổi gần nhất đã qua, nếu không thì buổi 1
      const today = todayVN();
      const exact = list.find((s) => s.date === today);
      const past = [...list].reverse().find((s) => s.date && s.date <= today);
      return (exact ?? past ?? list[0])?.id ?? "";
    });
  }, [cls.id]);

  useEffect(() => {
    Promise.resolve().then(load).finally(() => setLoading(false));
  }, [load]);

  const session = sessions.find((s) => s.id === sel);
  const countOf = useCallback((sid: string) => enrollments.filter((e) => marks.get(`${sid}|${e.id}`)?.present).length, [enrollments, marks]);
  const absences = useMemo(() => {
    // số buổi vắng (buổi đã điểm danh, có tính) của từng bạn
    const held = sessions.filter((s) => s.counted && enrollments.some((e) => marks.get(`${s.id}|${e.id}`)?.present));
    return new Map(enrollments.map((e) => [e.id, held.filter((s) => !marks.get(`${s.id}|${e.id}`)?.present).length]));
  }, [sessions, enrollments, marks]);

  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    const list = t ? enrollments.filter((e) => e.students.student_code.toLowerCase().includes(t) || e.students.full_name.toLowerCase().includes(t)) : enrollments;
    // "Chưa điểm danh": giữ cả bạn vừa bấm trong lúc lọc (để không nhảy dòng), chỉ ẩn khi đổi buổi / tắt lọc
    return onlyUnmarked ? list.filter((e) => !marks.has(`${sel}|${e.id}`)) : list;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, enrollments, onlyUnmarked, sel]);

  async function mark(list: Enrollment[], present: boolean | null) {
    if (!session || !list.length) return;
    setErr("");
    const keys = list.map((e) => `${session.id}|${e.id}`);
    const before = new Map(keys.map((k) => [k, marks.get(k)]));
    const next = new Map(marks);
    for (const e of list) {
      if (present === null) next.delete(`${session.id}|${e.id}`);
      else next.set(`${session.id}|${e.id}`, { present, source: "teacher" });
    }
    setMarks(next); // ghi lạc quan, lỗi thì trả lại
    const ids = list.map((e) => e.id);
    const { error } =
      present === null
        ? await sb().from("attendance").delete().eq("session_id", session.id).in("enrollment_id", ids)
        : await sb()
            .from("attendance")
            .upsert(ids.map((id) => ({ session_id: session.id, enrollment_id: id, present, source: "teacher", marked_at: new Date().toISOString() })));
    if (error) {
      // trả lại đúng những ô vừa bấm, không đụng các bạn khác đã lưu trong lúc chờ
      setMarks((cur) => {
        const m = new Map(cur);
        for (const [k, v] of before) {
          if (v) m.set(k, v);
          else m.delete(k);
        }
        return m;
      });
      setErr(viError(error));
    } else onChanged();
  }

  /** Điểm danh tay bằng bàn phím (01/01/2027): C có mặt, V vắng, X bỏ ghi, rồi tự xuống bạn kế tiếp; ↑ ↓ / J K chọn bạn. */
  function rowKey(ev: React.KeyboardEvent<HTMLTableRowElement>, en: Enrollment) {
    if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
    const row = ev.currentTarget;
    const move = (d: 1 | -1) => ((d > 0 ? row.nextElementSibling : row.previousElementSibling) as HTMLElement | null)?.focus();
    const k = ev.key.toLowerCase();
    if (k === "arrowdown" || k === "j") { ev.preventDefault(); move(1); }
    else if (k === "arrowup" || k === "k") { ev.preventDefault(); move(-1); }
    else if (k === "c") { ev.preventDefault(); mark([en], true); move(1); }
    else if (k === "v") { ev.preventDefault(); mark([en], false); move(1); }
    else if (k === "x" || k === "delete" || k === "backspace") { ev.preventDefault(); mark([en], null); move(1); }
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

  if (loading) return <Spinner />;
  if (err && !sessions.length) return <LoadError onRetry={() => { setErr(""); load(); }}>{err}</LoadError>;
  if (!sessions.length) return <Card className="p-6 text-sm text-slate-300">Lớp chưa có buổi học nào. Vào tab <b>Cài đặt</b> để đặt số buổi và lịch học.</Card>;

  const present = session ? countOf(session.id) : 0;
  const marked = session ? enrollments.filter((e) => marks.has(`${session.id}|${e.id}`)).length : 0;

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-[260px_minmax(0,1fr)]">
      <Card className="h-fit min-w-0 p-2">
        <h3 className="px-2 pb-2 pt-1 text-sm font-semibold text-slate-100">Buổi học</h3>
        <div className="flex gap-1 overflow-x-auto pb-1 lg:max-h-[65dvh] lg:flex-col lg:overflow-y-auto lg:pb-0">
          {sessions.map((s) => {
            const n = countOf(s.id);
            return (
              <button
                key={s.id}
                onClick={() => setSel(s.id)}
                aria-current={s.id === sel ? "true" : undefined}
                className={cx(
                  "flex shrink-0 items-center justify-between gap-3 rounded-xl px-3 py-1.5 text-left text-sm transition-colors",
                  s.id === sel ? "bg-violet-500/25 text-violet-50 ring-1 ring-inset ring-violet-300/40" : "text-slate-200 hover:bg-white/[0.06]",
                )}
              >
                <span>
                  <span className="font-medium">Buổi {s.no}</span>
                  <span className="ml-2 text-xs text-slate-400">{s.date ? `${weekdayLabel(s.date)} ${dmy(s.date)}` : "chưa có ngày"}</span>
                </span>
                {n > 0 ? <span className="text-xs tabular-nums text-blue-300">{n}</span> : !s.counted && <span className="text-[10px] text-slate-500">không tính</span>}
              </button>
            );
          })}
        </div>
      </Card>

      {session && (
        <div className="min-w-0 space-y-3">
          <Card className="flex flex-wrap items-end gap-3 p-3">
            <div>
              <div className="text-xs text-slate-400">Đang điểm danh</div>
              <div className="text-lg font-semibold">Buổi {session.no}</div>
            </div>
            <label className="text-xs text-slate-300">
              Ngày học
              <Input
                key={session.id + (session.date ?? "")}
                type="date"
                defaultValue={session.date ?? ""}
                onChange={(e) => {
                  // gõ bằng phím: chỉ lưu khi đã đủ ngày với năm từ 2000 (tránh lưu năm 0002, 0020...)
                  const v = e.target.value;
                  if (/^\d{4}-\d{2}-\d{2}$/.test(v) && v >= "2000" && v !== session.date) saveSession({ date: v });
                }}
                onBlur={(e) => {
                  if (!e.target.value && session.date) saveSession({ date: null });
                }}
                className="w-40"
              />
            </label>
            <label className="flex items-center gap-2 pb-2 text-sm text-slate-200">
              <input type="checkbox" checked={session.counted} onChange={(e) => saveSession({ counted: e.target.checked })} className="h-4 w-4 accent-cyan-400" />
              Tính điểm danh buổi này
            </label>
            <div className="ml-auto flex flex-wrap gap-2">
              {marked < enrollments.length && (
                <Button variant="secondary" onClick={() => mark(enrollments.filter((e) => !marks.has(`${session.id}|${e.id}`)), true)}>
                  <CheckCheck size={16} /> {marked ? "Các bạn còn lại có mặt" : "Cả lớp có mặt"}
                </Button>
              )}
              <Button onClick={() => setQr(true)}>
                <QrCode size={16} /> Chiếu mã QR
              </Button>
            </div>
          </Card>

          <div className="flex flex-wrap items-center gap-2 text-sm">
            <Badge tone={marked - present ? "rose" : "slate"}>{marked - present} vắng</Badge>
            <Badge tone="blue">{present} có mặt</Badge>
            {enrollments.length - marked > 0 && <Badge tone="amber">{enrollments.length - marked} chưa điểm danh</Badge>}
            <label className="flex items-center gap-1.5 text-slate-300">
              <input type="checkbox" checked={onlyUnmarked} onChange={(e) => setOnlyUnmarked(e.target.checked)} className="h-4 w-4 accent-amber-400" /> Chỉ bạn chưa điểm danh
            </label>
            <div className="relative ml-auto w-full sm:w-64">
              <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden />
              <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tìm MSSV hoặc tên…" className="pl-8" aria-label="Tìm sinh viên" />
            </div>
          </div>

          <ErrorText>{err}</ErrorText>

          {/* Điện thoại: thẻ lớn, chạm 1 lần = có mặt, nút Vắng bên phải */}
          <ul className="space-y-1.5 sm:hidden" aria-label={`Điểm danh buổi ${session.no}`}>
            {shown.map((e) => {
              const m = marks.get(`${session.id}|${e.id}`);
              const abs = absences.get(e.id) ?? 0;
              return (
                <li key={e.id} className="flex items-stretch gap-1.5">
                  <button onClick={() => mark([e], m?.present ? null : true)} aria-pressed={m?.present === true}
                    className={cx("flex min-h-12 min-w-0 flex-1 items-center gap-2 rounded-xl px-3 py-2 text-left ring-1 ring-inset",
                      m?.present ? "bg-blue-500/20 ring-blue-300/50" : m ? "bg-rose-500/15 ring-rose-300/40" : "bg-white/[0.04] ring-white/10")}>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{e.students.full_name}</span>
                      <span className="block font-mono text-xs text-slate-400">{e.students.student_code}{abs ? <span className="ml-2 text-amber-200">vắng {abs}</span> : null}</span>
                    </span>
                    <span className={cx("shrink-0 text-xs font-medium", m?.present ? "text-blue-200" : m ? "text-rose-200" : "text-slate-500")}>
                      {m?.present ? (m.source === "qr" ? "Có mặt · QR" : "Có mặt") : m ? "Vắng" : "Chạm = có mặt"}
                    </span>
                  </button>
                  <button onClick={() => mark([e], m && !m.present ? null : false)} aria-pressed={m?.present === false} aria-label={`Vắng: ${e.students.full_name}`}
                    className={cx("w-14 shrink-0 rounded-xl text-xs font-medium ring-1 ring-inset", m && !m.present ? "bg-rose-500/30 text-rose-50 ring-rose-300/50" : "text-slate-300 ring-white/15")}>
                    <UserX size={16} className="mx-auto" aria-hidden /> Vắng
                  </button>
                </li>
              );
            })}
            {shown.length === 0 && <li className="p-6 text-center text-sm text-slate-400">{enrollments.length ? (onlyUnmarked ? "Đã điểm danh hết." : "Không tìm thấy.") : "Lớp chưa có sinh viên."}</li>}
          </ul>

          <p className="hidden text-xs text-slate-400 sm:block">
            Điểm danh bằng bàn phím: bấm vào một dòng (hoặc Tab), rồi <kbd className="rounded border border-white/20 px-1">C</kbd> có mặt ·{" "}
            <kbd className="rounded border border-white/20 px-1">V</kbd> vắng · <kbd className="rounded border border-white/20 px-1">X</kbd> bỏ ghi, tự xuống bạn kế tiếp;{" "}
            <kbd className="rounded border border-white/20 px-1">↑</kbd> <kbd className="rounded border border-white/20 px-1">↓</kbd> để chọn bạn.
          </p>
          <Card dense className="hidden overflow-hidden sm:block">
            <div className="max-h-[65dvh] overflow-auto">
              <table className="w-full text-sm">
                <thead className="sticky top-0 z-10 bg-galaxy-panel text-left text-xs text-slate-300">
                  <tr>
                    <th className="px-3 py-2">#</th>
                    <th className="px-3 py-2">MSSV</th>
                    <th className="px-3 py-2">Họ tên</th>
                    <th className="px-3 py-2 text-center">Buổi {session.no}</th>
                    <th className="px-3 py-2 text-right">Đã vắng</th>
                  </tr>
                </thead>
                <tbody>
                  {shown.map((e, i) => {
                    const m = marks.get(`${session.id}|${e.id}`);
                    const abs = absences.get(e.id) ?? 0;
                    return (
                      <tr key={e.id} tabIndex={0} aria-label={`${e.students.full_name}: ${m ? (m.present ? "có mặt" : "vắng") : "chưa điểm danh"}`}
                        onKeyDown={(ev) => rowKey(ev, e)}
                        className="border-t border-white/[0.06] outline-none transition-colors focus:bg-[var(--accent-soft)] focus:shadow-[inset_3px_0_0_var(--accent)]">
                        <td className="px-3 py-1 text-slate-400 tabular-nums">{i + 1}</td>
                        <td className="px-3 py-1 font-mono text-xs">{e.students.student_code}</td>
                        <td className="px-3 py-1">{e.students.full_name}</td>
                        <td className="px-2 py-1">
                          <div className="flex items-center justify-center gap-1">
                            <button
                              onClick={() => mark([e], m && !m.present ? null : false)}
                              aria-pressed={m?.present === false}
                              className={cx(
                                "inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium ring-1 ring-inset transition-colors",
                                m && !m.present ? "bg-rose-500/25 text-rose-100 ring-rose-300/50" : "text-slate-300 ring-white/15 hover:bg-white/[0.06]",
                              )}
                            >
                              <UserX size={14} /> Vắng
                            </button>
                            <button
                              onClick={() => mark([e], m?.present ? null : true)}
                              aria-pressed={m?.present === true}
                              className={cx(
                                "inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium ring-1 ring-inset transition-colors",
                                m?.present ? "bg-blue-500/25 text-blue-100 ring-blue-300/50" : "text-slate-300 ring-white/15 hover:bg-white/[0.06]",
                              )}
                            >
                              <UserCheck size={14} /> Có mặt
                            </button>
                            {m?.source === "qr" && m.present && <Badge tone="cyan">QR</Badge>}
                          </div>
                        </td>
                        <td className={cx("px-3 py-1 text-right tabular-nums", abs ? "text-amber-200" : "text-slate-400")}>{abs}</td>
                      </tr>
                    );
                  })}
                  {shown.length === 0 && (
                    <tr>
                      <td colSpan={5} className="p-6 text-center text-slate-400">{enrollments.length ? "Không tìm thấy." : "Lớp chưa có sinh viên."}</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </Card>
          <p className="text-xs text-slate-400">
            Bấm lại nút đang sáng để bỏ đánh dấu. Bạn chưa điểm danh được tính là vắng khi buổi học đã có người có mặt. “Đã vắng” = số buổi có tính điểm danh mà bạn không có mặt.
          </p>
        </div>
      )}

      {qr && session && (
        <QrProjector
          cls={cls}
          session={session}
          total={enrollments.length}
          onPortal={onPortal}
          onClose={() => {
            setQr(false);
            load();
            onChanged();
          }}
        />
      )}
    </div>
  );
}

const WD = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"];
function weekdayLabel(d: string) {
  return WD[weekdayOf(d)] ?? "";
}
