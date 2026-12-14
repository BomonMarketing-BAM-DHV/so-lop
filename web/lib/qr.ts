// Vẽ mã QR thành SVG. Thư viện qrcode chỉ tải khi thật sự cần vẽ (màn chiếu điểm danh, link hỏi đáp),
// nên các trang khác không phải tải thêm phần này.
export async function qrSvg(link: string): Promise<string> {
  const { default: QRCode } = await import("qrcode");
  return QRCode.toString(link, { type: "svg", margin: 1, errorCorrectionLevel: "M", color: { dark: "#060818", light: "#ffffff" } });
}
