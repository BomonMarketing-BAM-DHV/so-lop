"use client";
// Màn chiếu QR điểm danh: mã đổi mỗi phút (hàm qr_token), SV quét bằng điện thoại →
// trang /sv/qr gọi qr_checkin. Mã của phút trước vẫn nhận, nên trễ vài giây không sao.
import { Copy, Maximize2 } from "lucide-react";
import QRCode from "qrcode";
import { useEffect, useRef, useState } from "react";
import { sb, viError } from "@/lib/supabase/client";
import type { ClassRow } from "@/lib/types";
import type { SessionRow } from "./attendance-tab";
import { Button, Dialog, ErrorText } from "./ui";

export function QrProjector({ cls, session, total, onClose, onPortal }: {
  cls: ClassRow;
  session: SessionRow;
  total: number;
  onClose: () => void;
  onPortal: (patch: Record<string, unknown>) => Promise<boolean>;
}) {
  const enabled = cls.portal?.qr === true;
  const [svg, setSvg] = useState("");
  const [url, setUrl] = useState("");
  const [present, setPresent] = useState(0);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!enabled) return;
    let stop = false;
    async function tick() {
      const { data, error } = await sb().rpc("qr_token", { p_class: cls.id, p_no: session.no });
      if (stop) return;
      if (error) return setErr(viError(error));
      const t = (Array.isArray(data) ? data[0] : data) as { slot: number; sig: string; present: number };
      const link = `${location.origin}/sv/qr?c=${cls.id}&n=${session.no}&s=${t.slot}&g=${encodeURIComponent(t.sig)}`;
      setUrl(link);
      setPresent(t.present);
      setSvg(await QRCode.toString(link, { type: "svg", margin: 1, errorCorrectionLevel: "M", color: { dark: "#060818", light: "#ffffff" } }));
      setErr("");
    }
    tick();
    const id = setInterval(tick, 10_000); // làm mới số có mặt; mã đổi mỗi phút
    return () => {
      stop = true;
      clearInterval(id);
    };
  }, [enabled, cls.id, session.no]);

  return (
    <Dialog open onClose={onClose} title={`Điểm danh QR · Buổi ${session.no}`} wide>
      {!enabled ? (
        <div className="space-y-3 text-sm text-slate-200">
          <p>Lớp này chưa bật điểm danh bằng QR. Bật lên thì sinh viên (đã đăng nhập Cổng sinh viên) quét mã trên màn chiếu để tự điểm danh.</p>
          <ErrorText>{err}</ErrorText>
          <Button
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              const ok = await onPortal({ qr: true, open: true });
              if (!ok) setErr("Chưa bật được, thầy/cô thử lại.");
              setBusy(false);
            }}
          >
            {busy ? "Đang bật…" : "Bật điểm danh QR cho lớp này"}
          </Button>
        </div>
      ) : (
        <div ref={box} className="flex flex-col items-center gap-4 bg-galaxy-panel py-2">
          <ErrorText>{err}</ErrorText>
          <div
            className="aspect-square w-full max-w-[min(70dvh,520px)] rounded-2xl bg-white p-3 shadow-glow-cyan [&>svg]:h-full [&>svg]:w-full"
            role="img"
            aria-label="Mã QR điểm danh, tự đổi mỗi phút"
            dangerouslySetInnerHTML={{ __html: svg }}
          />
          <div className="text-center">
            <div className="text-4xl font-bold tabular-nums text-emerald-300">
              {present}
              <span className="text-xl font-medium text-slate-400"> / {total} có mặt</span>
            </div>
            <p className="mt-1 text-sm text-slate-300">Mở camera điện thoại, quét mã, đăng nhập bằng email trường. Mã tự đổi mỗi phút.</p>
          </div>
          <div className="flex flex-wrap justify-center gap-2">
            <Button variant="secondary" onClick={() => box.current?.requestFullscreen?.()}>
              <Maximize2 size={16} /> Toàn màn hình
            </Button>
            <Button variant="ghost" onClick={() => navigator.clipboard?.writeText(url)}>
              <Copy size={16} /> Chép link (dùng trong 1–2 phút)
            </Button>
          </div>
        </div>
      )}
    </Dialog>
  );
}
