"use client";
import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { sb, viError } from "@/lib/supabase/client";
import type { ClassRow, Enrollment, GradeRow, Group } from "@/lib/types";
import { SEM_KEY } from "./class-hub";
import { GradeGrid } from "./grade-grid";
import { RosterImport } from "./roster-import";
import { Card, cx, ErrorText, Spinner } from "./ui";

type Cls = ClassRow & { semesters: { code: string } | null };
const TABS = [
  { key: "diem", label: "Bảng điểm" },
  { key: "sv", label: "Sinh viên" },
  { key: "diem-danh", label: "Điểm danh", later: true },
  { key: "don", label: "Đơn từ", later: true },
  { key: "bai-tap", label: "Bài tập", later: true },
  { key: "cai-dat", label: "Cài đặt", later: true },
] as const;

const byName = (a: Enrollment, b: Enrollment) => {
  // Sắp theo Tên (từ cuối), rồi họ — như danh sách lớp của trường
  const la = a.students.full_name.trim().split(/\s+/);
  const lb = b.students.full_name.trim().split(/\s+/);
  return la.at(-1)!.localeCompare(lb.at(-1)!, "vi") || a.students.full_name.localeCompare(b.students.full_name, "vi");
};

export function ClassView({ classId }: { classId: string }) {
  const [tab, setTab] = useState<string>("diem");
  const [cls, setCls] = useState<Cls | null>(null);
  const [enrollments, setEnrollments] = useState<Enrollment[]>([]);
  const [groups, setGroups] = useState<Group[]>([]);
  const [grades, setGrades] = useState<Map<string, GradeRow>>(new Map());
  const [err, setErr] = useState("");
  const [loading, setLoading] = useState(true);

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
      .select("id, student_id, tt_group_id, ck_group_id, tt_pct, ck_pct, bonus_kk, minus_pts, note, students(student_code, full_name, email, phone)")
      .eq("class_id", classId);
    if (error) return setErr(viError(error));
    setEnrollments((data as unknown as Enrollment[]).sort(byName));
  }, [classId]);

  useEffect(() => {
    (async () => {
      setLoading(true);
      const { data, error } = await sb()
        .from("classes")
        .select("id, semester_id, section_code, label, school, session_total, grading, portal, courses(id, code, name), semesters(code)")
        .eq("id", classId)
        .maybeSingle();
      if (error) setErr(viError(error));
      setCls((data as unknown as Cls) ?? null);
      // Quay về Trung tâm lớp học thì mở đúng học kỳ của lớp này
      if (data) localStorage.setItem(SEM_KEY, (data as unknown as Cls).semester_id);
      await Promise.all([reloadEnrollments(), reloadGroups(), reloadGrades()]);
      setLoading(false);
    })();
  }, [classId, reloadEnrollments, reloadGroups, reloadGrades]);

  if (loading) return <Spinner />;
  if (!cls) return <ErrorText>{err || "Không tìm thấy lớp, hoặc thầy không có quyền xem lớp này."}</ErrorText>;

  return (
    <div className="space-y-4">
      <div>
        <Link href="/" className="inline-flex items-center gap-1 text-sm text-cyan-300 hover:underline"><ArrowLeft size={14} /> Trung tâm lớp học</Link>
        <h1 className="mt-1 text-xl font-semibold">
          <span className="font-mono text-cyan-300">{cls.section_code}</span> · {cls.courses?.name}
        </h1>
        <p className="text-sm text-slate-300">
          {[cls.semesters?.code, cls.label, cls.school, `${cls.session_total} buổi`, `${enrollments.length} sinh viên`].filter(Boolean).join(" · ")}
        </p>
      </div>

      <nav className="mirror flex gap-1 overflow-x-auto rounded-2xl p-1" aria-label="Các mục của lớp">
        {TABS.map((t) => (
          <button
            key={t.key}
            disabled={"later" in t}
            title={"later" in t ? "Sẽ có ở bước 4" : undefined}
            aria-current={tab === t.key ? "page" : undefined}
            onClick={() => setTab(t.key)}
            className={cx(
              "whitespace-nowrap rounded-xl px-3 py-1.5 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:text-slate-600",
              tab === t.key ? "bg-violet-500/25 text-violet-50 ring-1 ring-inset ring-violet-300/40" : "text-slate-300 hover:bg-white/[0.06] hover:text-white",
            )}
          >
            {t.label}
          </button>
        ))}
      </nav>

      <ErrorText>{err}</ErrorText>

      {tab === "diem" && (
        <GradeGrid
          cls={cls}
          enrollments={enrollments}
          setEnrollments={setEnrollments}
          groups={groups}
          setGroups={setGroups}
          grades={grades}
          reloadGrades={reloadGrades}
          reloadGroups={reloadGroups}
        />
      )}

      {tab === "sv" && (
        <div className="grid gap-4 lg:grid-cols-[1fr_380px]">
          <Card dense className="overflow-hidden">
            <div className="max-h-[70dvh] overflow-auto">
              <table className="w-full text-sm">
                <thead className="sticky top-0 bg-galaxy-panel text-left text-xs text-slate-300">
                  <tr>
                    <th className="px-3 py-2">#</th>
                    <th className="px-3 py-2">MSSV</th>
                    <th className="px-3 py-2">Họ tên</th>
                    <th className="px-3 py-2">Email</th>
                    <th className="px-3 py-2">SĐT</th>
                  </tr>
                </thead>
                <tbody>
                  {enrollments.map((e, i) => (
                    <tr key={e.id} className="border-t border-white/[0.06]">
                      <td className="px-3 py-1.5 text-slate-400 tabular-nums">{i + 1}</td>
                      <td className="px-3 py-1.5 font-mono text-xs">{e.students.student_code}</td>
                      <td className="px-3 py-1.5">{e.students.full_name}</td>
                      <td className="px-3 py-1.5 text-slate-300">{e.students.email}</td>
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
