"use client";
// Sinh viên quét mã QR trên màn chiếu bằng app camera của máy → trang /sv/qr gọi qr_checkin một lần.
// Quét ngay trong Cổng sinh viên thì dùng qr-scan.tsx (cùng hàm checkin và cùng khung kết quả).
import { CheckCircle2, XCircle } from "lucide-react";
import { m as motion } from "framer-motion";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { QrParams } from "@/lib/qr-link";
import { sb, viError } from "@/lib/supabase/client";
import { Card, Spinner } from "../ui";

// Nút quét ngay trong Cổng (tải riêng; qr-scan.tsx cũng dùng hàm của file này).
const QrScanButton = dynamic(() => import("./qr-scan").then((m) => m.QrScanButton), { ssr: false });

export type CheckinResult = { ok: boolean; text: string };

export async function checkin(p: QrParams): Promise<CheckinResult> {
  const { data, error } = await sb().rpc("qr_checkin", { p_class: p.c, p_no: p.n, p_slot: p.s, p_sig: p.g });
  if (error) return { ok: false, text: viError(error) };
  return { ok: true, text: `Đã điểm danh buổi ${p.n}. Lớp hiện có ${data} bạn có mặt.` };
}

export function CheckinView({ res, children }: { res: CheckinResult; children?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-3 text-center" role="status">
      <motion.div initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ duration: 0.25 }}>
        {res.ok ? <CheckCircle2 size={72} className="text-emerald-300" aria-hidden /> : <XCircle size={72} className="text-rose-300" aria-hidden />}
      </motion.div>
      <h2 className="text-xl font-semibold">{res.ok ? "Có mặt!" : "Chưa điểm danh được"}</h2>
      <p className="text-slate-200">{res.text}</p>
      {children}
    </div>
  );
}

export function QrCheckin() {
  const q = useSearchParams();
  const c = q.get("c") ?? "";
  const no = Number(q.get("n"));
  const slot = Number(q.get("s"));
  const sig = q.get("g") ?? "";
  const [res, setRes] = useState<CheckinResult | null>(null);
  const done = useRef(false);

  useEffect(() => {
    if (done.current) return;
    done.current = true;
    Promise.resolve().then(async () => {
      if (!c || !no || !slot || !sig) return setRes({ ok: false, text: "Link điểm danh không đúng. Hãy quét lại mã trên màn chiếu." });
      setRes(await checkin({ c, n: no, s: slot, g: sig }));
    });
  }, [c, no, slot, sig]);

  if (!res) return <Spinner label="Đang điểm danh…" />;
  return (
    <Card className="p-8">
      <CheckinView res={res}>
        {/* Mã đổi mỗi phút: bạn phải đăng nhập / kích hoạt xong thì link vừa quét thường đã hết hạn.
            Cho quét lại ngay tại đây, không phải mở camera của máy lần nữa. */}
        {!res.ok && /hết hạn|quét lại/i.test(res.text) && (
          <div className="w-full max-w-xs space-y-2">
            <p className="text-sm text-slate-300">Mã trên màn chiếu đổi mỗi phút. Bấm nút dưới đây rồi quét mã đang chiếu.</p>
            <QrScanButton />
          </div>
        )}
        <Link href="/sv" className="text-sm text-cyan-300 hover:underline">Vào Cổng sinh viên</Link>
      </CheckinView>
    </Card>
  );
}
