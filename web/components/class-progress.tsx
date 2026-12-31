"use client";
// Tab "Tiến trình" của lớp: Bắt đầu học kỳ (tự tính từ dữ liệu) + Kết thúc học kỳ (giảng viên đánh dấu từng bước).
// Lớp tạo từ phân công bộ môn: đánh dấu xong thì tự tick việc bộ môn tương ứng (0018 class_closeout_mark).
import { CheckCircle2, Circle, Download, FileSpreadsheet, Flag, Rocket } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { dmy } from "@/lib/schedule";
import { CLOSE_STEPS, fetchProgress, markCloseout, START_STEPS, type CloseStep, type ProgressData } from "@/lib/progress";
import { sb, viError } from "@/lib/supabase/client";
import type { ClassRow, Enrollment, GradeRow } from "@/lib/types";
import { Badge, Button, Card, cx, ErrorText, LoadError, Notice, Spinner } from "./ui";
import { xhWord } from "@/lib/xung-ho";

const vnTime = (ts: string) => new Date(ts).toLocaleDateString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", day: "2-digit", month: "2-digit" });

export function ProgressTab({ cls, enrollments, grades, go, onPortalOpen }: {
  cls: ClassRow; enrollments: Enrollment[]; grades: Map<string, GradeRow>; go: (tab: string) => void; onPortalOpen: () => Promise<boolean>;
}) {
  const [d, setD] = useState<ProgressData | null>(null);
  const [err, setErr] = useState("");
  const [disputed, setDisputed] = useState(0);
  const [busy, setBusy] = useState<string | null>(null);
  const [info, setInfo] = useState("");
  const [due, setDue] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [p] = await fetchProgress({ classId: cls.id });
      setD(p ?? null);
    } catch (e) {
      setErr(viError(e));
    }
    const c = await sb().from("grade_confirmations").select("enrollment_id, enrollments!inner(class_id)", { count: "exact", head: true })
      .eq("enrollments.class_id", cls.id).eq("status", "disputed");
    setDisputed(c.count ?? 0);
    const g = await sb().rpc("my_grade_deadlines", { p_from: "2000-01-01", p_to: "2100-01-01" });
    const mine = ((g.data ?? []) as { class_id: string; due_date: string }[]).find((x) => x.class_id === cls.id);
    setDue(mine?.due_date ?? cls.grade_due_override ?? null);
  }, [cls.id, cls.grade_due_override]);
  useEffect(() => {
    Promise.resolve().then(load);
  }, [load]);

  async function toggle(s: CloseStep, done: boolean) {
    if (!d) return;
    setBusy(s.k);
    setErr("");
    setInfo("");
    const prev = d;
    const optimistic = { ...d.closeout };
    if (done) optimistic[s.k] = new Date().toISOString();
    else delete optimistic[s.k];
    setD({ ...d, closeout: optimistic });
    try {
      const closeout = await markCloseout(cls.id, s.k, done);
      setD((cur) => (cur ? { ...cur, closeout } : cur));
      if (done && d.dept_section_id && s.k !== "he_thong") setInfo(`Đã đánh dấu “${s.label}”. Việc tương ứng ở Bộ môn (nếu ${xhWord()} phụ trách) cũng được tick hoàn thành.`);
    } catch (e) {
      setD(prev);
      setErr(viError(e));
    } finally {
      setBusy(null);
    }
  }

  async function exportSheet(kind: "phieu" | "so") {
    setBusy(kind);
    try {
      if (kind === "so") {
        const { exportWholeClass } = await import("@/lib/class-export");
        await exportWholeClass(cls, enrollments);
      } else go("diem");
    } catch (e) {
      setErr(viError(e));
    } finally {
      setBusy(null);
    }
  }

  if (!d) return err ? <LoadError>{err}</LoadError> : <Spinner />;
  const noGk = enrollments.filter((e) => grades.get(e.id)?.gk == null).length;
  const noCk = enrollments.filter((e) => grades.get(e.id)?.ck == null).length;
  const startDone = START_STEPS.filter((s) => s.done(d)).length;

  return (
    <div className="grid gap-4 xl:grid-cols-2">
      <Card className="h-fit p-4">
        <h3 className="flex items-center gap-2 font-semibold"><Rocket size={18} className="text-cyan-300" aria-hidden /> Bắt đầu học kỳ
          <Badge tone={startDone >= START_STEPS.length - 1 ? "emerald" : "slate"} className="ml-auto">{startDone}/{START_STEPS.length}</Badge></h3>
        <p className="mb-3 mt-1 text-xs text-slate-400">App tự đánh dấu khi xong. Bấm vào bước chưa xong để làm ngay.</p>
        <ol className="space-y-1.5">
          {START_STEPS.map((s, i) => {
            const ok = s.done(d);
            return (
              <li key={s.k}>
                <button type="button" onClick={() => (s.k === "cong" && !ok ? onPortalOpen().then(load) : go(s.tab))}
                  className={cx("flex min-h-12 w-full items-center gap-3 rounded-xl px-3 py-2 text-left ring-1 ring-inset transition-colors",
                    ok ? "ring-emerald-300/20 hover:bg-emerald-400/[0.06]" : "ring-white/10 hover:bg-white/[0.05]")}>
                  {ok ? <CheckCircle2 size={20} className="shrink-0 text-emerald-300" aria-hidden /> : <Circle size={20} className="shrink-0 text-slate-500" aria-hidden />}
                  <span className="min-w-0 flex-1">
                    <span className={cx("block text-sm font-medium", ok ? "text-slate-200" : "text-slate-50")}>{i + 1}. {s.label}{s.optional && <span className="font-normal text-slate-400"> (tuỳ chọn)</span>}</span>
                    <span className="block text-xs text-slate-400">{s.detail(d)}</span>
                  </span>
                  <span className="sr-only">{ok ? "Đã xong" : "Chưa xong"}</span>
                  {!ok && <span className="shrink-0 text-xs font-medium text-cyan-300">{s.k === "cong" ? "Mở ngay" : "Làm →"}</span>}
                </button>
              </li>
            );
          })}
        </ol>
      </Card>

      <Card className="h-fit p-4">
        <h3 className="flex items-center gap-2 font-semibold"><Flag size={18} className="text-cyan-300" aria-hidden /> Kết thúc học kỳ
          <Badge tone={Object.keys(d.closeout).length === CLOSE_STEPS.length ? "emerald" : "slate"} className="ml-auto">{CLOSE_STEPS.filter((s) => d.closeout[s.k]).length}/{CLOSE_STEPS.length}</Badge></h3>
        <p className="mb-3 mt-1 text-xs text-slate-400">Làm theo thứ tự, xong bước nào tick bước đó.{d.dept_section_id ? " Lớp này thuộc phân công bộ môn: tick xong thì việc bộ môn tương ứng tự hoàn thành." : ""}</p>

        <div className="mb-3 space-y-1 rounded-xl border border-white/10 bg-white/[0.03] p-3 text-sm">
          <div className="font-medium text-slate-100">Kiểm tra trước khi nộp</div>
          <div className={noGk ? "text-amber-200" : "text-emerald-300"}>{noGk ? `${noGk} sinh viên chưa có điểm quá trình` : "Đủ điểm quá trình"}</div>
          {disputed > 0 && <div className="text-amber-200">{disputed} khiếu nại điểm chưa trả lời (tab Xác nhận điểm)</div>}
          {cls.portal?.confirm !== true && <div className="text-slate-400">Có thể mở cho sinh viên xác nhận điểm trước khi nộp (Cài đặt → Cổng sinh viên).</div>}
          <div className="flex flex-wrap gap-2 pt-1">
            <Button variant="secondary" onClick={() => exportSheet("phieu")}><FileSpreadsheet size={15} /> Xuất phiếu điểm</Button>
            <Button variant="secondary" onClick={() => exportSheet("so")} disabled={busy === "so" || !enrollments.length}><Download size={15} /> {busy === "so" ? "Đang xuất…" : "Xuất sổ lên lớp (cả lớp)"}</Button>
          </div>
        </div>

        <ol className="space-y-1.5">
          {CLOSE_STEPS.map((s, i) => {
            const at = d.closeout[s.k];
            const extra = s.k === "ck" ? [due && `Hạn: ${dmy(due)}`, noCk ? `${noCk} SV chưa có điểm CK` : null].filter(Boolean).join(" · ")
              : s.k === "cham_thi" && d.exam_date ? `Ngày thi ${dmy(d.exam_date)}` : "";
            return (
              <li key={s.k}>
                <label className={cx("flex min-h-12 cursor-pointer items-start gap-3 rounded-xl px-3 py-2 ring-1 ring-inset", at ? "ring-emerald-300/20" : "ring-white/10 hover:bg-white/[0.04]")}>
                  <input type="checkbox" className="mt-0.5 h-5 w-5 shrink-0 accent-emerald-400" checked={!!at} disabled={busy === s.k}
                    onChange={(e) => toggle(s, e.target.checked)} aria-label={s.label} />
                  <span className="min-w-0 flex-1">
                    <span className={cx("block text-sm font-medium", at ? "text-slate-300 line-through decoration-emerald-400/60" : "text-slate-50")}>{i + 1}. {s.label}</span>
                    <span className="block text-xs text-slate-400">{at ? `Đã xong ${vnTime(at)}` : s.hint}{extra ? ` · ${extra}` : ""}</span>
                  </span>
                </label>
              </li>
            );
          })}
        </ol>
        <div className="mt-2 space-y-2">
          <Notice>{info}</Notice>
          <ErrorText>{err}</ErrorText>
        </div>
      </Card>
    </div>
  );
}
