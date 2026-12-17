import { TeacherShell } from "@/components/app-shell";
import { ViecHeader } from "@/components/viec-header";
import { MonthlyReport } from "@/components/monthly-report";

export default function MonthlyReportPage() {
  return (
    <TeacherShell>
      <ViecHeader title="Báo cáo tháng" />
      <MonthlyReport />
    </TeacherShell>
  );
}
