"use client";
// TẠM THỜI: trang xem thử Kế hoạch + to-do nhanh với dữ liệu giả (không đọc / ghi database). Xoá trước khi merge.
import { useEffect, useMemo, useState } from "react";
import { ShellFrame, TEACHER_NAV } from "@/components/app-shell";
import { Planner } from "@/components/planner";
import { TodayTodos } from "@/components/today-todos";
import { Card } from "@/components/ui";
import type { AgendaItem } from "@/lib/agenda";
import { localTask, type MyItem } from "@/lib/my-items";
import type { PlannerData } from "@/lib/planner";
import { vnIso } from "@/lib/quick-todo";
import { addDays, mondayOf, todayVN } from "@/lib/schedule";

const base: Omit<AgendaItem, "kind" | "at_date"> = {
  start_time: null, end_time: null, period_from: null, period_to: null, room: null, class_id: "x", section_code: "", course_name: "",
  session_no: null, assignment_id: null, title: null, due_at: null, submitted: null, total: null,
};
const task = (id: string, title: string, day: string | null, time?: string, priority: MyItem["priority"] = "normal", done = false): MyItem => ({
  ...localTask({ id, title, starts_at: day ? vnIso(day, time ?? "23:59") : null, all_day: !time, priority }),
  ...(done ? { done_at: new Date().toISOString(), status: "done" as const } : {}),
});

export default function Page() {
  const [on, setOn] = useState(false);
  useEffect(() => { Promise.resolve().then(() => setOn(true)); }, []);
  return on ? <Demo /> : null;
}

function Demo() {
  const today = todayVN();
  const mon = mondayOf(today);
  const demo = useMemo<PlannerData>(() => ({
    agenda: [
      { ...base, kind: "session", at_date: addDays(mon, 0), start_time: "07:30:00", end_time: "11:00:00", room: "B.304", class_id: "a", section_code: "2621703402_GV1", course_name: "Quản trị quan hệ khách hàng số", session_no: 2 },
      { ...base, kind: "session", at_date: addDays(mon, 2), start_time: "13:00:00", end_time: "16:30:00", room: "A.201", class_id: "b", section_code: "2620605006_GV1", course_name: "Kỹ năng phản biện", session_no: 1 },
      { ...base, kind: "session", at_date: addDays(mon, 4), start_time: "07:30:00", end_time: "11:00:00", room: "B.304", class_id: "a", section_code: "2621703402_GV1", course_name: "Quản trị quan hệ khách hàng số", session_no: 3 },
      { ...base, kind: "task", at_date: addDays(mon, 3), assignment_id: "t1", title: "Nộp đề thi cuối kỳ CRM", due_at: vnIso(addDays(mon, 3), "17:00"), department: "Bộ môn Marketing", status: "todo" },
      { ...base, kind: "grade", at_date: addDays(mon, 5), class_id: "c", section_code: "2611701101", course_name: "Marketing dịch vụ", assignment_id: "c", title: "Hạn nộp điểm cuối kỳ" },
    ],
    mine: [
      task("m1", "Soạn slide buổi 3 Kỹ năng phản biện", addDays(mon, 1), undefined, "high"),
      task("m2", "Gọi phòng đào tạo hỏi lịch thi", addDays(mon, 1), "09:00"),
      task("m3", "Gửi đề cương cho anh Hải", today, undefined, "urgent"),
      task("m4", "Đọc 2 bài báo cho luận án", today),
      task("m5", "Chấm bài giữa kỳ lớp Marketing dịch vụ", addDays(mon, 4)),
      task("m6", "Cập nhật minh chứng tháng 12", today, undefined, "normal", true),
      { ...task("e1", "Seminar khoa QTKD", addDays(mon, 3), "14:00"), kind: "event", location: "Hội trường A" },
    ],
    backlog: [
      task("b1", "Nộp báo cáo công tác tháng 12", addDays(mon, -2), undefined, "high"),
      task("b2", "Viết tóm tắt bài hội thảo UFM", null),
      task("b3", "Xin chữ ký phiếu thẩm định học liệu", null),
    ],
    dept: [
      { id: "d1", department_id: "x", title: "Họp bộ môn tháng 12", kind: "meeting", starts_at: vnIso(addDays(mon, 2), "09:00"), ends_at: vnIso(addDays(mon, 2), "11:00"), all_day: false, location: "P. 405", description: null, participants: null, created_by: null },
    ],
    outlook: [],
    failed: [],
  }), [mon, today]);
  const todos = useMemo(() => [task("t1", "Gửi đề cương cho anh Hải", today, undefined, "urgent"), task("t2", "Đọc 2 bài báo cho luận án", today), task("t3", "Nộp báo cáo công tác tháng 12", addDays(today, -2), undefined, "high"), task("t4", "Cập nhật minh chứng tháng 12", today, undefined, "normal", true)], [today]);
  return (
    <ShellFrame nav={[...TEACHER_NAV]}>
      <div className="space-y-6">
        <Card className="space-y-2.5 p-4"><h2 className="font-semibold">Hôm nay (xem thử)</h2><TodayTodos demo={todos} /></Card>
        <h1 className="text-xl font-semibold">Kế hoạch (xem thử)</h1>
        <Planner demo={demo} />
      </div>
    </ShellFrame>
  );
}
