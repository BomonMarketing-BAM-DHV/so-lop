"use client";
import { ArrowDown, ArrowUp, ArrowUpDown, ArrowLeft, BadgeCheck, CalendarDays, ChevronDown, FileText, Inbox, LayoutList, Library, ListChecks, Megaphone, Phone, Presentation, Settings, Sheet, Sun, UserCheck, Users, UsersRound } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { sb, viError } from "@/lib/supabase/client";
import { memoGen, peek, remember } from "@/lib/swr";
import { dmy, scheduleSummary, todayVN } from "@/lib/schedule";
import type { ClassRow, Enrollment, GradeRow, Group, ScheduleRow } from "@/lib/types";
import { SEM_KEY } from "./class-hub";
import { AssignmentsTab } from "./assignments-tab";
import { AttendanceTab } from "./attendance-tab";
import { ConfirmTab } from "./confirm-tab";
import { GradeGrid } from "./grade-grid";
import { RequestsTab } from "./requests-tab";
import { SessionsTab } from "./sessions-tab";
import { CourseLibraryTab } from "./course-library-tab";
import { PresentationsTab } from "./presentations-tab";
import { PostsTab } from "./class-posts";
import { ProgressTab } from "./class-progress";
import { SettingsTab } from "./settings-tab";
import { ClassSectionsTab } from "./class-sections";
import { ClassTabsEditor } from "./class-tabs-editor";
import { applyTabs, useTabPrefs } from "@/lib/class-layout";
import { CLASS_GROUPS, CLASS_TABS, firstTabOf, groupOf } from "@/lib/class-nav";
import { isTyping } from "./hotkeys";
import { ClassNav } from "./class-nav";
import { ClassToday } from "./class-today";
import { nextLabel, SessionProgressBar } from "./session-progress";
import { sessionProgress } from "@/lib/session-progress";
import { ClassGroupsTab } from "./class-groups-tab";
import { RosterImport } from "./roster-import";
import { AccountCell, useAccounts } from "./student-accounts";
import { HocGhepBadge, HocGhepCard } from "./hoc-ghep";
import { loadHocGhep, type HocGhep } from "@/lib/hoc-ghep";
import { AttendanceCell, useClassAtt, type AttWarn } from "./attendance-strip";
import { absencesLeft, attSortValue, readPhonePref, summarize, writePhonePref, type AttSummary } from "@/lib/att-summary";
import { withDefaults } from "@/lib/grading/config";
import { Badge, Button, Card, cx, ErrorText, Spinner } from "./ui";
import { CoverArt, CoverButton } from "./ui/cover";
import { coverHint } from "@/lib/covers";
import { byVnName } from "@/lib/vn-name";
import { xhWord } from "@/lib/xung-ho";

type Cls = ClassRow & {
  semesters: { code: string; term: string | null; academic_years: { name: string } | null } | null;
  class_schedules: ScheduleRow[];
  sessions?: { id: string; no: number; date: string | null }[];
  session_moves?: { session_id: string; kind: string }[] | null;
};
const TABS = CLASS_TABS;
const TAB_ICONS: Record<string, typeof Users> = {
  "hom-nay": Sun, nhom: UsersRound, diem: Sheet, sv: Users, "diem-danh": UserCheck, buoi: CalendarDays, "hoc-lieu": Library, "thuyet-trinh": Presentation, "bang-tin": Megaphone, "bai-tap": FileText,
  don: Inbox, "xac-nhan": BadgeCheck, "tien-trinh": ListChecks, "muc-rieng": LayoutList, "cai-dat": Settings,
};

type ClassBundle = { cls: Cls; enrollments: Enrollment[]; groups: Group[]; grades: GradeRow[]; pending: number };

const byCode = (a: Enrollment, b: Enrollment) => a.students.student_code.localeCompare(b.students.student_code, "vi", { numeric: true });

export function ClassView({ classId }: { classId: string }) {
  // ?tab=diem-danh / cai-dat … (link từ Dashboard "Hôm nay", lịch hạn nộp điểm)
  const [tab, setTab] = useState<string>(() => {
    if (typeof window === "undefined") return "hom-nay";
    const raw = new URLSearchParams(window.location.search).get("tab");
    const t = raw === "theo-doi" ? "diem-danh" : raw; // thẻ Sổ theo dõi cũ đã gộp vào Điểm danh (22/12/2026)
    return TABS.some((x) => x.key === t) ? t! : "hom-nay"; // mở lớp: trang Hôm nay (24/12/2026)
  });
  // Mục mở gần nhất của từng nhóm việc: bấm lại nhóm thì về đúng mục đó
  const lastInGroup = useRef<Record<string, string>>({});
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || isTyping(e.target) || document.querySelector("dialog[open]")) return;
      const i = Number(e.key) - 1;
      if (Number.isInteger(i) && i >= 0 && i < CLASS_GROUPS.length) {
        e.preventDefault();
        // Phím 1–5: bấm nút nhóm việc tương ứng (components/class-nav.tsx)
        document.querySelector<HTMLButtonElement>(`[data-class-group="${CLASS_GROUPS[i].key}"]`)?.click();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  const go = useCallback((t: string) => {
    lastInGroup.current[groupOf(t)] = t;
    setTab(t);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, []);
  // Mở lại lớp vừa xem: hiện ngay bản đã nhớ (lib/swr.ts), tải bản mới ở nền. Sửa điểm / danh sách là xoá bộ nhớ.
  const [boot] = useState(() => peek<ClassBundle>(`lop:${classId}`));
  const [cls, setCls] = useState<Cls | null>(boot?.cls ?? null);
  const [enrollments, setEnrollments] = useState<Enrollment[]>(boot?.enrollments ?? []);
  const [groups, setGroups] = useState<Group[]>(boot?.groups ?? []);
  const [grades, setGrades] = useState<Map<string, GradeRow>>(() => new Map((boot?.grades ?? []).map((r) => [r.enrollment_id, r])));
  // Học ghép (0041): bạn của lớp này học ở lớp khác / bạn lớp khác sang học ở đây
  const [hocGhep, setHocGhep] = useState<Map<string, HocGhep>>(new Map());
  const reloadHocGhep = useCallback(async () => setHocGhep(await loadHocGhep(classId)), [classId]);
  // Bạn học ghép ở lớp khác thì không điểm danh ở lớp này
  const attEnrollments = useMemo(() => enrollments.filter((e) => hocGhep.get(e.id)?.role !== "home"), [enrollments, hocGhep]);
  const [err, setErr] = useState("");
  const [loading, setLoading] = useState(!boot);
  const [pending, setPending] = useState(boot?.pending ?? 0);
  const tabPrefs = useTabPrefs();
  const [editTabs, setEditTabs] = useState(false);
  const accounts = useAccounts(classId, tab === "sv" ? enrollments.length : -1);

  // Tab Sinh viên: cột Chuyên cần (dãy chấm theo buổi). Bạn học ghép ở lớp khác lấy điểm danh ở lớp đó.
  const attSource = useCallback((id: string) => {
    const h = hocGhep.get(id);
    return h?.role === "home" ? { classId: h.otherClassId, enrollmentId: h.otherEnrollmentId } : { classId, enrollmentId: id };
  }, [hocGhep, classId]);
  const attClassIds = useMemo(() => [classId, ...[...hocGhep.values()].filter((h) => h.role === "home").map((h) => h.otherClassId)], [classId, hocGhep]);
  const classAtt = useClassAtt(attClassIds, tab === "sv" && enrollments.length > 0);
  const attSummary = useMemo(() => {
    const m = new Map<string, AttSummary>();
    if (!classAtt.map) return m;
    const today = todayVN();
    for (const e of enrollments) {
      const src = attSource(e.id);
      const a = classAtt.map.get(src.classId);
      if (a) m.set(e.id, summarize(a, src.enrollmentId, today));
    }
    return m;
  }, [classAtt.map, enrollments, attSource]);
  // Mặc định ABC theo tên (danh sách lớp đã xếp sẵn theo byVnName); bấm MSSV để xếp theo mã.
  const [svSort, setSvSort] = useState<"name" | "code" | "att-asc" | "att-desc">("name");
  const svRows = useMemo(() => {
    if (svSort === "name") return enrollments;
    if (svSort === "code") return [...enrollments].sort(byCode);
    const dir = svSort === "att-asc" ? 1 : -1;
    return [...enrollments].sort((a, b) => {
      const x = attSortValue(attSummary.get(a.id)), y = attSortValue(attSummary.get(b.id));
      if (x === y) return byVnName(a, b);
      if (!Number.isFinite(x)) return 1; // chưa có buổi nào: luôn ở cuối
      if (!Number.isFinite(y)) return -1;
      return (x - y) * dir;
    });
  }, [enrollments, attSummary, svSort]);
  // Cột SĐT: mặc định ẩn khi cả lớp không có số; thầy bật / tắt, lưu theo lớp trên trình duyệt này.
  const [phonePref, setPhonePref] = useState<boolean | null>(() => (typeof window === "undefined" ? null : readPhonePref(classId)));
  const hasPhone = enrollments.some((e) => e.students.phone);
  const showPhone = phonePref ?? hasPhone;

  const loadGrades = useCallback(async () => {
    const { data, error } = await sb().from("v_grades").select("*").eq("class_id", classId);
    if (error) return setErr(viError(error));
    setGrades(new Map((data as GradeRow[]).map((r) => [r.enrollment_id, r])));
    return data as GradeRow[];
  }, [classId]);

  const loadGroups = useCallback(async () => {
    const { data, error } = await sb().from("class_groups").select("id, kind, name, topic, score, leader_id, present_session").eq("class_id", classId);
    if (error) return setErr(viError(error));
    setGroups(data as Group[]);
    return data as Group[];
  }, [classId]);

  const loadEnrollments = useCallback(async () => {
    const { data, error } = await sb()
      .from("enrollments")
      .select("id, student_id, tt_group_id, ck_group_id, tt_pct, ck_pct, bonus_kk, minus_pts, note, students(student_code, full_name, phone)")
      .eq("class_id", classId);
    if (error) return setErr(viError(error));
    // Mọi tab của lớp (Sinh viên, Điểm danh, Bảng điểm…) dùng chung thứ tự này: ABC theo tên kiểu Việt Nam.
    const list = (data as unknown as Enrollment[]).sort(byVnName);
    setEnrollments(list);
    return list;
  }, [classId]);
  const reloadGrades = useCallback(async () => void (await loadGrades()), [loadGrades]);
  const reloadGroups = useCallback(async () => void (await loadGroups()), [loadGroups]);
  const reloadEnrollments = useCallback(async () => void (await loadEnrollments()), [loadEnrollments]);

  useEffect(() => {
    const key = `lop:${classId}`;
    (async () => {
      if (!peek(key)) setLoading(true);
      const g = memoGen();
      const { data, error } = await sb()
        .from("classes")
        .select("id, semester_id, section_code, label, school, school_id, start_date, end_date, session_total, grading, portal, exam_date, exam_form, grade_due_override, dept_section_id, library_id, courses(id, code, name), semesters(code, term, academic_years(name)), class_schedules(id, weekday, period_from, period_to, start_time, end_time, room), sessions(id, no, date), session_moves(session_id, kind)")
        .eq("id", classId)
        .maybeSingle();
      if (error) setErr(viError(error));
      setCls((data as unknown as Cls) ?? null);
      // Quay về Trung tâm lớp học thì mở đúng học kỳ của lớp này
      if (data) localStorage.setItem(SEM_KEY, (data as unknown as Cls).semester_id);
      const [en, gr, gd, , pd] = await Promise.all([
        loadEnrollments(),
        loadGroups(),
        loadGrades(),
        reloadHocGhep(),
        sb().from("requests").select("id", { count: "exact", head: true }).eq("class_id", classId).eq("status", "pending").then(({ count }) => {
          setPending(count ?? 0);
          return count ?? 0;
        }),
      ]);
      setLoading(false);
      if (data && en && gr && gd) remember(key, { cls: data as unknown as Cls, enrollments: en, groups: gr, grades: gd, pending: pd } satisfies ClassBundle, g);
    })();
  }, [classId, loadEnrollments, loadGroups, loadGrades, reloadHocGhep]);

  async function savePortal(patch: Record<string, unknown>) {
    if (!cls) return false;
    const portal = { ...cls.portal, ...patch };
    const { error } = await sb().from("classes").update({ portal }).eq("id", cls.id);
    if (error) {
      setErr(viError(error));
      return false;
    }
    setCls({ ...cls, portal });
    return true;
  }

  const visibleTabs = applyTabs(TABS, tabPrefs, { keep: tab }).map((t) => ({
    key: t.key,
    label: t.label,
    icon: TAB_ICONS[t.key],
    badge: t.key === "don" && pending > 0 ? <Badge tone="amber">{pending}</Badge> : undefined,
  }));

  if (loading) return <ClassLoading id={classId} />;
  if (!cls) return <ErrorText>{err || `Không tìm thấy lớp, hoặc ${xhWord()} không có quyền xem lớp này.`}</ErrorText>;

  // Cảnh báo vắng: theo trạng thái chuyên cần của Bảng điểm (ngưỡng "rớt" trong Cài đặt điểm của lớp).
  const gcfg = withDefaults(cls.grading);
  const attWarn = (id: string): AttWarn => {
    const g = grades.get(id);
    if (!g) return null;
    const absent = Number(g.absent_n), ok = Number(g.absent_ok), ko = Number(g.absent_ko);
    const why = `Vắng ${absent} buổi (${ok} có phép, ${ko} không phép). Vắng từ ${Math.round(gcfg.rot * 100)}% số buổi là rớt môn.`;
    if (g.attendance_status === "Rớt môn") return { tone: "rose", text: "Vắng quá ngưỡng", detail: why };
    if (hocGhep.get(id)?.role === "home") return null; // ngưỡng theo lớp học ghép, không tính lại ở đây
    const left = absencesLeft(absent, gcfg.mau_so === "marked" ? g.sessions_held : cls.session_total, gcfg.rot);
    return left === 1 ? { tone: "amber", text: "Vắng thêm 1 buổi là rớt", detail: why } : null;
  };
  const warnCounts = enrollments.map((e) => attWarn(e.id)?.tone);
  function openGroup(g: string) {
    const t = firstTabOf(g, visibleTabs.map((x) => x.key), lastInGroup.current[g]);
    if (t) go(t);
  }
  const overLimit = warnCounts.filter((t) => t === "rose").length;
  const nearLimit = warnCounts.filter((t) => t === "amber").length;

  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <Link href="/" className="inline-flex items-center gap-1 text-sm text-cyan-300 hover:underline"><ArrowLeft size={14} /> Trung tâm lớp học</Link>
        <ClassHeader cls={cls} students={enrollments.length} compact={tab !== "hom-nay"} />
      </div>

      <ClassNav
        active={tab}
        items={visibleTabs}
        onSelect={go}
        onGroup={openGroup}
        onCustomize={() => setEditTabs(true)}
        groupBadges={pending > 0 ? { sv: <Badge tone="amber">{pending}</Badge> } : undefined}
      />
      {editTabs && <ClassTabsEditor tabs={TABS} prefs={tabPrefs} onClose={() => setEditTabs(false)} />}

      <ErrorText>{err}</ErrorText>

      {tab === "hom-nay" && (
        <ClassToday cls={cls} schedules={cls.class_schedules ?? []} enrollments={enrollments} grades={grades} go={go} onPortal={savePortal} />
      )}
      {tab === "nhom" && (
        <ClassGroupsTab cls={cls} enrollments={enrollments} setEnrollments={setEnrollments} groups={groups} setGroups={setGroups}
          reloadGroups={reloadGroups} reloadEnrollments={reloadEnrollments} reloadGrades={reloadGrades} onPortal={savePortal} go={go} />
      )}

      {tab === "diem" && enrollments.length === 0 && (
        <Card className="flex flex-col items-center gap-3 px-4 py-8 text-center">
          <span className="grid h-12 w-12 place-items-center rounded-2xl bg-cyan-400/10 text-cyan-200"><Users size={22} aria-hidden /></span>
          <div>
            <div className="text-base font-semibold text-slate-50">Lớp chưa có sinh viên</div>
            <p className="mt-1 text-sm text-slate-300">Nhập danh sách từ file Excel của trường, bảng điểm sẽ hiện ra ở đây.</p>
          </div>
          <Button onClick={() => go("sv")}><Users size={16} aria-hidden /> Nhập danh sách sinh viên</Button>
        </Card>
      )}
      {tab === "diem" && enrollments.length > 0 && (
        <GradeGrid
          cls={cls}
          enrollments={enrollments}
          setEnrollments={setEnrollments}
          groups={groups}
          setGroups={setGroups}
          grades={grades}
          hocGhep={hocGhep}
          reloadGrades={reloadGrades}
          reloadGroups={reloadGroups}
          reloadEnrollments={reloadEnrollments}
          onPortal={savePortal}
        />
      )}

      {tab === "diem-danh" && enrollments.length > attEnrollments.length && (
        <p className="rounded-xl border border-amber-400/30 bg-amber-500/10 px-3 py-2 text-sm text-amber-100">
          {enrollments.length - attEnrollments.length} bạn học ghép ở lớp khác ({[...new Set([...hocGhep.values()].filter((h) => h.role === "home").map((h) => h.otherCode))].join(", ")}) nên không có trong danh sách điểm danh ở đây; điểm danh ở lớp đó.
        </p>
      )}
      {tab === "diem-danh" && <AttendanceTab cls={cls} enrollments={attEnrollments} onChanged={reloadGrades} onPortal={savePortal} />}
      {tab === "buoi" && <SessionsTab cls={cls} />}
      {tab === "hoc-lieu" && <CourseLibraryTab cls={cls} onLinked={(id) => setCls({ ...cls, library_id: id })} />}
      {tab === "thuyet-trinh" && (
        <PresentationsTab cls={cls} enrollments={enrollments} onChanged={() => { reloadGrades(); reloadGroups(); }} onPortal={savePortal} />
      )}
      {tab === "bang-tin" && <PostsTab cls={cls} />}
      {tab === "muc-rieng" && <ClassSectionsTab classId={cls.id} />}
      {tab === "tien-trinh" && (
        <ProgressTab cls={cls} enrollments={enrollments} grades={grades} go={go}
          onPortalOpen={() => savePortal({ open: true })} />
      )}
      {tab === "bai-tap" && <AssignmentsTab cls={cls} enrollments={enrollments} onChanged={reloadGrades} />}
      {tab === "don" && <RequestsTab cls={cls} enrollments={enrollments} onChanged={reloadGrades} onPending={setPending} />}
      {tab === "xac-nhan" && <ConfirmTab cls={cls} enrollments={enrollments} grades={grades} />}
      {tab === "cai-dat" && (
        <SettingsTab
          cls={cls}
          onSaved={(patch) => {
            setCls((c) => (c ? { ...c, ...patch } : c));
            if ("grading" in patch || "session_total" in patch) reloadGrades();
          }}
          sessionsNeedReload={reloadGrades}
        />
      )}

      {tab === "sv" && <ErrorText>{accounts.err}</ErrorText>}
      {tab === "sv" && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_380px]">
          <div className="min-w-0 space-y-2">
          {enrollments.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-300">
              {overLimit > 0 && <Badge tone="rose">{overLimit} bạn vắng quá ngưỡng</Badge>}
              {nearLimit > 0 && <Badge tone="amber">{nearLimit} bạn vắng thêm 1 buổi là rớt</Badge>}
              {classAtt.err != null && <span className="text-rose-300">Chưa đọc được điểm danh: {viError(classAtt.err)}</span>}
              <span className="ml-auto flex items-center gap-2">
                <label className="flex items-center gap-1 sm:hidden">
                  <span className="text-slate-400">Sắp xếp</span>
                  <select value={svSort} onChange={(ev) => setSvSort(ev.target.value as typeof svSort)}
                    className="min-h-9 rounded-lg bg-white/[0.04] px-2 text-xs text-slate-100 ring-1 ring-inset ring-white/10">
                    <option value="name">Tên (ABC)</option>
                    <option value="code">MSSV</option>
                    <option value="att-asc">Chuyên cần thấp trước</option>
                    <option value="att-desc">Chuyên cần cao trước</option>
                  </select>
                </label>
                <button type="button" onClick={() => { writePhonePref(classId, !showPhone); setPhonePref(!showPhone); }}
                  aria-pressed={showPhone}
                  className="inline-flex min-h-9 items-center gap-1 rounded-lg px-2.5 text-xs text-slate-200 ring-1 ring-inset ring-white/15 hover:bg-white/[0.05]">
                  <Phone size={13} aria-hidden /> {showPhone ? "Ẩn SĐT" : "Hiện SĐT"}
                </button>
              </span>
            </div>
          )}
          {/* Điện thoại: danh sách thẻ, không phải kéo ngang bảng */}
          <Card dense className="overflow-hidden sm:hidden">
            <ul className="divide-y divide-white/[0.06]">
              {svRows.map((e, i) => (
                <li key={e.id} className="flex items-start gap-3 px-3 py-2.5">
                  <span className="w-6 shrink-0 pt-0.5 text-right text-xs text-slate-400 tabular-nums">{i + 1}</span>
                  <div className="min-w-0 flex-1">
                    <div className="font-medium text-slate-50">{e.students.full_name}</div>
                    {hocGhep.has(e.id) && <div className="mt-0.5"><HocGhepBadge h={hocGhep.get(e.id)} /></div>}
                    <div className="flex flex-wrap gap-x-2 text-xs text-slate-400">
                      <span className="font-mono">{e.students.student_code}</span>
                      {showPhone && e.students.phone && <a href={`tel:${e.students.phone}`} className="text-cyan-300">{e.students.phone}</a>}
                    </div>
                    <div className="mt-1"><AttendanceCell s={attSummary.get(e.id)} warn={attWarn(e.id)} compact /></div>
                    <div className="mt-1.5"><AccountCell e={e} activated={accounts.acc.get(e.id)} onReset={accounts.load} onError={accounts.setErr} /></div>
                  </div>
                </li>
              ))}
              {enrollments.length === 0 && <li className="p-6 text-center text-sm text-slate-400">Chưa có sinh viên.</li>}
            </ul>
          </Card>
          <Card dense className="hidden overflow-hidden sm:block">
            <div className="max-h-[70dvh] overflow-auto">
              <table className="w-full min-w-[46rem] text-sm">
                <thead className="sticky top-0 z-10 bg-galaxy-panel text-left text-xs text-slate-300">
                  <tr>
                    <th className="px-3 py-2">#</th>
                    <th className="px-3 py-2">
                      <button type="button" onClick={() => setSvSort("code")} className={cx("inline-flex items-center gap-1", svSort === "code" && "text-slate-50")}>MSSV</button>
                    </th>
                    <th className="px-3 py-2">
                      <button type="button" onClick={() => setSvSort("name")} title="Xếp ABC theo tên" className={cx("inline-flex items-center gap-1", svSort === "name" && "text-slate-50")}>Họ tên</button>
                    </th>
                    <th className="px-3 py-2">
                      <button type="button" title="Bấm để sắp xếp theo tỉ lệ có mặt"
                        onClick={() => setSvSort((v) => (v === "att-asc" ? "att-desc" : v === "att-desc" ? "name" : "att-asc"))}
                        className={cx("inline-flex items-center gap-1", svSort.startsWith("att") && "text-slate-50")}>
                        Chuyên cần
                        {svSort === "att-asc" ? <ArrowUp size={12} aria-label="thấp trước" /> : svSort === "att-desc" ? <ArrowDown size={12} aria-label="cao trước" /> : <ArrowUpDown size={12} className="opacity-60" aria-hidden />}
                      </button>
                    </th>
                    <th className="px-3 py-2">Cổng sinh viên</th>
                    {showPhone && <th className="px-3 py-2">SĐT</th>}
                  </tr>
                </thead>
                <tbody>
                  {svRows.map((e, i) => {
                    const w = attWarn(e.id);
                    return (
                    <tr key={e.id} className={cx("border-t border-white/[0.06] align-top", w?.tone === "rose" && "bg-rose-500/[0.06]")}>
                      <td className="px-3 py-1.5 text-slate-400 tabular-nums">{i + 1}</td>
                      <td className="px-3 py-1.5 font-mono text-xs">{e.students.student_code}</td>
                      <td className="px-3 py-1.5">{e.students.full_name}{hocGhep.has(e.id) && <> <HocGhepBadge h={hocGhep.get(e.id)} /></>}</td>
                      <td className="w-[15rem] px-3 py-1.5"><AttendanceCell s={attSummary.get(e.id)} warn={w} /></td>
                      <td className="px-3 py-1">
                        <AccountCell e={e} activated={accounts.acc.get(e.id)} onReset={accounts.load} onError={accounts.setErr} />
                      </td>
                      {showPhone && <td className="px-3 py-1.5 text-slate-300">{e.students.phone}</td>}
                    </tr>
                    );
                  })}
                  {enrollments.length === 0 && (
                    <tr>
                      <td colSpan={showPhone ? 6 : 5} className="p-6 text-center text-slate-400">Chưa có sinh viên.</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </Card>
          </div>
          <div className="space-y-4">
          <Card className="h-fit p-4">
            <h3 className="mb-3 font-semibold">Nhập thêm từ Excel/CSV</h3>
            <RosterImport
              classId={classId}
              existingCodes={enrollments.map((e) => e.students.student_code)}
              onDone={() => {
                reloadEnrollments();
                reloadGrades();
              }}
            />
          </Card>
          <HocGhepCard cls={cls} enrollments={enrollments} hocGhep={hocGhep}
            onChanged={async () => { await Promise.all([reloadHocGhep(), reloadGrades()]); }} />
          </div>
        </div>
      )}
    </div>
  );
}

/** Tiêu đề lớp: tên môn + mã lớp nổi bật, bên dưới là lưới thông tin (Trường · Năm học & học kỳ · Lịch & phòng · Thời gian). */
/** compact: đang ở nhóm việc khác "Hôm nay" thì thu gọn (dải ảnh thấp, ẩn bảng thông tin, bấm "Chi tiết" để mở) cho nội dung tab lên cao. */
function ClassHeader({ cls, students, compact }: { cls: Cls; students: number; compact?: boolean }) {
  const sem = cls.semesters;
  const sched = scheduleSummary(cls.class_schedules ?? []);
  const range = cls.start_date ? `${dmy(cls.start_date)}${cls.end_date ? ` – ${dmy(cls.end_date)}` : ""}` : "";
  const facts: { label: string; value: React.ReactNode; wide?: boolean }[] = [
    { label: "Trường", value: cls.school || "Chưa ghi trường" },
    { label: "Năm học · Học kỳ", value: [sem?.academic_years?.name, sem?.term ?? sem?.code].filter(Boolean).join(" · ") || "—" },
    { label: "Lịch học & phòng", value: sched || "Chưa có lịch cố định", wide: true },
    { label: "Thời gian", value: [range || "Chưa có ngày bắt đầu", `${cls.session_total} buổi`].join(" · ") },
  ];
  const [open, setOpen] = useState(false);
  const prog = cls.sessions ? sessionProgress(cls.sessions, cls.session_moves, cls.session_total, todayVN()) : null;
  const next = prog && nextLabel(prog);
  return (
    <Card className="group relative overflow-hidden">
      {/* Dải ảnh bìa cùng tông với thẻ lớp ở Trung tâm lớp học (bấm thẻ thì ảnh bìa bay lên thành dải này) */}
      <CoverArt id={cls.id} seed={cls.courses?.code ?? ""} name={cls.courses?.name ?? cls.section_code} size="band" className={cx("h-14 transition-[height] duration-300", compact ? "sm:h-10" : "sm:h-20")}>
        <div className="relative flex h-full items-end p-3 sm:px-5">
          <span className="rounded-full bg-[#000]/25 px-2.5 py-0.5 font-mono text-xs font-semibold tracking-wide">{cls.section_code}</span>
        </div>
      </CoverArt>
      <div className="absolute top-2 right-2 z-[3]">
        <CoverButton id={cls.id} seed={cls.courses?.code ?? ""} name={cls.courses?.name ?? cls.section_code} label={`lớp ${cls.section_code}`} />
      </div>
      <div className="px-4 py-3 sm:px-5 sm:py-4">
      <h1 className="sr-only">{cls.courses?.code} – {cls.courses?.name} · Lớp {cls.section_code}</h1>
      {/* Điện thoại: 2 dòng gọn, bấm "Chi tiết" mới mở đủ thông tin */}
      <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open}
        className={cx("flex w-full items-start gap-2 text-left sm:hidden", open && "mb-3")}>
        <span className="min-w-0 flex-1">
          <span className="block text-lg font-bold leading-snug text-slate-50 line-clamp-2">{cls.courses?.name}</span>
          <span className="block truncate text-sm"><span className="font-mono font-semibold text-cyan-200">{cls.section_code}</span>{cls.label && <span className="text-slate-300"> ({cls.label})</span>}</span>
          <span className="block truncate text-xs text-slate-300">{[`${students} SV`, sched || "Chưa có lịch", sem?.term ?? sem?.code].filter(Boolean).join(" · ")}</span>
        </span>
        <span className="mt-0.5 inline-flex min-h-8 shrink-0 items-center gap-0.5 rounded-lg px-1 text-xs text-cyan-300">{open ? "Thu gọn" : "Chi tiết"}<ChevronDown size={14} className={cx("transition-transform", open && "rotate-180")} aria-hidden /></span>
      </button>

      {/* Máy tính: tên môn + lớp ở hàng trên, sĩ số / số buổi bên phải */}
      <div className="hidden items-start gap-4 sm:flex">
        <div className="min-w-0 flex-1">
          <div className="text-[11px] uppercase tracking-wide text-slate-400">Môn học</div>
          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
            <span className="text-xl font-bold leading-snug text-slate-50">{cls.courses?.name}</span>
            {cls.courses?.code && <span className="rounded-md bg-cyan-400/10 px-1.5 py-0.5 font-mono text-xs text-cyan-200">{cls.courses.code}</span>}
          </div>
          <div className="mt-0.5 text-sm text-slate-300">
            Lớp học phần <span className="font-mono font-semibold text-slate-50">{cls.section_code}</span>
            {cls.label && <span> ({cls.label})</span>}
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {compact && (
            <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open}
              className="tap inline-flex min-h-9 items-center gap-0.5 rounded-lg px-2 text-xs text-cyan-300 hover:bg-white/[0.06]">
              {open ? "Thu gọn" : "Chi tiết"}<ChevronDown size={14} className={cx("transition-transform", open && "rotate-180")} aria-hidden />
            </button>
          )}
          <Stat value={students} label="sinh viên" />
          <Stat value={cls.session_total} label="buổi" />
        </div>
      </div>

      {prog && (
        <div className="mt-3">
          <SessionProgressBar p={prog} />
          <div className="mt-1 text-xs text-[var(--ink-3)]">{next ? <>Kế tiếp: <span className="font-medium text-[var(--accent)]">{next}</span></> : prog.taught >= prog.total ? "Đã dạy hết các buổi" : "Chưa có buổi sắp tới trên lịch"}</div>
        </div>
      )}

      <dl className={cx("grid-cols-1 gap-x-6 gap-y-2.5 border-white/10 sm:mt-3 sm:grid-cols-2 sm:border-t sm:pt-3 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)_minmax(0,1.4fr)_minmax(0,1fr)]", open ? "grid" : compact ? "hidden" : "hidden sm:grid")}>
        {facts.map((f) => (
          <div key={f.label} className="min-w-0">
            <dt className="text-[11px] uppercase tracking-wide text-slate-400">{f.label}</dt>
            <dd className="text-sm leading-snug text-slate-100">{f.value}</dd>
          </div>
        ))}
      </dl>
      </div>
    </Card>
  );
}

function Stat({ value, label }: { value: number; label: string }) {
  return (
    <div className="min-w-[4.5rem] rounded-xl bg-white/[0.04] px-3 py-1.5 text-center ring-1 ring-inset ring-white/10">
      <div className="text-lg font-semibold leading-tight text-slate-50 tabular-nums">{value}</div>
      <div className="text-[11px] text-slate-400">{label}</div>
    </div>
  );
}

/** Khung chờ trang lớp. Vừa bấm thẻ lớp thì vẽ sẵn dải ảnh bìa của lớp đó (để ảnh bìa bay từ thẻ lên), không thì vòng xoay. */
export function ClassLoading({ id }: { id?: string }) {
  const [h] = useState(() => (typeof window === "undefined" ? null : coverHint(id)));
  if (!h) return <Spinner />;
  return (
    <div className="space-y-4" aria-busy="true">
      <div className="space-y-2">
        <span className="inline-flex items-center gap-1 text-sm text-cyan-300"><ArrowLeft size={14} /> Trung tâm lớp học</span>
        <Card className="overflow-hidden">
          <CoverArt id={h.id} seed={h.seed} name={h.name} size="band" className="h-14 sm:h-20">
            <div className="relative flex h-full items-end p-3 sm:px-5">
              <span className="rounded-full bg-[#000]/25 px-2.5 py-0.5 font-mono text-xs font-semibold tracking-wide">{h.label}</span>
            </div>
          </CoverArt>
          <div className="space-y-2 px-4 py-3 sm:px-5 sm:py-4">
            <div className="text-lg font-bold leading-snug text-slate-50 sm:text-xl">{h.name}</div>
            <span className="block h-4 w-48 shimmer rounded bg-white/[0.06]" />
          </div>
        </Card>
      </div>
      <span className="block h-11 w-full shimmer rounded-xl bg-white/[0.05]" />
    </div>
  );
}
