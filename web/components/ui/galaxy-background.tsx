// Nền trang. Giao diện Sáng tối giản (15/12/2026, thầy chọn thay nền Galaxy): một lớp nền phẳng, không sao, không hành tinh.
// Giữ tên component để các trang cũ không phải sửa.
export function GalaxyBackground() {
  return <div aria-hidden className="app-bg pointer-events-none fixed inset-0 -z-10 bg-galaxy-950" />;
}
