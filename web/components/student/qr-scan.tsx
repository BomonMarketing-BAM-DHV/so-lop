"use client";
// Quét mã QR điểm danh ngay trong Cổng sinh viên (24/12/2026, thầy Kiên yêu cầu): mở camera sau của máy,
// đọc mã trên màn chiếu, gọi qr_checkin luôn (không mở link, không phải đăng nhập lại).
// Đọc mã: BarcodeDetector của trình duyệt nếu có (Chrome Android), không thì thư viện jsQR (Safari iPhone),
// chỉ tải khi bấm quét. Không mở được camera (chưa cho phép, máy cũ) thì chụp ảnh mã bằng ô chọn ảnh.
import { Camera, ImageUp, QrCode, RotateCcw } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { parseQrLink, type QrParams } from "@/lib/qr-link";
import { Button, cx, Dialog, ErrorText, Spinner } from "../ui";
import { checkin, CheckinView, type CheckinResult } from "./qr-checkin";

type Decoder = (src: CanvasImageSource, w: number, h: number) => Promise<string | null>;
type Detector = { detect: (s: CanvasImageSource) => Promise<{ rawValue: string }[]> };

/** Bộ đọc mã: ưu tiên BarcodeDetector, lùi về jsQR trên canvas thu nhỏ (≤ 720px cạnh dài cho nhanh). */
async function makeDecoder(): Promise<Decoder> {
  const BD = (globalThis as unknown as { BarcodeDetector?: new (o: { formats: string[] }) => Detector }).BarcodeDetector;
  if (BD) {
    try {
      const d = new BD({ formats: ["qr_code"] });
      return async (src) => (await d.detect(src))[0]?.rawValue ?? null;
    } catch {
      /* máy báo có nhưng không đọc được QR: dùng jsQR */
    }
  }
  const { default: jsQR } = await import("jsqr");
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  return async (src, w, h) => {
    if (!ctx || !w || !h) return null;
    const k = Math.min(1, 720 / Math.max(w, h));
    canvas.width = Math.round(w * k);
    canvas.height = Math.round(h * k);
    ctx.drawImage(src, 0, 0, canvas.width, canvas.height);
    const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
    return jsQR(img.data, img.width, img.height, { inversionAttempts: "attemptBoth" })?.data ?? null;
  };
}

export function QrScanButton({ className }: { className?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button className={cx("w-full sm:w-auto", className)} onClick={() => setOpen(true)}>
        <QrCode size={18} aria-hidden /> Quét mã điểm danh
      </Button>
      {open && <QrScanner onClose={() => setOpen(false)} />}
    </>
  );
}

type State = { k: "start" } | { k: "scan" } | { k: "nocam"; why: string } | { k: "check" } | { k: "done"; res: CheckinResult };

function QrScanner({ onClose }: { onClose: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const [st, setSt] = useState<State>({ k: "start" });
  const [hint, setHint] = useState("");
  const [round, setRound] = useState(0); // tăng để quét lại

  const finish = useCallback(async (p: QrParams) => {
    setSt({ k: "check" });
    setSt({ k: "done", res: await checkin(p) });
  }, []);

  useEffect(() => {
    let stop = false;
    let stream: MediaStream | null = null;
    let timer = 0;
    Promise.resolve().then(async () => {
      if (!navigator.mediaDevices?.getUserMedia) return setSt({ k: "nocam", why: "Trình duyệt này không mở được camera trong trang." });
      let s: MediaStream;
      try {
        s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false });
      } catch (e) {
        const name = (e as { name?: string }).name;
        return setSt({
          k: "nocam",
          why: name === "NotAllowedError" || name === "SecurityError"
            ? "Bạn chưa cho phép dùng camera. Bấm vào biểu tượng ổ khoá / chữ \"aA\" trên thanh địa chỉ để cho phép, rồi bấm Quét lại."
            : "Không mở được camera của máy.",
        });
      }
      stream = s;
      if (stop) return s.getTracks().forEach((t) => t.stop());
      const v = video.current;
      if (!v) return s.getTracks().forEach((t) => t.stop());
      v.srcObject = s;
      await v.play().catch(() => {});
      setSt({ k: "scan" });
      const decode = await makeDecoder();
      let bad = 0;
      const tick = async () => {
        if (stop) return;
        if (v.readyState >= 2) {
          const text = await decode(v, v.videoWidth, v.videoHeight).catch(() => null);
          if (stop) return;
          if (text) {
            const p = parseQrLink(text);
            if (p) {
              stop = true;
              s.getTracks().forEach((t) => t.stop());
              return finish(p);
            }
            if (++bad === 1) setHint("Đây không phải mã điểm danh của Sổ lớp. Hướng camera vào mã trên màn chiếu.");
          }
        }
        timer = window.setTimeout(tick, 150);
      };
      tick();
    });
    return () => {
      stop = true;
      clearTimeout(timer);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [round, finish]);

  async function fromPhoto(f: File | undefined) {
    if (!f) return;
    setHint("");
    try {
      const bmp = await createImageBitmap(f);
      const text = await (await makeDecoder())(bmp, bmp.width, bmp.height);
      const p = text ? parseQrLink(text) : null;
      if (p) return finish(p);
      setHint(text ? "Ảnh có mã QR nhưng không phải mã điểm danh của Sổ lớp." : "Không thấy mã QR trong ảnh. Chụp gần hơn, rõ cả mã.");
    } catch {
      setHint("Không đọc được ảnh này.");
    }
  }

  const photo = (
    <>
      <input ref={file} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => { fromPhoto(e.target.files?.[0]); e.target.value = ""; }} />
      <Button variant="secondary" onClick={() => file.current?.click()}>
        <ImageUp size={16} aria-hidden /> Chụp ảnh mã
      </Button>
    </>
  );

  return (
    <Dialog open onClose={onClose} title="Quét mã điểm danh">
      {st.k === "done" ? (
        <CheckinView res={st.res}>
          <div className="flex flex-wrap justify-center gap-2 pt-1">
            {!st.res.ok && (
              <Button variant="secondary" onClick={() => { setHint(""); setSt({ k: "start" }); setRound((r) => r + 1); }}>
                <RotateCcw size={16} aria-hidden /> Quét lại
              </Button>
            )}
            <Button onClick={onClose}>Xong</Button>
          </div>
        </CheckinView>
      ) : st.k === "check" ? (
        <Spinner label="Đang điểm danh…" />
      ) : st.k === "nocam" ? (
        <div className="space-y-3 text-sm text-slate-200">
          <p className="flex items-start gap-2"><Camera size={18} className="mt-0.5 shrink-0 text-amber-300" aria-hidden /> {st.why}</p>
          <p className="text-slate-300">Bạn vẫn có thể chụp ảnh mã trên màn chiếu (rõ, đủ cả mã), app sẽ đọc ảnh đó. Mã đổi mỗi phút nên chụp xong gửi ngay.</p>
          <ErrorText>{hint}</ErrorText>
          <div className="flex flex-wrap gap-2">
            {photo}
            <Button variant="ghost" onClick={() => { setHint(""); setSt({ k: "start" }); setRound((r) => r + 1); }}>
              <RotateCcw size={16} aria-hidden /> Quét lại
            </Button>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="relative mx-auto aspect-square w-full max-w-sm overflow-hidden rounded-2xl bg-black">
            <video ref={video} playsInline muted autoPlay className="h-full w-full object-cover" aria-label="Hình từ camera" />
            <div className="pointer-events-none absolute inset-[14%] rounded-2xl border-2 border-[#fff]/80 shadow-[0_0_0_999px_rgba(0,0,0,0.35)]" aria-hidden />
            {st.k === "start" && <div className="absolute inset-0 grid place-items-center text-sm text-[#fff]">Đang mở camera…</div>}
          </div>
          <p className="text-center text-sm text-slate-300">Đưa mã QR trên màn chiếu vào khung. Điểm danh xong app tự báo.</p>
          <ErrorText>{hint}</ErrorText>
          <div className="flex justify-center">{photo}</div>
        </div>
      )}
    </Dialog>
  );
}
