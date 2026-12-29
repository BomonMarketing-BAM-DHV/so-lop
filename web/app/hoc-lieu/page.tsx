import { Suspense } from "react";
import { TeacherShell } from "@/components/app-shell";
import { LibraryPage } from "@/components/library-page";
import { Spinner } from "@/components/ui";

export default function HocLieuPage() {
  return (
    <TeacherShell>
      <h1 className="mb-3 text-xl font-semibold">Học liệu</h1>
      <Suspense fallback={<Spinner />}>
        <LibraryPage />
      </Suspense>
    </TeacherShell>
  );
}
