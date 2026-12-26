"use client";
// Tiêu đề + thanh tab chung cho nhóm trang Việc của tôi: Việc · Kế hoạch · Báo cáo tháng · Minh chứng · Kê khai.
// Tab Minh chứng hiện số thẻ đang chờ mình xác nhận để không phải mở kho mới biết.
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { fetchPending } from "@/lib/evidence";
import { cx, ScrollTabs } from "./ui";

export const VIEC_TABS = [
  { href: "/viec", label: "Việc" },
  { href: "/viec/ke-hoach", label: "Kế hoạch" },
  { href: "/viec/bao-cao", label: "Báo cáo tháng" },
  { href: "/viec/minh-chung", label: "Minh chứng" },
  { href: "/viec/ke-khai", label: "Kê khai" },
] as const;

export function ViecHeader({ title }: { title: string }) {
  const path = usePathname() ?? "/viec";
  const [pending, setPending] = useState(0);
  useEffect(() => {
    const load = () => fetchPending().then((p) => setPending(p?.length ?? 0), () => setPending(0));
    load();
    window.addEventListener("evidence-changed", load);
    return () => window.removeEventListener("evidence-changed", load);
  }, []);
  return (
    <div className="mb-4 space-y-3">
      <h1 className="text-[28px] leading-tight font-semibold tracking-[-0.03em] md:text-3xl">{title}</h1>
      <ScrollTabs label="Mục Việc của tôi" active={path} className="w-full sm:w-fit">
        {VIEC_TABS.map((t) => {
          const on = path === t.href;
          return (
            <Link key={t.href} href={t.href} aria-current={on ? "page" : undefined}
              className={cx("inline-flex min-h-10 items-center gap-1.5 whitespace-nowrap rounded-xl px-3 py-1.5 text-sm", on ? "bg-[var(--accent)] font-medium text-[#fff]" : "text-slate-300 hover:text-white")}>
              {t.label}
              {t.href === "/viec/minh-chung" && pending > 0 && (
                <span className="rounded-full bg-amber-400/20 px-1.5 text-xs text-amber-200" aria-label={`${pending} thẻ chờ xác nhận`}>{pending}</span>
              )}
            </Link>
          );
        })}
      </ScrollTabs>
    </div>
  );
}
