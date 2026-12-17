import { TeacherShell } from "@/components/app-shell";
import { ViecHeader } from "@/components/viec-header";
import { EvidenceStorePage } from "@/components/evidence";

export default function EvidencePage() {
  return (
    <TeacherShell>
      <ViecHeader title="Kho minh chứng" />
      <EvidenceStorePage />
    </TeacherShell>
  );
}
