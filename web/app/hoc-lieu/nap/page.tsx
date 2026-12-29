import { Suspense } from "react";
import { LibraryQuickUpload } from "@/components/library-quick-upload";

/** Trang nạp nhanh nhiều file vào một thư mục môn (/hoc-lieu/nap?thu-muc=…): chỉ ô chọn file và dòng tiến độ, mở nhẹ trên điện thoại. */
export default function Page() {
  return (
    <Suspense>
      <LibraryQuickUpload />
    </Suspense>
  );
}
