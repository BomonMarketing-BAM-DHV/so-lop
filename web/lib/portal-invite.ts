// Tin mẫu gửi sinh viên khi mở Cổng sinh viên (tab Cài đặt lớp → Cổng sinh viên → Sao chép).

export function portalUrl(origin: string) {
  return `${origin.replace(/\/+$/, "")}/sv`;
}

/** Tin ngắn để dán vào nhóm lớp. `className` vd "Kỹ năng phản biện – 2620604501". */
export function portalInviteText(origin: string, className?: string | null) {
  const url = portalUrl(origin);
  return [
    `Các bạn${className ? ` lớp ${className}` : ""} vào Cổng sinh viên tại: ${url}`,
    "",
    "Lần đầu: bấm \"Kích hoạt lần đầu\", nhập MSSV và họ tên đúng như danh sách lớp (có dấu), rồi tự đặt mật khẩu (ít nhất 6 ký tự).",
    "Các lần sau: bấm \"Đăng nhập\" bằng MSSV và mật khẩu đã đặt.",
    "Quên mật khẩu thì nhắn giảng viên để đặt lại.",
  ].join("\n");
}
