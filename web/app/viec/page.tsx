import { TeacherShell } from "@/components/app-shell";
import { MyWork } from "@/components/my-work";

export default function MyWorkPage() {
  return (
    <TeacherShell>
      <h1 className="mb-3 text-xl font-semibold">Việc của tôi</h1>
      <MyWork />
    </TeacherShell>
  );
}
