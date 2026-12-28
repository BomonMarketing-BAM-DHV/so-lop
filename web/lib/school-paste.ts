// Đưa điểm sang LMS / cổng đào tạo của trường theo ĐÚNG thứ tự danh sách bên đó.
// Giảng viên chép cột MSSV (hoặc cả bảng) từ trang trường hay file mẫu Excel, dán vào đây;
// app tìm MSSV trong từng dòng, trả về cột điểm cùng thứ tự để dán ngược lại. Không gửi gì đi đâu.
import { roundHalfUp } from "./grading/compute";

export type ScoreKey = "tx" | "tt" | "bt" | "gk" | "ck";
export const SCORE_LABEL: Record<ScoreKey, string> = {
  tx: "TX (chuyên cần)",
  tt: "TT (thuyết trình)",
  bt: "BT (bài tập)",
  gk: "Điểm quá trình (QT)",
  ck: "Điểm cuối kỳ (CK)",
};
export const SCORE_SHORT: Record<ScoreKey, string> = { tx: "TX", tt: "TT", bt: "BT", gk: "QT", ck: "CK" };

/** Số liệu của một sinh viên trong lớp, lấy từ Bảng điểm. */
export type ClassScore = {
  mssv: string;
  name: string;
  scores: Record<ScoreKey, number | null>;
  /** Vắng quá mức (cấm thi). */
  banned: boolean;
};

export type MatchRow =
  | { kind: "ok"; line: number; code: string; s: ClassScore; dup: boolean }
  | { kind: "unknown"; line: number; code: string }
  | { kind: "blank"; line: number; text: string };

export type MatchResult = {
  rows: MatchRow[];
  /** Số dòng đầu bị bỏ vì không có MSSV (thường là tiêu đề cột). */
  skippedHeader: number;
  /** Sinh viên có trong lớp nhưng không có trong danh sách dán vào. */
  missing: ClassScore[];
};

export const normCode = (s: string) => s.replace(/[\s.\-_]/g, "").toUpperCase();
/** Ô trông giống MSSV: 6–15 ký tự chữ / số, có ít nhất 5 chữ số. */
const looksLikeCode = (t: string) => /^[A-Z0-9]{6,15}$/.test(t) && (t.match(/\d/g)?.length ?? 0) >= 5;

/** Tách một dòng (dán từ Excel / web: tab, dấu phẩy, chấm phẩy, khoảng trắng). */
function tokens(line: string) {
  return line.split(/[\t,;|]+|\s+/).map((t) => t.replace(/^["']+|["']+$/g, "")).filter(Boolean);
}

export function matchPasted(text: string, list: ClassScore[]): MatchResult {
  const byCode = new Map(list.map((s) => [normCode(s.mssv), s]));
  const lines = text.replace(/\r/g, "").split("\n");
  while (lines.length && !lines.at(-1)!.trim()) lines.pop();
  const rows: MatchRow[] = [];
  const seen = new Set<string>();
  let started = false;
  let skippedHeader = 0;
  lines.forEach((raw, idx) => {
    const toks = tokens(raw).map(normCode);
    // MSSV bị tách đôi bởi khoảng trắng ("2205 MK0001") → thử ghép hai ô liền nhau.
    const pairs = toks.slice(1).map((t, i) => toks[i] + t);
    const hit = toks.find((t) => byCode.has(t)) ?? pairs.find((t) => byCode.has(t));
    const code = hit ?? toks.find(looksLikeCode);
    if (!code) {
      // Dòng tiêu đề / dòng trống ở đầu: bỏ; ở giữa: giữ chỗ trống để cột điểm không lệch hàng.
      if (!started) {
        skippedHeader++;
        return;
      }
      rows.push({ kind: "blank", line: idx + 1, text: raw.trim() });
      return;
    }
    started = true;
    const s = hit ? byCode.get(hit) : undefined;
    if (!s) {
      rows.push({ kind: "unknown", line: idx + 1, code });
      return;
    }
    const dup = seen.has(hit!);
    seen.add(hit!);
    rows.push({ kind: "ok", line: idx + 1, code: s.mssv, s, dup });
  });
  const missing = list.filter((s) => !seen.has(normCode(s.mssv)));
  return { rows, skippedHeader, missing };
}

export type OutOpts = {
  cols: ScoreKey[];
  /** Số chữ số thập phân; null = giữ như Bảng điểm. */
  digits: 1 | 2 | null;
  /** Dấu thập phân của trang trường. */
  sep: "," | ".";
  /** Sinh viên cấm thi: giữ điểm CK, để trống, hay ghi 0. */
  banned: "keep" | "empty" | "zero";
};

export function formatScore(v: number | null, o: Pick<OutOpts, "digits" | "sep">) {
  if (v == null || !Number.isFinite(v)) return "";
  const r = o.digits == null ? v : roundHalfUp(v, o.digits);
  // Bỏ số 0 thừa ở cuối như Excel (8,50 → 8,5; 9,00 → 9).
  const s = o.digits == null ? String(Math.round(r * 100) / 100) : r.toFixed(o.digits).replace(/\.?0+$/, "");
  return o.sep === "," ? s.replace(".", ",") : s;
}

export function cellValue(s: ClassScore, k: ScoreKey, o: OutOpts) {
  if (k === "ck" && s.banned && o.banned !== "keep") return o.banned === "zero" ? "0" : "";
  return formatScore(s.scores[k], o);
}

/** Mỗi dòng dán vào một dòng kết quả; dòng không khớp để trống để không lệch hàng. */
export function outputLines(m: MatchResult, o: OutOpts, withCode = false): string[] {
  return m.rows.map((r) => {
    const vals = r.kind === "ok" ? o.cols.map((k) => cellValue(r.s, k, o)) : o.cols.map(() => "");
    const code = r.kind === "blank" ? "" : r.code;
    return (withCode ? [code, ...vals] : vals).join("\t");
  });
}

export function outputText(m: MatchResult, o: OutOpts, withCode = false) {
  const lines = outputLines(m, o, withCode);
  if (withCode) lines.unshift(["MSSV", ...o.cols.map((k) => SCORE_SHORT[k])].join("\t"));
  return lines.join("\n");
}

export function summary(m: MatchResult) {
  const ok = m.rows.filter((r) => r.kind === "ok");
  return {
    ok: ok.length,
    dup: ok.filter((r) => r.kind === "ok" && r.dup).length,
    unknown: m.rows.filter((r) => r.kind === "unknown").length,
    blank: m.rows.filter((r) => r.kind === "blank").length,
    missing: m.missing.length,
  };
}

/** File Excel / CSV của trường → chữ dạng dán (mỗi dòng một hàng, ô cách bằng tab), trang đầu tiên. */
export async function fileToText(file: File): Promise<string> {
  const XLSX = await import("xlsx");
  const wb = XLSX.read(await file.arrayBuffer(), { type: "array" });
  const ws = wb.Sheets[wb.SheetNames[0]];
  return ws ? XLSX.utils.sheet_to_csv(ws, { FS: "\t", blankrows: false }) : "";
}

export async function exportMatched(m: MatchResult, o: OutOpts, sectionCode: string) {
  const XLSX = await import("xlsx");
  const head = ["STT", "MSSV", "Họ tên", ...o.cols.map((k) => SCORE_SHORT[k]), "Ghi chú"];
  const body = m.rows.map((r, i) => {
    if (r.kind === "ok")
      return [i + 1, r.s.mssv, r.s.name, ...o.cols.map((k) => cellValue(r.s, k, o)), [r.dup ? "Trùng dòng" : "", r.s.banned ? "Cấm thi" : ""].filter(Boolean).join(", ")];
    if (r.kind === "unknown") return [i + 1, r.code, "", ...o.cols.map(() => ""), "Không có trong lớp"];
    return [i + 1, "", "", ...o.cols.map(() => ""), "Dòng không có MSSV"];
  });
  const ws = XLSX.utils.aoa_to_sheet([head, ...body]);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Diem theo thu tu truong");
  XLSX.writeFile(wb, `Diem-theo-thu-tu-truong-${sectionCode}.xlsx`);
}
