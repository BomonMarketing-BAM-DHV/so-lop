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

/** Tin gửi lớp khi mở cho sinh viên tự chọn nhóm (Bảng điểm → Quản lý nhóm → Sinh viên tự chọn nhóm). */
export function groupPickText(origin: string, o: { className?: string | null; kindLabel: string; max: number | null; fit?: string | null; groups: { name: string; leader: string | null }[] }) {
  const lines = [`Các bạn${o.className ? ` lớp ${o.className}` : ""} vào Cổng sinh viên tại: ${portalUrl(origin)} → mục "Nhóm" để tự chọn ${o.kindLabel}.`];
  // fit: cách chia theo sĩ số (vd "60 SV ÷ 8 nhóm → 4 nhóm 8 bạn, 4 nhóm 7 bạn")
  if (o.fit) lines.push(`Chia đều theo sĩ số: ${o.fit}, tính cả nhóm trưởng. Nhóm đủ người thì app không cho vào thêm.`);
  else if (o.max) lines.push(`Mỗi nhóm tối đa ${o.max} bạn, tính cả nhóm trưởng. Nhóm đủ người thì app không cho vào thêm.`);
  const led = o.groups.filter((g) => g.leader);
  if (led.length) {
    lines.push("", "Nhóm trưởng (đã có tên trong nhóm, không cần chọn lại):", ...led.map((g) => `${g.name}: ${g.leader}`));
    lines.push("", "Các bạn hỏi nhóm trưởng số nhóm rồi vào đúng nhóm nhé.");
  }
  return lines.join("\n");
}
