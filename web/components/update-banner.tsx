"use client";
// Báo có bản mới (24/12/2026): trang đang mở lâu vẫn chạy mã cũ, nên sửa lỗi xong thầy / cô vẫn thấy lỗi cũ.
// Kiểm tra khi quay lại tab và mỗi 10 phút; có bản mới thì hiện thanh "Tải lại" ở đáy màn hình.
import { RefreshCw } from "lucide-react";
import { useEffect, useState } from "react";

const MINE = process.env.NEXT_PUBLIC_BUILD_SHA ?? "dev";

export function UpdateBanner() {
  const [stale, setStale] = useState(false);
  useEffect(() => {
    if (MINE === "dev") return;
    let last = 0;
    const check = async () => {
      if (document.visibilityState !== "visible" || Date.now() - last < 60_000) return;
      last = Date.now();
      try {
        const r = await fetch("/api/version", { cache: "no-store" });
        const { sha } = (await r.json()) as { sha?: string };
        if (sha && sha !== "dev" && sha !== MINE) setStale(true);
      } catch {
        /* mất mạng: thử lại lần sau */
      }
    };
    const t = setInterval(check, 10 * 60_000);
    document.addEventListener("visibilitychange", check);
    window.addEventListener("focus", check);
    check();
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", check);
      window.removeEventListener("focus", check);
    };
  }, []);
  if (!stale) return null;
  return (
    <div role="status" className="fixed inset-x-3 bottom-[calc(env(safe-area-inset-bottom)+0.75rem)] z-50 mx-auto flex max-w-md items-center gap-3 rounded-2xl border border-[#0f766e]/40 bg-[var(--surface)] px-4 py-3 text-sm text-slate-50 shadow-lg">
      <span className="min-w-0 flex-1">Sổ lớp vừa có bản mới. Tải lại để dùng bản mới nhất.</span>
      <button type="button" onClick={() => location.reload()} className="tap inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-xl bg-[#0f766e] px-3 font-medium text-[#fff] hover:bg-[#115e59]">
        <RefreshCw size={15} aria-hidden /> Tải lại
      </button>
    </div>
  );
}
