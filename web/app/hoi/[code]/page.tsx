import type { Metadata } from "next";
import { Suspense } from "react";
import { PublicAsk } from "@/components/qa/public-ask";
import { Spinner } from "@/components/ui";

export const metadata: Metadata = { title: "Hỏi đáp cố vấn học tập · Sổ lớp", robots: { index: false, follow: false } };

// Trang công khai cho sinh viên (không cần đăng nhập): /hoi/<mã>
export default function AskPage({ params }: PageProps<"/hoi/[code]">) {
  return (
    <main className="mx-auto w-full max-w-2xl px-3 pb-16 pt-5 sm:px-4">
      <Suspense fallback={<Spinner />}>
        {params.then(({ code }) => (
          <PublicAsk code={code} />
        ))}
      </Suspense>
    </main>
  );
}
