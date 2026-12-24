import type { Metadata } from "next";
import { TeacherShell } from "@/components/app-shell";
import { Overview } from "@/components/overview";

export const metadata: Metadata = { title: "Tổng quan · Sổ lớp" };

export default function OverviewPage() {
  return (
    <TeacherShell>
      <Overview />
    </TeacherShell>
  );
}
