// Báo cáo tháng (0023): buổi đã dạy + việc bộ môn và việc cá nhân đã tick "đưa vào báo cáo" → bản nháp để sửa.
import { sb } from "./supabase/client";

export type ReportSession = {
  date: string;
  no: number;
  class_id: string;
  section_code: string;
  school: string | null;
  course_name: string;
  period_from: number | null;
  period_to: number | null;
  topic: string | null;
  note: string | null;
};
export type ReportDeptTask = { id: string; title: string; status: string; due_at: string | null; completed_at: string | null; department: string; category: string | null };
export type ReportItem = { id: string; kind: "task" | "event"; title: string; notes: string | null; status: string; starts_at: string | null; done_at: string | null; type: string | null };
export type ReportEvidence = { title: string; category: string; happened_on: string | null; owner_id: string };
export type ReportData = { sessions: ReportSession[]; dept_tasks: ReportDeptTask[]; items: ReportItem[]; evidence?: ReportEvidence[] };

/** "2026-12" → ngày đầu, ngày cuối tháng (yyyy-mm-dd). */
export function monthRange(month: string): { from: string; to: string } {
  const [y, m] = month.split("-").map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return { from: `${month}-01`, to: `${month}-${String(last).padStart(2, "0")}` };
}

/** Tháng hiện tại theo giờ Việt Nam, dạng "2026-12". */
export function thisMonth(now = new Date()): string {
  return now.toLocaleString("sv-SE", { timeZone: "Asia/Ho_Chi_Minh" }).slice(0, 7);
}

export async function fetchReport(month: string): Promise<ReportData> {
  const { from, to } = monthRange(month);
  const [{ data, error }, ev] = await Promise.all([
    sb().rpc("my_report", { p_from: from, p_to: to }),
    // Minh chứng trong tháng (0027): của tôi hoặc được gắn thẻ đã xác nhận. Chưa chạy SQL thì bỏ qua.
    sb().from("evidence").select("title, category, happened_on, owner_id").gte("happened_on", from).lte("happened_on", to).order("happened_on").limit(500),
  ]);
  if (error) throw error;
  return { ...(data as ReportData), evidence: ev.error ? [] : (ev.data as ReportEvidence[]) };
}

const dm = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;
const vnDay = (ts: string) => new Date(ts).toLocaleString("sv-SE", { timeZone: "Asia/Ho_Chi_Minh" }).slice(0, 10);
const periods = (s: Pick<ReportSession, "period_from" | "period_to">) =>
  s.period_from && s.period_to ? s.period_to - s.period_from + 1 : null;

/** Gom buổi dạy theo lớp: số buổi, số tiết (nếu biết), các ngày, nội dung. */
export function groupSessions(sessions: ReportSession[]) {
  const by = new Map<string, { label: string; school: string | null; days: string[]; periods: number; unknownPeriods: number; topics: string[] }>();
  for (const s of sessions) {
    const g = by.get(s.class_id) ?? { label: `${s.course_name} (${s.section_code})`, school: s.school, days: [], periods: 0, unknownPeriods: 0, topics: [] };
    g.days.push(dm(s.date));
    const p = periods(s);
    if (p) g.periods += p;
    else g.unknownPeriods += 1;
    if (s.topic?.trim()) g.topics.push(s.topic.trim());
    by.set(s.class_id, g);
  }
  return [...by.values()];
}

/** Bản nháp báo cáo tháng (chữ thường, để chép sang mẫu của khoa). */
export function buildReport(month: string, d: ReportData, name?: string | null): string {
  const [y, m] = month.split("-");
  const lines: string[] = [`BÁO CÁO CÔNG VIỆC THÁNG ${Number(m)}/${y}`];
  if (name?.trim()) lines.push(`Giảng viên: ${name.trim()}`);
  lines.push("");

  const classes = groupSessions(d.sessions);
  const totalPeriods = classes.reduce((a, c) => a + c.periods, 0);
  lines.push("1. Giảng dạy");
  if (!classes.length) lines.push("- Không có buổi dạy nào được ghi trong sổ lớp.");
  for (const c of classes) {
    const n = c.days.length;
    const tiet = c.periods ? `, ${c.periods} tiết${c.unknownPeriods ? ` (${c.unknownPeriods} buổi chưa ghi tiết)` : ""}` : "";
    lines.push(`- ${c.label}${c.school ? `, ${c.school}` : ""}: ${n} buổi${tiet} (${c.days.join(", ")}).`);
    if (c.topics.length) lines.push(`  Nội dung: ${[...new Set(c.topics)].join("; ")}.`);
  }
  if (classes.length > 1) lines.push(`  Tổng: ${d.sessions.length} buổi${totalPeriods ? `, ${totalPeriods} tiết` : ""}.`);
  lines.push("");

  const done = (s: string) => s === "done";
  const taskLine = (title: string, status: string, doneAt: string | null, extra?: string | null) =>
    `- ${title}${extra ? ` (${extra})` : ""}: ${done(status) ? `đã xong${doneAt ? ` ${dm(vnDay(doneAt))}` : ""}` : status === "doing" || status === "review" ? "đang làm" : "chưa bắt đầu"}.`;

  lines.push("2. Công việc bộ môn");
  if (!d.dept_tasks.length) lines.push("- (Chưa chọn việc bộ môn nào để đưa vào báo cáo.)");
  for (const t of d.dept_tasks) lines.push(taskLine(t.title, t.status, t.completed_at, t.department));
  lines.push("");

  lines.push("3. Công việc khác");
  if (!d.items.length) lines.push("- (Chưa chọn việc nào để đưa vào báo cáo.)");
  const byType = new Map<string, ReportItem[]>();
  for (const i of d.items) byType.set(i.type ?? "", [...(byType.get(i.type ?? "") ?? []), i]);
  for (const [type, items] of byType) {
    if (type) lines.push(`${type}:`);
    for (const i of items) {
      if (i.kind === "event") lines.push(`- ${i.title}${i.starts_at ? ` (${dm(vnDay(i.starts_at))})` : ""}.`);
      else lines.push(taskLine(i.title, i.status, i.done_at));
    }
  }
  lines.push("");

  if (d.evidence?.length) {
    lines.push("Minh chứng trong tháng (đã lưu trong Kho minh chứng):");
    for (const e of d.evidence) lines.push(`- ${e.happened_on ? `${dm(e.happened_on)}: ` : ""}${e.title}.`);
    lines.push("");
  }

  const late = [...d.dept_tasks.filter((t) => !done(t.status)).map((t) => t.title), ...d.items.filter((i) => i.kind === "task" && !done(i.status)).map((i) => i.title)];
  lines.push("4. Việc chuyển sang tháng sau");
  lines.push(late.length ? late.map((t) => `- ${t}.`).join("\n") : "- Không có.");
  return lines.join("\n");
}

/** Tải bản nháp thành file Word (.doc dạng HTML, Word mở được). */
export function downloadDoc(fileName: string, text: string) {
  const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const body = text.split("\n").map((l) => (l.trim() ? `<p>${esc(l)}</p>` : "<p>&nbsp;</p>")).join("");
  const html = `<html><head><meta charset="utf-8"><style>body{font-family:"Times New Roman";font-size:13pt}p{margin:0 0 4pt}</style></head><body>${body}</body></html>`;
  const url = URL.createObjectURL(new Blob(["﻿", html], { type: "application/msword" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
