"use client";
// Tab Xác nhận điểm: sinh viên bấm Xác nhận / Khiếu nại trên Cổng (lưu GK/CK lúc gửi);
// giảng viên xem, so với điểm hiện tại, trả lời và đánh dấu đã xử lý.
import { useCallback, useEffect, useMemo, useState } from "react";
import { vnDateTime } from "@/lib/datetime";
import { fmt } from "@/lib/grading/words";
import { sb, viError } from "@/lib/supabase/client";
import { n, type ClassRow, type Enrollment, type GradeRow } from "@/lib/types";
import { CellInput } from "./grade-cells";
import { Badge, Card, cx, ErrorText, Notice, Spinner, type Tone } from "./ui";
import { Xh } from "./xh";

type Conf = {
  enrollment_id: string;
  status: "pending" | "confirmed" | "disputed" | "updated" | "reopened";
  gk_snapshot: number | null;
  ck_snapshot: number | null;
  student_comment: string | null;
  teacher_reply: string | null;
  submitted_at: string | null;
  replied_at: string | null;
  submit_count: number;
};
export const CONF_LABEL: Record<Conf["status"], { text: string; tone: Tone }> = {
  pending: { text: "Chưa gửi", tone: "slate" },
  confirmed: { text: "Đã xác nhận", tone: "green" },
  disputed: { text: "Khiếu nại", tone: "rose" },
  updated: { text: "GV đã trả lời", tone: "cyan" },
  reopened: { text: "Mở lại", tone: "amber" },
};

export function ConfirmTab({ cls, enrollments, grades }: { cls: ClassRow; enrollments: Enrollment[]; grades: Map<string, GradeRow> }) {
  const [list, setList] = useState<Conf[]>([]);
  const [err, setErr] = useState("");
  const [loading, setLoading] = useState(true);
  const byId = useMemo(() => new Map(enrollments.map((e) => [e.id, e])), [enrollments]);
  const open = cls.portal?.confirm === true && cls.portal?.show_grades === true;

  const load = useCallback(async () => {
    const { data, error } = await sb()
      .from("grade_confirmations")
      .select("enrollment_id, status, gk_snapshot, ck_snapshot, student_comment, teacher_reply, submitted_at, replied_at, submit_count, enrollments!inner(class_id)")
      .eq("enrollments.class_id", cls.id);
    if (error) return setErr(viError(error));
    setList((data as unknown as Conf[]).map((c) => ({ ...c, gk_snapshot: n(c.gk_snapshot), ck_snapshot: n(c.ck_snapshot) })));
  }, [cls.id]);
  useEffect(() => {
    Promise.resolve().then(load).finally(() => setLoading(false));
  }, [load]);

  async function reply(c: Conf, text: string) {
    const t = text.trim();
    const patch = { teacher_reply: t || null, replied_at: t ? new Date().toISOString() : null, status: t ? "updated" : c.status };
    const { error } = await sb().from("grade_confirmations").update(patch).eq("enrollment_id", c.enrollment_id);
    if (error) {
      setErr(viError(error));
      return false;
    }
    setList((l) => l.map((x) => (x.enrollment_id === c.enrollment_id ? { ...x, ...patch } as Conf : x)));
    return true;
  }

  if (loading) return <Spinner />;
  const sorted = [...list].sort((a, b) => (a.status === "disputed" ? -1 : 0) - (b.status === "disputed" ? -1 : 0) || (b.submitted_at ?? "").localeCompare(a.submitted_at ?? ""));
  const cnt = (s: Conf["status"]) => list.filter((c) => c.status === s).length;

  return (
    <div className="space-y-3">
      {!open && <Notice>Sinh viên chưa thấy nút xác nhận điểm. Bật “Cho sinh viên xem điểm” và “Mở xác nhận điểm” ở tab Cài đặt khi điểm đã chốt.</Notice>}
      <div className="flex flex-wrap gap-2 text-sm">
        <Badge tone="green">{cnt("confirmed")} đã xác nhận</Badge>
        <Badge tone="rose">{cnt("disputed")} khiếu nại chờ trả lời</Badge>
        <Badge tone="cyan">{cnt("updated")} đã trả lời</Badge>
        <Badge>{enrollments.length - list.length} chưa gửi</Badge>
      </div>
      <ErrorText>{err}</ErrorText>
      <Card dense className="overflow-hidden">
        <div className="max-h-[65dvh] overflow-auto">
          <table className="w-full min-w-[52rem] text-sm">
            <thead className="sticky top-0 z-10 bg-galaxy-panel text-left text-xs text-slate-300">
              <tr>
                <th className="px-3 py-2">Sinh viên</th>
                <th className="px-3 py-2">Trạng thái</th>
                <th className="px-3 py-2 text-right">Điểm QT lúc gửi → nay</th>
                <th className="px-3 py-2 text-right">CK lúc gửi → nay</th>
                <th className="px-3 py-2">Ý kiến sinh viên</th>
                <th className="min-w-64 px-3 py-2">Trả lời của <Xh /> ✎</th>
              </tr>
            </thead>
            <tbody>
              {sorted.map((c, i) => {
                const e = byId.get(c.enrollment_id);
                const g = grades.get(c.enrollment_id);
                const st = CONF_LABEL[c.status];
                const diff = (a: number | null, b: number | null) => (a ?? -1) !== (b ?? -1);
                return (
                  <tr key={c.enrollment_id} className="border-t border-white/[0.06] align-top">
                    <td className="px-3 py-1.5">
                      <div>{e?.students.full_name}</div>
                      <div className="font-mono text-[11px] text-slate-400">{e?.students.student_code}</div>
                    </td>
                    <td className="px-3 py-1.5">
                      <Badge tone={st.tone}>{st.text}</Badge>
                      <div className="mt-0.5 text-[11px] text-slate-400 tabular-nums">{vnDateTime(c.submitted_at)}{c.submit_count > 1 && ` · lần ${c.submit_count}`}</div>
                    </td>
                    {[["gk", c.gk_snapshot, n(g?.gk)], ["ck", c.ck_snapshot, n(g?.ck)]].map(([k, a, b]) => (
                      <td key={k as string} className="px-3 py-1.5 text-right tabular-nums">
                        {fmt(a as number | null, 1) || "—"} → <span className={cx(diff(a as number | null, b as number | null) ? "font-semibold text-amber-200" : "text-slate-200")}>{fmt(b as number | null, 1) || "—"}</span>
                      </td>
                    ))}
                    <td className="max-w-72 whitespace-pre-wrap px-3 py-1.5 text-slate-200">{c.student_comment ?? <span className="text-slate-500">—</span>}</td>
                    <td className="px-0.5 py-0.5">
                      <CellInput id={`${i}:reply`} align="left" label={`Trả lời ${e?.students.full_name ?? ""}`} placeholder={c.status === "disputed" ? "Trả lời khiếu nại…" : "—"} value={c.teacher_reply ?? ""} onCommit={(v) => reply(c, v)} />
                    </td>
                  </tr>
                );
              })}
              {sorted.length === 0 && (
                <tr>
                  <td colSpan={6} className="p-6 text-center text-slate-400">Chưa có sinh viên nào gửi xác nhận.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>
      <p className="text-xs text-slate-400">Số màu vàng: điểm đã thay đổi so với lúc sinh viên gửi. Trả lời xong, sinh viên thấy câu trả lời trên Cổng và có thể xác nhận lại.</p>
    </div>
  );
}
