import { TeacherShell } from "@/components/app-shell";
import { ViecHeader } from "@/components/viec-header";
import { Planner } from "@/components/planner";

export default function PlannerPage() {
  return (
    <TeacherShell>
      <ViecHeader title="Kế hoạch" />
      <Planner />
    </TeacherShell>
  );
}
