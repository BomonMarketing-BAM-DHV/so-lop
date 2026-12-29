import { Suspense } from "react";
import { TeacherShell } from "@/components/app-shell";
import { LivePresenterPage } from "@/components/live/live-presenter";
import { Spinner } from "@/components/ui";

// Màn chiếu tương tác: phủ toàn màn hình (fixed) bên trong khung giảng viên để vẫn kiểm đăng nhập như các trang khác.
export default function LivePresentPage() {
  return (
    <TeacherShell>
      <Suspense fallback={<Spinner />}>
        <LivePresenterPage />
      </Suspense>
    </TeacherShell>
  );
}
