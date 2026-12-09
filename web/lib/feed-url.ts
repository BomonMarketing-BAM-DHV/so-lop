// Kiểm tra đường link lịch .ics (dùng cả ở trình duyệt và máy chủ). Chỉ nhận https:// (webcal:// đổi sang https://),
// chặn localhost / địa chỉ IP nội bộ để máy chủ app không bị lợi dụng gọi vào mạng nội bộ.

export class FeedError extends Error {}

/** Chuẩn hoá link: bỏ khoảng trắng, webcal:// → https://. Sai định dạng thì ném FeedError (tiếng Việt). */
export function normalizeFeedUrl(raw: string): string {
  let s = raw.trim();
  if (/^webcals?:\/\//i.test(s)) s = s.replace(/^webcals?:\/\//i, "https://");
  let u: URL;
  try {
    u = new URL(s);
  } catch {
    throw new FeedError("Link không hợp lệ. Dán đúng đường link .ics (bắt đầu bằng https:// hoặc webcal://).");
  }
  if (u.protocol !== "https:") throw new FeedError("Link lịch phải bắt đầu bằng https:// hoặc webcal://.");
  if (u.username || u.password) throw new FeedError("Link không được chứa tên đăng nhập / mật khẩu.");
  const host = u.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (!host.includes(".") || host === "localhost" || /\.(localhost|local|internal|lan|home)$/.test(host) || isIpLiteral(host)) {
    throw new FeedError("Link phải là địa chỉ công khai trên Internet (ví dụ outlook.office365.com).");
  }
  if (u.port && u.port !== "443") throw new FeedError("Link lịch không được dùng cổng riêng.");
  return u.toString();
}

function isIpLiteral(h: string) {
  return /^\d{1,3}(\.\d{1,3}){3}$/.test(h) || h.includes(":") || /^\d+$/.test(h) || /^0x[0-9a-f]+$/i.test(h);
}

/** Địa chỉ IP nội bộ / đặc biệt (không phải Internet công khai). */
export function isPrivateIp(ip: string): boolean {
  const v4 = ip.startsWith("::ffff:") ? ip.slice(7) : ip;
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(v4)) {
    const [a, b] = v4.split(".").map(Number);
    return (
      a === 0 || a === 10 || a === 127 || a >= 224 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 192 && b === 0) ||
      (a === 198 && (b === 18 || b === 19))
    );
  }
  const h = ip.toLowerCase();
  return h === "::" || h === "::1" || /^f[cd]/.test(h) || /^fe[89ab]/.test(h) || /^ff/.test(h) || h.startsWith("64:ff9b") || h.startsWith("2001:db8");
}
