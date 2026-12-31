"use client";
// Phím tắt chung (01/01/2027, đợt "đi sâu từng trang"): mọi giao diện, chỉ máy có bàn phím; không chạy khi đang gõ chữ.
//   N, G… : phần tử có data-hotkey="<phím>" (G = Chấm lần lượt ở Bài tập)
//   N  : nút "tạo mới" chính của trang (phần tử có data-hotkey="n": Tạo lớp mới, Thêm việc, Thư mục môn mới, Tạo phiên, Báo nghỉ…)
//   /  : mở ô tìm nhanh (như Ctrl K)
//   ?  : bảng phím tắt
// Trang lớp có thêm 1–5 (chuyển nhóm việc) và phím điểm danh: xem class-view.tsx, attendance-tab.tsx.
import { Keyboard } from "lucide-react";
import { useEffect, useState } from "react";
import { Dialog } from "./ui";

export const isTyping = (t: EventTarget | null) =>
  t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));

const LIST: [string, string][] = [
  ["N", "Tạo mới ở trang đang mở (lớp, việc, thư mục môn, phiên tương tác, báo nghỉ…)"],
  ["/ hoặc Ctrl K", "Tìm nhanh lớp, trang, lệnh"],
  ["1 – 5", "Trang lớp: chuyển nhóm Hôm nay · Lên lớp · Bài & điểm · Sinh viên · Lớp"],
  ["↑ ↓ (hoặc J K)", "Điểm danh tay: chọn bạn trên / dưới"],
  ["C · V", "Điểm danh tay: Có mặt · Vắng (tự xuống bạn kế tiếp)"],
  ["L · D", "Tổng quan: Lên lớp · Điểm danh buổi sắp tới"],
  ["← → · T · W · M", "Thời khoá biểu: tuần trước / sau · hôm nay · xem tuần · xem tháng"],
  ["G", "Bài tập: mở hộp chấm lần lượt"],
  ["Enter ↑ ↓", "Thuyết trình: lưu điểm nhóm, sang đề tài kế / trên"],
  ["Ctrl Enter", "Bảng tin: đăng tin · Hộp chấm: lưu và sang bài tiếp theo"],
  ["Alt ← →", "Hộp chấm: bài trước / bài sau"],
  ["Esc", "Đóng hộp thoại, bảng đang mở"],
  ["?", "Mở bảng này"],
];

export function Hotkeys({ onSearch }: { onSearch: () => void }) {
  const [help, setHelp] = useState(false);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || isTyping(e.target) || document.querySelector("dialog[open]")) return;
      if (e.key === "?") { e.preventDefault(); setHelp(true); return; }
      if (e.key === "/") { e.preventDefault(); onSearch(); return; }
      if (/^[a-z]$/i.test(e.key)) {
        const el = [...document.querySelectorAll<HTMLElement>(`[data-hotkey='${e.key.toLowerCase()}']`)].find((x) => x.offsetParent !== null && !(x as HTMLButtonElement).disabled);
        if (!el) return;
        e.preventDefault();
        if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) el.focus();
        else el.click();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onSearch]);
  if (!help) return null;
  return (
    <Dialog open onClose={() => setHelp(false)} title="Phím tắt">
      <div className="space-y-3 text-sm">
        <p className="flex items-center gap-2 text-slate-300"><Keyboard size={16} aria-hidden /> Dùng trên máy tính, khi không đang gõ chữ.</p>
        <dl className="divide-y divide-white/10">
          {LIST.map(([k, v]) => (
            <div key={k} className="flex items-start gap-3 py-2">
              <dt className="w-32 shrink-0"><kbd className="rounded-md border border-[var(--line-2)] bg-white/[0.04] px-1.5 py-0.5 font-sans text-xs font-semibold">{k}</kbd></dt>
              <dd className="text-slate-200">{v}</dd>
            </div>
          ))}
        </dl>
      </div>
    </Dialog>
  );
}

/** Nhãn phím nhỏ cạnh nút (chỉ máy tính). */
export function Kbd({ k }: { k: string }) {
  return <kbd aria-hidden className="ml-1 hidden rounded border border-current/30 px-1 font-sans text-[10px] leading-4 opacity-70 lg:inline">{k}</kbd>;
}
