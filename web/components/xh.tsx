"use client";
// Chữ xưng hô trong câu giao diện (31/12/2026): <Xh /> = "thầy" / "cô" theo người đang đăng nhập, <Xh cap /> viết hoa đầu câu.
// Chưa chọn xưng hô (Cài đặt → Xưng hô) thì vẫn là "thầy/cô".
import { XhWord, useXungHo, xhWord } from "@/lib/xung-ho";

export function Xh({ cap }: { cap?: boolean }) {
  const { xh } = useXungHo();
  return <>{cap ? XhWord(xh) : xhWord(xh)}</>;
}
