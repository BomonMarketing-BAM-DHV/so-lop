import { Suspense } from "react";
import { TeacherShell } from "@/components/app-shell";
import { ClassView } from "@/components/class-view";
import { Spinner } from "@/components/ui";

export default function ClassPage({ params }: PageProps<"/lop/[classId]">) {
  return (
    <TeacherShell>
      <Suspense fallback={<Spinner />}>
        {params.then(({ classId }) => (
          <ClassView classId={classId} />
        ))}
      </Suspense>
    </TeacherShell>
  );
}
