import type { Metadata } from "next";
import { Suspense } from "react";
import { LiveJoin } from "@/components/live/live-join";
import { Spinner } from "@/components/ui";

export const metadata: Metadata = { title: "Tham gia tương tác · Sổ lớp", robots: { index: false, follow: false } };

// Trang công khai cho sinh viên (không cần đăng nhập): /vao, hoặc /vao?m=<mã 6 số> từ QR trên màn chiếu
export default function JoinPage({ searchParams }: PageProps<"/vao">) {
  return (
    <main className="mx-auto w-full max-w-2xl px-3 pt-5 pb-16 sm:px-4">
      <Suspense fallback={<Spinner />}>
        {searchParams.then((p) => (
          <LiveJoin initialCode={typeof p.m === "string" ? p.m : ""} />
        ))}
      </Suspense>
    </main>
  );
}
