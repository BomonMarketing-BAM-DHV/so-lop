"use client";
import { CalendarPlus, FlaskConical, Plus, Users, BookOpen, Inbox } from "lucide-react";
import Link from "next/link";
import { motion } from "framer-motion";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { shortDate, todayVN } from "@/lib/schedule";
import { sb, viError } from "@/lib/supabase/client";
import type { Semester } from "@/lib/types";
import { UpcomingPanel } from "./calendar";
import { CreateClassDialog } from "./create-class-dialog";
import { SemesterDialog } from "./semester-dialog";
import { Badge, Button, Card, ErrorText, Select, Spinner } from "./ui";

type HubClass = {
  id: string;
  section_code: string;
  label: string | null;
  school: string | null;
  session_total: number;
  courses: { code: string; name: string } | null;
  enrollments: { count: number }[];
  requests: { count: number }[];
  sessions: { no: number; date: string | null }[];
};

export const SEM_KEY = "solop.semester";

async function fetchSemesters() {
  const { data, error } = await sb().from("semesters").select("id, code, is_current, start_date").order("code", { ascending: false });
  if (error) throw error;
  // Học kỳ thật (bắt đầu bằng năm, vd 2026-2027 HK2) mới nhất lên đầu; "Lớp mẫu (thử)" xuống cuối
  const isReal = (s: Semester) => /^\d/.test(s.code);
  return ((data ?? []) as Semester[]).sort(
    (a, b) => Number(isReal(b)) - Number(isReal(a)) || b.code.localeCompare(a.code, "vi", { numeric: true }),
  );
}

async function fetchClasses(semesterId: string) {
  const { data, error } = await sb()
    .from("classes")
    .select("id, section_code, label, school, session_total, courses(code, name), enrollments(count), requests(count), sessions(no, date)")
    .eq("semester_id", semesterId)
    .eq("requests.status", "pending")
    .order("section_code");
  if (error) throw error;
  return (data ?? []) as unknown as HubClass[];
}

export function ClassHub() {
  const router = useRouter();
  const [semesters, setSemesters] = useState<Semester[] | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [loaded, setLoaded] = useState<{ sem: string; list: HubClass[] } | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [err, setErr] = useState("");
  const [creating, setCreating] = useState(false);
  const [demoBusy, setDemoBusy] = useState(false);
  const [newSem, setNewSem] = useState(false);

  // Học kỳ đang xem: chọn tay > lần trước > học kỳ hiện tại > mới nhất
  const semId = useMemo(() => {
    if (!semesters) return null;
    if (picked && semesters.some((s) => s.id === picked)) return picked;
    const saved = typeof window !== "undefined" ? localStorage.getItem(SEM_KEY) : null;
    return semesters.find((s) => s.id === saved)?.id ?? semesters.find((s) => s.is_current)?.id ?? semesters[0]?.id ?? null;
  }, [semesters, picked]);

  useEffect(() => {
    let alive = true;
    fetchSemesters().then(
      (list) => {
        if (!alive) return;
        setSemesters(list);
        setPicked(null); // dùng học kỳ đã lưu (lớp vừa mở / vừa tạo)
      },
      (e) => alive && setErr(viError(e)),
    );
    return () => {
      alive = false;
    };
  }, [reloadKey]);

  useEffect(() => {
    if (!semId) return;
    let alive = true;
    fetchClasses(semId).then(
      (list) => alive && setLoaded({ sem: semId, list }),
      (e) => alive && setErr(viError(e)),
    );
    return () => {
      alive = false;
    };
  }, [semId, reloadKey]);

  const classes = semesters?.length === 0 ? [] : loaded?.sem === semId ? loaded.list : null;

  async function makeDemo() {
    setDemoBusy(true);
    setErr("");
    const { data, error } = await sb().rpc("create_demo_class");
    setDemoBusy(false);
    if (error) return setErr(viError(error));
    router.push(`/lop/${data}`);
  }

  if (!semesters) return err ? <ErrorText>{err}</ErrorText> : <Spinner />;
  const today = todayVN();

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">Trung tâm lớp học</h1>
          {semesters.length > 0 && (
            <div className="mt-2 flex items-center gap-2">
              <div className="w-64">
                <Select value={semId ?? ""} onChange={(e) => {
                    localStorage.setItem(SEM_KEY, e.target.value);
                    setPicked(e.target.value);
                  }} aria-label="Học kỳ">
                  {semesters.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.code}{s.is_current ? " (hiện tại)" : ""}
                    </option>
                  ))}
                </Select>
              </div>
            </div>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="ghost" onClick={makeDemo} disabled={demoBusy}>
            <FlaskConical size={16} /> {demoBusy ? "Đang tạo…" : "Lớp mẫu để thử"}
          </Button>
          <Button variant="secondary" onClick={() => setNewSem(true)}>
            <CalendarPlus size={16} /> Học kỳ mới
          </Button>
          <Button onClick={() => setCreating(true)}>
            <Plus size={16} /> Tạo lớp mới
          </Button>
        </div>
      </div>

      <ErrorText>{err}</ErrorText>

      <div className="grid gap-5 xl:grid-cols-[1fr_360px]">
        <div className="min-w-0 space-y-4">
          {semesters.length === 0 && (
            <Card className="p-6 text-sm text-slate-300">
              <p className="font-medium text-slate-50">Chào thầy/cô! Chưa có lớp nào.</p>
              <p className="mt-1">Bấm <b>Học kỳ mới</b> rồi <b>Tạo lớp mới</b> để tạo lớp đầu tiên, hoặc <b>Lớp mẫu để thử</b> để xem app với dữ liệu giả.</p>
            </Card>
          )}

          {classes === null && semesters.length > 0 && <Spinner />}
          {classes?.length === 0 && semesters.length > 0 && (
            <Card className="p-6 text-sm text-slate-300">Học kỳ này chưa có lớp. Bấm <b>Tạo lớp mới</b> để thêm.</Card>
          )}

          <motion.div
            key={semId ?? "none"}
            initial={{ scale: 0.96, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ duration: 0.2, ease: "easeOut" }}
            className="grid gap-4 sm:grid-cols-2 2xl:grid-cols-3"
          >
            {classes?.map((c) => {
              const next = c.sessions
                .filter((s) => s.date && s.date >= today)
                .sort((a, b) => (a.date! < b.date! ? -1 : 1))[0];
              const pending = c.requests[0]?.count ?? 0;
              return (
                <Link key={c.id} href={`/lop/${c.id}`} className="group block rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/60">
                  <Card tilt sheen className="h-full p-4">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="font-mono text-sm font-semibold text-cyan-300">{c.section_code}</div>
                        <div className="mt-0.5 font-medium leading-snug text-slate-50">{c.courses?.name}</div>
                      </div>
                      {pending > 0 && (
                        <Badge tone="amber">
                          <Inbox size={12} aria-hidden /> {pending} đơn chờ
                        </Badge>
                      )}
                    </div>
                    <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm text-slate-300">
                      <span className="inline-flex items-center gap-1"><Users size={14} aria-hidden /> {c.enrollments[0]?.count ?? 0} sinh viên</span>
                      <span className="inline-flex items-center gap-1"><BookOpen size={14} aria-hidden /> {c.session_total} buổi</span>
                      {c.label && <span>{c.label}</span>}
                    </div>
                    <div className="mt-2 text-xs text-slate-400">
                      {next ? `Buổi kế tiếp: B${next.no} · ${shortDate(next.date)}` : "Chưa có buổi sắp tới"}
                      {c.school && ` · ${c.school}`}
                    </div>
                  </Card>
                </Link>
              );
            })}
          </motion.div>
        </div>
        <UpcomingPanel refreshKey={reloadKey} />
      </div>

      {newSem && (
        <SemesterDialog
          onClose={() => setNewSem(false)}
          onCreated={(id) => {
            localStorage.setItem(SEM_KEY, id);
            setReloadKey((k) => k + 1);
          }}
        />
      )}
      {creating && (
        <CreateClassDialog
          onClose={() => {
            setCreating(false);
            setReloadKey((k) => k + 1); // cập nhật sĩ số + lịch sau khi nhập danh sách
          }}
          semesters={semesters}
          defaultSemesterId={semId}
          onCreated={() => setReloadKey((k) => k + 1)}
        />
      )}
    </div>
  );
}
