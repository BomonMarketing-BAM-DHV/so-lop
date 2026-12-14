import { TeacherShell } from "@/components/app-shell";
import { MonthlyReport } from "@/components/monthly-report";

export default function MonthlyReportPage() {
  return (
    <TeacherShell>
      <h1 className="mb-3 text-xl font-semibold">Báo cáo tháng</h1>
      <MonthlyReport />
    </TeacherShell>
  );
}
