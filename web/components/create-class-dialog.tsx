"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { SCHOOLS } from "@/lib/brand";
import { Plus, Trash2 } from "lucide-react";
import { planSessions, shortDate, slotText, WEEKDAYS, type ScheduleSlot } from "@/lib/schedule";
import { sb, viError } from "@/lib/supabase/client";
import type { Semester } from "@/lib/types";
import { RosterImport } from "./roster-import";
import { Button, Dialog, ErrorText, Field, Input, Notice, Select } from "./ui";

type SourceClass = { id: string; section_code: string; label: string | null; school: string | null; session_total: number; semesters: { code: string } | null; courses: { code: string; name: string } | null };

/** Chỉ render khi đang mở, nên mỗi lần mở là một form mới. */
export function CreateClassDialog({ onClose, semesters, defaultSemesterId, onCreated }: {
  onClose: () => void;
  semesters: Semester[];
  defaultSemesterId: string | null;
  onCreated: () => void;
}) {
  const router = useRouter();
  const [step, setStep] = useState(1);
  const [sources, setSources] = useState<SourceClass[]>([]);
  const [semCode, setSemCode] = useState(() => semesters.find((s) => s.id === defaultSemesterId)?.code ?? "");
  const [sourceId, setSourceId] = useState("");
  const [courseCode, setCourseCode] = useState("");
  const [courseName, setCourseName] = useState("");
  const [section, setSection] = useState("");
  const [label, setLabel] = useState("");
  const [school, setSchool] = useState(SCHOOLS[0]);
  const [total, setTotal] = useState(15);
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [slots, setSlots] = useState<ScheduleSlot[]>([{ weekday: 1, period_from: 1, period_to: 4, start_time: "", end_time: "", room: "" }]);
  const [classId, setClassId] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  useEffect(() => {
    let alive = true;
    sb()
      .from("classes")
      .select("id, section_code, label, school, session_total, semesters(code), courses(code, name)")
      .order("created_at", { ascending: false })
      .then(({ data }) => {
        if (!alive) return;
        const list = (data ?? []) as unknown as SourceClass[];
        setSources(list);
        // Mặc định chép từ lớp tạo gần nhất
        if (list[0]) pickSource(list[0].id, list);
      });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function pickSource(id: string, list = sources) {
    setSourceId(id);
    const s = list.find((x) => x.id === id);
    if (s) {
      setCourseCode(s.courses?.code ?? "");
      setCourseName(s.courses?.name ?? "");
      setSchool(s.school ?? SCHOOLS[0]);
      setTotal(s.session_total);
    }
  }

  const plan = planSessions(start, end, slots, total);
  const setSlot = (i: number, patch: Partial<ScheduleSlot>) => setSlots(slots.map((s, j) => (j === i ? { ...s, ...patch } : s)));

  async function create() {
    setBusy(true);
    setErr("");
    try {
      const c = sb();
      if (!semCode.trim()) throw new Error("Chưa nhập học kỳ.");
      if (!section.trim()) throw new Error("Chưa nhập mã lớp học phần.");
      const { data: semId, error: e1 } = await c.rpc("ensure_semester", { p_code: semCode.trim() });
      if (e1) throw e1;
      let id: string;
      if (sourceId) {
        const { data, error } = await c.rpc("clone_class", {
          p_src: sourceId,
          p_semester: semId,
          p_section_code: section.trim().toUpperCase(),
          p_label: label.trim() || null,
          p_session_total: total,
        });
        if (error) throw error;
        id = data as string;
        await c.from("classes").update({ school }).eq("id", id);
      } else {
        if (!courseCode.trim() || !courseName.trim()) throw new Error("Chưa nhập mã và tên học phần.");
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
      onCreated();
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
          <Field label="Học kỳ" hint="Chọn học kỳ có sẵn hoặc gõ học kỳ mới, ví dụ 2026-2027 HK2.">
            <Input list="semester-list" value={semCode} onChange={(e) => setSemCode(e.target.value)} placeholder="2026-2027 HK2" />
            <datalist id="semester-list">
              {semesters.map((s) => (
                <option key={s.id} value={s.code} />
              ))}
            </datalist>
          </Field>
          <Field label="Chép cấu hình từ lớp cũ" hint="Chép cấu hình điểm, cài đặt Cổng và danh sách bài tập. Không chép sinh viên hay điểm.">
            <Select value={sourceId} onChange={(e) => pickSource(e.target.value)}>
              <option value="">Không chép (lớp đầu tiên của học phần)</option>
              {sources.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.section_code} · {s.courses?.name} · {s.semesters?.code}
                </option>
              ))}
            </Select>
          </Field>
          {!sourceId && (
            <div className="grid grid-cols-3 gap-3">
              <Field label="Mã học phần">
                <Input value={courseCode} onChange={(e) => setCourseCode(e.target.value)} placeholder="MAR421" />
              </Field>
              <div className="col-span-2">
                <Field label="Tên học phần">
                  <Input value={courseName} onChange={(e) => setCourseName(e.target.value)} placeholder="Quản trị truyền thông marketing tích hợp (IMC)" />
                </Field>
              </div>
            </div>
          )}
          <div className="grid grid-cols-2 gap-3">
            <Field label="Mã lớp học phần">
              <Input value={section} onChange={(e) => setSection(e.target.value)} placeholder="MAR42110" />
            </Field>
            <Field label="Tên gọi (tuỳ chọn)">
              <Input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Chiều thứ 2" />
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Trường">
              <Select value={school} onChange={(e) => setSchool(e.target.value)}>
                {[...new Set([...SCHOOLS, school])].map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </Select>
            </Field>
            <Field label="Số buổi">
              <Input type="number" min={1} max={30} value={total} onChange={(e) => setTotal(Math.max(1, Math.min(30, Number(e.target.value) || 1)))} />
            </Field>
          </div>
          <ErrorText>{err}</ErrorText>
          <div className="flex justify-end">
            <Button
              onClick={() => {
                if (!semCode.trim() || !section.trim()) return setErr("Cần nhập học kỳ và mã lớp học phần.");
                if (!sourceId && (!courseCode.trim() || !courseName.trim())) return setErr("Cần nhập mã và tên học phần.");
                setErr("");
                setStep(2);
              }}
            >
              Tiếp: Lịch học →
            </Button>
          </div>
        </div>
      )}

      {step === 2 && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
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
