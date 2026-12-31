"use client";
// Thẻ "Sinh viên học ghép" (tab Sinh viên của lớp, 0041): ghi nhận bạn đăng ký ở lớp này nhưng học ở lớp khác,
// và xem bạn nào từ lớp khác sang học ghép ở lớp này.
import { ArrowLeftRight } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { setHocGhep, type HocGhep } from "@/lib/hoc-ghep";
import { sb, viError } from "@/lib/supabase/client";
import type { ClassRow, Enrollment } from "@/lib/types";
import { Badge, Button, Card, ErrorText, Field, Select } from "./ui";
import { Xh } from "./xh";

type Target = { id: string; section_code: string; label: string | null; semester_id: string; course_id: string | null; courses: { name: string } | null };

export function HocGhepCard({ cls, enrollments, hocGhep, onChanged }: {
  cls: ClassRow;
  enrollments: Enrollment[];
  hocGhep: Map<string, HocGhep>;
  onChanged: () => Promise<void> | void;
}) {
  const [targets, setTargets] = useState<Target[]>([]);
  const [student, setStudent] = useState("");
  const [host, setHost] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  useEffect(() => {
    sb().from("classes").select("id, section_code, label, semester_id, course_id, courses(name)").neq("id", cls.id)
      .then(({ data }) => {
        const courseId = cls.courses?.id;
        const list = ((data ?? []) as unknown as Target[]).sort((a, b) =>
          Number(b.course_id === courseId) - Number(a.course_id === courseId) ||
          Number(b.semester_id === cls.semester_id) - Number(a.semester_id === cls.semester_id) ||
          a.section_code.localeCompare(b.section_code, "vi", { numeric: true }));
        setTargets(list);
        if (list[0]?.course_id === courseId) setHost(list[0].id);
      });
  }, [cls.id, cls.semester_id, cls.courses?.id]);

  const byId = useMemo(() => new Map(enrollments.map((e) => [e.id, e])), [enrollments]);
  const entries = [...hocGhep.entries()].filter(([id]) => byId.has(id));
  const homes = entries.filter(([, h]) => h.role === "home");
  const guests = entries.filter(([, h]) => h.role === "host");
  const free = enrollments.filter((e) => !hocGhep.has(e.id));

  async function run(f: () => PromiseLike<{ error: unknown }>) {
    setBusy(true);
    setErr("");
    const { error } = await f();
    setBusy(false);
    if (error) return setErr(viError(error));
    await onChanged();
    setStudent("");
  }

  const name = (id: string) => {
    const e = byId.get(id);
    return e ? `${e.students.full_name} (${e.students.student_code})` : "";
  };

  return (
    <Card className="h-fit p-4">
      <h3 className="mb-1 flex items-center gap-2 font-semibold"><ArrowLeftRight size={16} aria-hidden /> Sinh viên học ghép</h3>
      <p className="mb-3 text-xs text-slate-400">
        Bạn đăng ký ở lớp này nhưng học ở lớp khác của <Xh />: điểm danh, nhóm, bài nộp ở lớp kia. Lớp này không tính vắng,
        điểm và phiếu điểm tự lấy từ lớp kia.
      </p>

      {homes.length + guests.length > 0 && (
        <ul className="mb-3 space-y-2 text-sm">
          {homes.map(([id, h]) => (
            <li key={id} className="flex items-center gap-2">
              <div className="min-w-0 flex-1">
                <div className="truncate">{name(id)}</div>
                <div className="text-xs text-amber-200">Học ở lớp {h.otherCode}</div>
              </div>
              <Button variant="ghost" disabled={busy} onClick={() => run(() => setHocGhep(id, null))}>Bỏ</Button>
            </li>
          ))}
          {guests.map(([id, h]) => (
            <li key={id} className="min-w-0">
              <div className="truncate">{name(id)}</div>
              <div className="text-xs text-violet-200">Từ lớp {h.otherCode} sang học ghép (điểm nộp ở lớp {h.otherCode})</div>
            </li>
          ))}
        </ul>
      )}

      <div className="space-y-2">
        <Field label="Sinh viên của lớp này">
          <Select value={student} onChange={(e) => setStudent(e.target.value)}>
            <option value="">Chọn sinh viên…</option>
            {free.map((e) => <option key={e.id} value={e.id}>{e.students.full_name} · {e.students.student_code}</option>)}
          </Select>
        </Field>
        <Field label="Học thực tế ở lớp">
          <Select value={host} onChange={(e) => setHost(e.target.value)}>
            <option value="">Chọn lớp…</option>
            {targets.map((t) => <option key={t.id} value={t.id}>{t.section_code}{t.label ? ` (${t.label})` : ""}{t.courses?.name ? ` · ${t.courses.name}` : ""}</option>)}
          </Select>
        </Field>
        <ErrorText>{err}</ErrorText>
        <Button className="w-full" disabled={busy || !student || !host} onClick={() => run(() => setHocGhep(student, host))}>
          {busy ? "Đang lưu…" : "Ghi nhận học ghép"}
        </Button>
        <p className="text-xs text-slate-400">Bạn chưa có tên ở lớp kia thì tự được thêm vào danh sách lớp đó.</p>
      </div>
    </Card>
  );
}

/** Nhãn nhỏ cạnh tên sinh viên. */
export function HocGhepBadge({ h }: { h: HocGhep | undefined }) {
  if (!h) return null;
  return h.role === "home"
    ? <Badge tone="amber">Học ghép ở {h.otherCode}</Badge>
    : <Badge tone="violet">Học ghép từ {h.otherCode}</Badge>;
}
