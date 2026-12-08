import { TeacherShell } from "@/components/app-shell";
import { TeachingCalendar } from "@/components/calendar";

export default function SchedulePage() {
  return (
    <TeacherShell>
      <h1 className="mb-4 text-xl font-semibold">Thời khoá biểu</h1>
      <TeachingCalendar />
    </TeacherShell>
  );
}
