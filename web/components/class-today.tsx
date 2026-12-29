"use client";
// Trang "Hôm nay" của một lớp (24/12/2026, thầy Kiên yêu cầu): mở lớp là thấy ngay buổi hôm nay (hoặc buổi kế tiếp):
// buổi số mấy, ngày giờ phòng, nội dung buổi, nhóm thuyết trình + đề tài + thành viên (nhóm trưởng), bài tập đang mở và hạn,
// việc cần để ý (buổi chưa điểm danh, đơn chờ duyệt, bài chưa chấm, khiếu nại, chuyên cần), tin đang ghim, nút làm nhanh.
// Chỉ đọc dữ liệu của lớp này (sessions, class_groups, assignments, submissions, class_posts) + my_today(); không cần SQL mới.
import {
  AlertTriangle, CalendarDays, ChevronLeft, ChevronRight, ClipboardCheck, Clock, Crown, Dices, FileText, Inbox, ListChecks, MapPin,
  Megaphone, MonitorPlay, PenLine, Pin, Presentation, QrCode, UserCheck, Users,
} from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { groupKeyOf, groupProgress } from "@/lib/group-progress";
import { dueIn, vnDateTime } from "@/lib/datetime";
import { dmy, slotText, todayVN, weekdayOf } from "@/lib/schedule";
import { pickSession } from "@/lib/class-nav";
import { sb, viError } from "@/lib/supabase/client";
import type { ClassRow, Enrollment, GradeRow, ScheduleRow } from "@/lib/types";
import type { SessionRow } from "./attendance-tab";
import { NoticeAiButton } from "./notice-ai";
import { QrProjector } from "./qr-projector";
import { Badge, Card, cx, ErrorText, Input, Spinner } from "./ui";

type Sess = SessionRow & {
  topic?: string | null;
  note?: string | null;
  start_time?: string | null;
  end_time?: string | null;
  period_from?: number | null;
  period_to?: number | null;
};
type TGroup = { id: string; kind: "TT" | "CK"; name: string; topic: string | null; present_session: number | null; leader_id: string | null; detail: Record<string, unknown> | null };
type Asg = { id: string; no: number; title: string; due_at: string | null; published: boolean; mode: string; kind: string };
type TodayRow = { kind: "unmarked" | "request" | "ungraded" | "dispute"; class_id: string; n: number };

const DAY_NAMES = ["Chủ nhật", "Thứ Hai", "Thứ Ba", "Thứ Tư", "Thứ Năm", "Thứ Sáu", "Thứ Bảy"];
const longDate = (iso: string) => `${DAY_NAMES[weekdayOf(iso)]}, ${dmy(iso)}`;

export function ClassToday({ cls, schedules, enrollments, grades, go, onPortal }: {
  cls: ClassRow;
  schedules: ScheduleRow[];
  enrollments: Enrollment[];
  grades: Map<string, GradeRow>;
  go: (tab: string) => void;
  onPortal: (patch: Record<string, unknown>) => Promise<boolean>;
}) {
  const today = todayVN();
  const [sessions, setSessions] = useState<Sess[] | null>(null);
  const [groups, setGroups] = useState<TGroup[]>([]);
  const [asgs, setAsgs] = useState<Asg[]>([]);
  const [counts, setCounts] = useState<Map<string, number>>(new Map());
  const [who, setWho] = useState<Map<string, Set<string>>>(new Map()); // bài nhóm: ai đã nộp
  const [todo, setTodo] = useState<TodayRow[]>([]);
  const [pinned, setPinned] = useState<{ body: string } | null>(null);
  const [sel, setSel] = useState<number | null>(null);
  const [att, setAtt] = useState<{ present: number; marked: number } | null>(null);
  const [qr, setQr] = useState(false);
  const [err, setErr] = useState("");
  const [saved, setSaved] = useState(false);
  const [now] = useState(() => Date.now());

  const load = useCallback(async () => {
    const c = sb();
    const [s, g, a, p, t] = await Promise.all([
      c.from("sessions").select("*").eq("class_id", cls.id).order("no"),
      c.from("class_groups").select("id, kind, name, topic, present_session, leader_id, detail").eq("class_id", cls.id),
      c.from("assignments").select("id, no, title, due_at, published, mode, kind").eq("class_id", cls.id).order("no"),
      c.from("class_posts").select("body").eq("class_id", cls.id).eq("pinned", true).order("created_at", { ascending: false }).limit(1),
      c.rpc("my_today"),
    ]);
    const error = s.error ?? g.error ?? a.error;
    if (error) return setErr(viError(error));
    const ss = (s.data ?? []) as Sess[];
    setSessions(ss);
    setGroups((g.data ?? []) as TGroup[]);
    const list = (a.data ?? []) as Asg[];
    setAsgs(list);
    setPinned(p.error ? null : ((p.data ?? [])[0] as { body: string } | undefined) ?? null);
    setTodo(t.error ? [] : ((t.data ?? []) as TodayRow[]).filter((x) => x.class_id === cls.id));
    setSel((cur) => cur ?? pickSession(ss, today));
    // Số bài đã nộp của các bài đang mở (thường chỉ vài bài): đếm từng bài cho nhẹ
    const open = list.filter((x) => isOpen(x));
    // Bài cá nhân: đếm số bạn; bài nhóm: cần biết ai đã nộp để đếm theo nhóm.
    const res = await Promise.all(open.map((x) => groupKeyOf(x.kind)
      ? c.from("submissions").select("enrollment_id").eq("assignment_id", x.id).eq("submitted", true)
      : c.from("submissions").select("assignment_id", { count: "exact", head: true }).eq("assignment_id", x.id).eq("submitted", true)));
    setCounts(new Map(open.map((x, i) => [x.id, res[i].count ?? 0])));
    setWho(new Map(open.flatMap((x, i) => groupKeyOf(x.kind) ? [[x.id, new Set(((res[i].data ?? []) as { enrollment_id: string }[]).map((r) => r.enrollment_id))] as const] : [])));
  }, [cls.id, today]);

  useEffect(() => {
    Promise.resolve().then(load);
  }, [load]);

  const cur = sessions?.find((s) => s.no === sel) ?? null;

  const loadAtt = useCallback(async () => {
    if (!cur) return setAtt(null);
    const { data, error } = await sb().from("attendance").select("present").eq("session_id", cur.id);
    if (error) return setAtt(null);
    const rows = (data ?? []) as { present: boolean }[];
    setAtt({ present: rows.filter((r) => r.present).length, marked: rows.length });
  }, [cur]);
  useEffect(() => {
    Promise.resolve().then(loadAtt);
  }, [loadAtt]);

  const byGroup = useMemo(() => {
    const m = new Map<string, Enrollment[]>();
    for (const e of enrollments) {
      for (const id of [e.tt_group_id, e.ck_group_id]) if (id) m.set(id, [...(m.get(id) ?? []), e]);
    }
    return m;
  }, [enrollments]);

  if (err && !sessions) return <ErrorText>{err}</ErrorText>;
  if (!sessions) return <Spinner />;

  const dated = sessions.filter((s) => s.date);
  const idx = cur ? sessions.indexOf(cur) : -1;
  const prev = idx > 0 ? sessions[idx - 1] : null;
  const next = idx >= 0 && idx < sessions.length - 1 ? sessions[idx + 1] : null;
  const slot = cur ? slotOf(cur, schedules) : "";
  const state = !cur?.date ? "Chưa xếp ngày" : cur.date === today ? "Hôm nay" : cur.date > today ? (cur.no === pickSession(sessions, today) ? "Buổi kế tiếp" : "Buổi sắp tới") : "Buổi đã qua";
  const presenting = cur ? groups.filter((g) => g.present_session === cur.no).sort((a, b) => a.kind.localeCompare(b.kind) || a.name.localeCompare(b.name, "vi", { numeric: true })) : [];
  const openAsg = asgs.filter((a) => isOpen(a, now)).sort((a, b) => (a.due_at ?? "9").localeCompare(b.due_at ?? "9"));
  const drafts = asgs.filter((a) => !a.published).length;
  const fail = [...grades.values()].filter((g) => g.attendance_status === "Rớt môn").length;
  const warn = [...grades.values()].filter((g) => g.attendance_status === "Cải thiện chuyên cần").length;
  const total = enrollments.length;

  async function saveTopic(v: string) {
    if (!cur || (v.trim() || null) === (cur.topic ?? null)) return;
    const { error } = await sb().from("sessions").update({ topic: v.trim() || null }).eq("id", cur.id);
    if (error) return setErr(viError(error));
    setSessions((xs) => (xs ?? []).map((s) => (s.id === cur.id ? { ...s, topic: v.trim() || null } : s)));
    setSaved(true);
    setTimeout(() => setSaved(false), 1500);
  }

  const alerts: { key: string; icon: typeof Inbox; text: string; tab: string; tone: string }[] = [];
  for (const r of todo) {
    if (r.kind === "unmarked") alerts.push({ key: r.kind, icon: ClipboardCheck, text: `${r.n} buổi đã dạy chưa điểm danh`, tab: "diem-danh", tone: "text-amber-200" });
    if (r.kind === "request") alerts.push({ key: r.kind, icon: Inbox, text: `${r.n} đơn chờ duyệt`, tab: "don", tone: "text-cyan-200" });
    if (r.kind === "ungraded") alerts.push({ key: r.kind, icon: PenLine, text: `${r.n} bài nộp chưa chấm`, tab: "bai-tap", tone: "text-violet-200" });
    if (r.kind === "dispute") alerts.push({ key: r.kind, icon: AlertTriangle, text: `${r.n} sinh viên khiếu nại điểm`, tab: "xac-nhan", tone: "text-rose-200" });
  }
  if (fail) alerts.push({ key: "fail", icon: AlertTriangle, text: `${fail} sinh viên vắng quá mức (cấm thi)`, tab: "diem-danh", tone: "text-rose-200" });
  if (warn) alerts.push({ key: "warn", icon: UserCheck, text: `${warn} sinh viên cần cải thiện chuyên cần`, tab: "diem-danh", tone: "text-amber-200" });

  return (
    <div className="space-y-3">
      <ErrorText>{err}</ErrorText>

      {/* Buổi học (26/12/2026, "bên trong lớp gọn còn một nút chính"): bên trái thông tin buổi + nội dung buổi,
          bên phải ô điểm danh với một nút chính thật to (Chiếu QR); các việc khác là hàng nút nhỏ bên dưới. */}
      <Card className="space-y-4 p-4 sm:p-5">
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_19rem] lg:gap-5">
          <div className="min-w-0 space-y-3">
            {cur ? (
              <>
                <div className="flex items-start gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone={state === "Hôm nay" ? "emerald" : state === "Buổi đã qua" ? "slate" : "blue"}>{state}</Badge>
                      {!cur.counted && <Badge tone="amber">Không tính điểm danh</Badge>}
                    </div>
                    <h2 className="mt-1 text-[28px] leading-tight font-semibold tracking-[-0.02em] text-slate-50">Buổi {cur.no}<span className="font-normal text-slate-400">/{Math.max(cls.session_total, sessions.length)}</span></h2>
                    <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-sm text-slate-200">
                      <span className="inline-flex items-center gap-1.5"><CalendarDays size={15} className="text-[#0f766e]" aria-hidden />{cur.date ? longDate(cur.date) : "Chưa có ngày"}</span>
                      {slot && <span className="inline-flex items-center gap-1.5"><Clock size={15} className="text-[#0f766e]" aria-hidden />{slot}</span>}
                      {(cur.room ?? roomOf(cur, schedules)) && <span className="inline-flex items-center gap-1.5"><MapPin size={15} className="text-[#0f766e]" aria-hidden />{cur.room ?? roomOf(cur, schedules)}</span>}
                    </div>
                    {cur.note && <div className="mt-1 text-sm text-amber-200">{cur.note}</div>}
                  </div>
                  <div className="flex shrink-0 gap-1">
                    <NavBtn label="Buổi trước" disabled={!prev} onClick={() => prev && setSel(prev.no)}><ChevronLeft size={18} aria-hidden /></NavBtn>
                    <NavBtn label="Buổi sau" disabled={!next} onClick={() => next && setSel(next.no)}><ChevronRight size={18} aria-hidden /></NavBtn>
                  </div>
                </div>
                {"topic" in cur && (
                  <label className="block">
                    <span className="mb-1 flex items-center gap-2 text-sm font-medium text-slate-200">Nội dung buổi {saved && <span className="text-xs text-emerald-300">✓ Đã lưu</span>}</span>
                    <Input key={`${cur.id}:${cur.topic ?? ""}`} defaultValue={cur.topic ?? ""} placeholder="Chưa ghi nội dung. Gõ vào đây, rời ô là tự lưu…" onBlur={(e) => saveTopic(e.target.value)} />
                  </label>
                )}
              </>
            ) : (
              <div className="text-sm text-slate-300">
                {sessions.length === 0 ? "Lớp chưa có buổi học nào." : dated.length === 0 ? "Các buổi chưa có ngày." : "Chưa chọn được buổi."}{" "}
                Thêm lịch học cố định ở <button type="button" className="font-medium text-cyan-300 underline" onClick={() => go("cai-dat")}>Cài đặt lớp</button> để app tự xếp ngày.
              </div>
            )}
          </div>
          <AttendancePanel
            cur={cur}
            today={today}
            att={att}
            total={total}
            onQr={() => setQr(true)}
            onManual={() => go("diem-danh")}
          />
        </div>

        {/* Việc khác của buổi: nút nhỏ, không tranh chỗ với nút chính */}
        <div className="flex flex-wrap items-center gap-2 border-t border-white/10 pt-3">
          <QuickLink icon={Dices} label="Gọi tên ngẫu nhiên" href={`/len-lop?lop=${cls.id}`} />
          <QuickBtn icon={Presentation} label="Thuyết trình" onClick={() => go("thuyet-trinh")} />
          <QuickBtn icon={FileText} label="Bài tập & Form" onClick={() => go("bai-tap")} />
          <QuickBtn icon={Megaphone} label="Bảng tin lớp" onClick={() => go("bang-tin")} />
          <QuickLink icon={MonitorPlay} label="Tương tác (bình chọn, câu đố)" href={`/tuong-tac?lop=${cls.id}`} />
          <span className="ml-auto empty:hidden"><NoticeAiButton classId={cls.id} /></span>
        </div>
      </Card>

      <div className="grid gap-3 lg:grid-cols-2">
        {/* Nhóm thuyết trình */}
        <Section icon={Presentation} title={cur ? `Thuyết trình buổi ${cur.no}` : "Thuyết trình"} action={<SmallLink onClick={() => go("thuyet-trinh")}>Xếp lịch, chấm điểm</SmallLink>}>
          {presenting.length === 0 ? (
            <p className="text-sm text-slate-400">Chưa có nhóm nào xếp thuyết trình buổi này.</p>
          ) : (
            <ul className="space-y-2">
              {presenting.map((g) => {
                const members = (byGroup.get(g.id) ?? []).slice().sort((a, b) => (a.id === g.leader_id ? -1 : b.id === g.leader_id ? 1 : a.students.student_code.localeCompare(b.students.student_code, "vi", { numeric: true })));
                return (
                  <li key={g.id} className="rounded-xl border border-white/10 bg-white/[0.02] p-3">
                    <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                      <span className="font-semibold text-slate-50">{g.name}</span>
                      <Badge tone={g.kind === "TT" ? "violet" : "blue"}>{g.kind === "TT" ? "Giữa kỳ" : "Cuối kỳ"}</Badge>
                      <span className="text-xs text-slate-400">{members.length} thành viên</span>
                    </div>
                    <div className="mt-0.5 text-sm text-slate-200">{g.topic ? <>Đề tài: <b className="font-medium text-slate-50">{g.topic}</b></> : <span className="text-slate-400">Chưa ghi đề tài</span>}</div>
                    {members.length > 0 ? (
                      <ul className="mt-2 grid gap-x-3 gap-y-0.5 text-sm sm:grid-cols-2">
                        {members.map((e) => (
                          <li key={e.id} className="flex min-w-0 items-center gap-1.5">
                            {e.id === g.leader_id ? <Crown size={13} className="shrink-0 text-amber-300" aria-label="Nhóm trưởng" /> : <span className="w-[13px] shrink-0" aria-hidden />}
                            <span className={cx("truncate", e.id === g.leader_id ? "font-semibold text-slate-50" : "text-slate-200")}>{e.students.full_name}</span>
                            <span className="shrink-0 font-mono text-[11px] text-slate-400">{e.students.student_code}</span>
                          </li>
                        ))}
                      </ul>
                    ) : <p className="mt-1 text-xs text-slate-400">Chưa xếp sinh viên vào nhóm này.</p>}
                  </li>
                );
              })}
            </ul>
          )}
        </Section>

        {/* Bài tập đang mở */}
        <Section icon={FileText} title="Bài tập đang mở" action={<SmallLink onClick={() => go("bai-tap")}>Mở Bài tập & Form</SmallLink>}>
          {openAsg.length === 0 ? (
            <p className="text-sm text-slate-400">Không có bài nào đang mở nhận bài.{drafts ? ` ${drafts} bài chưa công bố.` : ""}</p>
          ) : (
            <ul className="space-y-2">
              {openAsg.map((a) => {
                const d = dueIn(a.due_at, now);
                const gp = groupProgress(a.kind, enrollments, who.get(a.id) ?? new Set());
                const done = gp ? gp.done : counts.get(a.id) ?? 0;
                const total = gp ? gp.total : enrollments.length;
                return (
                  <li key={a.id}>
                    <button type="button" onClick={() => go("bai-tap")} className="tap w-full rounded-xl border border-white/10 bg-white/[0.02] p-3 text-left hover:border-[#0f766e]/50 hover:bg-[#0f766e]/[0.04]">
                      <div className="flex items-start gap-2">
                        <span className="min-w-0 flex-1 font-medium text-slate-50">{a.title}</span>
                        {a.mode !== "offline" && <span className="shrink-0 text-sm tabular-nums text-slate-200">{done}/{total}{gp ? " nhóm" : ""} đã nộp</span>}
                      </div>
                      <div className="mt-0.5 text-xs text-slate-400">
                        {a.due_at ? <>Hạn {vnDateTime(a.due_at)}{d && <span className={cx("ml-1", d.late ? "text-rose-300" : "text-amber-200")}>({d.text})</span>}</> : "Không có hạn"}
                        {a.mode === "offline" && " · nộp trên lớp"}
                      </div>
                      {a.mode !== "offline" && total > 0 && (
                        <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-white/10" aria-hidden><div className="h-full rounded-full bg-[#0f766e]" style={{ width: `${Math.min(100, (done / total) * 100)}%` }} /></div>
                      )}
                    </button>
                  </li>
                );
              })}
              {drafts > 0 && <li className="text-xs text-slate-400">Còn {drafts} bài chưa công bố.</li>}
            </ul>
          )}
        </Section>

        {/* Cần để ý */}
        <Section icon={AlertTriangle} title="Cần để ý">
          {alerts.length === 0 ? (
            <p className="text-sm text-slate-400">Lớp không còn việc tồn. 🎉</p>
          ) : (
            <ul className="space-y-1.5">
              {alerts.map((x) => (
                <li key={x.key}>
                  <button type="button" onClick={() => go(x.tab)} className="tap flex min-h-11 w-full items-center gap-2 rounded-xl border border-white/10 bg-white/[0.02] px-3 py-2 text-left text-sm hover:border-[#0f766e]/50 hover:bg-[#0f766e]/[0.04]">
                    <x.icon size={16} className={cx("shrink-0", x.tone)} aria-hidden />
                    <span className="min-w-0 flex-1 text-slate-100">{x.text}</span>
                    <ChevronRight size={16} className="shrink-0 text-slate-400" aria-hidden />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Section>

        {/* Tin đang ghim + sĩ số */}
        <Section icon={Users} title="Lớp" action={<SmallLink onClick={() => go("sv")}>Danh sách</SmallLink>}>
          <div className="flex flex-wrap gap-2 text-sm">
            <Badge>{total} sinh viên</Badge>
            <Badge tone="violet">{groups.filter((g) => g.kind === "TT").length} nhóm giữa kỳ</Badge>
            {groups.some((g) => g.kind === "CK") && <Badge tone="blue">{groups.filter((g) => g.kind === "CK").length} nhóm cuối kỳ</Badge>}
          </div>
          {pinned && (
            <button type="button" onClick={() => go("bang-tin")} className="tap mt-2 block w-full rounded-xl border border-amber-300/30 bg-amber-400/[0.06] p-3 text-left text-sm hover:border-amber-300/60">
              <span className="mb-0.5 flex items-center gap-1 text-xs font-medium text-amber-200"><Pin size={12} aria-hidden /> Tin đang ghim trên bảng tin</span>
              <span className="line-clamp-3 whitespace-pre-line text-slate-100">{pinned.body}</span>
            </button>
          )}
        </Section>
      </div>

      {qr && cur && (
        <QrProjector cls={cls} session={cur} total={total} onPortal={onPortal} onClose={() => { setQr(false); loadAtt(); }} />
      )}
    </div>
  );
}

const isOpen = (a: Asg, now = Date.now()) => a.published && (!a.due_at || new Date(a.due_at).getTime() > now - 86_400_000);

function schedFor(s: Sess, schedules: ScheduleRow[]) {
  return s.date ? schedules.find((x) => x.weekday === weekdayOf(s.date!)) : undefined;
}
function slotOf(s: Sess, schedules: ScheduleRow[]) {
  const own = s.start_time || s.period_from;
  const src = own ? s : schedFor(s, schedules);
  if (!src) return "";
  return slotText({ period_from: src.period_from ?? null, period_to: src.period_to ?? null, start_time: src.start_time ?? null, end_time: src.end_time ?? null, room: null });
}
const roomOf = (s: Sess, schedules: ScheduleRow[]) => schedFor(s, schedules)?.room ?? null;

function Section({ icon: Icon, title, action, children }: { icon: typeof Inbox; title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <Card className="space-y-2.5 p-4">
      <h3 className="flex items-center gap-2 font-semibold text-slate-50">
        <Icon size={17} className="shrink-0 text-[#0f766e]" aria-hidden />
        <span className="min-w-0 flex-1">{title}</span>
        {action}
      </h3>
      {children}
    </Card>
  );
}

function SmallLink({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" onClick={onClick} className="tap inline-flex min-h-8 shrink-0 items-center gap-0.5 rounded-lg border border-white/15 px-2 text-xs font-medium text-[#0f766e] hover:border-[#0f766e]/50 hover:bg-[#0f766e]/[0.06]">
      {children} <ChevronRight size={13} aria-hidden />
    </button>
  );
}

function NavBtn({ label, disabled, onClick, children }: { label: string; disabled?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" aria-label={label} title={label} disabled={disabled} onClick={onClick}
      className="tap grid h-10 w-10 place-items-center rounded-lg border border-white/15 text-slate-200 hover:border-[#0f766e]/50 hover:bg-[#0f766e]/[0.06] disabled:opacity-35 disabled:hover:border-white/15 disabled:hover:bg-transparent">
      {children}
    </button>
  );
}

const quickCls = "tap inline-flex min-h-10 items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.02] px-3.5 text-[13px] font-medium text-slate-100 hover:border-[#0f766e]/60 hover:bg-[#0f766e]/[0.06]";
function QuickBtn({ icon: Icon, label, onClick }: { icon: typeof Inbox; label: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className={quickCls}>
      <Icon size={16} className="text-[var(--accent)]" aria-hidden />{label}
    </button>
  );
}
function QuickLink({ icon: Icon, label, href }: { icon: typeof Inbox; label: string; href: string }) {
  return (
    <Link href={href} className={quickCls}>
      <Icon size={16} className="text-[var(--accent)]" aria-hidden />{label}
    </Link>
  );
}

/** Ô điểm danh: vòng tỉ lệ có mặt + một nút chính thật to (Chiếu QR), điểm danh tay là nút phụ. */
function AttendancePanel({ cur, today, att, total, onQr, onManual }: { cur: Sess | null; today: string; att: { present: number; marked: number } | null; total: number; onQr: () => void; onManual: () => void }) {
  const past = !!cur?.date && cur.date <= today;
  const done = past && !!att && att.marked > 0;
  const pct = done && total ? Math.min(1, att!.present / total) : 0;
  const R = 34;
  const C = 2 * Math.PI * R;
  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-[#0f766e]/25 bg-[#0f766e]/[0.06] p-4">
      <div className="flex items-center gap-4">
        <svg viewBox="0 0 80 80" className="h-20 w-20 shrink-0 -rotate-90" aria-hidden>
          <circle cx="40" cy="40" r={R} fill="none" strokeWidth="7" className="stroke-white/10" />
          <circle cx="40" cy="40" r={R} fill="none" strokeWidth="7" strokeLinecap="round" stroke="var(--accent)" strokeDasharray={C} strokeDashoffset={C * (1 - pct)} className="transition-[stroke-dashoffset] duration-300 ease-out" />
        </svg>
        <div className="min-w-0">
          <p className="text-xs font-medium text-[var(--ink-3)]">Điểm danh buổi {cur?.no ?? "–"}</p>
          {done ? (
            <p className="text-[26px] leading-tight font-semibold tracking-[-0.02em] text-[var(--ink)] tabular-nums">
              {att!.present}<span className="text-base font-normal text-[var(--ink-3)]">/{total} có mặt</span>
            </p>
          ) : (
            <p className={cx("text-lg leading-snug font-semibold", past ? "text-amber-200" : "text-[var(--ink-2)]")}>{past ? "Chưa điểm danh" : cur?.date ? "Buổi chưa tới" : "Chưa có ngày"}</p>
          )}
        </div>
      </div>
      <button
        type="button"
        onClick={onQr}
        disabled={!cur}
        className="tap inline-flex min-h-14 w-full items-center justify-center gap-2 rounded-xl bg-[#0f766e] px-4 text-base font-semibold text-[#fff] shadow-[0_12px_30px_-12px_rgba(15,118,110,0.7)] transition-[transform,background-color] duration-200 hover:-translate-y-0.5 hover:bg-[#115e59] active:translate-y-0 disabled:bg-[#b9bcc2] disabled:shadow-none motion-reduce:hover:translate-y-0"
      >
        <QrCode size={20} aria-hidden /> Chiếu QR điểm danh
      </button>
      <button type="button" onClick={onManual} className="tap inline-flex min-h-10 items-center justify-center gap-1.5 rounded-lg text-sm font-medium text-[var(--accent)] hover:bg-[#0f766e]/[0.07]">
        <ListChecks size={16} aria-hidden /> Điểm danh tay
      </button>
    </div>
  );
}
