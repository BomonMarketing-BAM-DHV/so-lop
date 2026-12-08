import { TeacherShell } from "@/components/app-shell";
import { ClassHub } from "@/components/class-hub";

export default function Home() {
  return (
    <TeacherShell>
      <ClassHub />
    </TeacherShell>
  );
}
