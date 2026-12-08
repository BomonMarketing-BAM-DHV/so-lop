"use client";
// Khung Cổng sinh viên: đăng nhập, gắn MSSV theo email (nếu đăng ký trước khi có tên trong
// danh sách lớp), thanh tiêu đề gọn cho điện thoại.
import { GraduationCap, LogOut, RefreshCw } from "lucide-react";
import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { APP_NAME } from "@/lib/brand";
import { sb, supabaseConfigured } from "@/lib/supabase/client";
import { useAuth } from "../auth";
import { LoginForm } from "../login-form";
import { Button, Card, Spinner } from "../ui";

export function StudentShell({ children }: { children: ReactNode }) {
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
  if (!session) return <LoginForm student />;
  if (!profile || linking) return <Spinner label="Đang tải hồ sơ…" />;

  if (profile.role !== "student") {
    return (
      <Center>
        <p>Đây là Cổng sinh viên. Tài khoản của thầy/cô là tài khoản giảng viên.</p>
        <Link href="/" className="text-cyan-300 hover:underline">← Về trang giảng viên</Link>
      </Center>
    );
  }

  return (
    <div className="min-h-dvh">
      <header className="sticky top-0 z-30 border-b border-white/15 bg-[#0B0F29]/85 backdrop-blur-xl">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-3 px-4 py-2">
          <Link href="/sv" className="flex items-center gap-2 font-semibold text-slate-50">
            <span className="grid h-8 w-8 place-items-center rounded-xl bg-gradient-to-br from-cyan-400 to-violet-600 text-white shadow-glow-cyan">
              <GraduationCap size={16} />
            </span>
            <span>{APP_NAME} · Sinh viên</span>
          </Link>
          <div className="flex items-center gap-2">
            <span className="hidden text-right text-xs leading-tight text-slate-300 sm:block">
              {profile.full_name}
              {profile.student_code && <span className="block font-mono text-slate-400">{profile.student_code}</span>}
            </span>
            <Button variant="ghost" onClick={() => sb().auth.signOut()} aria-label="Đăng xuất">
              <LogOut size={16} />
            </Button>
          </div>
        </div>
      </header>
      <div className="mx-auto max-w-3xl px-4 py-5">
        {profile.student_code ? (
          children
        ) : (
          <Card className="space-y-3 p-5 text-sm">
            <h1 className="text-base font-semibold">Chưa tìm thấy bạn trong danh sách lớp nào</h1>
            <p className="text-slate-300">
              Tài khoản <b className="text-slate-100">{session.user.email}</b> chưa khớp email nào trong danh sách lớp. Có thể giảng viên chưa nhập danh sách, hoặc
              danh sách ghi email khác (thường là email trường).
            </p>
            <p className="text-slate-300">Hãy báo giảng viên kiểm tra email của bạn trong danh sách lớp, rồi bấm “Thử lại”. Nếu cần, đăng xuất và đăng ký lại bằng đúng email đó.</p>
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
