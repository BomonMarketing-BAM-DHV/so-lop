import { TeacherShell } from "@/components/app-shell";
import { ClassHub } from "@/components/class-hub";
import { EntryRedirect } from "@/components/entry-redirect";

export default function Home() {
  return (
    <TeacherShell>
      {/* Mở app (hoặc vừa đăng nhập) ở "/" thì vào thẳng Tổng quan; bấm "Lớp học" trên menu thì ở lại đây */}
      <EntryRedirect to="/tong-quan">
        <ClassHub />
      </EntryRedirect>
    </TeacherShell>
  );
}
