import { Suspense } from "react";
import { TeacherShell } from "@/components/app-shell";
import { DayThay } from "@/components/day-thay";
import { Spinner } from "@/components/ui";

export default function DayThayPage() {
  return (
    <TeacherShell>
      <h1 className="mb-3 text-xl font-semibold">Dạy thay</h1>
      <Suspense fallback={<Spinner />}>
        <DayThay />
      </Suspense>
    </TeacherShell>
  );
}
