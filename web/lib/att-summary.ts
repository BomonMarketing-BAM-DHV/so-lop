// Cột "Chuyên cần" ở tab Sinh viên (24/12/2026, thầy Kiên yêu cầu): mỗi bạn 1 dãy chấm màu theo từng buổi
// + số buổi có mặt / số buổi đã điểm danh. Chỉ đọc dữ liệu có sẵn (sessions, attendance, classes.tracker,
// tracker_marks), không đổi công thức điểm. Cảnh báo vắng lấy đúng trạng thái chuyên cần của v_grades
// (ngưỡng `rot` / `ct` trong Cài đặt điểm của lớp).
import { attCols, derivePresent, markKey, optionOf, type MarkMap, type TrackerColor, type TrackerConfig } from "./tracker";

/** Màu chấm (giống màu ô ở tab Điểm danh). */
export const DOT_HEX: Record<TrackerColor, string> = {
  emerald: "#16a34a",
  teal: "#0d9488",
  sky: "#0ea5e9",
  blue: "#2563eb",
  violet: "#7c3aed",
  amber: "#f59e0b",
  orange: "#ea580c",
  yellow: "#facc15",
  rose: "#e11d48",
  slate: "#64748b",
};

export type AttSession = { id: string; no: number; date: string | null; counted: boolean };

/** Dữ liệu điểm danh của 1 lớp (lớp đang xem, hoặc lớp học ghép). */
export type ClassAtt = {
  sessions: AttSession[];
  /** khoá session|enrollment → có mặt (bảng attendance) */
  present: Set<string>;
  cfg: TrackerConfig | null;
  marks: MarkMap;
  /** buổi đã học: có tính điểm danh và có ít nhất 1 bạn có mặt (giống v_grades) */
  held: Set<string>;
};

/** kind: present / absent theo bảng attendance; pending = đã qua nhưng chưa điểm danh; future = chưa tới. */
export type AttDot = { sessionId: string; no: number; date: string | null; kind: "present" | "absent" | "pending" | "future"; colors: string[]; label: string };
export type AttSummary = { dots: AttDot[]; present: number; held: number; pct: number | null };

export function heldSessions(sessions: AttSession[], present: Set<string>): Set<string> {
  const ids = new Set<string>();
  const counted = new Set(sessions.filter((s) => s.counted).map((s) => s.id));
  for (const k of present) {
    const sid = k.slice(0, k.indexOf("|"));
    if (counted.has(sid)) ids.add(sid);
  }
  return ids;
}

/**
 * Dãy chấm của 1 bạn trong 1 lớp. Chỉ các buổi có tính điểm danh.
 * Lớp có mẫu điểm danh: mỗi cột điểm danh (vd 2 lần / buổi) là 1 nửa chấm, màu đúng lựa chọn (cả lựa chọn tự thêm
 * như "Đi trễ/về sớm"). Buổi đã học mà bạn chưa có ô nào → theo bảng attendance (có mặt xanh / vắng đỏ).
 * Có mặt / đã học đếm theo bảng attendance, khớp với Bảng điểm.
 */
export function summarize(att: ClassAtt, enrollmentId: string, today: string): AttSummary {
  const cols = attCols(att.cfg);
  const dots: AttDot[] = [];
  let present = 0;
  let held = 0;
  for (const s of att.sessions) {
    if (!s.counted) continue;
    const isPresent = att.present.has(`${s.id}|${enrollmentId}`);
    const isHeld = att.held.has(s.id);
    if (isHeld) {
      held++;
      if (isPresent) present++;
    }
    const opts = att.cfg ? cols.map((c) => optionOf(c, att.marks.get(markKey(s.id, enrollmentId, c.id)))) : [];
    let kind: AttDot["kind"];
    let colors: string[];
    let label: string;
    if (opts.some(Boolean)) {
      const p = derivePresent(att.cfg!, s.id, enrollmentId, att.marks);
      kind = isHeld || isPresent ? (isPresent ? "present" : "absent") : p ? "present" : "absent";
      colors = opts.map((o) => (o ? DOT_HEX[o.color] : "#cbd5e1"));
      label = cols.length > 1
        ? cols.map((c, i) => `${c.label}: ${opts[i]?.label ?? "chưa điểm danh"}`).join(" · ")
        : opts[0]!.label;
    } else if (isPresent) {
      kind = "present";
      colors = [DOT_HEX.blue];
      label = "Có mặt";
    } else if (isHeld) {
      kind = "absent";
      colors = [DOT_HEX.rose];
      label = "Vắng";
    } else if (s.date && s.date > today) {
      kind = "future";
      colors = [];
      label = "Chưa tới buổi";
    } else {
      kind = "pending";
      colors = [];
      label = "Chưa điểm danh";
    }
    dots.push({ sessionId: s.id, no: s.no, date: s.date, kind, colors, label });
  }
  return { dots, present, held, pct: held > 0 ? Math.round((present / held) * 100) : null };
}

/** Nền của chấm: 1 màu, hoặc chia đều theo số lần điểm danh trong buổi. */
export function dotBackground(colors: string[]): string | undefined {
  if (!colors.length) return undefined;
  if (colors.length === 1) return colors[0];
  const step = 100 / colors.length;
  return `linear-gradient(90deg, ${colors.map((c, i) => `${c} ${i * step}% ${(i + 1) * step}%`).join(", ")})`;
}

/** Thứ tự cột Chuyên cần: tỉ lệ có mặt (chưa có buổi nào ở cuối), hoà thì theo MSSV. */
export function attSortValue(s: AttSummary | undefined): number {
  return s?.pct ?? Number.POSITIVE_INFINITY;
}

/** Còn bao nhiêu buổi vắng nữa thì chạm ngưỡng rớt (null = không tính được). */
export function absencesLeft(absent: number, denom: number, rot: number): number | null {
  if (!(denom > 0) || !(rot > 0)) return null;
  const limit = Math.ceil(rot * denom - 1e-9); // số buổi vắng bắt đầu bị rớt
  return Math.max(0, limit - absent);
}

// Cột SĐT ở tab Sinh viên: mặc định ẩn khi cả lớp không có số; thầy bật / tắt, lưu theo lớp trên trình duyệt này.
const PHONE_KEY = (classId: string) => `so-lop:sv-phone:${classId}`;
export function readPhonePref(classId: string): boolean | null {
  try {
    const v = localStorage.getItem(PHONE_KEY(classId));
    return v === "1" ? true : v === "0" ? false : null;
  } catch {
    return null;
  }
}
export function writePhonePref(classId: string, show: boolean) {
  try {
    localStorage.setItem(PHONE_KEY(classId), show ? "1" : "0");
  } catch {
    /* trình duyệt chặn lưu: chỉ đổi trong lần xem này */
  }
}
