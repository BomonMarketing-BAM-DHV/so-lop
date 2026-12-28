"use client";
// "Tiến trình học kỳ" ở Trung tâm lớp học: mọi lớp của học kỳ trên 1 màn hình,
// đầu kỳ (lịch, SV, nội dung, thi, cổng SV, thông báo) và kết thúc học kỳ (5 bước). Bấm ô để làm ngay.
import { Check } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { CLOSE_STEPS, closeCount, fetchProgress, START_REQUIRED, START_STEPS, startCount, type ProgressData } from "@/lib/progress";
import { viError } from "@/lib/supabase/client";
import { Badge, Button, cx, Dialog, ErrorText, Spinner } from "./ui";

export function TermProgressDialog({ semesterId, semesterName, onClose }: { semesterId: string; semesterName: string; onClose: () => void }) {
  const [rows, setRows] = useState<ProgressData[] | null>(null);
  const [err, setErr] = useState("");
  const [view, setView] = useState<"start" | "end">("start");

  useEffect(() => {
    fetchProgress({ semesterId }).then((r) => {
      setRows(r);
      // gần hết học kỳ (đã có lớp bắt đầu đánh dấu kết thúc) thì mở sẵn phần kết thúc
      if (r.some((x) => closeCount(x) > 0)) setView("end");
    }, (e) => setErr(viError(e)));
  }, [semesterId]);

  const steps = view === "start" ? START_STEPS.map((s) => ({ k: s.k, label: s.label, tab: s.tab, done: s.done }))
    : CLOSE_STEPS.map((s) => ({ k: s.k, label: s.label, tab: "tien-trinh", done: (d: ProgressData) => !!d.closeout[s.k] }));

  return (
    <Dialog open wide onClose={onClose} title={`Tiến trình học kỳ · ${semesterName}`}>
      <div className="space-y-3">
        <div className="mirror flex w-fit rounded-xl p-0.5 text-sm" role="tablist" aria-label="Giai đoạn">
          {([["start", "Bắt đầu học kỳ"], ["end", "Kết thúc học kỳ"]] as const).map(([k, l]) => (
            <button key={k} role="tab" aria-selected={view === k} onClick={() => setView(k)}
              className={cx("min-h-9 rounded-lg px-3", view === k ? "bg-violet-500/30 text-violet-50" : "text-slate-300")}>{l}</button>
          ))}
        </div>
        <p className="text-xs text-slate-400">
          {view === "start" ? "Mỗi lớp cần đủ các bước trước buổi học đầu tiên. Bấm ô chưa xong để làm ngay." : "Thứ tự: bảng điểm quá trình + sổ lên lớp → nhập điểm hệ thống trường → nộp đề thi → chấm thi → nộp điểm cuối kỳ. Đánh dấu ở tab Tiến trình của từng lớp."}
        </p>
        {view === "start" && (
          <p className="text-xs text-slate-300">Lớp chưa có trong Sổ lớp? <Link href="/bo-mon?tab=hoc-ky" className="text-cyan-300 hover:underline">Tạo hàng loạt từ phân công bộ môn →</Link></p>
        )}
        <ErrorText>{err}</ErrorText>
        {!rows ? (!err && <Spinner />) : rows.length === 0 ? <p className="text-sm text-slate-400">Học kỳ này chưa có lớp.</p> : (
          <div className="overflow-x-auto rounded-xl border border-white/10">
            <table className="w-full min-w-[40rem] text-sm">
              <thead className="bg-white/[0.04] text-xs text-slate-300">
                <tr>
                  <th className="px-3 py-2 text-left font-medium">Lớp</th>
                  {steps.map((s, i) => <th key={s.k} className="px-1 py-2 text-center font-medium" title={s.label}>{i + 1}. {s.label}</th>)}
                  <th className="px-2 py-2 text-center font-medium">Xong</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((d) => {
                  const n = view === "start" ? startCount(d) : closeCount(d);
                  const total = view === "start" ? START_REQUIRED : CLOSE_STEPS.length;
                  return (
                    <tr key={d.id} className="border-t border-white/[0.06]">
                      <td className="px-3 py-1.5">
                        <Link href={`/lop/${d.id}?tab=tien-trinh`} className="font-mono text-cyan-200 hover:underline">{d.section_code}</Link>
                        <div className="max-w-48 truncate text-xs text-slate-400">{d.course_name}</div>
                      </td>
                      {steps.map((s) => {
                        const ok = s.done(d);
                        return (
                          <td key={s.k} className="px-1 py-1.5 text-center">
                            <Link href={`/lop/${d.id}?tab=${s.tab}`} aria-label={`${d.section_code}: ${s.label} ${ok ? "đã xong" : "chưa xong"}`}
                              className={cx("mx-auto grid h-9 w-9 place-items-center rounded-lg ring-1 ring-inset", ok ? "bg-emerald-400/15 text-emerald-300 ring-emerald-300/30" : "text-slate-500 ring-white/10 hover:bg-white/[0.06]")}>
                              {ok ? <Check size={16} /> : "–"}
                            </Link>
                          </td>
                        );
                      })}
                      <td className="px-2 py-1.5 text-center"><Badge tone={n >= total ? "emerald" : "slate"}>{n}/{total}</Badge></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <div className="flex justify-end"><Button variant="ghost" onClick={onClose}>Đóng</Button></div>
      </div>
    </Dialog>
  );
}
