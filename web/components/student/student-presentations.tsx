"use client";
// Cổng sinh viên → Thuyết trình (29/12/2026, thầy Kiên: "Không cho svien check học liệu môn học trên sổ lớp.
// Cho svien check chủ đề thuyết trình thôi"): chủ đề thuyết trình của cả lớp, xếp theo buổi, nhóm của mình tô đậm.
// Chỉ đọc class_groups (nhóm giữa kỳ) + sessions của lớp mình (luật 0002). Giảng viên tắt "hiện đề tài"
// (portal.show_topics = false) thì không hiện. Trên cùng: thẻ chấm nhóm đang thuyết trình khi thầy mở (0054).
import { Presentation } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { dmy, weekdayOf } from "@/lib/schedule";
import { sb, viError } from "@/lib/supabase/client";
import { Badge, Card, cx, ErrorText, Spinner } from "../ui";
import { StudentGroupReview } from "./student-group-review";
import type { MyClass } from "./portal";

type G = { id: string; name: string; topic: string | null; present_session: number | null };
type S = { no: number; date: string | null };
const WD = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"];

/** Gom chủ đề theo buổi thuyết trình: buổi tăng dần, chưa xếp buổi để cuối; trong buổi theo số nhóm. */
export function presentationPlan(groups: G[]): { no: number | null; items: G[] }[] {
  const shown = groups.filter((g) => g.topic?.trim() || g.present_session != null);
  const nos = [...new Set(shown.map((g) => g.present_session))].sort((a, b) => (a ?? 1e9) - (b ?? 1e9));
  return nos.map((no) => ({
    no,
    items: shown.filter((g) => g.present_session === no).sort((a, b) => a.name.localeCompare(b.name, "vi", { numeric: true })),
  }));
}

export function StudentPresentations({ cls }: { cls: MyClass }) {
  const [groups, setGroups] = useState<G[] | null>(null);
  const [sessions, setSessions] = useState<S[]>([]);
  const [mine, setMine] = useState<string | null>(null);
  const [err, setErr] = useState("");
  const hidden = cls.portal?.show_topics === false;
  const load = useCallback(async () => {
    if (hidden) return setGroups([]);
    const [g, s, e] = await Promise.all([
      sb().from("class_groups").select("id, name, topic, present_session").eq("class_id", cls.class_id).eq("kind", "TT"),
      sb().from("sessions").select("no, date").eq("class_id", cls.class_id),
      sb().from("enrollments").select("tt_group_id").eq("id", cls.enrollment_id).maybeSingle(),
    ]);
    if (g.error) return setErr(viError(g.error));
    setGroups(g.data as G[]);
    setSessions((s.data ?? []) as S[]);
    setMine((e.data as { tt_group_id: string | null } | null)?.tt_group_id ?? null);
  }, [cls.class_id, cls.enrollment_id, hidden]);
  useEffect(() => {
    Promise.resolve().then(load);
  }, [load]);

  const review = <StudentGroupReview classId={cls.class_id} />;
  if (err) return <ErrorText>{err}</ErrorText>;
  if (!groups) return <Spinner />;
  const plan = presentationPlan(groups);
  if (hidden || !plan.length) {
    return (
      <div className="space-y-3">
        {review}
        <Card className="p-5 text-sm text-slate-300">Giảng viên chưa công bố chủ đề thuyết trình của lớp này.</Card>
      </div>
    );
  }
  const dateOf = (no: number) => sessions.find((s) => s.no === no)?.date ?? null;

  return (
    <div className="space-y-3">
      {review}
      {plan.map(({ no, items }) => {
        const d = no != null ? dateOf(no) : null;
        return (
          <Card key={no ?? "none"} className="p-4">
            <div className="mb-2 flex items-center gap-2 font-semibold text-slate-50">
              <Presentation size={16} className="text-cyan-300" aria-hidden />
              {no == null ? "Chưa xếp buổi" : `Buổi ${no}`}
              {d && <span className="text-sm font-normal text-slate-400">{WD[weekdayOf(d)]} {dmy(d)}</span>}
            </div>
            <ul className="space-y-1.5">
              {items.map((g) => {
                const isMine = g.id === mine;
                return (
                  <li key={g.id} className={cx("rounded-xl border px-3 py-2 text-sm", isMine ? "border-[#0f766e]/50 bg-[#0f766e]/[0.07]" : "border-white/10")}>
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone="violet">{/^Nhóm \d+$/.test(g.name) ? g.name : "Chưa có nhóm"}</Badge>
                      {isMine && <Badge tone="green">Nhóm của bạn</Badge>}
                    </div>
                    <div className={cx("mt-1", g.topic?.trim() ? "text-slate-100" : "text-slate-400")}>{g.topic?.trim() || "Chưa có chủ đề"}</div>
                  </li>
                );
              })}
            </ul>
          </Card>
        );
      })}
    </div>
  );
}
