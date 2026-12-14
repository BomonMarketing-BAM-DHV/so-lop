"use client";
// iPhone / iPad: thêm maximum-scale=1 vào thẻ viewport để Safari KHÔNG tự phóng to khi chạm vào ô nhập chữ nhỏ
// (ô trong bảng điểm, nhãn trạng thái). Từ iOS 10, Safari vẫn cho người dùng chụm 2 ngón để phóng to như thường,
// nên không mất khả năng phóng to. Không áp dụng cho Android (ở đó maximum-scale chặn cả chụm phóng to).
import { useEffect } from "react";

export function IosViewport() {
  useEffect(() => {
    const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    if (!ios) return;
    const meta = document.querySelector<HTMLMetaElement>('meta[name="viewport"]');
    if (meta && !/maximum-scale/.test(meta.content)) meta.content = `${meta.content}, maximum-scale=1`;
  }, []);
  return null;
}
