import type { Metadata } from "next";
import { Suspense } from "react";
import { QrCheckin } from "@/components/student/qr-checkin";
import { StudentShell } from "@/components/student/student-shell";
import { Spinner } from "@/components/ui";

export const metadata: Metadata = { title: "Điểm danh QR · Sổ lớp" };

export default function QrPage() {
  return (
    <StudentShell>
      <Suspense fallback={<Spinner />}>
        <QrCheckin />
      </Suspense>
    </StudentShell>
  );
}
