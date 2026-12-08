"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { SCHOOLS } from "@/lib/brand";
import { guessYearName } from "@/lib/semesters";
import { Plus, Trash2 } from "lucide-react";
import { planSessions, shortDate, slotText, WEEKDAYS, type ScheduleSlot } from "@/lib/schedule";
import { sb, viError } from "@/lib/supabase/client";
import type { AcademicYear, Semester } from "@/lib/types";
import { RosterImport } from "./roster-import";
import { Button, Dialog, ErrorText, Field, Input, Notice, Select } from "./ui";

type SourceClass = { id: string; section_code: string; label: string | null; school: string | null; session_total: number; semesters: { code: string } | null; courses: { code: string; name: string } | null };
type Opt = { id: string; name: string };

const TERM_SUGGEST = ["HK1", "HK2", "HK3", "HK hè"];

/** Một khối nhập trong form, đánh số theo thứ bậc từ lớn đến nhỏ. */
function Level({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-2">
      <h3 className="flex items-center gap-2 text-sm font-semibold text-cyan-200">
        <span className="grid h-5 w-5 place-items-center rounded-full bg-cyan-400/15 text-xs ring-1 ring-cyan-300/40">{n}</span>
        {title}
      </h3>
      {children}
    </section>
  );
}

/** Chỉ render khi đang mở, nên mỗi lần mở là một form mới. */
export function CreateClassDialog({ onClose, years, semesters, defaultSemesterId, onCreated }: {
  onClose: () => void;
  years: AcademicYear[];
  semesters: Semester[];
  defaultSemesterId: string | null;
  onCreated: (semesterId: string) => void;
}) {
  const router = useRouter();
  const def = semesters.find((s) => s.id === defaultSemesterId && s.academic_year_id);
  const [step, setStep] = useState(1);
  const [sources, setSources] = useState<SourceClass[]>([]);
  const [schools, setSchools] = useState<Opt[]>([]);
  const [courses, setCourses] = useState<{ code: string; name: string }[]>([]);
  const [school, setSchool] = useState("");
  const [yearName, setYearName] = useState(() => years.find((y) => y.id === def?.academic_year_id)?.name ?? years[0]?.name ?? guessYearName());
  const [term, setTerm] = useState(def?.term ?? "HK1");
  const [sourceId, setSourceId] = useState("");
  const [courseCode, setCourseCode] = useState("");
  const [courseName, setCourseName] = useState("");
  const [section, setSection] = useState("");
  const [label, setLabel] = useState("");
  const [total, setTotal] = useState(15);
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [slots, setSlots] = useState<ScheduleSlot[]>([{ weekday: 1, period_from: 1, period_to: 4, start_time: "", end_time: "", room: "" }]);
  const [classId, setClassId] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  useEffect(() => {
    let alive = true;
    const c = sb();
    Promise.all([
      c.from("classes").select("id, section_code, label, school, session_total, semesters(code), courses(code, name)").order("created_at", { ascending: false }),
      c.from("schools").select("id, name").order("name"),
      c.from("courses").select("code, name").order("code"),
    ]).then(([cl, sc, co]) => {
      if (!alive) return;
      const list = (cl.data ?? []) as unknown as SourceClass[];
      setSources(list);
      setSchools((sc.data ?? []) as Opt[]);
      setCourses((co.data ?? []) as { code: string; name: string }[]);
      setSchool((v) => v || list[0]?.school || "");
    });
    return () => {
      alive = false;
    };
  }, []);

  function pickSource(id: string) {
    setSourceId(id);
    const s = sources.find((x) => x.id === id);
    if (s) {
      setCourseCode(s.courses?.code ?? "");
      setCourseName(s.courses?.name ?? "");
      if (s.school) setSchool(s.school);
      setTotal(s.session_total);
    }
  }
  function pickCourse(code: string) {
    setCourseCode(code);
    const hit = courses.find((c) => c.code.toUpperCase() === code.trim().toUpperCase());
    if (hit) setCourseName(hit.name);
  }

  const plan = planSessions(start, end, slots, total);
  const setSlot = (i: number, patch: Partial<ScheduleSlot>) => setSlots(slots.map((s, j) => (j === i ? { ...s, ...patch } : s)));
  const schoolOptions = [...new Set([...schools.map((s) => s.name), ...SCHOOLS])];

  function check1() {
    if (!school.trim()) return "Chưa nhập trường.";
    if (!/^\s*\d{4}\s*-\s*\d{4}\s*$/.test(yearName)) return "Năm học cần có dạng 2026-2027.";
    if (!term.trim()) return "Chưa nhập học kỳ.";
    if (!courseCode.trim() || !courseName.trim()) return "Chưa nhập mã và tên môn học.";
    if (!section.trim()) return "Chưa nhập mã lớp học phần.";
    return "";
  }

  async function create() {
    setBusy(true);
    setErr("");
    try {
      const c = sb();
      const bad = check1();
      if (bad) throw new Error(bad);
      const { data: yearId, error: ey } = await c.rpc("ensure_academic_year", { p_name: yearName });
      if (ey) throw ey;
      const { data: semId, error: e1 } = await c.rpc("ensure_term", { p_year: yearId, p_term: term });
      if (e1) throw e1;
      let id: string;
      const src = sources.find((x) => x.id === sourceId);
      if (src) {
        const { data, error } = await c.rpc("clone_class", {
          p_src: src.id,
          p_semester: semId,
          p_section_code: section.trim().toUpperCase(),
          p_label: label.trim() || null,
          p_session_total: total,
        });
        if (error) throw error;
        id = data as string;
        const patch: Record<string, unknown> = { school: school.trim() };
        if (courseCode.trim().toUpperCase() !== src.courses?.code.toUpperCase()) {
          // Đổi sang môn khác: tạo / lấy môn rồi gắn vào lớp vừa chép
          const uid = (await c.auth.getSession()).data.session?.user.id;
          const { data: co, error: ec } = await c
            .from("courses")
            .upsert({ teacher_id: uid, code: courseCode.trim().toUpperCase(), name: courseName.trim() }, { onConflict: "teacher_id,code" })
            .select("id")
            .single();
          if (ec) throw ec;
          patch.course_id = co.id;
        }
        const { error: ep } = await c.from("classes").update(patch).eq("id", id);
        if (ep) throw ep;
      } else {
        const { data, error } = await c.rpc("create_class", {
          p_semester: semId,
          p_course_code: courseCode,
          p_course_name: courseName,
          p_section_code: section,
          p_label: label || null,
          p_school: school || null,
          p_session_total: total,
        });
        if (error) throw error;
        id = data as string;
      }
      if (start && slots.length) {
        const { error: e2 } = await c.from("classes").update({ start_date: start, end_date: end || null }).eq("id", id);
        if (e2) throw e2;
        const rows = slots.map((s) => ({
          class_id: id,
          weekday: s.weekday,
          period_from: s.period_from || null,
          period_to: s.period_to || s.period_from || null,
          start_time: s.start_time || null,
          end_time: s.end_time || null,
          room: s.room.trim() || null,
        }));
        const { error: e3 } = await c.from("class_schedules").insert(rows);
        if (e3) throw e3;
        const { error: e4 } = await c.rpc("apply_class_schedule", { p_class: id });
        if (e4) throw e4;
      }
      setClassId(id);
      setStep(3);
      onCreated(semId as string);
    } catch (e) {
      setErr(viError(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open onClose={onClose} title={`Tạo lớp mới · Bước ${step}/3`} wide={step !== 1}>
      {step === 1 && (
        <div className="space-y-4">
          {sources.length > 0 && (
            <Field label="Bắt đầu nhanh: chép cấu hình từ lớp cũ (tuỳ chọn)" hint="Chép cách tính điểm, cài đặt Cổng và danh sách bài tập. Không chép sinh viên hay điểm.">
              <Select value={sourceId} onChange={(e) => pickSource(e.target.value)}>
                <option value="">Không chép</option>
                {sources.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.section_code} · {s.courses?.name} · {s.semesters?.code}
                  </option>
                ))}
              </Select>
            </Field>
          )}
          <Level n={1} title="Trường">
            <Input list="school-list" value={school} onChange={(e) => setSchool(e.target.value)} placeholder="Trường Đại học Hùng Vương TP.HCM" aria-label="Trường" />
            <datalist id="school-list">
              {schoolOptions.map((s) => (
                <option key={s} value={s} />
              ))}
            </datalist>
          </Level>
          <div className="grid grid-cols-2 gap-3">
            <Level n={2} title="Năm học">
              <Input list="year-list" value={yearName} onChange={(e) => setYearName(e.target.value)} placeholder="2026-2027" aria-label="Năm học" />
              <datalist id="year-list">
                {years.map((y) => (
                  <option key={y.id} value={y.name} />
                ))}
              </datalist>
            </Level>
            <Level n={3} title="Học kỳ">
              <Input list="term-list" value={term} onChange={(e) => setTerm(e.target.value)} placeholder="HK1" aria-label="Học kỳ" />
              <datalist id="term-list">
                {TERM_SUGGEST.map((t) => (
                  <option key={t} value={t} />
                ))}
              </datalist>
            </Level>
          </div>
          <Level n={4} title="Môn học">
            <div className="grid grid-cols-3 gap-3">
              <Input list="course-list" value={courseCode} onChange={(e) => pickCourse(e.target.value)} placeholder="MKT101" aria-label="Mã học phần" />
              <datalist id="course-list">
                {courses.map((c) => (
                  <option key={c.code} value={c.code}>{c.name}</option>
                ))}
              </datalist>
              <Input className="col-span-2" value={courseName} onChange={(e) => setCourseName(e.target.value)} placeholder="Quản trị quan hệ khách hàng" aria-label="Tên học phần" />
            </div>
          </Level>
          <Level n={5} title="Lớp học phần">
            <div className="grid grid-cols-2 gap-3">
              <Input value={section} onChange={(e) => setSection(e.target.value)} placeholder="DH24MK01" aria-label="Mã lớp học phần" />
              <Input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Tên gọi, vd. Lớp Sáng Thứ 2" aria-label="Tên gọi lớp (tuỳ chọn)" />
            </div>
          </Level>
          <ErrorText>{err}</ErrorText>
          <div className="flex justify-end">
            <Button
              onClick={() => {
                const bad = check1();
                if (bad) return setErr(bad);
                setErr("");
                setStep(2);
              }}
            >
              Tiếp: Thời gian & phòng học →
            </Button>
          </div>
        </div>
      )}

      {step === 2 && (
        <div className="space-y-4">
          <p className="text-sm text-slate-300">
            {school} · {yearName} {term} · {courseCode.toUpperCase()} – {courseName} · <b className="text-slate-50">{section.toUpperCase()}</b>
          </p>
          <div className="grid grid-cols-3 gap-3">
            <Field label="Tổng số buổi">
              <Input type="number" min={1} max={30} value={total} onChange={(e) => setTotal(Math.max(1, Math.min(30, Number(e.target.value) || 1)))} />
            </Field>
            <Field label="Ngày bắt đầu">
              <Input type="date" value={start} onChange={(e) => setStart(e.target.value)} />
            </Field>
            <Field label="Ngày kết thúc (tuỳ chọn)">
              <Input type="date" value={end} min={start || undefined} onChange={(e) => setEnd(e.target.value)} />
            </Field>
          </div>
          <div className="space-y-2">
            <span className="text-sm font-medium text-slate-200">Lịch học cố định mỗi tuần</span>
            {slots.map((s, i) => (
              <div key={i} className="grid grid-cols-12 items-end gap-2 rounded-xl border border-white/10 bg-white/[0.03] p-2">
                <label className="col-span-6 text-xs text-slate-400 sm:col-span-2">
                  Thứ
                  <Select value={s.weekday} onChange={(e) => setSlot(i, { weekday: Number(e.target.value) })} aria-label={`Thứ, ca ${i + 1}`}>
                    {WEEKDAYS.map((w) => (
                      <option key={w.v} value={w.v}>{w.label === "CN" ? "Chủ nhật" : `Thứ ${w.label.slice(1)}`}</option>
                    ))}
                  </Select>
                </label>
                <label className="col-span-6 text-xs text-slate-400 sm:col-span-2">
                  Tiết từ–đến
                  <div className="flex items-center gap-1">
                    <Input type="number" min={1} max={16} value={s.period_from ?? ""} aria-label={`Tiết bắt đầu, ca ${i + 1}`}
                      onChange={(e) => setSlot(i, { period_from: e.target.value ? Number(e.target.value) : null })} className="px-2" />
                    <Input type="number" min={1} max={16} value={s.period_to ?? ""} aria-label={`Tiết kết thúc, ca ${i + 1}`}
                      onChange={(e) => setSlot(i, { period_to: e.target.value ? Number(e.target.value) : null })} className="px-2" />
                  </div>
                </label>
                <label className="col-span-12 text-xs text-slate-400 sm:col-span-4">
                  Giờ (tuỳ chọn)
                  <div className="flex items-center gap-1">
                    <Input type="time" value={s.start_time ?? ""} aria-label={`Giờ bắt đầu, ca ${i + 1}`} onChange={(e) => setSlot(i, { start_time: e.target.value })} className="px-2" />
                    <Input type="time" value={s.end_time ?? ""} aria-label={`Giờ kết thúc, ca ${i + 1}`} onChange={(e) => setSlot(i, { end_time: e.target.value })} className="px-2" />
                  </div>
                </label>
                <label className="col-span-10 text-xs text-slate-400 sm:col-span-3">
                  Phòng
                  <Input value={s.room} placeholder="A.201" aria-label={`Phòng, ca ${i + 1}`} onChange={(e) => setSlot(i, { room: e.target.value })} />
                </label>
                <div className="col-span-2 flex justify-end sm:col-span-1">
                  <Button variant="ghost" className="px-2" aria-label={`Xoá ca ${i + 1}`} onClick={() => setSlots(slots.filter((_, j) => j !== i))}>
                    <Trash2 size={16} />
                  </Button>
                </div>
              </div>
            ))}
            <Button variant="secondary" onClick={() => setSlots([...slots, { weekday: 4, period_from: 1, period_to: 4, start_time: "", end_time: "", room: slots.at(-1)?.room ?? "" }])}>
              <Plus size={16} /> Thêm ca học trong tuần
            </Button>
          </div>
          {plan.length > 0 && (
            <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3 text-xs text-slate-300">
              <div className="mb-1 font-medium text-slate-100">
                Xếp được {plan.length}/{total} buổi{plan.length < total && " (ngày kết thúc quá sớm, thiếu buổi)"}:
              </div>
              <div className="flex flex-wrap gap-x-3 gap-y-1 tabular-nums">
                {plan.map((p) => (
                  <span key={p.no} title={slotText(slots[p.slot])}>
                    B{p.no}: {shortDate(p.date)}
                  </span>
                ))}
              </div>
            </div>
          )}
          <p className="text-xs text-slate-400">Có thể bỏ trống ngày bắt đầu để xếp lịch sau.</p>
          <ErrorText>{err}</ErrorText>
          <div className="flex justify-between">
            <Button variant="secondary" onClick={() => setStep(1)}>← Quay lại</Button>
            <Button onClick={create} disabled={busy}>{busy ? "Đang tạo…" : "Tạo lớp, tiếp: Danh sách →"}</Button>
          </div>
        </div>
      )}

      {step === 3 && classId && (
        <div className="space-y-4">
          <Notice>Đã tạo lớp {section.toUpperCase()}. Giờ nhập danh sách sinh viên (có thể làm sau).</Notice>
          <RosterImport classId={classId} existingCodes={[]} />
          <div className="flex justify-end">
            <Button onClick={() => { onClose(); router.push(`/lop/${classId}`); }}>Mở lớp →</Button>
          </div>
        </div>
      )}
    </Dialog>
  );
}
