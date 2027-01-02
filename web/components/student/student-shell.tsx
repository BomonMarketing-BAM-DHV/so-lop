"use client";
// Khung Cổng sinh viên: đăng nhập bằng MSSV + mật khẩu, thanh tiêu đề gọn cho điện thoại.
import { GraduationCap, LogOut, RefreshCw } from "lucide-react";
import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { APP_NAME } from "@/lib/brand";
import { sb, supabaseConfigured } from "@/lib/supabase/client";
import { useAuth } from "../auth";
import { ChangePasswordButton, DefaultPasswordNotice } from "./change-password";
import { StudentLogin } from "./student-login";
import { StudentBell } from "./student-notify";
import { Button, Card, Spinner } from "../ui";
import { Xh } from "../xh";

/** landing: chưa đăng nhập thì hiện trang mở đầu (chỉ /sv); trang quét QR vẫn mở thẳng khung đăng nhập gọn. */
export function StudentShell({ children, landing }: { children: ReactNode; landing?: ReactNode }) {
  const { ready, session, profile, refreshProfile } = useAuth();
  const [linking, setLinking] = useState(false);
  const [tried, setTried] = useState(false);

  // Chưa có MSSV: thử gắn theo email (giảng viên có thể vừa nhập danh sách lớp)
  useEffect(() => {
    if (!profile || profile.role !== "student" || profile.student_code || tried) return;
    let alive = true;
    Promise.resolve().then(async () => {
      setLinking(true);
      const { data } = await sb().rpc("link_my_student");
      if (!alive) return;
      setTried(true);
      setLinking(false);
      if (data) await refreshProfile();
    });
    return () => {
      alive = false;
    };
    // refreshProfile đổi mỗi lần render; chỉ cần chạy lại khi hồ sơ / lượt thử đổi
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile, tried]);

  if (!supabaseConfigured) return <Center>Chưa kết nối database.</Center>;
  if (!ready) return <Spinner />;
  if (!session) return landing ?? <StudentLogin />;
  if (!profile || linking) return <Spinner label="Đang tải hồ sơ…" />;

  if (profile.role !== "student") {
    return (
      <Center>
        <p>Đây là Cổng sinh viên. Tài khoản của <Xh /> là tài khoản giảng viên.</p>
        <Link href="/" className="text-cyan-300 hover:underline">← Về trang giảng viên</Link>
      </Center>
    );
  }

  return (
    <div className="min-h-dvh">
      <header className="sticky top-0 z-30 border-b border-white/15 bg-galaxy-900 pt-[env(safe-area-inset-top)] md:bg-galaxy-900/95 md:backdrop-blur-xl">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-3 py-1.5 pr-[max(0.75rem,env(safe-area-inset-right))] pl-[max(1rem,env(safe-area-inset-left))] md:px-4 md:py-2">
          <Link href="/sv" className="flex items-center gap-2 font-semibold text-slate-50">
            <span className="grid h-8 w-8 place-items-center rounded-xl bg-[#0f766e] text-[#fff] shadow-glow-cyan">
              <GraduationCap size={16} />
            </span>
            <span>{APP_NAME} · Sinh viên</span>
          </Link>
          <div className="flex items-center gap-2">
            <span className="hidden text-right text-xs leading-tight text-slate-300 sm:block">
              {profile.full_name}
              {profile.student_code && <span className="block font-mono text-slate-400">{profile.student_code}</span>}
            </span>
            {profile.student_code && <StudentBell />}
            {profile.student_code && <ChangePasswordButton />}
            <Button variant="ghost" className="h-11 min-w-11 px-2.5 md:h-auto md:min-w-0 md:px-3.5" onClick={() => sb().auth.signOut()} aria-label="Đăng xuất">
              <LogOut size={17} />
            </Button>
          </div>
        </div>
      </header>
      <div className="mx-auto max-w-3xl pt-4 pr-[max(1rem,env(safe-area-inset-right))] pb-[calc(1.25rem+env(safe-area-inset-bottom))] pl-[max(1rem,env(safe-area-inset-left))] md:px-4 md:py-5">
        {profile.student_code ? (
          <>
            <DefaultPasswordNotice code={profile.student_code} />
            {children}
          </>
        ) : (
          <Card className="space-y-3 p-5 text-sm">
            <h1 className="text-base font-semibold">Chưa tìm thấy bạn trong danh sách lớp nào</h1>
            <p className="text-slate-300">
              Tài khoản này chưa gắn với MSSV nào. Hãy đăng xuất, rồi vào Cổng sinh viên bấm “Kích hoạt lần đầu” bằng MSSV và họ tên như danh sách lớp.
            </p>
            <div className="flex gap-2">
              <Button onClick={() => setTried(false)}><RefreshCw size={16} /> Thử lại</Button>
              <Button variant="secondary" onClick={() => sb().auth.signOut()}>Đăng xuất</Button>
            </div>
          </Card>
        )}
      </div>
    </div>
  );
}

function Center({ children }: { children: ReactNode }) {
  return (
    <main className="flex min-h-dvh items-center justify-center p-4">
      <Card className="max-w-md space-y-3 p-6 text-sm">{children}</Card>
    </main>
  );
}
