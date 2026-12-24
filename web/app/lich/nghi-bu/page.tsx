import { Suspense } from "react";
import { TeacherShell } from "@/components/app-shell";
import { NghiBu } from "@/components/nghi-bu";
import { Spinner } from "@/components/ui";

export default function NghiBuPage() {
  return (
    <TeacherShell>
      <h1 className="mb-3 text-xl font-semibold">Lịch nghỉ / bù</h1>
      <Suspense fallback={<Spinner />}>
        <NghiBu />
      </Suspense>
    </TeacherShell>
  );
}
