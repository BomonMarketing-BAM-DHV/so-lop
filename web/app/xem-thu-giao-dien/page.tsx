"use client";
// TRANG TẠM để chụp ảnh trước / sau (dữ liệu giả, không đăng nhập). Xoá trước khi merge.
import { ShieldCheck } from "lucide-react";
import { ShellFrame, TEACHER_NAV } from "@/components/app-shell";
import { HubActions } from "@/components/class-hub";
import { Card, LoadError, Spinner } from "@/components/ui";

const noop = () => {};

export default function Page() {
  return (
    <ShellFrame nav={[...TEACHER_NAV, { href: "/admin", label: "Quản trị", icon: ShieldCheck }]} fullName="Giảng viên thử">
      <div className="space-y-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h1 className="text-xl font-semibold">Trung tâm lớp học</h1>
          <HubActions showProgress hasClasses demoBusy={false} onProgress={noop} onDemo={noop} onNewSemester={noop} onCreate={noop} />
        </div>
        <Card className="p-4"><h2 className="mb-2 font-semibold">Đang tải</h2><Spinner /></Card>
        <Card className="p-4"><h2 className="mb-2 font-semibold">Lỗi khi tải</h2><LoadError>Không kết nối được máy chủ. Kiểm tra mạng rồi thử lại.</LoadError></Card>
      </div>
    </ShellFrame>
  );
}
