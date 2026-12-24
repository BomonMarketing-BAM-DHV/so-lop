import type { Metadata } from "next";
import { StudentLanding } from "@/components/student/student-landing";
import { StudentPortal } from "@/components/student/portal";
import { StudentShell } from "@/components/student/student-shell";

export const metadata: Metadata = { title: "Cổng sinh viên · Sổ lớp" };

export default function StudentPage() {
  return (
    <StudentShell landing={<StudentLanding />}>
      <StudentPortal />
    </StudentShell>
  );
}
