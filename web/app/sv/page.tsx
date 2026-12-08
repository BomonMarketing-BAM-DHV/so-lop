import type { Metadata } from "next";
import { StudentPortal } from "@/components/student/portal";
import { StudentShell } from "@/components/student/student-shell";

export const metadata: Metadata = { title: "Cổng sinh viên · Sổ lớp" };

export default function StudentPage() {
  return (
    <StudentShell>
      <StudentPortal />
    </StudentShell>
  );
}
