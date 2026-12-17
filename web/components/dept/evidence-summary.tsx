"use client";
// Tab "Minh chứng & kê khai" của Bộ môn (0030): trưởng bộ môn xem số liệu từng người, không xem nội dung file.
import { FileSpreadsheet } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { thisYearPeriod } from "@/lib/declaration";
import { categoryText, downloadSummary, fetchDeptSummary, personName, type SummaryRow } from "@/lib/dept-summary";
import { viError } from "@/lib/supabase/client";
import { isMissingObject } from "@/lib/system-status";
import { Button, ErrorText, Input, Spinner } from "../ui";
import { useDept } from "./shared";

const NEED_SQL = "Tổng hợp cần chạy file SQL 2026-12-17-tong-hop-bo-mon.sql (Quản trị → Tình trạng hệ thống).";
const fmt = (n: number) => n.toLocaleString("vi-VN", { maximumFractionDigits: 2 });

export function EvidenceSummary() {
  const { dept } = useDept();
  const [range, setRange] = useState(() => { const p = thisYearPeriod(); return { from: p.from_date, to: p.to_date }; });
  const [rows, setRows] = useState<SummaryRow[] | null>(null);
  const [err, setErr] = useState("");

  const load = useCallback(async () => {
    if (!range.from || !range.to || range.to < range.from) {
      setRows([]);
      return setErr("Chọn khoảng ngày hợp lệ.");
    }
    try {
      setRows(await fetchDeptSummary(dept.id, range.from, range.to));
      setErr("");
    } catch (e) {
      setErr(isMissingObject(e as { message?: string; code?: string }) ? NEED_SQL : viError(e));
      setRows([]);
    }
  }, [dept.id, range.from, range.to]);
  useEffect(() => {
    Promise.resolve().then(load);
  }, [load]);

  const sum = useMemo(() => (rows ?? []).reduce((a, r) => ({ ev: a.ev + r.evidence_count, kk: a.kk + (r.declaration_title ? 1 : 0), wait: a.wait + r.tags_pending }), { ev: 0, kk: 0, wait: 0 }), [rows]);

  return (
    <div className="space-y-3">
      <p className="text-sm text-slate-300">Số liệu minh chứng và giờ kê khai của từng thành viên trong kỳ. Chỉ trưởng bộ môn xem được; muốn mở file cụ thể vẫn phải được gắn thẻ.</p>
      <div className="flex flex-wrap items-center gap-2">
        <Input type="date" value={range.from} onChange={(e) => setRange({ ...range, from: e.target.value })} className="w-auto py-1.5" aria-label="Từ ngày" />
        <span className="text-slate-400">đến</span>
        <Input type="date" value={range.to} onChange={(e) => setRange({ ...range, to: e.target.value })} className="w-auto py-1.5" aria-label="Đến ngày" />
        {rows && rows.length > 0 && (
          <Button variant="secondary" onClick={() => downloadSummary(dept.name, range.from, range.to, rows).catch((e) => setErr(viError(e)))}>
            <FileSpreadsheet size={14} aria-hidden /> Xuất Excel
          </Button>
        )}
      </div>
      <ErrorText>{err}</ErrorText>
      {!rows ? <Spinner label="Đang tổng hợp…" /> : rows.length > 0 && (
        <>
          <p className="text-sm text-slate-300">{sum.ev} minh chứng · {sum.kk}/{rows.length} người đã lập kê khai{sum.wait ? ` · ${sum.wait} thẻ đang chờ xác nhận` : ""}</p>
          <div className="overflow-x-auto rounded-xl ring-1 ring-white/10">
            <table className="w-full min-w-[720px] text-left text-sm">
              <thead className="bg-white/5 text-xs text-slate-400">
                <tr><th className="p-2">Thành viên</th><th className="p-2">Minh chứng</th><th className="p-2">Gắn thẻ</th><th className="p-2">Kê khai</th><th className="p-2 text-right">I</th><th className="p-2 text-right">II</th><th className="p-2 text-right">III</th><th className="p-2 text-right">IV</th><th className="p-2 text-right">Tổng giờ chuẩn</th></tr>
              </thead>
              <tbody className="divide-y divide-white/10">
                {rows.map((r) => (
                  <tr key={r.user_id}>
                    <td className="p-2">{personName(r)}</td>
                    <td className="p-2"><span className="tabular-nums">{r.evidence_count}</span>{r.evidence_count > 0 && <span className="block text-xs text-slate-400">{categoryText(r.by_category)}</span>}</td>
                    <td className="p-2 tabular-nums">{r.tags_confirmed}{r.tags_pending ? <span className="text-amber-300"> (+{r.tags_pending} chờ)</span> : null}</td>
                    <td className="p-2">{r.declaration_title ?? <span className="text-amber-300">Chưa lập</span>}</td>
                    <td className="p-2 text-right tabular-nums">{fmt(r.h_giang_day)}</td>
                    <td className="p-2 text-right tabular-nums">{fmt(r.h_nckh)}</td>
                    <td className="p-2 text-right tabular-nums">{fmt(r.h_huong_dan)}</td>
                    <td className="p-2 text-right tabular-nums">{fmt(r.h_hanh_chinh)}</td>
                    <td className="p-2 text-right font-medium tabular-nums">{fmt(r.h_tong)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
