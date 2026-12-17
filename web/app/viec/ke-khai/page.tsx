import { TeacherShell } from "@/components/app-shell";
import { ViecHeader } from "@/components/viec-header";
import { DeclarationPage } from "@/components/declaration";

export default function KeKhaiPage() {
  return (
    <TeacherShell>
      <ViecHeader title="Kê khai cuối năm" />
      <DeclarationPage />
    </TeacherShell>
  );
}
