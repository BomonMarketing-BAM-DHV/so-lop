// Bộ tham số "Cấu hình điểm" của mỗi lớp (classes.grading). Xem docs/LEGACY_LOGIC.md §3.1.
export type GradingConfig = {
  dem_buoi: "marked" | "total";
  phep_khop_ngay: boolean;
  tre_tru_vang: boolean;
  tx_goc: number;
  tx_max: number;
  tru_kp: number;
  tru_cp: number;
  tru_tre: number;
  tru_som: number;
  hs_cong: number;
  hs_tru: number;
  gk_tx: number;
  gk_bt: number;
  gk_tt: number;
  gk_max: number;
  ck_pct_trong: boolean;
  mau_so: "marked" | "total";
  rot: number;
  ct: number;
  lech_pct: number;
};

export const DEFAULT_GRADING: GradingConfig = {
  dem_buoi: "marked",
  phep_khop_ngay: true,
  tre_tru_vang: false,
  tx_goc: 7,
  tx_max: 10,
  tru_kp: 1,
  tru_cp: 0.5,
  tru_tre: 0.25,
  tru_som: 0.25,
  hs_cong: 0.25,
  hs_tru: 0.25,
  gk_tx: 1,
  gk_bt: 1,
  gk_tt: 2,
  gk_max: 10,
  ck_pct_trong: true,
  mau_so: "total",
  rot: 0.3,
  ct: 0.05,
  lech_pct: 15,
};

export function withDefaults(g: Partial<GradingConfig> | null | undefined): GradingConfig {
  return { ...DEFAULT_GRADING, ...(g ?? {}) };
}
