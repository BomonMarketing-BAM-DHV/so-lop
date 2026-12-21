// Tin mẫu gửi sinh viên khi mở Cổng sinh viên (tab Cài đặt lớp → Cổng sinh viên → Sao chép).

export function portalUrl(origin: string) {
  return `${origin.replace(/\/+$/, "")}/sv`;
}

/** Tin ngắn để dán vào nhóm lớp. `className` vd "Kỹ năng phản biện – 2620604501".
 *  `precreated`: giảng viên đã tạo sẵn tài khoản (mật khẩu ban đầu = MSSV). */
export function portalInviteText(origin: string, className?: string | null, precreated = false) {
  const url = portalUrl(origin);
  const head = `Các bạn${className ? ` lớp ${className}` : ""} vào Cổng sinh viên tại: ${url}`;
  if (precreated)
    return [
      head,
      "",
      "Bấm \"Đăng nhập\": tên đăng nhập là MSSV, mật khẩu ban đầu cũng là MSSV.",
      "Vào rồi các bạn nên đổi mật khẩu ở nút chìa khoá góc trên.",
      "Quên mật khẩu thì nhắn giảng viên để đặt lại.",
    ].join("\n");
  return [
    head,
    "",
    "Lần đầu: bấm \"Kích hoạt lần đầu\", nhập MSSV và họ tên đúng như danh sách lớp (có dấu), rồi tự đặt mật khẩu (ít nhất 6 ký tự).",
    "Các lần sau: bấm \"Đăng nhập\" bằng MSSV và mật khẩu đã đặt.",
    "Quên mật khẩu thì nhắn giảng viên để đặt lại.",
  ].join("\n");
}
