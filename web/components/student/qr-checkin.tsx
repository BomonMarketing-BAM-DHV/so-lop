"use client";
// Sinh viên quét mã QR trên màn chiếu → trang này gọi qr_checkin một lần.
import { CheckCircle2, XCircle } from "lucide-react";
import { motion } from "framer-motion";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { sb, viError } from "@/lib/supabase/client";
import { Card, Spinner } from "../ui";

export function QrCheckin() {
  const q = useSearchParams();
  const c = q.get("c") ?? "";
  const no = Number(q.get("n"));
  const slot = Number(q.get("s"));
  const sig = q.get("g") ?? "";
  const [res, setRes] = useState<{ ok: boolean; text: string } | null>(null);
  const done = useRef(false);

  useEffect(() => {
    if (done.current) return;
    done.current = true;
    Promise.resolve().then(async () => {
      if (!c || !no || !slot || !sig) return setRes({ ok: false, text: "Link điểm danh không đúng. Hãy quét lại mã trên màn chiếu." });
      const { data, error } = await sb().rpc("qr_checkin", { p_class: c, p_no: no, p_slot: slot, p_sig: sig });
      if (error) setRes({ ok: false, text: viError(error) });
      else setRes({ ok: true, text: `Đã điểm danh buổi ${no}. Lớp hiện có ${data} bạn có mặt.` });
    });
  }, [c, no, slot, sig]);

  if (!res) return <Spinner label="Đang điểm danh…" />;
  return (
    <Card className="flex flex-col items-center gap-3 p-8 text-center">
      <motion.div initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ duration: 0.25 }}>
        {res.ok ? <CheckCircle2 size={72} className="text-emerald-300" aria-hidden /> : <XCircle size={72} className="text-rose-300" aria-hidden />}
      </motion.div>
      <h1 className="text-xl font-semibold">{res.ok ? "Có mặt!" : "Chưa điểm danh được"}</h1>
      <p className="text-slate-200">{res.text}</p>
      <Link href="/sv" className="text-sm text-cyan-300 hover:underline">Vào Cổng sinh viên</Link>
    </Card>
  );
}
