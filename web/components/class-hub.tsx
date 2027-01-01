"use client";
// Trung tâm lớp học: Năm học → Học kỳ → (theo Trường) → thẻ lớp.
import { m as motion } from "framer-motion";
import { BookOpen, CalendarCheck, CalendarPlus, Clock, FlaskConical, Inbox, LayoutGrid, ListChecks, Plus, Presentation, School as SchoolIcon, Search, Users, X } from "lucide-react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { fetchPrefills } from "@/lib/class-setup";
import { hintCover } from "@/lib/covers";
import { scheduleSummary, todayVN } from "@/lib/schedule";
import { sessionProgress, type SessionProgress } from "@/lib/session-progress";
import { fetchYearsAndSemesters } from "@/lib/semesters";
import { peek, swr } from "@/lib/swr";
import { sb, viError } from "@/lib/supabase/client";
import type { AcademicYear, ScheduleRow, Semester } from "@/lib/types";
import { UpcomingPanel } from "./upcoming-panel";
import type { ClassPrefill } from "./create-class-dialog";
import { HubGreeting } from "./hub-greeting";
import { nextLabel, SessionProgressBar } from "./session-progress";
import { TodayPanel } from "./today-panel";
import { Button, Card, cx, ErrorText, Input, LoadError, Select } from "./ui";
import { CoverArt, CoverButton } from "./ui/cover";
import { CountUp, DUR, EASE, rise, useMotionLevel } from "./ui/motion";
import { useCallName } from "./auth";
import { Kbd } from "./hotkeys";

// Hộp thoại chỉ tải khi bấm (tạo lớp kéo theo nhập danh sách, đọc file bằng AI, chọn môn: ≈ 38 KB gzip), trang Lớp học mở nhanh hơn
const CreateClassDialog = dynamic(() => import("./create-class-dialog").then((m) => m.CreateClassDialog));
const SemesterDialog = dynamic(() => import("./semester-dialog").then((m) => m.SemesterDialog));
const TermProgressDialog = dynamic(() => import("./term-progress").then((m) => m.TermProgressDialog));

type HubClass = {
  id: string;
  section_code: string;
  label: string | null;
  school: string | null;
  session_total: number;
  courses: { code: string; name: string } | null;
  enrollments: { count: number }[];
  requests: { count: number }[];
  sessions: { id: string; no: number; date: string | null }[];
  session_moves: { session_id: string; kind: string }[] | null;
  class_schedules: ScheduleRow[];
};

export const SEM_KEY = "solop.semester";
const TREE_KEY = "hub:tree";
const OTHER = "__other__";

// Trạng thái lớp (nhãn trên ảnh bìa + bộ lọc), tính từ tiến độ buổi
type ClassStatus = "today" | "running" | "upcoming" | "done";
const STATUS: Record<ClassStatus, { text: string; dot: string }> = {
  today: { text: "Hôm nay dạy", dot: "bg-[#f59e0b]" },
  running: { text: "Đang dạy", dot: "bg-[#10b981]" },
  upcoming: { text: "Sắp dạy", dot: "bg-[#0ea5e9]" },
  done: { text: "Đã dạy xong", dot: "bg-[#94a3b8]" },
};
// Tìm không dấu (không import từ command-palette: ô lệnh tải riêng khi mở)
const fold = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[đĐ]/g, "d").toLowerCase();
function matches(q: string, ...texts: (string | null | undefined)[]) {
  const hay = fold(texts.filter(Boolean).join(" "));
  return fold(q).split(/\s+/).filter(Boolean).every((w) => hay.includes(w));
}
function classStatus(p: SessionProgress): ClassStatus | null {
  if (!p.segs.some((g) => g.date)) return null; // chưa có lịch: thẻ đã có nút "Thêm lịch học"
  if (p.segs.some((g) => g.state === "today")) return "today";
  if (!p.next && !p.waiting.length) return "done";
  return p.taught === 0 ? "upcoming" : "running";
}

async function fetchClasses(semesterId: string) {
  const { data, error } = await sb()
    .from("classes")
    .select("id, section_code, label, school, session_total, courses(code, name), enrollments(count), requests(count), sessions(id, no, date), session_moves(session_id, kind), class_schedules(id, weekday, period_from, period_to, start_time, end_time, room)")
    .eq("semester_id", semesterId)
    .eq("requests.status", "pending")
    .order("section_code");
  if (error) throw error;
  return (data ?? []) as unknown as HubClass[];
}

export function ClassHub() {
  const callName = useCallName();
  const router = useRouter();
  const [tree, setTree] = useState<{ years: AcademicYear[]; semesters: Semester[] } | null>(() => peek(TREE_KEY) ?? null);
  const [picked, setPicked] = useState<string | null>(null);
  const [loaded, setLoaded] = useState<{ sem: string; list: HubClass[] } | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [err, setErr] = useState("");
  const [creating, setCreating] = useState(false);
  const [demoBusy, setDemoBusy] = useState(false);
  const [newSem, setNewSem] = useState(false);
  const [prefill, setPrefill] = useState<ClassPrefill | undefined>();
  const [progress, setProgress] = useState(false);
  // Bộ lọc một hàng: tìm + trường + trạng thái (không lưu, đổi học kỳ thì giữ)
  const [q, setQ] = useState("");
  const [fSchool, setFSchool] = useState("");
  const [fStatus, setFStatus] = useState<ClassStatus | "">("");
  const semesters = tree?.semesters;
  const { still } = useMotionLevel();

  // /?tao-lop=<lớp trong phân công bộ môn>: mở "Tạo lớp mới" đã điền sẵn
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("tao-lop");
    if (!id) return;
    window.history.replaceState(null, "", "/");
    fetchPrefills([id]).then(
      ([p]) => {
        if (!p) return setErr("Không tìm thấy lớp trong phân công bộ môn.");
        setPrefill(p);
        setCreating(true);
      },
      (e) => setErr(viError(e)),
    );
  }, []);

  // Học kỳ đang xem: chọn tay > lần trước > học kỳ hiện tại > mới nhất
  const semId = useMemo(() => {
    if (!semesters) return null;
    if (picked && semesters.some((s) => s.id === picked)) return picked;
    const saved = typeof window !== "undefined" ? localStorage.getItem(SEM_KEY) : null;
    return semesters.find((s) => s.id === saved)?.id ?? semesters.find((s) => s.is_current)?.id ?? semesters[0]?.id ?? null;
  }, [semesters, picked]);
  const sem = semesters?.find((s) => s.id === semId);
  const yearKey = sem ? sem.academic_year_id ?? OTHER : null;

  // Quay lại Lớp học: hiện ngay học kỳ và thẻ lớp đã xem (lib/swr.ts), tải bản mới ở nền
  useEffect(
    () =>
      swr(
        TREE_KEY,
        fetchYearsAndSemesters,
        (t) => {
          setTree(t);
          setPicked(null);
        },
        (e) => setErr(viError(e)),
      ),
    [reloadKey],
  );

  useEffect(() => {
    if (!semId) return;
    return swr(
      `hub:classes:${semId}`,
      () => fetchClasses(semId),
      (list) => setLoaded({ sem: semId, list }),
      (e) => setErr(viError(e)),
    );
  }, [semId, reloadKey]);

  const classes = useMemo(() => (semesters?.length === 0 ? [] : loaded?.sem === semId ? loaded.list : null), [semesters, loaded, semId]);
  const today0 = todayVN();
  const schools = useMemo(() => [...new Set((classes ?? []).map((c) => c.school ?? "Chưa ghi trường"))].sort((a, b) => a.localeCompare(b, "vi")), [classes]);
  const shown = useMemo(
    () =>
      (classes ?? []).filter(
        (c) =>
          (!q.trim() || matches(q, c.section_code, c.courses?.code, c.courses?.name, c.label, c.school)) &&
          (!fSchool || (c.school ?? "Chưa ghi trường") === fSchool) &&
          (!fStatus || classStatus(sessionProgress(c.sessions, c.session_moves, c.session_total, today0)) === fStatus),
      ),
    [classes, q, fSchool, fStatus, today0],
  );
  const filtering = !!(q.trim() || fSchool || fStatus);
  const bySchool = useMemo(() => {
    const m = new Map<string, HubClass[]>();
    for (const c of shown) m.set(c.school ?? "Chưa ghi trường", [...(m.get(c.school ?? "Chưa ghi trường") ?? []), c]);
    return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0], "vi"));
  }, [shown]);

  function pick(id: string) {
    localStorage.setItem(SEM_KEY, id);
    setPicked(id);
  }

  async function makeDemo() {
    setDemoBusy(true);
    setErr("");
    const { data, error } = await sb().rpc("create_demo_class");
    setDemoBusy(false);
    if (error) return setErr(viError(error));
    router.push(`/lop/${data}`);
  }

  if (!tree || !semesters)
    return err ? (
      <LoadError>{err}</LoadError>
    ) : (
      <div className="space-y-5" aria-busy="true" aria-label="Đang tải lớp học">
        <div className="space-y-2">
          <span className="block h-3 w-32 shimmer rounded-full" />
          <span className="block h-10 w-72 max-w-full shimmer rounded-xl" />
        </div>
        <HubStats classes={null} today={todayVN()} still />
        <ClassSkeletons />
      </div>
    );
  const today = todayVN();
  const yearOptions = [
    ...tree.years.filter((y) => semesters.some((s) => s.academic_year_id === y.id)),
    ...(semesters.some((s) => !s.academic_year_id) ? [{ id: OTHER, name: "Lớp mẫu / khác" }] : []),
  ];
  const termsOfYear = semesters.filter((s) => (s.academic_year_id ?? OTHER) === yearKey);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="space-y-3">
          <div>
            <h1 className="mb-1 inline-flex items-center gap-1.5 text-xs font-semibold tracking-[0.14em] text-[var(--accent)] uppercase">
              <span className="h-1.5 w-1.5 rounded-full bg-[var(--accent)]" aria-hidden /> Trung tâm lớp học
            </h1>
            <HubGreeting />
          </div>
          {semesters.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              {yearOptions.length > 1 && yearOptions.length <= 4 ? (
                <Segmented
                  label="Năm học"
                  pillId="year-pill"
                  still={still}
                  items={yearOptions.map((y) => ({ id: y.id, text: y.id === OTHER ? y.name : y.name }))}
                  value={yearKey ?? ""}
                  onPick={(id) => {
                    const inYear = semesters.filter((s) => (s.academic_year_id ?? OTHER) === id);
                    const next = inYear.find((s) => s.is_current) ?? inYear[0];
                    if (next) pick(next.id);
                  }}
                />
              ) : yearOptions.length > 4 ? (
                <div className="w-56">
                  <Select
                    aria-label="Năm học"
                    value={yearKey ?? ""}
                    onChange={(e) => {
                      const inYear = semesters.filter((s) => (s.academic_year_id ?? OTHER) === e.target.value);
                      const next = inYear.find((s) => s.is_current) ?? inYear[0];
                      if (next) pick(next.id);
                    }}
                  >
                    {yearOptions.map((y) => (
                      <option key={y.id} value={y.id}>{y.id === OTHER ? y.name : `Năm học ${y.name}`}</option>
                    ))}
                  </Select>
                </div>
              ) : null}
              <Segmented
                label="Học kỳ"
                pillId="sem-pill"
                still={still}
                items={termsOfYear.map((s) => ({ id: s.id, text: s.term ?? s.code, dot: s.is_current }))}
                value={semId ?? ""}
                onPick={pick}
              />
            </div>
          )}
        </div>
        <HubActions
          showProgress={!!(sem && classes && classes.length > 0)}
          hasClasses={semesters.length > 0 && (classes?.length ?? 0) > 0}
          demoBusy={demoBusy}
          onProgress={() => setProgress(true)}
          onDemo={makeDemo}
          onNewSemester={() => setNewSem(true)}
          onCreate={() => setCreating(true)}
        />
      </div>

      <ErrorText>{err}</ErrorText>

      {semesters.length > 0 && (classes === null || classes.length > 0) && <HubStats classes={classes} today={today} still={still} />}

      {/* Điện thoại: Hôm nay → các lớp → Sắp tới. Máy tính: các lớp bên trái, Hôm nay + Sắp tới bên phải. */}
      {/* Máy tính rộng: cột phải (Hôm nay + Sắp tới) đứng yên khi cuộn danh sách lớp. Điện thoại: "contents" để xếp Hôm nay → lớp → Sắp tới. */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1fr)_360px] xl:items-start">
        <div className="hub-aside contents xl:sticky xl:top-[5.5rem] xl:col-start-2 xl:row-start-1 xl:block xl:max-h-[calc(100dvh-6.5rem)] xl:space-y-5 xl:overflow-y-auto xl:pb-1">
          <div className="order-1 min-w-0 xl:order-none">
            <TodayPanel refreshKey={reloadKey} />
          </div>
          <div className="order-3 min-w-0 xl:order-none">
            <UpcomingPanel refreshKey={reloadKey} />
          </div>
        </div>
        <div className="order-2 min-w-0 space-y-5 xl:order-none xl:col-start-1 xl:row-start-1">
          {semesters.length === 0 && (
            <Card className="p-6 text-sm text-slate-300">
              <p className="font-medium text-slate-50">Chào {callName || "thầy/cô"}! Chưa có lớp nào.</p>
              <p className="mt-1">
                Bấm <b>Năm học / Học kỳ mới</b>, rồi <b>Tạo lớp mới</b>. Hoặc bấm <b>Lớp mẫu để thử</b> để xem app với dữ liệu giả.
              </p>
            </Card>
          )}
          {classes === null && semesters.length > 0 && <ClassSkeletons />}
          {classes?.length === 0 && semesters.length > 0 && (
            <Card className="p-6 text-sm text-slate-300">Học kỳ này chưa có lớp. Bấm <b>Tạo lớp mới</b> để thêm.</Card>
          )}

          {classes && classes.length > 1 && (
            <ClassFilters
              q={q}
              onQ={setQ}
              schools={schools}
              school={fSchool}
              onSchool={setFSchool}
              status={fStatus}
              onStatus={setFStatus}
              count={shown.length}
              total={classes.length}
              onClear={() => {
                setQ("");
                setFSchool("");
                setFStatus("");
              }}
            />
          )}
          {filtering && shown.length === 0 && (
            <Card className="p-6 text-sm text-slate-300">Không có lớp nào khớp bộ lọc.</Card>
          )}

          <div key={semId ?? "none"} className="space-y-5">
            {bySchool.map(([school, list], si) => (
              <section key={school} aria-label={school} className="space-y-2">
                <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-200">
                  <span className="grid h-6 w-6 place-items-center rounded-lg bg-[var(--accent-soft)] text-[var(--accent)]">
                    <SchoolIcon size={14} aria-hidden />
                  </span>
                  {school}
                  <span className="rounded-full bg-white/[0.05] px-2 py-0.5 text-xs font-medium text-slate-400 tabular-nums">{list.length} lớp</span>
                </h2>
                <div className="reveal-stagger grid grid-cols-1 gap-4 sm:grid-cols-2 2xl:grid-cols-3">
                  {list.map((c, ci) => {
                    const pending = c.requests[0]?.count ?? 0;
                    const sched = scheduleSummary(c.class_schedules ?? []);
                    const prog = sessionProgress(c.sessions, c.session_moves, c.session_total, today);
                    const next = nextLabel(prog);
                    const st = classStatus(prog);
                    return (
                      <motion.div key={c.id} {...rise(si * 2 + ci, still)} className="group rounded-2xl focus-within:ring-2 focus-within:ring-[var(--accent-ring)]">
                        <Card tilt sheen className="relative flex h-full flex-col overflow-hidden">
                          <Link href={`/lop/${c.id}`} onClick={() => hintCover(c.id, c.courses?.code ?? "", c.courses?.name ?? c.section_code, c.section_code)} className="absolute inset-0 z-[2] rounded-2xl focus-visible:outline-none" aria-label={`Mở lớp ${c.section_code} · ${c.courses?.name ?? ""}`} />
                          {/* Ảnh bìa theo môn (đổi được bằng nút bảng màu); bấm thẻ thì ảnh bìa bay lên thành dải đầu trang lớp */}
                          <CoverArt id={c.id} seed={c.courses?.code ?? ""} name={c.courses?.name ?? c.section_code} className="h-24 shrink-0">
                            <div className="relative flex h-full flex-col justify-between p-3">
                              <div className="flex flex-wrap items-start gap-1.5 pr-10">
                                <span className="rounded-full bg-[#000]/25 px-2.5 py-0.5 font-mono text-xs font-semibold tracking-wide">{c.section_code}</span>
                                {st && (
                                  <span className="inline-flex items-center gap-1.5 rounded-full bg-[#fff]/90 px-2 py-0.5 text-xs font-semibold text-[#0f172a] shadow-[0_1px_3px_rgb(0_0_0/0.15)]">
                                    <span className={cx("h-1.5 w-1.5 rounded-full", STATUS[st].dot, st === "today" && "animate-pulse motion-reduce:animate-none")} aria-hidden />
                                    {STATUS[st].text}
                                  </span>
                                )}
                                {pending > 0 && (
                                  <span className="inline-flex items-center gap-1 rounded-full bg-[#fff] px-2 py-0.5 text-xs font-semibold text-[#b45309]">
                                    <Inbox size={12} aria-hidden /> {pending} đơn chờ
                                  </span>
                                )}
                              </div>
                              {c.courses?.code && <span className="text-xs font-medium text-[#fff]/85 [text-shadow:0_1px_2px_rgba(0,0,0,0.25)]">Mã môn {c.courses.code}</span>}
                            </div>
                          </CoverArt>
                          <div className="absolute top-2 right-2 z-[3]">
                            <CoverButton id={c.id} seed={c.courses?.code ?? ""} name={c.courses?.name ?? c.section_code} label={`lớp ${c.section_code}`} />
                          </div>
                          <div className="flex-1 p-4 pt-3">
                          <h3 className="text-lg font-semibold leading-snug tracking-[-0.01em] break-words text-[var(--ink)]">{c.courses?.name || "Chưa có tên môn"}</h3>
                          {c.label && <div className="mt-0.5 line-clamp-2 text-xs break-words text-slate-400" title={c.label}>Nhóm: {c.label}</div>}
                          {sched && (
                            <div className="mt-2 flex min-w-0 items-start gap-1.5 text-xs break-words text-slate-200">
                              <Clock size={13} className="mt-0.5 shrink-0 text-[var(--accent)]" aria-hidden /> {sched}
                            </div>
                          )}
                          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-slate-300">
                            <span className="inline-flex items-center gap-1"><Users size={14} aria-hidden /> {c.enrollments[0]?.count ?? 0} sinh viên</span>
                            <span className="inline-flex items-center gap-1"><BookOpen size={14} aria-hidden /> {c.session_total} buổi</span>
                          </div>
                          <SessionProgressBar p={prog} compact className="mt-3" />
                          <div className={cx("mt-2.5 inline-flex max-w-full items-center gap-1.5 rounded-full px-2.5 py-1 text-xs", next ? "bg-[var(--accent-soft)] font-medium text-[var(--accent)]" : "bg-white/[0.04] text-slate-400")}>
                            {next && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--accent)]" aria-hidden />}
                            <span className="truncate">{next ? `Kế tiếp: ${next}` : sched ? "Đã dạy hết các buổi theo lịch" : "Chưa có lịch học nên chưa có buổi sắp tới"}</span>
                          </div>
                          {(!sched || !c.enrollments[0]?.count) && (
                            <div className="relative z-[3] mt-2 flex flex-wrap gap-2">
                              {!sched && (
                                <Link href={`/lop/${c.id}?tab=cai-dat`} className="inline-flex min-h-9 items-center gap-1 rounded-lg bg-[var(--accent-soft)] px-2.5 text-xs font-medium text-[var(--accent)] ring-1 ring-inset ring-[var(--accent-ring)] hover:bg-[var(--accent)]/15">
                                  <CalendarPlus size={13} aria-hidden /> Thêm lịch học
                                </Link>
                              )}
                              {!c.enrollments[0]?.count && (
                                <Link href={`/lop/${c.id}?tab=sv`} className="inline-flex min-h-9 items-center gap-1 rounded-lg bg-[var(--accent-soft)] px-2.5 text-xs font-medium text-[var(--accent)] ring-1 ring-inset ring-[var(--accent-ring)] hover:bg-[var(--accent)]/15">
                                  <Users size={13} aria-hidden /> Nhập danh sách sinh viên
                                </Link>
                              )}
                            </div>
                          )}
                          </div>
                        </Card>
                      </motion.div>
                    );
                  })}
                </div>
              </section>
            ))}
          </div>
        </div>
      </div>

      {progress && sem && <TermProgressDialog semesterId={sem.id} semesterName={sem.code} onClose={() => setProgress(false)} />}
      {newSem && (
        <SemesterDialog
          years={tree.years}
          defaultYearId={sem?.academic_year_id}
          onClose={() => setNewSem(false)}
          onCreated={(id) => {
            localStorage.setItem(SEM_KEY, id);
            setReloadKey((k) => k + 1);
          }}
        />
      )}
      {creating && (
        <CreateClassDialog
          prefill={prefill}
          onClose={() => {
            setCreating(false);
            setPrefill(undefined);
            setReloadKey((k) => k + 1); // cập nhật sĩ số + lịch sau khi nhập danh sách
          }}
          years={tree.years}
          semesters={semesters}
          defaultSemesterId={semId}
          onCreated={(id) => localStorage.setItem(SEM_KEY, id)}
        />
      )}
    </div>
  );
}

/** Bộ lọc một hàng trên danh sách lớp (học từ tienbuibds.vn): tìm không dấu + trường + trạng thái. Điện thoại: tìm một hàng, 2 ô chọn một hàng. */
function ClassFilters(p: {
  q: string;
  onQ: (v: string) => void;
  schools: string[];
  school: string;
  onSchool: (v: string) => void;
  status: ClassStatus | "";
  onStatus: (v: ClassStatus | "") => void;
  count: number;
  total: number;
  onClear: () => void;
}) {
  const active = !!(p.q.trim() || p.school || p.status);
  return (
    <div role="search" aria-label="Lọc lớp" className="space-y-1.5">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-[minmax(0,1fr)_auto_auto]">
        <label className="relative col-span-2 block sm:col-span-1">
          <span className="sr-only">Tìm lớp</span>
          <Search size={16} aria-hidden className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-[var(--ink-3)]" />
          <Input value={p.q} onChange={(e) => p.onQ(e.target.value)} placeholder="Tìm mã lớp, tên môn, nhóm…" className="pl-9!" />
        </label>
        {p.schools.length > 1 && (
          <Select aria-label="Trường" value={p.school} onChange={(e) => p.onSchool(e.target.value)} className="sm:w-48">
            <option value="">Mọi trường</option>
            {p.schools.map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </Select>
        )}
        <Select aria-label="Trạng thái" value={p.status} onChange={(e) => p.onStatus(e.target.value as ClassStatus | "")} className={cx("sm:w-44", p.schools.length <= 1 && "col-span-2 sm:col-span-1")}>
          <option value="">Mọi trạng thái</option>
          {(Object.keys(STATUS) as ClassStatus[]).map((k) => (
            <option key={k} value={k}>{STATUS[k].text}</option>
          ))}
        </Select>
      </div>
      {active && (
        <p className="flex items-center gap-2 text-xs text-[var(--ink-3)]" aria-live="polite">
          <span className="tabular-nums">Đang hiện {p.count}/{p.total} lớp</span>
          <button type="button" onClick={p.onClear} className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 font-medium text-[var(--accent)] hover:bg-[var(--accent-soft)]">
            <X size={12} aria-hidden /> Bỏ lọc
          </button>
        </p>
      )}
    </div>
  );
}

/** Ô chọn kiểu nút bấm liền khối, nền ô đang chọn trượt sang ô mới (năm học, học kỳ). */
function Segmented({ label, pillId, items, value, onPick, still }: { label: string; pillId: string; items: { id: string; text: string; dot?: boolean }[]; value: string; onPick: (id: string) => void; still: boolean }) {
  return (
    <div className="flex flex-wrap rounded-xl border border-[var(--line)] bg-[var(--surface)] p-0.5 shadow-[var(--shadow-1)]" role="tablist" aria-label={label}>
      {items.map((it) => (
        <button
          key={it.id}
          role="tab"
          aria-selected={it.id === value}
          onClick={() => onPick(it.id)}
          className={cx("relative min-h-10 rounded-lg px-3 py-1 text-sm transition-colors md:min-h-9", it.id === value ? "font-medium text-[#fff]" : "text-[var(--ink-2)] hover:text-[var(--ink)]")}
        >
          {it.id === value && (
            <motion.span layoutId={pillId} aria-hidden className="absolute inset-0 rounded-lg bg-[var(--accent)] shadow-[var(--shadow-2)]" transition={still ? { duration: 0 } : { duration: DUR.slow, ease: EASE }} />
          )}
          <span className="relative">
            {it.text}
            {it.dot && <span className={cx("ml-1 text-xs", it.id === value ? "text-[#a7f3d0]" : "text-[var(--accent)]")}>●<span className="sr-only"> (hiện tại)</span></span>}
          </span>
        </button>
      ))}
    </div>
  );
}

/** Dải 4 ô số liệu của học kỳ đang xem (đếm chạy lên): số lớp, sinh viên, tiến độ học kỳ, đơn chờ duyệt. */
function HubStats({ classes, today, still }: { classes: HubClass[] | null; today: string; still: boolean }) {
  const n = classes?.length ?? 0;
  const students = classes?.reduce((a, c) => a + (c.enrollments[0]?.count ?? 0), 0) ?? 0;
  const pending = classes?.reduce((a, c) => a + (c.requests[0]?.count ?? 0), 0) ?? 0;
  const progs = classes?.map((c) => sessionProgress(c.sessions, c.session_moves, c.session_total, today)) ?? [];
  const total = progs.reduce((a, p) => a + p.total, 0);
  const taught = progs.reduce((a, p) => a + p.taught, 0);
  const pct = total ? Math.round((taught / total) * 100) : 0;
  const tiles = [
    { icon: LayoutGrid, label: "Lớp đang dạy", value: n, unit: "lớp", tone: "bg-[#0f766e]/10 text-[#0f766e]" },
    { icon: Users, label: "Sinh viên", value: students, unit: "SV", tone: "bg-[#0369a1]/10 text-[#0369a1]" },
    { icon: CalendarCheck, label: "Tiến độ học kỳ", value: pct, unit: "%", tone: "bg-[#047857]/10 text-[#047857]", bar: pct },
    { icon: Inbox, label: "Đơn chờ duyệt", value: pending, unit: "đơn", tone: pending ? "bg-[#b45309]/10 text-[#b45309]" : "bg-[var(--ink)]/[0.05] text-[var(--ink-3)]" },
  ];
  return (
    <section aria-label="Số liệu học kỳ" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {tiles.map((t, i) => (
        <motion.div
          key={t.label}
          initial={still ? false : { opacity: 0, y: 10, scale: 0.985 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: DUR.slow, delay: 0.04 + i * 0.04, ease: EASE }}
          className="spot relative overflow-hidden rounded-3xl border border-[var(--line)] bg-[var(--surface)] p-4 sm:p-5"
          onPointerMove={(e) => {
            if (e.pointerType !== "mouse") return;
            const r = e.currentTarget.getBoundingClientRect();
            e.currentTarget.style.setProperty("--sx", `${e.clientX - r.left}px`);
            e.currentTarget.style.setProperty("--sy", `${e.clientY - r.top}px`);
            // Nghiêng 3D theo con trỏ ở giao diện Neon (globals.css): -0,5 … 0,5
            e.currentTarget.style.setProperty("--tx", ((e.clientX - r.left) / r.width - 0.5).toFixed(3));
            e.currentTarget.style.setProperty("--ty", ((e.clientY - r.top) / r.height - 0.5).toFixed(3));
          }}
        >
          <span className="flex items-center gap-2 text-sm font-medium text-[var(--ink-2)]">
            <span className={cx("grid h-8 w-8 shrink-0 place-items-center rounded-xl", t.tone)}>
              <t.icon size={16} aria-hidden />
            </span>
            {t.label}
          </span>
          <span className="mt-3 flex items-baseline gap-1.5">
            <span className="text-[34px] leading-none font-semibold tracking-[-0.04em] text-[var(--ink)] tabular-nums sm:text-[40px]">
              {classes ? <CountUp value={t.value} instant={still} /> : <span className="inline-block h-9 w-14 shimmer rounded-lg align-middle" />}
            </span>
            <span className="text-sm text-[var(--ink-3)]">{t.unit}</span>
          </span>
          {t.bar != null && (
            <span className="mt-3 block h-1.5 overflow-hidden rounded-full bg-[var(--ink)]/[0.07]">
              <motion.span
                className="block h-full rounded-full bg-[linear-gradient(90deg,#047857,#34d399)]"
                style={{ width: `${classes ? t.bar : 0}%`, originX: 0 }}
                initial={still ? false : { scaleX: 0 }}
                animate={{ scaleX: 1 }}
                transition={{ duration: DUR.slow, delay: 0.2, ease: EASE }}
              />
            </span>
          )}
        </motion.div>
      ))}
    </section>
  );
}

/** Khung chờ lấp lánh trong lúc tải thẻ lớp. */
function ClassSkeletons() {
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 2xl:grid-cols-3" aria-hidden>
      {[0, 1, 2, 3].map((i) => (
        <div key={i} className="overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--surface)]">
          <span className="block h-24 shimmer" />
          <div className="space-y-2.5 p-4">
            <span className="block h-5 w-3/4 shimmer rounded-lg" />
            <span className="block h-3 w-1/2 shimmer rounded-full" />
            <span className="block h-1.5 w-full shimmer rounded-full" />
          </div>
        </div>
      ))}
    </div>
  );
}

type HubActionsProps = {
  showProgress: boolean;
  hasClasses: boolean;
  demoBusy: boolean;
  onProgress: () => void;
  onDemo: () => void;
  onNewSemester: () => void;
  onCreate: () => void;
};

/** Các nút ở đầu trang Lớp học. */
export function HubActions({ showProgress, hasClasses, demoBusy, onProgress, onDemo, onNewSemester, onCreate }: HubActionsProps) {
  // Điện thoại: lưới 2 cột, việc hay dùng (Tạo lớp, Lên lớp) ở hàng đầu; "Lớp mẫu" chỉ hiện khi chưa có lớp nào.
  const btn = "min-h-11 w-full sm:w-auto md:min-h-10";
  return (
    <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:flex-wrap">
      <Button onClick={onCreate} className={cx(btn, "sm:order-last")} data-hotkey="n">
        <Plus size={16} /> Tạo lớp mới<Kbd k="N" />
      </Button>
      <Link href="/len-lop" className={cx(btn, "inline-flex items-center justify-center gap-2 rounded-xl bg-white/[0.06] px-3 text-sm font-medium text-slate-100 ring-1 ring-inset ring-white/15 hover:bg-white/10")}>
        <Presentation size={16} aria-hidden /> Lên lớp hôm nay
      </Link>
      {showProgress && (
        <Button variant="secondary" onClick={onProgress} className={btn}><ListChecks size={16} /> Tiến trình</Button>
      )}
      <Button variant="secondary" onClick={onNewSemester} className={btn}>
        <CalendarPlus size={16} /> Học kỳ mới
      </Button>
      {!hasClasses && (
        <Button variant="ghost" onClick={onDemo} disabled={demoBusy} className={cx(btn, "col-span-2")}>
          <FlaskConical size={16} /> {demoBusy ? "Đang tạo…" : "Lớp mẫu để thử"}
        </Button>
      )}
    </div>
  );
}
