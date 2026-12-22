"use client";
// TRANG TẠM để chụp ảnh giao diện điện thoại (dữ liệu giả, không đọc database). Xoá trước khi gộp.
import { SettingsTab } from "@/components/settings-tab";
import { cmpSlotStart, slotText } from "@/lib/schedule";

const cls = {
  id: "00000000-0000-0000-0000-000000000000", semester_id: "x", section_code: "2620604206_GV2", label: "2405DL, 2405KS, 2405QKNL, 2405QKTH, 2505TV, 2505MK, 2505QT",
  school: "Trường Đại học Hùng Vương TP.HCM", school_id: null, start_date: "2026-12-22", end_date: "2027-04-02", session_total: 15,
  grading: {}, portal: { open: false }, exam_date: null, exam_form: null, grade_due_override: null, dept_section_id: null,
  courses: { id: "c", code: "06042", name: "Kỹ năng giao tiếp" },
  class_schedules: [{ id: "s", weekday: 2, period_from: 6, period_to: 10, start_time: "12:45:00", end_time: "16:20:00", room: "Cơ sở Lê Đức Thọ - Phòng 603" }],
} as unknown as Parameters<typeof SettingsTab>[0]["cls"];

const day = [
  { name: "Kỹ năng giao tiếp", period_from: 6, period_to: 10, start_time: "12:45", end_time: "16:20", room: "Cơ sở Lê Đức Thọ - Phòng 603" },
  { name: "Kỹ năng khám phá bản thân", period_from: 1, period_to: 5, start_time: null, end_time: "11:50", room: "LDT - 606" },
].sort(cmpSlotStart);

export default function Page() {
  return (
    <main className="mx-auto max-w-3xl space-y-4 p-4">
      <h1 className="text-lg font-semibold">Thứ Ba 29/12 (sắp theo giờ)</h1>
      {day.map((d) => (
        <div key={d.name} className="mirror rounded-xl p-3 text-sm"><b>{d.name}</b><div>{slotText(d)}</div></div>
      ))}
      <SettingsTab cls={cls} onSaved={() => {}} sessionsNeedReload={() => {}} />
    </main>
  );
}
