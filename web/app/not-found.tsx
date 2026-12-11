import Link from "next/link";

export default function NotFound() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center gap-4 p-6 text-center">
      <p className="text-5xl font-bold text-violet-300 tabular-nums">404</p>
      <h1 className="text-xl font-semibold">Không tìm thấy trang</h1>
      <p className="text-sm text-slate-300">Đường link có thể đã cũ, gõ nhầm, hoặc lớp / trang này đã bị xoá.</p>
      <div className="flex gap-2">
        <Link href="/" className="rounded-xl bg-cyan-500/80 px-4 py-2 text-sm font-medium text-white hover:bg-cyan-500">Về trang chính</Link>
        <Link href="/sv" className="rounded-xl px-4 py-2 text-sm text-slate-200 ring-1 ring-white/15 hover:bg-white/10">Cổng sinh viên</Link>
      </div>
    </main>
  );
}
