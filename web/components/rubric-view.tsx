// Khung tiêu chí chấm (rubric, 0047) cho sinh viên ở Cổng: tiêu chí + điểm tối đa; khi lớp cho xem điểm thì kèm điểm từng tiêu chí.
import { fmt } from "@/lib/grading/words";
import type { Marks, Rubric } from "@/lib/rubric";

export function RubricView({ rubric, marks, showMarks }: { rubric: Rubric; marks?: Marks; showMarks: boolean }) {
  const has = showMarks && marks && Object.keys(marks).length > 0;
  return (
    <div className="rounded-xl border border-white/10 p-3 text-sm">
      <div className="mb-1.5 font-medium text-slate-100">Tiêu chí chấm</div>
      <ul className="space-y-1">
        {rubric.criteria.map((c) => (
          <li key={c.id} className="flex items-start gap-2">
            <span className="mr-auto min-w-0">
              <span className="text-slate-200">{c.name}</span>
              {c.desc && <span className="block text-xs text-slate-400">{c.desc}</span>}
            </span>
            <span className="shrink-0 tabular-nums text-slate-300">
              {has && marks![c.id] != null ? <b className="text-emerald-300">{fmt(marks![c.id], 2)}</b> : null}
              {has && marks![c.id] != null ? "/" : ""}
              {fmt(c.max, 2)}
              {!has && " đ"}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
