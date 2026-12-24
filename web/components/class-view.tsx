"use client";
import { ArrowLeft, ChevronDown, SlidersHorizontal, Users } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { sb, viError } from "@/lib/supabase/client";
import { dmy, scheduleSummary } from "@/lib/schedule";
import type { ClassRow, Enrollment, GradeRow, Group, ScheduleRow } from "@/lib/types";
import { SEM_KEY } from "./class-hub";
import { AssignmentsTab } from "./assignments-tab";
import { AttendanceTab } from "./attendance-tab";
import { ConfirmTab } from "./confirm-tab";
import { GradeGrid } from "./grade-grid";
import { RequestsTab } from "./requests-tab";
import { SessionsTab } from "./sessions-tab";
import { PresentationsTab } from "./presentations-tab";
import { PostsTab } from "./class-posts";
import { ProgressTab } from "./class-progress";
import { SettingsTab } from "./settings-tab";
import { ClassSectionsTab } from "./class-sections";
import { ClassTabsEditor } from "./class-tabs-editor";
import { applyTabs, useTabPrefs } from "@/lib/class-layout";
import { RosterImport } from "./roster-import";
import { AccountCell, useAccounts } from "./student-accounts";
import { Badge, Button, Card, cx, ErrorText, ScrollTabs, Spinner } from "./ui";

type Cls = ClassRow & {
  semesters: { code: string; term: string | null; academic_years: { name: string } | null } | null;
  class_schedules: ScheduleRow[];
};
const TABS = [
  { key: "diem", label: "Bảng điểm" },
  { key: "sv", label: "Sinh viên" },
  { key: "diem-danh", label: "Điểm danh" },
  { key: "buoi", label: "Buổi học" },
  { key: "thuyet-trinh", label: "Thuyết trình" },
  { key: "bang-tin", label: "Bảng tin" },
  { key: "bai-tap", label: "Bài tập & Form" },
  { key: "don", label: "Đơn từ" },
  { key: "xac-nhan", label: "Xác nhận điểm" },
  { key: "tien-trinh", label: "Tiến trình" },
  { key: "muc-rieng", label: "Mục riêng" },
  { key: "cai-dat", label: "Cài đặt" },
] as const;

const byCode = (a: Enrollment, b: Enrollment) => a.students.student_code.localeCompare(b.students.student_code, "vi", { numeric: true });

export function ClassView({ classId }: { classId: string }) {
  // ?tab=diem-danh / cai-dat … (link từ Dashboard "Hôm nay", lịch hạn nộp điểm)
  const [tab, setTab] = useState<string>(() => {
    if (typeof window === "undefined") return "diem";
    const raw = new URLSearchParams(window.location.search).get("tab");
    const t = raw === "theo-doi" ? "diem-danh" : raw; // thẻ Sổ theo dõi cũ đã gộp vào Điểm danh (22/12/2026)
    return TABS.some((x) => x.key === t) ? t! : "diem";
  });
  const [cls, setCls] = useState<Cls | null>(null);
  const [enrollments, setEnrollments] = useState<Enrollment[]>([]);
  const [groups, setGroups] = useState<Group[]>([]);
  const [grades, setGrades] = useState<Map<string, GradeRow>>(new Map());
  const [err, setErr] = useState("");
  const [loading, setLoading] = useState(true);
  const [pending, setPending] = useState(0);
  const tabPrefs = useTabPrefs();
  const [editTabs, setEditTabs] = useState(false);
  const accounts = useAccounts(classId, tab === "sv" ? enrollments.length : -1);

  const reloadGrades = useCallback(async () => {
    const { data, error } = await sb().from("v_grades").select("*").eq("class_id", classId);
    if (error) return setErr(viError(error));
    setGrades(new Map((data as GradeRow[]).map((r) => [r.enrollment_id, r])));
  }, [classId]);

  const reloadGroups = useCallback(async () => {
    const { data, error } = await sb().from("class_groups").select("id, kind, name, topic, score, leader_id").eq("class_id", classId);
    if (error) return setErr(viError(error));
    setGroups(data as Group[]);
  }, [classId]);

  const reloadEnrollments = useCallback(async () => {
    const { data, error } = await sb()
      .from("enrollments")
      .select("id, student_id, tt_group_id, ck_group_id, tt_pct, ck_pct, bonus_kk, minus_pts, note, students(student_code, full_name, phone)")
      .eq("class_id", classId);
    if (error) return setErr(viError(error));
    setEnrollments((data as unknown as Enrollment[]).sort(byCode));
  }, [classId]);

  useEffect(() => {
    (async () => {
      setLoading(true);
      const { data, error } = await sb()
        .from("classes")
        .select("id, semester_id, section_code, label, school, school_id, start_date, end_date, session_total, grading, portal, exam_date, exam_form, grade_due_override, dept_section_id, courses(id, code, name), semesters(code, term, academic_years(name)), class_schedules(id, weekday, period_from, period_to, start_time, end_time, room)")
        .eq("id", classId)
        .maybeSingle();
      if (error) setErr(viError(error));
      setCls((data as unknown as Cls) ?? null);
      // Quay về Trung tâm lớp học thì mở đúng học kỳ của lớp này
      if (data) localStorage.setItem(SEM_KEY, (data as unknown as Cls).semester_id);
      await Promise.all([
        reloadEnrollments(),
        reloadGroups(),
        reloadGrades(),
        sb().from("requests").select("id", { count: "exact", head: true }).eq("class_id", classId).eq("status", "pending").then(({ count }) => setPending(count ?? 0)),
      ]);
      setLoading(false);
    })();
  }, [classId, reloadEnrollments, reloadGroups, reloadGrades]);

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

  if (loading) return <Spinner />;
  if (!cls) return <ErrorText>{err || "Không tìm thấy lớp, hoặc thầy không có quyền xem lớp này."}</ErrorText>;

  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <Link href="/" className="inline-flex items-center gap-1 text-sm text-cyan-300 hover:underline"><ArrowLeft size={14} /> Trung tâm lớp học</Link>
        <ClassHeader cls={cls} students={enrollments.length} />
      </div>

      <div className="flex items-center gap-1">
      <div className="min-w-0 flex-1">
      <ScrollTabs label="Các mục của lớp" active={tab}>
        {applyTabs(TABS, tabPrefs, { keep: tab }).map((t) => (
          <button
            key={t.key}
            aria-current={tab === t.key ? "page" : undefined}
            onClick={() => setTab(t.key)}
            className={cx(
              "min-h-10 whitespace-nowrap rounded-xl px-3 py-1.5 text-sm font-medium transition-colors",
              tab === t.key ? "bg-violet-500/25 text-violet-50 ring-1 ring-inset ring-violet-300/40" : "text-slate-200 hover:bg-white/[0.06] hover:text-white",
            )}
          >
            {t.label}
            {t.key === "don" && pending > 0 && <Badge tone="amber" className="ml-1.5">{pending}</Badge>}
          </button>
        ))}
      </ScrollTabs>
      </div>
      <button type="button" onClick={() => setEditTabs(true)} title="Đổi tên, thứ tự, ẩn các thẻ" aria-label="Tuỳ chỉnh các thẻ của lớp"
        className="grid h-10 w-10 shrink-0 place-items-center rounded-xl text-slate-300 hover:bg-white/[0.06] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/60">
        <SlidersHorizontal size={17} aria-hidden />
      </button>
      </div>
      {editTabs && <ClassTabsEditor tabs={TABS} prefs={tabPrefs} onClose={() => setEditTabs(false)} />}

      <ErrorText>{err}</ErrorText>

      {tab === "diem" && enrollments.length === 0 && (
        <Card className="flex flex-col items-center gap-3 px-4 py-8 text-center">
          <span className="grid h-12 w-12 place-items-center rounded-2xl bg-cyan-400/10 text-cyan-200"><Users size={22} aria-hidden /></span>
          <div>
            <div className="text-base font-semibold text-slate-50">Lớp chưa có sinh viên</div>
            <p className="mt-1 text-sm text-slate-300">Nhập danh sách từ file Excel của trường, bảng điểm sẽ hiện ra ở đây.</p>
          </div>
          <Button onClick={() => setTab("sv")}><Users size={16} aria-hidden /> Nhập danh sách sinh viên</Button>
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
          reloadGrades={reloadGrades}
          reloadGroups={reloadGroups}
          reloadEnrollments={reloadEnrollments}
        />
      )}

      {tab === "diem-danh" && <AttendanceTab cls={cls} enrollments={enrollments} onChanged={reloadGrades} onPortal={savePortal} />}
      {tab === "buoi" && <SessionsTab cls={cls} />}
      {tab === "thuyet-trinh" && (
        <PresentationsTab cls={cls} enrollments={enrollments} onChanged={() => { reloadGrades(); reloadGroups(); }} />
      )}
      {tab === "bang-tin" && <PostsTab cls={cls} />}
      {tab === "muc-rieng" && <ClassSectionsTab classId={cls.id} />}
      {tab === "tien-trinh" && (
        <ProgressTab cls={cls} enrollments={enrollments} grades={grades} go={setTab}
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
          <Card dense className="overflow-hidden">
            <div className="max-h-[70dvh] overflow-auto">
              <table className="w-full min-w-[34rem] text-sm">
                <thead className="sticky top-0 bg-galaxy-panel text-left text-xs text-slate-300">
                  <tr>
                    <th className="px-3 py-2">#</th>
                    <th className="px-3 py-2">MSSV</th>
                    <th className="px-3 py-2">Họ tên</th>
                    <th className="px-3 py-2">Cổng sinh viên</th>
                    <th className="px-3 py-2">SĐT</th>
                  </tr>
                </thead>
                <tbody>
                  {enrollments.map((e, i) => (
                    <tr key={e.id} className="border-t border-white/[0.06]">
                      <td className="px-3 py-1.5 text-slate-400 tabular-nums">{i + 1}</td>
                      <td className="px-3 py-1.5 font-mono text-xs">{e.students.student_code}</td>
                      <td className="px-3 py-1.5">{e.students.full_name}</td>
                      <td className="px-3 py-1">
                        <AccountCell e={e} activated={accounts.acc.get(e.id)} onReset={accounts.load} onError={accounts.setErr} />
                      </td>
                      <td className="px-3 py-1.5 text-slate-300">{e.students.phone}</td>
                    </tr>
                  ))}
                  {enrollments.length === 0 && (
                    <tr>
                      <td colSpan={5} className="p-6 text-center text-slate-400">Chưa có sinh viên.</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </Card>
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
        </div>
      )}
    </div>
  );
}

/** Tiêu đề lớp theo thứ bậc từ lớn đến nhỏ: Trường • Năm học • Học kỳ • Môn • Lớp • Thời gian & phòng. */
function ClassHeader({ cls, students }: { cls: Cls; students: number }) {
  const sem = cls.semesters;
  const sched = scheduleSummary(cls.class_schedules ?? []);
  const range = cls.start_date ? `${dmy(cls.start_date)}${cls.end_date ? ` – ${dmy(cls.end_date)}` : ""}` : "";
  const parts: { label: string; value: React.ReactNode; strong?: boolean }[] = [
    { label: "Trường", value: cls.school || "Chưa ghi trường" },
    { label: "Năm học", value: sem?.academic_years?.name ?? "—" },
    { label: "Học kỳ", value: sem?.term ?? sem?.code ?? "—" },
    { label: "Môn học", value: <span className="text-lg font-bold">{cls.courses?.name}<span className="ml-1.5 font-mono text-sm font-normal text-cyan-200">{cls.courses?.code}</span></span>, strong: true },
    { label: "Lớp học phần", value: <>{cls.section_code}{cls.label && <span className="font-normal text-slate-300"> ({cls.label})</span>}</>, strong: true },
    {
      label: "Thời gian & phòng học",
      value: [sched || "Chưa có lịch cố định", range, `${cls.session_total} buổi`].filter(Boolean).join(" · "),
    },
  ];
  const [open, setOpen] = useState(false);
  return (
    <Card className="px-4 py-3">
      <h1 className="sr-only">{cls.courses?.code} – {cls.courses?.name} · Lớp {cls.section_code}</h1>
      {/* Điện thoại: 2 dòng gọn, bấm "Chi tiết" mới mở đủ thông tin */}
      <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open}
        className={cx("flex w-full items-start gap-2 text-left sm:hidden", open && "mb-2")}>
        <span className="min-w-0 flex-1">
          <span className="block text-lg font-bold leading-snug text-slate-50 line-clamp-2">{cls.courses?.name}</span>
          <span className="block truncate text-sm"><span className="font-mono font-semibold text-cyan-200">{cls.section_code}</span></span>
          <span className="block truncate text-xs text-slate-300">{[`${students} SV`, scheduleSummary(cls.class_schedules ?? []) || "Chưa có lịch", sem?.term ?? sem?.code].filter(Boolean).join(" · ")}</span>
        </span>
        <span className="mt-0.5 inline-flex shrink-0 items-center gap-0.5 text-xs text-cyan-300">{open ? "Thu gọn" : "Chi tiết"}<ChevronDown size={14} className={cx("transition-transform", open && "rotate-180")} aria-hidden /></span>
      </button>
      <ol className={cx("flex-wrap items-stretch gap-x-1 gap-y-2 sm:flex", open ? "flex" : "hidden")} aria-label="Thông tin lớp từ lớn đến nhỏ">
        {parts.map((p, i) => (
          <li key={p.label} className="flex items-center gap-1">
            {i > 0 && <span className="px-1 text-lg text-slate-500" aria-hidden>•</span>}
            <div>
              <div className="text-[11px] uppercase tracking-wide text-slate-400">{p.label}</div>
              <div className={cx("leading-snug", p.strong ? "text-base font-semibold text-slate-50" : "text-sm text-slate-200")}>{p.value}</div>
            </div>
          </li>
        ))}
        <li className="ml-auto self-center text-sm text-slate-300 tabular-nums">{students} sinh viên</li>
      </ol>
    </Card>
  );
}
