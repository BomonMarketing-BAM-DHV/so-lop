"use client";
// Báo cáo tháng (0023): buổi đã dạy + việc đã tick "đưa vào báo cáo" → bản nháp sửa được, chép hoặc tải file Word.
import { Copy, Download, FileText, RefreshCw } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { buildReport, downloadDoc, fetchReport, groupSessions, thisMonth, type ReportData } from "@/lib/report";
import { viError } from "@/lib/supabase/client";
import { isMissingObject } from "@/lib/system-status";
import { copyText } from "@/lib/zalo";
import { useAuth } from "./auth";
import { Badge, Button, Card, ErrorText, Input, Spinner, Textarea } from "./ui";

const KEY = (m: string) => `solop.report.${m}`;

export function MonthlyReport() {
  const { profile } = useAuth();
  const name = profile?.full_name ?? null;
  const [month, setMonth] = useState(thisMonth);
  const [data, setData] = useState<ReportData | null>(null);
  const [text, setText] = useState("");
  const [err, setErr] = useState("");
  const [missing, setMissing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  const load = useCallback(async (m: string, fresh: boolean) => {
    setBusy(true);
    setErr("");
    try {
      const d = await fetchReport(m);
      setData(d);
      setMissing(false);
      const saved = fresh ? null : localStorage.getItem(KEY(m));
      setText(saved ?? buildReport(m, d, name));
    } catch (e) {
      const ex = e as { message?: string; code?: string };
      if (isMissingObject(ex)) setMissing(true);
      else setErr(viError(e));
      setData(null);
    } finally {
      setBusy(false);
    }
  }, [name]);

  useEffect(() => {
    Promise.resolve().then(() => load(month, false));
  }, [month, load]);

  function edit(v: string) {
    setText(v);
    localStorage.setItem(KEY(month), v); // giữ bản đã sửa trên máy này
  }

  function regenerate() {
    if (!confirm("Tạo lại bản nháp từ dữ liệu mới nhất? Những gì đã sửa tay trong bản nháp sẽ mất.")) return;
    localStorage.removeItem(KEY(month));
    load(month, true);
  }

  if (missing) {
    return (
      <Card className="p-4 text-sm text-slate-300">
        Báo cáo tháng cần chạy file SQL <b>2026-12-14-viec-bao-cao.sql</b> trên Supabase. Xem thứ tự ở <Link href="/admin" className="text-cyan-300 hover:underline">Quản trị → Tình trạng hệ thống</Link>.
      </Card>
    );
  }

  const classes = data ? groupSessions(data.sessions) : [];
  const [y, m] = month.split("-");
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-2">
        <label className="text-sm text-slate-300">
          Tháng
          <Input type="month" value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} className="mt-1 w-auto!" />
        </label>
        <Button variant="secondary" onClick={regenerate} disabled={busy}><RefreshCw size={15} className={busy ? "animate-spin" : ""} aria-hidden /> Tạo lại bản nháp</Button>
        <span className="flex-1" />
        <Link href="/viec" className="rounded-xl px-3 py-2 text-sm text-cyan-300 hover:bg-white/5">← Việc của tôi</Link>
      </div>
      <ErrorText>{err}</ErrorText>
      {!data && busy && <Spinner label="Đang gom dữ liệu tháng…" />}

      {data && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
          <Card className="space-y-3 p-4 text-sm">
            <h2 className="flex items-center gap-2 font-semibold"><FileText size={18} className="text-cyan-300" aria-hidden /> Dữ liệu tháng {Number(m)}/{y}</h2>
            <div className="flex flex-wrap gap-2">
              <Badge tone="cyan">{data.sessions.length} buổi dạy</Badge>
              <Badge tone="blue">{data.dept_tasks.length} việc bộ môn</Badge>
              <Badge tone="violet">{data.items.length} việc khác</Badge>
            </div>
            {classes.length > 0 && (
              <ul className="space-y-1 text-slate-300">
                {classes.map((c) => <li key={c.label}>{c.label}: {c.days.length} buổi{c.periods ? `, ${c.periods} tiết` : ""}</li>)}
              </ul>
            )}
            <p className="text-xs text-slate-400">
              Buổi dạy lấy từ sổ lớp (bỏ buổi ghi Nghỉ và buổi chưa tới ngày). Việc chỉ vào báo cáo khi thầy/cô đã bấm nút <FileText size={12} className="inline" aria-hidden /> ở
              trang <Link href="/viec" className="text-cyan-300 hover:underline">Việc của tôi</Link>: việc xong trong tháng, hoặc còn đang làm.
            </p>
          </Card>

          <Card className="space-y-2 p-4">
            <Textarea rows={22} value={text} onChange={(e) => edit(e.target.value)} aria-label="Bản nháp báo cáo tháng" className="text-sm leading-relaxed" />
            <div className="flex flex-wrap gap-2">
              <Button onClick={async () => { if (await copyText(text)) { setCopied(true); setTimeout(() => setCopied(false), 2000); } }}>
                <Copy size={15} aria-hidden /> {copied ? "Đã chép" : "Chép bản nháp"}
              </Button>
              <Button variant="secondary" onClick={() => downloadDoc(`Bao-cao-thang-${m}-${y}.doc`, text)}><Download size={15} aria-hidden /> Tải file Word</Button>
            </div>
            <p className="text-xs text-slate-400">Bản đã sửa được giữ trên máy này. Sổ lớp không gửi báo cáo đi đâu cả.</p>
          </Card>
        </div>
      )}
    </div>
  );
}
