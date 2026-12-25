// Âm lịch (lib/lunar.ts): đối chiếu Tết và tháng nhuận đã biết.
import { test, expect } from "vitest";
import { solarToLunar, lunarLine, canChiYear } from "../lib/lunar";
test("âm lịch", () => {
  expect(solarToLunar(17, 2, 2026)).toEqual({ day: 1, month: 1, year: 2026, leap: false });
  expect(solarToLunar(29, 1, 2025)).toEqual({ day: 1, month: 1, year: 2025, leap: false });
  expect(solarToLunar(10, 2, 2024)).toEqual({ day: 1, month: 1, year: 2024, leap: false });
  expect(canChiYear(2026)).toBe("Bính Ngọ");
  expect(canChiYear(2025)).toBe("Ất Tỵ");
  expect(lunarLine("2026-01-01")).toBe("Ngày 13 tháng 11 năm Ất Tỵ");
  expect(lunarLine("2025-08-01")).toBe("Mùng 8 tháng 6 (nhuận) năm Ất Tỵ");
});
