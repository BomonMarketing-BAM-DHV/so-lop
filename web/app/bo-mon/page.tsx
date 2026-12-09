import { Suspense } from "react";
import { TeacherShell } from "@/components/app-shell";
import { Spinner } from "@/components/ui";
import { DepartmentHub } from "@/components/dept/hub";

export default function DepartmentPage() {
  return (
    <TeacherShell>
      <Suspense fallback={<Spinner />}>
        <DepartmentHub />
      </Suspense>
    </TeacherShell>
  );
}
