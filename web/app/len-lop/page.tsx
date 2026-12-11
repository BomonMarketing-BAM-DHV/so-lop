import { TeacherShell } from "@/components/app-shell";
import { TeachToday } from "@/components/teach-today";

export default function TeachTodayPage() {
  return (
    <TeacherShell>
      <h1 className="mb-3 text-xl font-semibold">Lên lớp hôm nay</h1>
      <TeachToday />
    </TeacherShell>
  );
}
