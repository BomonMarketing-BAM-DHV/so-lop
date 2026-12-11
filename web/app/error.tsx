"use client";
// Lỗi bất ngờ trong 1 trang: báo bằng tiếng Việt, cho thử lại mà không mất phiên đăng nhập.
import Link from "next/link";
import { useEffect } from "react";

export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  const offline = typeof navigator !== "undefined" && !navigator.onLine;
  return (
    <main className="mx-auto flex min-h-[60dvh] max-w-md flex-col items-center justify-center gap-4 p-6 text-center">
      <h1 className="text-xl font-semibold">{offline ? "Mất kết nối mạng" : "Có lỗi xảy ra"}</h1>
      <p className="text-sm text-slate-300">
        {offline ? "Kiểm tra wifi / 4G rồi bấm Thử lại." : "Trang này gặp lỗi khi tải. Bấm Thử lại; nếu vẫn lỗi, tải lại trang hoặc báo quản trị kèm mã lỗi bên dưới."}
      </p>
      {error.digest && <p className="font-mono text-xs text-slate-500">Mã lỗi: {error.digest}</p>}
      <div className="flex gap-2">
        <button onClick={reset} className="rounded-xl bg-cyan-500/80 px-4 py-2 text-sm font-medium text-white hover:bg-cyan-500">Thử lại</button>
        <Link href="/" className="rounded-xl px-4 py-2 text-sm text-slate-200 ring-1 ring-white/15 hover:bg-white/10">Về trang chính</Link>
      </div>
    </main>
  );
}
