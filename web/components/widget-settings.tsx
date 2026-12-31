"use client";
// Cài đặt → Widget màn hình chính: tạo khoá riêng để widget Scriptable trên iPhone đọc lịch dạy, lịch họp và việc.
import { Copy, KeyRound, RefreshCw, Smartphone, Trash2 } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { vnDateTime } from "@/lib/datetime";
import { sb, viError } from "@/lib/supabase/client";
import { isMissingObject } from "@/lib/system-status";
import { Button, Card, ErrorText, Spinner } from "./ui";
import { xhWord } from "@/lib/xung-ho";

type WidgetRow = { token: string; created_at: string; last_fetched_at: string | null };

const PLACEHOLDER = "__KHOA_WIDGET__";

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Safari cũ: chép qua ô ẩn.
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    ta.remove();
    return ok;
  }
}

export function WidgetSection() {
  const [row, setRow] = useState<WidgetRow | null | undefined>(undefined);
  const [missing, setMissing] = useState(false);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [script, setScript] = useState("");
  const [copied, setCopied] = useState<"" | "script" | "key">("");

  const load = useCallback(async () => {
    const { data, error } = await sb().from("widget_keys").select("token, created_at, last_fetched_at").maybeSingle();
    if (error) {
      if (isMissingObject(error)) setMissing(true);
      else setErr(viError(error));
      setRow(null);
    } else setRow(data as WidgetRow | null);
  }, []);
  useEffect(() => {
    Promise.resolve().then(load);
  }, [load]);

  // Tải sẵn mã widget để nút "Chép mã" chép được ngay trong lúc bấm (Safari chặn chép sau khi chờ mạng).
  useEffect(() => {
    if (!row) return;
    let alive = true;
    fetch("/widget/so-lop-widget.js", { cache: "no-store" })
      .then((r) => (r.ok ? r.text() : Promise.reject(new Error(String(r.status)))))
      .then((t) => alive && setScript(t))
      .catch(() => alive && setErr("Chưa tải được mã widget. Tải lại trang rồi thử lại."));
    return () => {
      alive = false;
    };
  }, [row]);

  async function enable(again: boolean) {
    if (again && !confirm(`Tạo khoá mới? Widget đang dùng khoá cũ sẽ ngừng cập nhật; ${xhWord()} chép lại mã widget mới vào Scriptable.`)) return;
    setBusy(true);
    setErr("");
    const { error } = await sb().rpc("widget_key_enable");
    if (error && isMissingObject(error)) setMissing(true);
    else if (error) setErr(viError(error));
    await load();
    setBusy(false);
  }
  async function disable() {
    if (!confirm("Tắt widget? Widget trên iPhone sẽ báo khoá đã tắt và không hiện lịch nữa.")) return;
    setBusy(true);
    const { error } = await sb().rpc("widget_key_disable");
    if (error) setErr(viError(error));
    await load();
    setBusy(false);
  }

  async function copy(kind: "script" | "key") {
    if (!row) return;
    const text = kind === "key" ? row.token : script.replace(PLACEHOLDER, row.token);
    if (kind === "script" && !script) return;
    if (await copyText(text)) {
      setCopied(kind);
      setTimeout(() => setCopied(""), 2500);
    } else setErr("Trình duyệt chưa cho chép. Thử bấm lại, hoặc mở trang này bằng Safari.");
  }

  return (
    <Card dense className="space-y-3 p-5 text-sm">
      <div>
        <h2 className="flex items-center gap-2 font-semibold"><Smartphone size={18} className="text-teal-300" aria-hidden /> Widget màn hình chính (iPhone)</h2>
        <p className="mt-1 text-slate-300">
          Widget hiện <b>buổi dạy / lịch họp sắp tới</b> kèm giờ đếm ngược, <b>lịch hôm nay và 7 ngày</b>, <b>việc và hạn gần nhất</b>, cùng <b>thời tiết TP.HCM</b>.
          Có cỡ nhỏ, vừa, lớn và widget màn hình khoá. Chạy bằng app miễn phí <b>Scriptable</b>.
        </p>
      </div>
      <ErrorText>{err}</ErrorText>
      {missing ? (
        <p className="text-amber-200">Máy chủ chưa cập nhật phần widget. Nhờ quản trị chạy bản nâng cấp “Widget màn hình chính” ở trang Hệ thống.</p>
      ) : row === undefined ? (
        <Spinner />
      ) : !row ? (
        <Button onClick={() => enable(false)} disabled={busy}><KeyRound size={15} aria-hidden /> Tạo khoá widget</Button>
      ) : (
        <div className="space-y-3">
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => copy("script")} disabled={!script}>
              <Copy size={15} aria-hidden /> {copied === "script" ? "Đã chép mã widget" : script ? "Chép mã widget (đã kèm khoá)" : "Đang tải mã…"}
            </Button>
            <Button variant="secondary" onClick={() => copy("key")}><KeyRound size={15} aria-hidden /> {copied === "key" ? "Đã chép khoá" : "Chỉ chép khoá"}</Button>
          </div>
          <ol className="list-decimal space-y-1 pl-5 text-slate-300">
            <li>Cài app <b>Scriptable</b> từ App Store (miễn phí).</li>
            <li>Trên iPhone, mở trang này và bấm <b>Chép mã widget</b>.</li>
            <li>Mở Scriptable → bấm <b>+</b> → giữ ngón tay vào ô trống → <b>Dán</b>. Bấm tên ở trên để đặt là <b>Sổ lớp</b> → <b>Xong</b>.</li>
            <li>Giữ ngón tay ở màn hình chính → <b>Sửa</b> → <b>Thêm tiện ích</b> → <b>Scriptable</b> → chọn cỡ → <b>Thêm</b>.</li>
            <li>Giữ ngón tay vào widget vừa thêm → <b>Sửa tiện ích</b> → <b>Script</b>: chọn <b>Sổ lớp</b>. Muốn bấm vào mở app thì để <b>When Interacting</b> là <b>Run Script</b>.</li>
          </ol>
          <p className="text-xs text-slate-400">
            Màn hình khoá: giữ ngón tay ở màn hình khoá → <b>Tuỳ chỉnh</b> → <b>Màn hình khoá</b> → ô tiện ích → <b>Scriptable</b>, rồi chọn script Sổ lớp như trên.
            Nếu chỉ chép khoá: dán khoá vào ô <b>Parameter</b> khi sửa tiện ích.
          </p>
          <p className="text-xs text-slate-400">
            {row.last_fetched_at ? `Widget tải lần gần nhất: ${vnDateTime(row.last_fetched_at)}.` : "Chưa widget nào dùng khoá này."} Widget chỉ đọc, không có tên / MSSV sinh viên hay ghi chú.
            Khoá giống chìa khoá: ai có khoá đều xem được lịch và việc, đừng gửi cho người khác.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" onClick={() => enable(true)} disabled={busy}><RefreshCw size={15} aria-hidden /> Tạo khoá mới</Button>
            <Button variant="ghost" onClick={disable} disabled={busy}><Trash2 size={15} aria-hidden /> Tắt widget</Button>
          </div>
        </div>
      )}
    </Card>
  );
}
