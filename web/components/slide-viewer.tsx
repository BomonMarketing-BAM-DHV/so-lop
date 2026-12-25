"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ChevronLeft, ChevronRight, Download, Maximize, Minimize, X } from "lucide-react";

/**
 * Trình chiếu slide ngay trên Sổ lớp (25/12/2026, thầy chọn): đọc bản PDF của slide bằng pdf.js, mỗi trang vẽ thành ảnh nét
 * theo đúng màn hình, chuyển trang trượt mượt, phím mũi tên / vuốt / bấm nửa trái-phải, toàn màn hình. Chỉ tải trang đang xem
 * và trang kế bên (pdf.js đọc từng phần file), nên mở nhanh trên điện thoại. Hiệu ứng động của PowerPoint không giữ được.
 */
type Pdf = { numPages: number; getPage: (n: number) => Promise<PdfPage>; destroy: () => Promise<void> };
type PdfPage = {
  getViewport: (o: { scale: number }) => { width: number; height: number };
  render: (o: { canvasContext: CanvasRenderingContext2D; viewport: { width: number; height: number } }) => { promise: Promise<void> };
};

export function SlideViewer({ title, getUrl, onDownload, onClose }: {
  title: string;
  getUrl: () => Promise<string>;
  onDownload?: () => void;
  onClose: () => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const pdf = useRef<Pdf | null>(null);
  const cache = useRef(new Map<number, string>());
  const pending = useRef(new Map<number, Promise<void>>());
  const [total, setTotal] = useState(0);
  const [idx, setIdx] = useState(0);
  const [imgs, setImgs] = useState<Record<number, string>>({});
  const [err, setErr] = useState("");
  const [full, setFull] = useState(false);
  const width = useRef(1600);

  const renderPage = useCallback(async (i: number) => {
    const d = pdf.current;
    if (!d || i < 0 || i >= d.numPages || cache.current.has(i)) return;
    if (pending.current.has(i)) return pending.current.get(i);
    const job = (async () => {
      const page = await d.getPage(i + 1);
      const v1 = page.getViewport({ scale: 1 });
      const vp = page.getViewport({ scale: Math.min(3, width.current / v1.width) });
      const c = document.createElement("canvas");
      c.width = Math.round(vp.width);
      c.height = Math.round(vp.height);
      const ctx = c.getContext("2d");
      if (!ctx) return;
      await page.render({ canvasContext: ctx, viewport: vp }).promise;
      const blob = await new Promise<Blob | null>((r) => c.toBlob(r, "image/webp", 0.9));
      const url = blob ? URL.createObjectURL(blob) : c.toDataURL("image/jpeg", 0.9);
      cache.current.set(i, url);
      setImgs((m) => ({ ...m, [i]: url }));
    })().finally(() => pending.current.delete(i));
    pending.current.set(i, job);
    return job;
  }, []);

  useEffect(() => {
    let dead = false;
    const urls = cache.current;
    (async () => {
      try {
        // Safari / Chrome cũ trên điện thoại chưa có Promise.withResolvers mà pdf.js cần.
        const P = Promise as unknown as { withResolvers?: () => unknown };
        if (!P.withResolvers) P.withResolvers = () => { let resolve, reject; const promise = new Promise((a, b) => { resolve = a; reject = b; }); return { promise, resolve, reject }; };
        const lib = await import("pdfjs-dist");
        lib.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
        width.current = Math.min(2560, Math.max(800, (box.current?.clientWidth ?? 1280) * (window.devicePixelRatio || 1)));
        const d = (await lib.getDocument({ url: await getUrl() }).promise) as unknown as Pdf;
        if (dead) return void d.destroy();
        pdf.current = d;
        setTotal(d.numPages);
      } catch (e) {
        if (!dead) setErr(e instanceof Error ? e.message : String(e));
      }
    })();
    return () => {
      dead = true;
      pdf.current?.destroy().catch(() => undefined);
      for (const u of urls.values()) if (u.startsWith("blob:")) URL.revokeObjectURL(u);
    };
  }, [getUrl]);

  // Trang đang xem trước, rồi trang sau và trang trước để chuyển trang không phải chờ.
  useEffect(() => {
    if (!total) return;
    renderPage(idx).then(() => renderPage(idx + 1)).then(() => renderPage(idx - 1)).catch((e) => setErr(String(e)));
  }, [idx, total, renderPage]);

  const go = useCallback((n: number) => setIdx((i) => Math.max(0, Math.min(total - 1, i + n))), [total]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (["ArrowRight", "PageDown", " ", "Enter"].includes(e.key)) { e.preventDefault(); go(1); }
      else if (["ArrowLeft", "PageUp", "Backspace"].includes(e.key)) { e.preventDefault(); go(-1); }
      else if (e.key === "Home") setIdx(0);
      else if (e.key === "End") setIdx(Math.max(0, total - 1));
      else if (e.key === "Escape" && !document.fullscreenElement) onClose();
    };
    const onFs = () => setFull(!!document.fullscreenElement);
    window.addEventListener("keydown", onKey);
    document.addEventListener("fullscreenchange", onFs);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.removeEventListener("fullscreenchange", onFs);
      document.body.style.overflow = prev;
    };
  }, [go, total, onClose]);

  const startX = useRef<number | null>(null);
  const toggleFull = () => (document.fullscreenElement ? document.exitFullscreen() : box.current?.parentElement?.requestFullscreen())?.catch(() => undefined);

  // Gắn thẳng vào body: khung cha có transform sẽ làm "fixed" bị kẹt trong thẻ. Màu chữ đặt cứng vì giao diện sáng đảo màu slate.
  return createPortal(
    <div className="fixed inset-0 z-[100] flex flex-col bg-black" style={{ color: "#f1f5f9" }} role="dialog" aria-modal="true" aria-label={`Trình chiếu ${title}`}>
      <div className="flex items-center gap-2 px-3 py-2 text-sm">
        <span className="min-w-0 flex-1 truncate">{title}</span>
        {total > 0 && <span className="shrink-0 tabular-nums" style={{ color: "#cbd5e1" }}>{idx + 1}/{total}</span>}
        {onDownload && (
          <button type="button" onClick={onDownload} className="inline-flex shrink-0 items-center gap-1 rounded px-2 py-1 hover:bg-white/10" aria-label="Tải bản gốc">
            <Download size={16} /> <span className="hidden sm:inline">Tải bản gốc</span>
          </button>
        )}
        <button type="button" onClick={toggleFull} className="shrink-0 rounded p-1.5 hover:bg-white/10" aria-label={full ? "Thoát toàn màn hình" : "Toàn màn hình"}>
          {full ? <Minimize size={18} /> : <Maximize size={18} />}
        </button>
        <button type="button" onClick={() => (document.fullscreenElement ? document.exitFullscreen().finally(onClose) : onClose())} className="shrink-0 rounded p-1.5 hover:bg-white/10" aria-label="Đóng">
          <X size={18} />
        </button>
      </div>
      <div
        ref={box}
        className="relative flex-1 touch-pan-y select-none overflow-hidden"
        onPointerDown={(e) => { startX.current = e.clientX; }}
        onPointerUp={(e) => {
          const s = startX.current;
          startX.current = null;
          if (s == null) return;
          const dx = e.clientX - s;
          if (Math.abs(dx) > 40) go(dx < 0 ? 1 : -1);
          else { const r = e.currentTarget.getBoundingClientRect(); go(e.clientX - r.left > r.width / 2 ? 1 : -1); }
        }}
      >
        {err ? (
          <p className="p-6 text-center" style={{ color: "#fda4af" }}>Không mở được slide: {err}</p>
        ) : !total ? (
          <p className="p-6 text-center" style={{ color: "#94a3b8" }}>Đang mở slide…</p>
        ) : (
          <div className="flex h-full transition-transform duration-300 ease-out" style={{ transform: `translateX(-${idx * 100}%)` }}>
            {Array.from({ length: total }, (_, i) => (
              <div key={i} className="flex h-full w-full shrink-0 items-center justify-center p-2">
                {imgs[i] ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={imgs[i]} alt={`Slide ${i + 1}`} className="max-h-full max-w-full object-contain" draggable={false} />
                ) : Math.abs(i - idx) <= 1 ? (
                  <span style={{ color: "#64748b" }}>Đang vẽ slide {i + 1}…</span>
                ) : null}
              </div>
            ))}
          </div>
        )}
        {total > 1 && (
          <>
            <button type="button" aria-label="Slide trước" disabled={idx === 0} onPointerUp={(e) => e.stopPropagation()} onClick={() => go(-1)}
              className="absolute left-2 top-1/2 hidden -translate-y-1/2 rounded-full bg-white/10 p-2 hover:bg-white/20 disabled:opacity-30 sm:block"><ChevronLeft /></button>
            <button type="button" aria-label="Slide sau" disabled={idx >= total - 1} onPointerUp={(e) => e.stopPropagation()} onClick={() => go(1)}
              className="absolute right-2 top-1/2 hidden -translate-y-1/2 rounded-full bg-white/10 p-2 hover:bg-white/20 disabled:opacity-30 sm:block"><ChevronRight /></button>
          </>
        )}
      </div>
    </div>,
    document.body,
  );
}
