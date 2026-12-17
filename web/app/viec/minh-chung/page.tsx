import { TeacherShell } from "@/components/app-shell";
import { EvidenceStorePage } from "@/components/evidence";

export default function EvidencePage() {
  return (
    <TeacherShell>
      <h1 className="mb-3 text-xl font-semibold">Kho minh chứng</h1>
      <EvidenceStorePage />
    </TeacherShell>
  );
}
