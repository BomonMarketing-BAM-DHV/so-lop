// Xuất cả lớp ra 1 file Excel nhiều trang (0016 / đợt cải tiến): Danh sách, Điểm danh, Bài nộp, Điểm, Nhóm, Đơn từ.
// Không xuất email / số điện thoại sinh viên (CLAUDE.md §5.1). Chỉ đọc dữ liệu của 1 lớp, theo quyền RLS của người bấm.
import type { WorkBook } from "xlsx";
import { sb } from "./supabase/client";
import { fetchAllRows } from "./supabase/fetch-all";
import type { ClassRow, Enrollment } from "./types";

type Cell = string | number | null;
const num = (v: unknown) => (v == null || v === "" ? null : Number(v));
const dmy = (iso: string | null | undefined) => (iso ? iso.slice(0, 10).split("-").reverse().join("/") : "");
const vnDT = (ts: string | null | undefined) =>
  ts ? new Date(ts).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", hour12: false }) : "";
const REQ: Record<string, string> = { leave: "Xin phép vắng", late: "Đi trễ", early: "Về sớm", bonus: "Cộng điểm" };
const ST: Record<string, string> = { pending: "Chờ duyệt", approved: "Đã duyệt", rejected: "Từ chối" };

async function q<T>(p: PromiseLike<{ data: unknown; error: unknown }>): Promise<T[]> {
  const { data, error } = await p;
  if (error) throw error;
  return (data ?? []) as T[];
}

type X = typeof import("xlsx");

function sheet(XLSX: X, wb: WorkBook, name: string, aoa: Cell[][], widths: number[]) {
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  ws["!cols"] = widths.map((wch) => ({ wch }));
  ws["!freeze"] = { xSplit: 3, ySplit: 1 };
  XLSX.utils.book_append_sheet(wb, ws, name);
}

export async function exportWholeClass(cls: ClassRow, enrollments: Enrollment[]) {
  const XLSX = await import("xlsx"); // chỉ tải khi bấm xuất
  const c = sb();
  type S = { id: string; no: number; date: string | null; counted: boolean };
  type A = { session_id: string; enrollment_id: string; present: boolean; source: string };
  type As = { id: string; no: number; title: string; mode: string; is_graded: boolean; due_at: string | null };
  type Sub = { assignment_id: string; enrollment_id: string; submitted_at: string | null; score: unknown; final_score: unknown; timeliness: string | null };
  type G = { enrollment_id: string; present_n: number; absent_ok: number; absent_ko: number; tx: unknown; tt: unknown; bt: unknown; gk: unknown; ck: unknown; attendance_status: string | null };
  type Gr = { id: string; kind: string; name: string; topic: string | null; score: unknown; leader_id: string | null };
  type R = { enrollment_id: string; type: string; for_date: string | null; points: unknown; reason: string | null; status: string; created_at: string };

  const sessions = await q<S>(c.from("sessions").select("id, no, date, counted").eq("class_id", cls.id).order("no"));
  const [att, asg, subs, grades, groups, reqs] = await Promise.all([
    sessions.length ? q<A>(fetchAllRows<A>(() => c.from("attendance").select("session_id, enrollment_id, present, source").in("session_id", sessions.map((s) => s.id)).order("session_id").order("enrollment_id"))) : Promise.resolve([] as A[]),
    q<As>(c.from("assignments").select("id, no, title, mode, is_graded, due_at").eq("class_id", cls.id).order("no")),
    q<Sub>(fetchAllRows<Sub>(() => c.from("v_submissions").select("assignment_id, enrollment_id, submitted_at, score, final_score, timeliness").eq("class_id", cls.id).order("assignment_id").order("enrollment_id"))),
    q<G>(c.from("v_grades").select("*").eq("class_id", cls.id)),
    q<Gr>(c.from("class_groups").select("id, kind, name, topic, score, leader_id").eq("class_id", cls.id).order("kind").order("name")),
    q<R>(c.from("requests").select("enrollment_id, type, for_date, points, reason, status, created_at").eq("class_id", cls.id).order("created_at")),
  ]);

  const roster = [...enrollments].sort((a, b) => a.students.student_code.localeCompare(b.students.student_code));
  const byEnr = new Map(roster.map((e) => [e.id, e]));
  const groupName = new Map(groups.map((g) => [g.id, g.name]));
  const who = (id: string): Cell[] => {
    const e = byEnr.get(id);
    return [e?.students.student_code ?? "", e?.students.full_name ?? "(đã rời lớp)"];
  };
  const wb = XLSX.utils.book_new();

  sheet(XLSX, wb, "Danh sách", [
    ["STT", "MSSV", "Họ tên", "Nhóm TT", "Nhóm CK", "%TT", "%CK", "Ghi chú"],
    ...roster.map((e, i) => [i + 1, e.students.student_code, e.students.full_name, groupName.get(e.tt_group_id ?? "") ?? "", groupName.get(e.ck_group_id ?? "") ?? "", num(e.tt_pct), num(e.ck_pct), e.note ?? ""]),
  ], [5, 13, 28, 12, 12, 6, 6, 30]);

  const mark = new Map(att.map((a) => [`${a.session_id}|${a.enrollment_id}`, a]));
  sheet(XLSX, wb, "Điểm danh", [
    ["STT", "MSSV", "Họ tên", ...sessions.map((s) => `B${s.no}${s.date ? ` ${dmy(s.date).slice(0, 5)}` : ""}${s.counted ? "" : " (không tính)"}`), "Có mặt"],
    ...roster.map((e, i) => {
      const cells = sessions.map((s) => {
        const m = mark.get(`${s.id}|${e.id}`);
        return m ? (m.present ? (m.source === "qr" ? "x (QR)" : "x") : "v") : "";
      });
      return [i + 1, e.students.student_code, e.students.full_name, ...cells, cells.filter((x) => x.startsWith("x")).length];
    }),
    [],
    ["", "", "x = có mặt, v = vắng, trống = chưa điểm danh"],
  ], [5, 13, 28, ...sessions.map(() => 9), 8]);

  const sub = new Map(subs.map((s) => [`${s.assignment_id}|${s.enrollment_id}`, s]));
  sheet(XLSX, wb, "Bài nộp", [
    ["STT", "MSSV", "Họ tên", ...asg.flatMap((a) => [`BT${a.no}: ${a.title}`, `BT${a.no} điểm`])],
    ...roster.map((e, i) => [i + 1, e.students.student_code, e.students.full_name, ...asg.flatMap((a): Cell[] => {
      const s = sub.get(`${a.id}|${e.id}`);
      if (!s) return ["", null];
      return [s.submitted_at ? `${s.timeliness ?? ""} ${vnDT(s.submitted_at)}`.trim() : "", num(s.final_score ?? s.score)];
    })]),
  ], [5, 13, 28, ...asg.flatMap(() => [24, 8])]);

  const g = new Map(grades.map((x) => [x.enrollment_id, x]));
  sheet(XLSX, wb, "Điểm", [
    ["STT", "MSSV", "Họ tên", "Có mặt", "Vắng P", "Vắng KP", "TX", "TT", "BT", "Điểm QT", "Điểm CK", "Chuyên cần"],
    ...roster.map((e, i) => {
      const r = g.get(e.id);
      return [i + 1, e.students.student_code, e.students.full_name, r?.present_n ?? null, r?.absent_ok ?? null, r?.absent_ko ?? null,
        num(r?.tx), num(r?.tt), num(r?.bt), num(r?.gk), num(r?.ck), r?.attendance_status ?? ""];
    }),
  ], [5, 13, 28, 8, 8, 8, 7, 7, 7, 7, 7, 22]);

  sheet(XLSX, wb, "Nhóm", [
    ["Loại", "Nhóm", "Đề tài", "Điểm nhóm", "Trưởng nhóm", "Thành viên"],
    ...groups.map((gr) => {
      const mem = roster.filter((e) => (gr.kind === "TT" ? e.tt_group_id : e.ck_group_id) === gr.id);
      return [gr.kind === "TT" ? "Thuyết trình" : "Cuối kỳ", gr.name, gr.topic ?? "", num(gr.score),
        gr.leader_id ? (byEnr.get(gr.leader_id)?.students.full_name ?? "") : "",
        mem.map((e) => `${e.students.student_code} ${e.students.full_name}`).join("; ")];
    }),
  ], [12, 12, 30, 10, 22, 80]);

  sheet(XLSX, wb, "Đơn từ", [
    ["MSSV", "Họ tên", "Loại", "Ngày", "Số điểm", "Lý do", "Trạng thái", "Gửi lúc"],
    ...reqs.map((r) => [...who(r.enrollment_id), REQ[r.type] ?? r.type, dmy(r.for_date), num(r.points), r.reason ?? "", ST[r.status] ?? r.status, vnDT(r.created_at)]),
  ], [13, 28, 14, 11, 8, 40, 11, 20]);

  XLSX.writeFile(wb, `Lop-${cls.section_code}-day-du.xlsx`);
}
