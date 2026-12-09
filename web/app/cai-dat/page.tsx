import { TeacherShell } from "@/components/app-shell";
import { PersonalSettings } from "@/components/personal-settings";

export default function SettingsPage() {
  return (
    <TeacherShell>
      <PersonalSettings />
    </TeacherShell>
  );
}
