"use client";
// Mở app là vào thẳng Tổng quan (thầy Kiên chọn 24/12/2026). Trang Lớp học vẫn ở "/":
// chỉ chuyển khi "/" là trang đầu tiên mở trong phiên (vừa mở app / vừa đăng nhập), không chuyển khi bấm "Lớp học" trên menu.
import { useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";

export const ENTERED_KEY = "solop.entered";

/** Gọi ở mọi trang giảng viên: đánh dấu đã vào app trong phiên này. */
export function markEntered() {
  try {
    sessionStorage.setItem(ENTERED_KEY, "1");
  } catch {
    /* chế độ riêng tư */
  }
}

function isFirstPage() {
  try {
    if (sessionStorage.getItem(ENTERED_KEY) === "1") return false;
  } catch {
    return false;
  }
  // Mở từ một trang khác của chính sổ lớp (vd tab mới) thì giữ nguyên trang Lớp học
  try {
    if (document.referrer && new URL(document.referrer).origin === window.location.origin) return false;
  } catch {
    /* referrer lạ: coi như mở mới */
  }
  return true;
}

export function EntryRedirect({ to, children }: { to: string; children: ReactNode }) {
  const router = useRouter();
  const [stay, setStay] = useState(false);
  useEffect(() => {
    const go = isFirstPage();
    markEntered();
    if (go) router.replace(to);
    else {
      const t = setTimeout(() => setStay(true), 0);
      return () => clearTimeout(t);
    }
  }, [router, to]);
  return stay ? <>{children}</> : null;
}
