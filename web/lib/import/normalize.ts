// Chuẩn hoá & nhận cột cho file danh sách sinh viên (LEGACY_LOGIC §2).
export type Cell = string | number | boolean | Date | null | undefined;

/** MSSV: chữ hoa, bỏ mọi khoảng trắng. */
export function normCode(v: Cell): string {
  return String(v ?? "").replace(/\s+/g, "").toUpperCase();
}

/** Chuẩn hoá để so khớp: chữ thường, bỏ dấu, đ→d, chỉ giữ [a-z0-9]. */
export function normKey(v: Cell): string {
  return String(v ?? "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/đ/g, "d")
    .replace(/[^a-z0-9]/g, "");
}

const cleanText = (v: Cell) => String(v ?? "").replace(/\s+/g, " ").trim();

export type ColumnMap = {
  headerRow: number;
  code: number;
  fullName?: number;
  lastName?: number; // "Họ" / "Họ lót" / "Họ đệm"
  firstName?: number; // "Tên"
  email?: number;
  phone?: number;
};

const IS_CODE = (k: string) =>
  ["mssv", "msv", "masv", "masosv", "masinhvien", "masosinhvien", "studentid", "studentcode", "mahocvien"].includes(k) ||
  k.startsWith("mssv") || k.startsWith("masinhvien") || k.startsWith("masosinhvien");
const IS_FULLNAME = (k: string) =>
  ["hovaten", "hoten", "hotensinhvien", "hovatensinhvien", "fullname", "name", "tensinhvien"].includes(k);
const IS_LAST = (k: string) => ["ho", "holot", "hodem", "holotsinhvien", "lastname"].includes(k);
const IS_FIRST = (k: string) => ["ten", "firstname"].includes(k);
const IS_EMAIL = (k: string) => k.includes("email") || k === "thudientu" || k === "mail";
const IS_PHONE = (k: string) => ["sdt", "sodienthoai", "dienthoai", "phone", "didong", "sodt"].includes(k);

/** Tìm dòng tiêu đề trong 15 dòng đầu và vị trí các cột. null nếu không thấy cột MSSV. */
export function detectColumns(rows: Cell[][]): ColumnMap | null {
  for (let r = 0; r < Math.min(rows.length, 15); r++) {
    const keys = (rows[r] ?? []).map(normKey);
    const code = keys.findIndex(IS_CODE);
    if (code < 0) continue;
    const find = (p: (k: string) => boolean) => {
      const i = keys.findIndex((k, idx) => idx !== code && p(k));
      return i < 0 ? undefined : i;
    };
    const map: ColumnMap = {
      headerRow: r,
      code,
      fullName: find(IS_FULLNAME),
      lastName: find(IS_LAST),
      firstName: find(IS_FIRST),
      email: find(IS_EMAIL),
      phone: find(IS_PHONE),
    };
    if (map.fullName == null && map.firstName == null) continue;
    return map;
  }
  return null;
}

export type RosterRow = {
  line: number; // dòng trong file (bắt đầu từ 1)
  mssv: string;
  ho_ten: string;
  email: string;
  sdt: string;
  problem?: "thiếu MSSV" | "thiếu họ tên" | "trùng trong file" | "đã có trong lớp";
};

/** Đọc các dòng sinh viên theo ColumnMap; đánh dấu lỗi, trùng. Bỏ qua dòng trống hoàn toàn. */
export function extractRoster(rows: Cell[][], map: ColumnMap, existingCodes: Iterable<string> = []): RosterRow[] {
  const existing = new Set([...existingCodes].map(normCode));
  const seen = new Set<string>();
  const out: RosterRow[] = [];
  for (let r = map.headerRow + 1; r < rows.length; r++) {
    const row = rows[r] ?? [];
    if (row.every((c) => cleanText(c) === "")) continue;
    const mssv = normCode(row[map.code]);
    let ho_ten =
      map.fullName != null
        ? cleanText(row[map.fullName])
        : cleanText(`${map.lastName != null ? cleanText(row[map.lastName]) : ""} ${cleanText(row[map.firstName!])}`);
    if (map.fullName != null && map.firstName != null && map.lastName != null && ho_ten === "") {
      ho_ten = cleanText(`${cleanText(row[map.lastName])} ${cleanText(row[map.firstName])}`);
    }
    const email = map.email != null ? cleanText(row[map.email]).toLowerCase() : "";
    const sdt = map.phone != null ? cleanText(row[map.phone]) : "";
    // Dòng chỉ có số thứ tự / ghi chú cuối bảng: bỏ qua
    if (!mssv && !ho_ten) continue;
    const item: RosterRow = { line: r + 1, mssv, ho_ten, email, sdt };
    if (!mssv) item.problem = "thiếu MSSV";
    else if (!ho_ten) item.problem = "thiếu họ tên";
    else if (seen.has(mssv)) item.problem = "trùng trong file";
    else if (existing.has(mssv)) item.problem = "đã có trong lớp";
    if (mssv) seen.add(mssv);
    out.push(item);
  }
  return out;
}
