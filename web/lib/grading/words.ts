// "Điểm chữ" trên phiếu điểm (LEGACY_LOGIC §3.3): 7,8 → "Bảy tám"; 6,4 → "Sáu tư"; 10 → "Mười".
const UNITS = ["Không", "Một", "Hai", "Ba", "Bốn", "Năm", "Sáu", "Bảy", "Tám", "Chín"];
const DECIMALS = ["không", "một", "hai", "ba", "tư", "năm", "sáu", "bảy", "tám", "chín"];

export function scoreInWords(score: number | null | undefined): string {
  if (score == null || Number.isNaN(score)) return "";
  const tenths = Math.round(score * 10);
  if (tenths >= 100) return "Mười";
  const u = Math.floor(tenths / 10);
  const d = tenths % 10;
  return `${UNITS[u]} ${DECIMALS[d]}`;
}

/** Hiển thị kiểu Việt Nam: 8.2 → "8,2". */
export function fmt(x: number | null | undefined, digits = 1): string {
  if (x == null || Number.isNaN(x)) return "";
  return x.toFixed(digits).replace(".", ",");
}
