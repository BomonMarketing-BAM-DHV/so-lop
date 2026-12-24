"use client";
// TRANG TẠM để bấm thử tab Thuyết trình trên bản xem trước, dữ liệu giả trong máy (không gọi Supabase). Gỡ trước khi gộp.
import { useMemo } from "react";
import { PresentationsTab } from "@/components/presentations-tab";
import type { ClassRow, Enrollment } from "@/lib/types";

type Row = Record<string, unknown>;
const db: Record<string, Row[]> = {
  class_groups: [
    { id: "g1", class_id: "c", kind: "TT", name: "Đề tài 1", topic: "Sứ mệnh nội dung", present_session: 3, score: null, comment: null, leader_id: null, detail: { no: 1 } },
    { id: "g2", class_id: "c", kind: "TT", name: "Nhóm 1", topic: "Thương hiệu phát triển", present_session: 4, score: null, comment: null, leader_id: null, detail: { no: 2 } },
    { id: "g8", class_id: "c", kind: "TT", name: "Nhóm 8", topic: "Persona và hành trình 5A", present_session: 2, score: null, comment: null, leader_id: null, detail: {} },
    { id: "g3", class_id: "c", kind: "TT", name: "Nhóm 2", topic: "Content mix", present_session: 5, score: null, comment: null, leader_id: null, detail: {} },
    { id: "g4", class_id: "c", kind: "TT", name: "Nhóm 3", topic: null, present_session: null, score: null, comment: null, leader_id: null, detail: {} },
    { id: "g5", class_id: "c", kind: "TT", name: "Đề tài 5", topic: null, present_session: null, score: null, comment: null, leader_id: null, detail: { no: 5 } },
  ],
  sessions: Array.from({ length: 10 }, (_, i) => ({ no: i + 1, date: `2027-01-${String(7 + i).padStart(2, "0")}` })),
};
let seq = 100;
function q(table: string) {
  const filters: [string, unknown][] = [];
  let mode: "select" | "update" | "delete" | "insert" = "select";
  let payload: Row = {};
  const exec = () => {
    const rows = db[table];
    const hit = (r: Row) => filters.every(([k, v]) => r[k] === v);
    if (mode === "select") return { data: rows.filter(hit).map((r) => ({ ...r })), error: null };
    if (mode === "insert") {
      if (rows.some((r) => r.kind === payload.kind && r.name === payload.name)) return { data: null, error: { message: "duplicate key value violates unique constraint" } };
      rows.push({ id: `n${++seq}`, ...payload });
      return { data: null, error: null };
    }
    if (mode === "update") { rows.forEach((r) => hit(r) && Object.assign(r, payload)); return { data: null, error: null }; }
    db[table] = rows.filter((r) => !hit(r));
    return { data: null, error: null };
  };
  const b = {
    select: () => b, order: () => b,
    eq: (k: string, v: unknown) => { filters.push([k, v]); return b; },
    update: (p: Row) => { mode = "update"; payload = p; return b; },
    insert: (p: Row) => { mode = "insert"; payload = p; return b; },
    delete: () => { mode = "delete"; return b; },
    then: (res: (x: unknown) => void) => setTimeout(() => res(exec()), 150),
  };
  return b;
}
const fake = () => ({ from: q }) as never;

export default function Page() {
  const enr = useMemo(() => {
    const mk = (i: number, g: string | null) => ({ id: `e${i}`, student_id: `s${i}`, tt_group_id: g, ck_group_id: null, tt_pct: null, ck_pct: null, bonus_kk: 0, minus_pts: 0, note: null, students: { student_code: `SV${i}`, full_name: `Sinh viên ${i}`, email: null, phone: null } });
    return [mk(1, "g2"), mk(2, "g2"), mk(3, "g8"), mk(4, "g8"), mk(5, "g3"), mk(6, "g4")] as Enrollment[];
  }, []);
  const cls = { id: "c", semester_id: "s", section_code: "THU", label: null, school: null, session_total: 10, grading: {}, portal: {}, courses: null } as ClassRow;
  return (
    <main className="mx-auto max-w-6xl p-4">
      <h1 className="mb-3 text-lg font-semibold">Thử tab Thuyết trình (dữ liệu giả)</h1>
      <PresentationsTab cls={cls} enrollments={enr} onChanged={() => {}} db={fake} />
    </main>
  );
}
