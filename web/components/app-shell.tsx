"use client";
import Link from "next/link";
import type { ReactNode } from "react";
import { sb, supabaseConfigured } from "@/lib/supabase/client";
import { APP_NAME, TEACHER_DISPLAY } from "@/lib/brand";
import { useAuth } from "./auth";
import { LoginForm } from "./login-form";
import { Button, Card, Spinner } from "./ui";

/** Khung trang giảng viên: kiểm tra đăng nhập + vai trò, có thanh tiêu đề. */
export function TeacherShell({ children }: { children: ReactNode }) {
  const { ready, session, profile } = useAuth();

  if (!supabaseConfigured) {
    return (
      <main className="flex min-h-dvh items-center justify-center p-4">
        <Card className="max-w-md p-6 text-sm">
          <h1 className="text-lg font-semibold">Chưa kết nối database</h1>
          <p className="mt-2 text-slate-600">Thiếu khoá Supabase (publishable key). Xem hướng dẫn trong web/README.md.</p>
        </Card>
      </main>
    );
  }
  if (!ready) return <Spinner />;
  if (!session) return <LoginForm />;
  if (!profile) return <Spinner label="Đang tải hồ sơ…" />;
  if (profile.role !== "lecturer" && profile.role !== "admin") {
    return (
      <main className="flex min-h-dvh items-center justify-center p-4">
        <Card className="max-w-md space-y-3 p-6 text-sm">
          <h1 className="text-lg font-semibold">Tài khoản này không phải giảng viên</h1>
          <p className="text-slate-600">Cổng sinh viên sẽ có ở giai đoạn sau.</p>
          <Button variant="secondary" onClick={() => sb().auth.signOut()}>Đăng xuất</Button>
        </Card>
      </main>
    );
  }

  return (
    <div className="min-h-dvh bg-slate-50">
      <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-[1400px] items-center justify-between gap-3 px-4 py-2.5">
          <Link href="/" className="flex items-center gap-2 font-semibold text-blue-800">
            <span className="grid h-7 w-7 place-items-center rounded-lg bg-blue-700 text-xs text-white">SL</span>
            {APP_NAME}
          </Link>
          <div className="flex items-center gap-3">
            <span className="hidden text-sm text-slate-600 md:inline">{TEACHER_DISPLAY}</span>
            <Button variant="ghost" onClick={() => sb().auth.signOut()}>Đăng xuất</Button>
          </div>
        </div>
      </header>
      <div className="mx-auto max-w-[1400px] px-4 py-5">{children}</div>
    </div>
  );
}
