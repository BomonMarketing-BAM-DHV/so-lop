"use client";
// Cổng sinh viên (mobile-first): nút Quét mã điểm danh (lớp bật QR) · chọn lớp → Bảng tin · Lịch học · Bài tập · Thuyết trình · Điểm · Điểm danh · Đơn từ · Nhóm · Xác nhận điểm.
// Mở từ thông báo (/sv?lop=…&muc=tin|bt, hoặc bấm trong chuông) thì nhảy tới đúng lớp, đúng mục.
import { BookOpen, CalendarCheck, Presentation, CalendarDays, ClipboardList, FileSignature, ListChecks, Megaphone, Users } from "lucide-react";
import { useEffect, useState } from "react";
import { parseSvLink, SV_OPEN_EVENT, type SvTarget } from "@/lib/student-notify";
import { sb, viError } from "@/lib/supabase/client";
import { useAuth } from "../auth";
import { Card, cx, ErrorText, Spinner } from "../ui";
import { QrScanButton } from "./qr-scan";
import { StudentTodo } from "./student-todo";
import { StudentAssignments } from "./student-assignments";
import { StudentPresentations } from "./student-presentations";
import { StudentNews, StudentSchedule } from "./student-news";
import { InstallCard } from "./student-notify";
import { StudentAttendance, StudentConfirm, StudentGrades, StudentGroups, StudentRequests } from "./student-sections";

export type MyClass = {
  class_id: string;
  semester_id: string;
  enrollment_id: string;
  section_code: string;
  label: string | null;
  school: string | null;
  course_code: string;
  course_name: string;
  semester_code: string;
  lecturer: string | null;
  portal: Record<string, unknown>;
  session_total: number;
  tt_group_id: string | null;
  ck_group_id: string | null;
};

const CLASS_KEY = "solop.sv.class";

export function StudentPortal() {
  const mssv = useAuth().profile?.student_code ?? "";
  const [classes, setClasses] = useState<MyClass[] | null>(null);
  const [sel, setSel] = useState("");
  const [tab, setTab] = useState<string>(() => {
    const m = urlTarget().muc;
    return m && SECTIONS.some((x) => x.k === m) ? m : "tin";
  });
  const [err, setErr] = useState("");
  // Học ghép (0041): ghi danh lớp gốc → ghi danh ở lớp học thực tế. Chưa chạy SQL thì bỏ qua.
  const [hosts, setHosts] = useState<Map<string, string>>(new Map());

  useEffect(() => {
    let alive = true;
    sb().from("enrollments").select("id, host_enrollment_id").not("host_enrollment_id", "is", null)
      .then(({ data }) => {
        if (alive && data) setHosts(new Map((data as { id: string; host_enrollment_id: string }[]).map((r) => [r.id, r.host_enrollment_id])));
      });
    sb()
      .rpc("my_classes")
      .then(({ data, error }) => {
        if (!alive) return;
        if (error) return setErr(viError(error));
        const l = data as MyClass[];
        setClasses(l);
        const want = urlTarget().lop;
        const saved = localStorage.getItem(CLASS_KEY);
        setSel(l.find((c) => c.class_id === want)?.class_id ?? l.find((c) => c.class_id === saved)?.class_id ?? l[0]?.class_id ?? "");
        if (window.location.search) window.history.replaceState(null, "", window.location.pathname); // tải lại trang thì không nhảy lại
      });
    return () => {
      alive = false;
    };
  }, []);

  // Bấm thông báo trong chuông: mở đúng lớp + mục ngay, không tải lại trang
  useEffect(() => {
    const on = (e: Event) => {
      const t = (e as CustomEvent<SvTarget>).detail;
      if (t?.lop) setSel(t.lop);
      if (t?.muc && SECTIONS.some((s) => s.k === t.muc)) setTab(t.muc);
    };
    window.addEventListener(SV_OPEN_EVENT, on);
    return () => window.removeEventListener(SV_OPEN_EVENT, on);
  }, []);

  if (err) return <ErrorText>{err}</ErrorText>;
  if (!classes) return <Spinner />;
  if (!classes.length) {
    return (
      <div className="space-y-4">
        <InstallCard />
        <Card className="p-5 text-sm text-slate-300">Bạn chưa có trong lớp nào. Khi giảng viên thêm bạn vào danh sách lớp, lớp sẽ hiện ở đây.</Card>
      </div>
    );
  }
  const cls = classes.find((c) => c.class_id === sel) ?? classes[0];

  return (
    <div className="space-y-4">
      <InstallCard />
      {classes.length > 1 && (
        <div className="flex gap-2 overflow-x-auto pb-1" role="tablist" aria-label="Lớp của bạn">
          {classes.map((c) => (
            <button
              key={c.class_id}
              role="tab"
              aria-selected={c.class_id === cls.class_id}
              onClick={() => {
                setSel(c.class_id);
                setTab("tin");
                localStorage.setItem(CLASS_KEY, c.class_id);
              }}
              className={cx(
                "shrink-0 rounded-xl px-3 py-2 text-left text-sm ring-1 ring-inset transition-colors",
                c.class_id === cls.class_id ? "bg-violet-500/25 text-violet-50 ring-violet-300/40" : "mirror text-slate-200 ring-transparent",
              )}
            >
              <div className="font-medium">{c.course_name}</div>
              <div className="text-xs text-slate-400">{c.section_code} · {c.semester_code}</div>
            </button>
          ))}
        </div>
      )}
      <ClassPanel key={cls.class_id} cls={cls} mssv={mssv} tab={tab} setTab={setTab}
        hostClass={classes.find((c) => c.enrollment_id === hosts.get(cls.enrollment_id))} />
    </div>
  );
}

const SECTIONS = [
  { k: "tin", label: "Bảng tin", icon: Megaphone },
  { k: "lich", label: "Lịch học", icon: CalendarDays },
  { k: "bt", label: "Bài tập", icon: ClipboardList },
  // 29/12/2026: bỏ mục Học liệu (sinh viên không xem slide, tài liệu môn), thay bằng chủ đề thuyết trình của lớp.
  { k: "tt", label: "Thuyết trình", icon: Presentation },
  { k: "diem", label: "Điểm", icon: BookOpen },
  { k: "dd", label: "Điểm danh", icon: CalendarCheck },
  { k: "don", label: "Đơn từ", icon: FileSignature },
  { k: "nhom", label: "Nhóm", icon: Users },
  { k: "xn", label: "Xác nhận điểm", icon: ListChecks },
] as const;

/** Lớp + mục cần mở khi vào Cổng từ link thông báo. */
function urlTarget(): SvTarget {
  return typeof window === "undefined" ? { lop: null, muc: null } : parseSvLink(window.location.pathname + window.location.search, window.location.origin);
}

function ClassPanel({ cls, mssv, tab, setTab, hostClass }: { cls: MyClass; mssv: string; tab: string; setTab: (k: string) => void; hostClass?: MyClass }) {
  const open = cls.portal?.open === true;
  const sections = SECTIONS.filter((s) => s.k !== "xn" || (cls.portal?.confirm === true && cls.portal?.show_grades === true));
  const cur = sections.some((s) => s.k === tab) ? tab : "tin";

  return (
    <div className="space-y-3">
      <Card className="px-4 py-3">
        <div className="text-xs text-slate-400">{[cls.school, cls.semester_code].filter(Boolean).join(" · ")}</div>
        <h1 className="text-lg font-semibold leading-snug">
          <span className="font-mono text-cyan-200">{cls.course_code}</span> – {cls.course_name}
        </h1>
        <div className="text-sm text-slate-300">
          Lớp {cls.section_code}
          {cls.label && ` (${cls.label})`}
          {cls.lecturer && ` · GV: ${cls.lecturer}`}
        </div>
      </Card>

      {hostClass && (
        <Card className="border-amber-400/30 px-4 py-3 text-sm text-amber-100">
          Bạn học ghép ở lớp <b>{hostClass.section_code}</b>{hostClass.label ? ` (${hostClass.label})` : ""}: điểm danh, nhóm, nộp bài ở lớp đó.
          Điểm của lớp này lấy từ lớp {hostClass.section_code}.
        </Card>
      )}

      {!open ? (
        <Card className="p-5 text-sm text-slate-300">Giảng viên chưa mở Cổng sinh viên cho lớp này. Bạn quay lại sau nhé.</Card>
      ) : (
        <>
          {cls.portal?.qr === true && <QrScanButton />}
          <StudentTodo cls={cls} onOpen={setTab} />
          <nav className="mirror grid grid-cols-4 gap-1 rounded-2xl p-1 sm:flex" aria-label="Mục của lớp">
            {sections.map(({ k, label, icon: Icon }) => (
              <button
                key={k}
                onClick={() => setTab(k)}
                aria-current={cur === k ? "page" : undefined}
                className={cx(
                  "flex min-h-12 flex-col items-center justify-center gap-0.5 rounded-xl px-1 py-1.5 text-center text-xs font-medium sm:flex-1 sm:flex-row sm:justify-center sm:gap-1.5 sm:text-sm",
                  cur === k ? "bg-violet-500/25 text-violet-50 ring-1 ring-inset ring-violet-300/40" : "text-slate-200 hover:bg-white/[0.06]",
                )}
              >
                <Icon size={16} aria-hidden /> {label}
              </button>
            ))}
          </nav>
          {cur === "tin" && <StudentNews cls={cls} />}
          {cur === "lich" && <StudentSchedule cls={cls} />}
          {cur === "bt" && <StudentAssignments cls={cls} mssv={mssv} />}
          {cur === "tt" && <StudentPresentations cls={cls} />}
          {cur === "diem" && <StudentGrades cls={cls} />}
          {cur === "dd" && <StudentAttendance cls={cls} />}
          {cur === "don" && <StudentRequests cls={cls} />}
          {cur === "nhom" && <StudentGroups cls={cls} />}
          {cur === "xn" && <StudentConfirm cls={cls} />}
        </>
      )}
    </div>
  );
}
