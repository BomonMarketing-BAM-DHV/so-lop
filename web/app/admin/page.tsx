import { AdminPanel } from "@/components/admin-panel";
import { TeacherShell } from "@/components/app-shell";

export default function AdminPage() {
  return (
    <TeacherShell adminOnly>
      <AdminPanel />
    </TeacherShell>
  );
}
