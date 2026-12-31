"use client";
// Trang Quản trị → "Nhắc việc khi đã tắt app" (Web Push, 0018): tình trạng + tạo khoá VAPID và hướng dẫn nhập lên Vercel.
// Khoá tạo ngay trên trình duyệt này, không gửi đi đâu; quản trị tự dán vào Vercel (không dán vào chat).
import { BellRing, Check, Copy, KeyRound } from "lucide-react";
import { useEffect, useState } from "react";
import { generateVapidKeys, pushMissingVars } from "@/lib/push-client";
import { sb } from "@/lib/supabase/client";
import { copyText } from "@/lib/zalo";
import { Badge, Button, Card, ErrorText } from "./ui";
import { xhWord } from "@/lib/xung-ho";

type Status = { cron: boolean; last_run_at: string | null; last_sent: number | null; devices: number; my_devices: number };

export function PushAdminCard() {
  const [st, setSt] = useState<Status | null>(null);
  const [err, setErr] = useState("");
  const [server, setServer] = useState<boolean | null>(null);
  const [missing, setMissing] = useState<string[]>([]);
  const [keys, setKeys] = useState<{ publicKey: string; privateKey: string } | null>(null);
  const [copied, setCopied] = useState("");

  useEffect(() => {
    sb().rpc("admin_push_status").then(({ data, error }) => {
      if (error) setErr(/push|schema cache|does not exist/i.test(error.message) ? "Chưa chạy file SQL đợt 11/12 (hoàn thiện đợt 2) trên Supabase." : error.message);
      else setSt((Array.isArray(data) ? data[0] : data) as Status);
    });
    pushMissingVars().then((m) => {
      setServer(m ? m.length === 0 : false);
      setMissing(m ?? []);
    });
  }, []);

  async function copy(name: string, v: string) {
    if (await copyText(v)) {
      setCopied(name);
      setTimeout(() => setCopied((c) => (c === name ? "" : c)), 1500);
    }
  }

  const ran = st?.last_run_at ? new Date(st.last_run_at).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" }) : null;
  return (
    <Card className="space-y-3 p-4 text-sm">
      <h2 className="flex items-center gap-2 font-semibold"><BellRing size={18} className="text-cyan-300" aria-hidden /> Nhắc việc khi đã tắt app (Web Push)</h2>
      <ErrorText>{err}</ErrorText>
      <div className="flex flex-wrap gap-2">
        <Badge tone={server ? "emerald" : "amber"}>{server === null ? "Đang kiểm tra máy chủ…" : server ? "Vercel: đã có khoá VAPID" : missing.length === 1 ? `Vercel: còn thiếu ${missing[0]}` : "Vercel: chưa có khoá VAPID"}</Badge>
        {st && <Badge tone={st.cron ? "emerald" : "amber"}>{st.cron ? "Supabase: lịch 10 phút đang chạy" : "Supabase: chưa có lịch chạy (pg_cron)"}</Badge>}
        {st && <Badge>{st.devices} thiết bị đã bật{st.my_devices ? ` (của ${xhWord()}: ${st.my_devices})` : ""}</Badge>}
        {ran && <Badge>Lần chạy gần nhất {ran} · gửi {st?.last_sent ?? 0}</Badge>}
      </div>
      {!server && (
        <div className="space-y-2 rounded-xl border border-white/10 bg-white/[0.03] p-3">
          <p className="font-medium">Bật tính năng (làm 1 lần)</p>
          {missing.length === 1 && (
            <p className="text-xs text-amber-200">
              Vercel mới có {missing[0] === "VAPID_PRIVATE_KEY" ? "khoá công khai" : "khoá riêng"}, thiếu <code>{missing[0]}</code>. Hai khoá phải cùng một cặp:
              nếu không còn giữ khoá kia của cặp cũ, bấm Tạo khoá rồi <b>thay cả 2 biến</b> bằng cặp mới.
            </p>
          )}
          <ol className="list-decimal space-y-1 pl-5 text-slate-300">
            <li>Bấm <b>Tạo khoá</b> bên dưới (khoá tạo ngay trên máy này, không gửi đi đâu).</li>
            <li>Mở <a className="text-cyan-300 underline" href="https://vercel.com/kien-d288/so-lop/settings/environment-variables" target="_blank" rel="noreferrer">Vercel → so-lop → Settings → Environment Variables</a>.</li>
            <li>Thêm 2 biến (chọn cả Production và Preview): <code className="text-cyan-200">VAPID_PUBLIC_KEY</code> và <code className="text-cyan-200">VAPID_PRIVATE_KEY</code>, dán đúng giá trị bên dưới. Không dán khoá vào tin nhắn / chat.</li>
            <li>Vào tab Deployments → bản mới nhất → <b>Redeploy</b>. Xong mở lại trang này: ô “Vercel” chuyển xanh.</li>
            <li>Mỗi người tự bật trên thiết bị của mình ở <b>Cài đặt → Thông báo → Nhắc cả khi đã tắt app</b>.</li>
          </ol>
          {!keys ? (
            <Button variant="secondary" onClick={() => generateVapidKeys().then(setKeys, (e) => setErr(String(e)))}><KeyRound size={15} /> Tạo khoá</Button>
          ) : (
            <div className="space-y-2">
              {([["VAPID_PUBLIC_KEY", keys.publicKey], ["VAPID_PRIVATE_KEY", keys.privateKey]] as const).map(([k, v]) => (
                <div key={k} className="flex flex-wrap items-center gap-2">
                  <code className="w-44 shrink-0 text-xs text-cyan-200">{k}</code>
                  <code className="min-w-0 flex-1 break-all rounded-lg bg-black/30 px-2 py-1 text-xs">{v}</code>
                  <Button variant="ghost" className="min-h-9" onClick={() => copy(k, v)}>{copied === k ? <Check size={14} /> : <Copy size={14} />} {copied === k ? "Đã chép" : "Chép"}</Button>
                </div>
              ))}
              <p className="text-xs text-amber-200">Khoá riêng (PRIVATE) chỉ dán vào Vercel. Đóng trang này là khoá biến mất; cần thì tạo lại cặp mới (thay cả 2 biến, mọi người bật lại trên thiết bị).</p>
            </div>
          )}
        </div>
      )}
      {st && !st.cron && (
        <p className="text-xs text-amber-200">Supabase chưa có lịch chạy: vào Supabase → Database → Extensions bật <b>pg_cron</b> và <b>pg_net</b>, rồi chạy lại file SQL đợt này.</p>
      )}
    </Card>
  );
}
