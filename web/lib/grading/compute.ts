// Tính điểm một sinh viên — CÙNG công thức với view v_grades (supabase/migrations/0001_schema.sql)
// và docs/LEGACY_LOGIC.md §3.2. Dùng để hiện điểm ngay khi sửa ô (optimistic), trước khi
// database trả kết quả chính thức. Không tự "cải tiến" công thức ở đây.
import type { GradingConfig } from "./config";

export type GradeInput = {
  sessionTotal: number;
  /** Số buổi đã học (đã điểm danh, đang bật "Tính điểm danh"). Dùng khi dem_buoi = 'marked'. */
  heldMarked: number;
  present: number;
  late: number;
  early: number;
  /** Số đơn nghỉ phép đã duyệt (đã lọc trùng ngày học nếu phep_khop_ngay). */
  leave: number;
  /** Tổng điểm cộng từ đơn đã duyệt. */
  bonusPts: number;
  /** Điểm trừ nhập tay. */
  minusPts: number;
  /** Điểm khuyến khích (cộng thẳng vào GK). */
  bonusKk: number;
  /** Trung bình điểm bài tập; null = chưa có bài nào có điểm. */
  bt: number | null;
  ttGroupScore: number | null;
  /** 0–100; null = 100%. */
  ttPct: number | null;
  ckGroupScore: number | null;
  /** 0–100; null = theo ck_pct_trong. */
  ckPct: number | null;
};

export type AttendanceStatus = "Rớt môn" | "Cải thiện chuyên cần" | "Đạt chuyên cần";

export type GradeResult = {
  held: number;
  absent: number;
  absentOk: number;
  absentKo: number;
  /** Chưa làm tròn (GK dùng giá trị này). */
  txRaw: number;
  tx: number;
  tt: number | null;
  bt: number | null;
  gk: number;
  ck: number | null;
  status: AttendanceStatus | null;
};

/** Làm tròn nửa lên như numeric round() của Postgres (cho số không âm). */
export function roundHalfUp(x: number, digits: number): number {
  const f = 10 ** digits;
  // Cộng một lượng rất nhỏ để bù sai số nhị phân (vd 8.25 * 10 = 82.49999…)
  return Math.sign(x) * (Math.round(Math.abs(x) * f + 1e-9) / f);
}

const clamp = (lo: number, hi: number, x: number) => Math.max(lo, Math.min(hi, x));

export function computeGrade(g: GradingConfig, i: GradeInput): GradeResult {
  const held = g.dem_buoi === "total" ? i.sessionTotal : i.heldMarked;
  const absent = Math.max(0, held - i.present - (g.tre_tru_vang ? i.late + i.early : 0));
  const absentOk = Math.min(absent, i.leave);
  const absentKo = Math.max(0, absent - absentOk);

  const txRaw = clamp(
    0,
    g.tx_max,
    g.tx_goc -
      i.late * g.tru_tre -
      i.early * g.tru_som -
      absentKo * g.tru_kp -
      absentOk * g.tru_cp +
      i.bonusPts * g.hs_cong -
      i.minusPts * g.hs_tru,
  );

  const tt = i.ttGroupScore == null ? null : (i.ttGroupScore * (i.ttPct ?? 100)) / 100;
  const ttForGk = tt ?? 0;

  const gkRaw =
    i.bt != null
      ? (txRaw * g.gk_tx + i.bt * g.gk_bt + ttForGk * g.gk_tt) / (g.gk_tx + g.gk_bt + g.gk_tt)
      : (txRaw * g.gk_tx + ttForGk * g.gk_tt) / (g.gk_tx + g.gk_tt);
  const gk = roundHalfUp(Math.min(g.gk_max, (i.bonusKk ?? 0) + gkRaw), 1);

  const ck =
    i.ckGroupScore == null
      ? null
      : roundHalfUp((i.ckGroupScore * (i.ckPct ?? (g.ck_pct_trong ? 100 : 0))) / 100, 1);

  let status: AttendanceStatus | null = null;
  const denom = g.mau_so === "marked" ? held : i.sessionTotal;
  if (held > 0 && denom > 0) {
    const r = absent / denom;
    status = r >= g.rot ? "Rớt môn" : r >= g.ct ? "Cải thiện chuyên cần" : "Đạt chuyên cần";
  }

  return {
    held,
    absent,
    absentOk,
    absentKo,
    txRaw,
    tx: roundHalfUp(txRaw, 2),
    tt: tt == null ? null : roundHalfUp(tt, 2),
    bt: i.bt == null ? null : roundHalfUp(i.bt, 2),
    gk,
    ck,
    status,
  };
}
