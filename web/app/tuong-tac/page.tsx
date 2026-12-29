import { Suspense } from "react";
import { TeacherShell } from "@/components/app-shell";
import { LiveHub } from "@/components/live/live-hub";
import { Spinner } from "@/components/ui";

export default function LivePage() {
  return (
    <TeacherShell>
      <h1 className="mb-3 text-xl font-semibold">Tương tác trên lớp</h1>
      <Suspense fallback={<Spinner />}>
        <LiveHub />
      </Suspense>
    </TeacherShell>
  );
}
