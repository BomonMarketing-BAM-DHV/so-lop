"use client";
// Zalo Bot (0057): liên kết Zalo của giảng viên với Sổ lớp; chuyển tiếp tin giao việc → Việc của tôi; tóm tắt 8:00 sáng.
// Quản trị: kết nối webhook (đăng ký https://so-lop-two.vercel.app/api/zalo/webhook với Zalo kèm mã bí mật trong database).
import { Copy, MessageCircle, RefreshCw } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { vnDateTime } from "@/lib/datetime";
import { viError } from "@/lib/supabase/client";
import { copyText } from "@/lib/zalo";
import {
  connectZaloWebhook, fetchZaloBot, fetchZaloLink, fetchZaloSetup, setZaloDigest, startZaloLink, unlinkZalo,
  type ZaloLink, type ZaloSetupStatus,
} from "@/lib/zalo-link";
import { useAuth } from "./auth";
import { Badge, Button, ErrorText, FoldCard, Spinner } from "./ui";

export function ZaloBotSetup() {
  const { profile } = useAuth();
  const [link, setLink] = useState<ZaloLink | null | "missing" | undefined>(undefined);
  const [bot, setBot] = useState<{ bot_name: string | null; connected: boolean } | null>(null);
  const [err, setErr] = useState("");
  const [copied, setCopied] = useState(false);
  const load = useCallback(() => {
    fetchZaloLink().then(setLink, (e) => { setErr(viError(e)); setLink(null); });
    fetchZaloBot().then(setBot, () => setBot(null));
  }, []);
  useEffect(() => { Promise.resolve().then(load); }, [load]);
  const run = (fn: () => Promise<unknown>) => { setErr(""); fn().then(load, (e) => setErr(viError(e))); };

  const row = link && link !== "missing" ? link : null;
  const linked = row?.zalo_user_id ? row : null;
  const code = row?.link_code && row.code_expires_at && new Date(row.code_expires_at) > new Date() ? row.link_code : null;
  const botName = bot?.bot_name || "bot Zalo của bộ môn";
  const summary = link === "missing" ? "Chưa chạy file SQL" : linked ? `Đã liên kết · ${linked.messages} tin` : "Chưa liên kết";

  return (
    <FoldCard icon={MessageCircle} title="Zalo Bot: chuyển tiếp tin giao việc → việc + hạn chót" defaultOpen={!linked} summary={summary}>
      <div className="space-y-3 text-sm text-slate-300">
        <ErrorText>{err}</ErrorText>
        <p className="rounded-xl bg-amber-400/10 p-3 text-xs text-amber-100 ring-1 ring-amber-300/30">
          Tin thầy/cô chuyển vào bot được gửi lên Gemini (Google) để đọc, như email. Chỉ chuyển tin công việc, không chuyển tin có điểm,
          danh sách hay hoàn cảnh của sinh viên. Sổ lớp chỉ giữ người gửi, dòng đầu, tóm tắt; nội dung xoá ngay sau khi đọc.
        </p>
        {link === undefined ? <Spinner label="Đang tải…" /> : link === "missing" ? (
          <p>Quản trị cần chạy file <code>supabase/nang-cap/2026-12-29-zalo-bot.sql</code> trên Supabase trước.</p>
        ) : linked ? (
          <>
            <div className="flex flex-wrap gap-2">
              <Badge tone="emerald">Đã liên kết với Zalo {linked.display_name ?? ""}</Badge>
              {linked.last_message_at && <Badge tone="slate">Tin gần nhất {vnDateTime(linked.last_message_at)}</Badge>}
            </div>
            <label className="flex items-start gap-2">
              <input type="checkbox" className="mt-0.5 h-5 w-5 accent-emerald-400" checked={linked.digest} onChange={(e) => run(() => setZaloDigest(e.target.checked))} />
              <span><b>Nhắn tóm tắt việc lúc 8:00 sáng</b> (việc quá hạn, hạn hôm nay, lịch hôm nay, 7 ngày tới, việc bộ môn)</span>
            </label>
            <ol className="list-decimal space-y-1 pl-5">
              <li>Trong Zalo, ở tin giao việc (nhóm khoa, tin của đồng nghiệp): nhấn giữ tin → <b>Chuyển tiếp</b> → chọn <b>{botName}</b>.</li>
              <li>Hoặc chụp màn hình tin / thông báo rồi gửi ảnh cho bot.</li>
              <li>Bot đọc người giao, việc, hạn chót, ghi vào trang này và nhắn lại những gì đã ghi. Tự tạo luôn hay chờ duyệt: theo ô “Tự tạo việc / lịch luôn” ở mục email bên dưới.</li>
              <li>Nhắn <b>/viec</b> để xem việc bất cứ lúc nào; <b>/tat</b>, <b>/bat</b> để tắt / bật tóm tắt sáng.</li>
            </ol>
            <p className="text-xs text-slate-400">
              Chạy thử lần đầu: chuyển tiếp 1 tin giao việc. Nếu bot trả lời “Em chỉ đọc được chữ và ảnh chụp” thì Zalo chưa gửi tin chuyển tiếp cho bot:
              dùng cách chụp màn hình, hoặc chép chữ trong tin rồi gửi.
            </p>
            <div className="flex flex-wrap gap-2">
              <Button variant="ghost" onClick={() => run(startZaloLink)}>Liên kết Zalo khác</Button>
              <Button variant="ghost" onClick={() => confirm("Bỏ liên kết? Bot sẽ không nhận tin của thầy/cô nữa.") && run(unlinkZalo)}>Bỏ liên kết</Button>
            </div>
          </>
        ) : (
          <>
            {!bot?.connected && <p className="text-xs text-amber-200">Quản trị chưa kết nối bot với Sổ lớp (mục Quản trị bên dưới).</p>}
            <ol className="list-decimal space-y-1 pl-5">
              <li>Bấm <b>Lấy mã liên kết</b> (mã có hạn 15 phút).</li>
              <li>Mở Zalo trên điện thoại, tìm <b>{botName}</b>, bấm Quan tâm / Nhắn tin.</li>
              <li>Gửi cho bot đúng dòng: <code>/lienket MÃ</code>. Bot trả lời “Đã liên kết” là xong; bấm <b>Kiểm tra</b>.</li>
            </ol>
            {code ? (
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-xl bg-black/40 px-4 py-2 font-mono text-2xl tracking-widest text-slate-50">{code}</span>
                <Button onClick={async () => { if (await copyText(`/lienket ${code}`)) { setCopied(true); setTimeout(() => setCopied(false), 2000); } }}>
                  <Copy size={15} aria-hidden /> {copied ? "Đã chép" : `Chép “/lienket ${code}”`}
                </Button>
                <Button variant="ghost" onClick={load}><RefreshCw size={15} aria-hidden /> Kiểm tra</Button>
              </div>
            ) : (
              <Button onClick={() => run(startZaloLink)}><MessageCircle size={16} aria-hidden /> Lấy mã liên kết</Button>
            )}
          </>
        )}
        {profile?.role === "admin" && link !== "missing" && <ZaloAdmin />}
      </div>
    </FoldCard>
  );
}

function ZaloAdmin() {
  const [st, setSt] = useState<ZaloSetupStatus | null>(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => fetchZaloSetup().then(setSt, (e) => setErr(viError(e))), []);
  useEffect(() => { Promise.resolve().then(load); }, [load]);
  const connect = async () => {
    setBusy(true);
    setErr("");
    try {
      await connectZaloWebhook();
      await load();
    } catch (e) {
      setErr(viError(e));
    } finally {
      setBusy(false);
    }
  };
  const ok = st?.configured && st.current === st.webhook;
  return (
    <div className="space-y-2 rounded-xl border border-white/10 p-3">
      <h3 className="font-semibold text-slate-100">Quản trị: kết nối bot (làm 1 lần)</h3>
      <ErrorText>{err || st?.error || ""}</ErrorText>
      {!st ? <Spinner label="Đang kiểm tra…" /> : (
        <>
          <div className="flex flex-wrap gap-2">
            {st.configured ? <Badge tone="emerald">Đã có ZALO_BOT_TOKEN{st.bot ? ` · ${st.bot}` : ""}</Badge> : <Badge tone="amber">Chưa có ZALO_BOT_TOKEN trên Vercel</Badge>}
            {ok ? <Badge tone="emerald">Webhook đúng địa chỉ</Badge> : st.configured && <Badge tone="amber">Webhook chưa kết nối</Badge>}
            <Badge tone="slate">{st.status.linked} giảng viên đã liên kết</Badge>
            {st.status.last_event_at && <Badge tone="slate">Tin gần nhất {vnDateTime(st.status.last_event_at)}</Badge>}
          </div>
          <ol className="list-decimal space-y-1 pl-5">
            <li>Trong Zalo, tìm OA <b>Zalo Bot Manager</b> → Tạo bot (tên bắt đầu bằng “Bot”, ví dụ “Bot Sổ lớp Marketing”). Zalo gửi <b>Bot Token</b> vào tin nhắn.</li>
            <li>Vercel → dự án so-lop → Settings → Environment Variables → thêm <code>ZALO_BOT_TOKEN</code> = Bot Token (Production) → Redeploy.</li>
            <li>Bấm <b>Kết nối webhook</b> bên dưới. Sổ lớp tự đăng ký địa chỉ <code>{st.webhook}</code> với Zalo kèm mã bí mật.</li>
          </ol>
          <div className="flex flex-wrap gap-2">
            <Button disabled={!st.configured || busy} onClick={connect}>{busy ? "Đang kết nối…" : ok ? "Kết nối lại" : "Kết nối webhook"}</Button>
            <Button variant="ghost" onClick={load}><RefreshCw size={15} aria-hidden /> Kiểm tra</Button>
          </div>
          <p className="text-xs text-slate-400">Gói miễn phí của Zalo Bot: 50 người dùng mỗi bot, 3.000 tin mỗi tháng (mỗi tin bot trả lời và mỗi tin tóm tắt đều tính).</p>
        </>
      )}
    </div>
  );
}
