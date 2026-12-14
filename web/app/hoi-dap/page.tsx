import { Suspense } from "react";
import { TeacherShell } from "@/components/app-shell";
import { QaHub } from "@/components/qa/hub";
import { Spinner } from "@/components/ui";

export default function QaPage() {
  return (
    <TeacherShell>
      <h1 className="mb-3 text-xl font-semibold">Hỏi đáp cố vấn học tập</h1>
      <Suspense fallback={<Spinner />}>
        <QaHub />
      </Suspense>
    </TeacherShell>
  );
}
