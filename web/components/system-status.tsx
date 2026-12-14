"use client";
// Trang Quản trị → "Tình trạng hệ thống": một chỗ xem tính năng nào đang chạy, tính năng nào còn thiếu bước nào.
import { CheckCircle2, CircleAlert, CircleHelp, Gauge } from "lucide-react";
import { useEffect, useState } from "react";
import { checkServer, checkSqlSteps, type ServerState, type SqlState } from "@/lib/system-status";
import { Card, cx } from "./ui";

type Row = { ok: boolean | null; label: string; hint?: string };

function Line({ ok, label, hint }: Row) {
  const Icon = ok === null ? CircleHelp : ok ? CheckCircle2 : CircleAlert;
  return (
    <li className="flex gap-2 py-1.5">
      <Icon size={16} aria-hidden className={cx("mt-0.5 shrink-0", ok === null ? "text-slate-400" : ok ? "text-emerald-300" : "text-amber-300")} />
      <div className="min-w-0">
        <div>{label}</div>
        {hint && <div className="text-xs text-slate-400">{hint}</div>}
      </div>
    </li>
  );
}

export function SystemStatusCard() {
  const [sql, setSql] = useState<SqlState[] | null>(null);
  const [srv, setSrv] = useState<ServerState | null>(null);

  useEffect(() => {
    let alive = true;
    checkSqlSteps().then((v) => alive && setSql(v));
    checkServer().then((v) => alive && setSrv(v));
    return () => {
      alive = false;
    };
  }, []);

  const missingSql = sql?.filter((s) => s.state === "missing") ?? [];
  const rows: Row[] = srv
    ? [
        { ok: srv.ai, label: srv.ai ? "AI (Gemini): đã có khoá" : "AI (Gemini): chưa có khoá", hint: srv.ai ? "Khoá miễn phí hay quá tải giờ cao điểm; email lỗi sẽ tự đọc lại." : "Thêm GEMINI_API_KEY trên Vercel rồi Redeploy." },
        { ok: srv.r2, label: srv.r2 ? "Lưu file trên Cloudflare R2: đang dùng (10 GB)" : "Lưu file: đang dùng Supabase (1 GB)", hint: srv.r2 ? undefined : "Thêm 4 biến R2_… trên Vercel (xem CLAUDE.md §2b)." },
        {
          ok: srv.pushMissing === null ? null : srv.pushMissing.length === 0,
          label: srv.pushMissing?.length === 0 ? "Nhắc khi đã tắt app: máy chủ sẵn sàng" : "Nhắc khi đã tắt app: chưa bật",
          hint: srv.pushMissing?.length ? `Vercel còn thiếu ${srv.pushMissing.join(" và ")}. Xem thẻ “Nhắc việc khi đã tắt app” bên dưới.` : srv.pushMissing?.length === 0 ? "Mỗi người tự bật ở Cài đặt → Thông báo trên điện thoại của mình." : undefined,
        },
        { ok: srv.calendarCron, label: srv.calendarCron ? "Lịch Outlook / Google tự đồng bộ 30 phút / lần" : "Lịch chưa tự đồng bộ nền", hint: srv.calendarCron ? undefined : "Chạy file SQL lịch + email (2026-12-14-lich-mail-tu-dong.sql)." },
        {
          ok: srv.gradeRules === null ? null : srv.gradeRules > 0,
          label: srv.gradeRules ? `Quy định hạn nộp điểm: ${srv.gradeRules} dòng` : "Chưa có quy định hạn nộp điểm",
          hint: srv.gradeRules ? undefined : "App chưa tự tính hạn nộp điểm. Bấm “Điền mẫu ĐH Văn Hiến” ở thẻ Quy định hạn nộp điểm bên dưới.",
        },
      ]
    : [];

  return (
    <Card className="space-y-2 p-4 text-sm">
      <h2 className="flex items-center gap-2 font-semibold"><Gauge size={18} className="text-cyan-300" aria-hidden /> Tình trạng hệ thống</h2>
      {!sql || !srv ? (
        <p className="text-slate-400">Đang kiểm tra…</p>
      ) : (
        <>
          <ul className="divide-y divide-white/[0.06]">
            <Line
              ok={missingSql.length === 0 && sql.every((s) => s.state === "ok") ? true : missingSql.length ? false : null}
              label={missingSql.length ? `Database: còn ${missingSql.length} file SQL chưa chạy` : sql.every((s) => s.state === "ok") ? "Database: đã chạy đủ các file SQL nâng cấp" : "Database: chưa kiểm được hết"}
              hint={missingSql.length ? "Chạy lần lượt theo thứ tự bên dưới: Supabase → SQL Editor → New query → dán cả file → Run." : undefined}
            />
            {rows.map((r) => <Line key={r.label} {...r} />)}
          </ul>
          {missingSql.length > 0 && (
            <ol className="list-decimal space-y-1 rounded-xl border border-white/10 bg-white/[0.03] p-3 pl-8 text-xs text-slate-300">
              {missingSql.map((s) => (
                <li key={s.step.v}>
                  <code className="text-cyan-200">supabase/nang-cap/{s.step.file}</code>: {s.step.label}
                </li>
              ))}
            </ol>
          )}
        </>
      )}
    </Card>
  );
}
