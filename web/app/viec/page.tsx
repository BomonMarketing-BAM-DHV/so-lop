import { TeacherShell } from "@/components/app-shell";
import { ViecHeader } from "@/components/viec-header";
import { MyWork } from "@/components/my-work";

export default function MyWorkPage() {
  return (
    <TeacherShell>
      <ViecHeader title="Việc của tôi" />
      <MyWork />
    </TeacherShell>
  );
}
