"use client";
// Trang mở đầu Cổng sinh viên (/sv, khi chưa đăng nhập), phong cách mẫu MotionSites (24/12/2026). Khung chung: motion-landing.tsx.
import { BookOpenCheck, GraduationCap, Megaphone, QrCode, Upload } from "lucide-react";
import { MotionLanding } from "../motion-landing";
import { MSSV_INPUT_ID, StudentLoginCard, type LoginMode } from "./student-login";

const TASKS = ["Điểm danh", "Nộp bài", "Xem điểm", "Chọn nhóm", "Bảng tin"] as const;

export function StudentLanding() {
  return (
    <MotionLanding<LoginMode>
      label="Cổng sinh viên"
      icon={GraduationCap}
      homeHref="/sv"
      eyebrow="Cổng sinh viên · đăng nhập bằng MSSV"
      headline={"Chào bạn,\nvào lớp thôi!"}
      features={["Điểm danh bằng mã QR", "Nộp bài ngay trên điện thoại", "Xem điểm từng phần", "Chọn nhóm, đề tài", "Bảng tin lớp", "Lịch học của mọi lớp"]}
      previews={[
        { icon: QrCode, title: "Điểm danh", value: "Đã ghi nhận lúc 7:02" },
        { icon: BookOpenCheck, title: "Bài tập 2", value: "Đã nộp, đúng hạn", pct: 100 },
      ]}
      showcase={{
        eyebrow: "Cổng sinh viên",
        title: "Một tài khoản MSSV,\nmọi lớp học phần.",
        points: [
          { icon: QrCode, title: "Điểm danh bằng mã QR", text: "Quét mã giảng viên chiếu trên lớp, có ghi nhận ngay, không cần điền tên." },
          { icon: Upload, title: "Nộp bài trên điện thoại", text: "Chụp hoặc chọn tệp rồi nộp, xem lại bài đã nộp và hạn còn lại của từng bài." },
          { icon: Megaphone, title: "Điểm và bảng tin", text: "Xem điểm từng phần khi giảng viên công bố, nhận thông báo và chọn nhóm, đề tài." },
        ],
        cta: "Vào Cổng sinh viên",
      }}
      description={
        <>
          Điểm danh, nộp bài, xem điểm và chọn nhóm cho mọi lớp học phần, ngay trên điện thoại.
          <br className="hidden sm:block" /> Đăng nhập bằng MSSV, không cần email.
        </>
      }
      question="Hôm nay bạn cần làm gì?"
      tasks={TASKS}
      ctaLabel="Vào lớp"
      nav={[
        { label: "Đăng nhập", mode: "login" },
        { label: "Kích hoạt lần đầu", mode: "activate" },
      ]}
      other={{ label: "Trang giảng viên", href: "/" }}
      initialMode="login"
      focusId={MSSV_INPUT_ID}
      card={(mode, setMode) => (
        <StudentLoginCard className="landing-glass w-full max-w-md shadow-[0_30px_80px_rgba(0,0,0,0.45)]" title="Vào Cổng sinh viên" mode={mode} onModeChange={setMode} />
      )}
    />
  );
}
