// Gom các mục của trang lớp theo việc giảng viên thật sự làm (24/12/2026, thầy Kiên: tính năng rải rác, khó tìm).
// Khoá mục (?tab=…) giữ nguyên như cũ nên link cũ, tuỳ chỉnh thẻ đã lưu (0026) vẫn đúng.
/** Mọi mục của trang lớp. Thêm mục mới: thêm ở đây và vào đúng 1 nhóm trong CLASS_GROUPS (tests/class-nav.test.ts). */
// Thứ tự gốc trong từng nhóm việc (lib/class-nav.ts gom 5 nhóm: Hôm nay · Lên lớp · Bài & điểm · Sinh viên & nhóm · Lớp & cài đặt)
export const CLASS_TABS = [
  { key: "hom-nay", label: "Hôm nay" },
  { key: "diem", label: "Bảng điểm" },
  { key: "sv", label: "Sinh viên" },
  { key: "nhom", label: "Nhóm" },
  { key: "diem-danh", label: "Điểm danh" },
  { key: "buoi", label: "Buổi học" },
  { key: "hoc-lieu", label: "Học liệu môn" },
  { key: "thuyet-trinh", label: "Thuyết trình" },
  { key: "bang-tin", label: "Bảng tin" },
  { key: "bai-tap", label: "Bài tập & Form" },
  { key: "don", label: "Đơn từ" },
  { key: "xac-nhan", label: "Xác nhận điểm" },
  { key: "tien-trinh", label: "Tiến trình" },
  { key: "muc-rieng", label: "Mục riêng" },
  { key: "cai-dat", label: "Cài đặt" },
] as const;

export type NavGroup = { key: string; label: string; short: string; hint: string; tabs: readonly string[] };

export const CLASS_GROUPS: readonly NavGroup[] = [
  { key: "hom-nay", label: "Hôm nay", short: "Hôm nay", hint: "Buổi học hôm nay, nhóm thuyết trình, bài tập đang mở", tabs: ["hom-nay"] },
  { key: "len-lop", label: "Lên lớp", short: "Lên lớp", hint: "Điểm danh, nội dung buổi, học liệu môn, thuyết trình, bảng tin", tabs: ["diem-danh", "buoi", "hoc-lieu", "thuyet-trinh", "bang-tin"] },
  { key: "diem", label: "Bài & điểm", short: "Bài & điểm", hint: "Bảng điểm, bài tập & form, sinh viên xác nhận điểm", tabs: ["diem", "bai-tap", "xac-nhan"] },
  { key: "sv", label: "Sinh viên & nhóm", short: "Sinh viên", hint: "Danh sách, nhóm, đơn từ", tabs: ["sv", "nhom", "don"] },
  { key: "lop", label: "Lớp & cài đặt", short: "Lớp", hint: "Tiến trình, mục riêng, cài đặt lớp", tabs: ["tien-trinh", "muc-rieng", "cai-dat"] },
];

const OF = new Map(CLASS_GROUPS.flatMap((g) => g.tabs.map((t) => [t, g.key] as const)));

/** Nhóm chứa mục (mục lạ → nhóm Hôm nay). */
export function groupOf(tab: string): string {
  return OF.get(tab) ?? CLASS_GROUPS[0].key;
}

/** Mục mở khi bấm vào một nhóm: mục mở gần nhất trong nhóm (nếu còn hiện), không thì mục đầu tiên đang hiện. */
export function firstTabOf(group: string, visible: readonly string[], last?: string): string | undefined {
  const g = CLASS_GROUPS.find((x) => x.key === group);
  if (!g) return undefined;
  const shown = visible.filter((k) => g.tabs.includes(k));
  if (last && shown.includes(last)) return last;
  return shown[0];
}

/** Buổi mặc định: buổi hôm nay; không có thì buổi kế tiếp; hết buổi thì buổi cuối cùng có ngày. */
export function pickSession(ss: readonly { no: number; date: string | null }[], today: string): number | null {
  const dated = ss.filter((s) => s.date).sort((a, b) => a.date!.localeCompare(b.date!) || a.no - b.no);
  const hit = dated.find((s) => s.date === today) ?? dated.find((s) => s.date! > today) ?? dated.at(-1);
  return hit?.no ?? ss[0]?.no ?? null;
}
