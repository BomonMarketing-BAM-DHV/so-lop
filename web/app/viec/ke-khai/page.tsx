import { TeacherShell } from "@/components/app-shell";
import { DeclarationPage } from "@/components/declaration";

export default function KeKhaiPage() {
  return (
    <TeacherShell>
      <h1 className="mb-3 text-xl font-semibold">Kê khai cuối năm</h1>
      <DeclarationPage />
    </TeacherShell>
  );
}
