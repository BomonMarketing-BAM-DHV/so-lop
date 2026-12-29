import { Suspense } from "react";
import { TeacherShell } from "@/components/app-shell";
import { ClassLoading, ClassView } from "@/components/class-view";

export default function ClassPage({ params }: PageProps<"/lop/[classId]">) {
  return (
    <TeacherShell>
      <Suspense fallback={<ClassLoading />}>
        {params.then(({ classId }) => (
          <ClassView classId={classId} />
        ))}
      </Suspense>
    </TeacherShell>
  );
}
