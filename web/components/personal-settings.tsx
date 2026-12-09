"use client";
// Cài đặt cá nhân: kết nối lịch Outlook (.ics), bật thông báo trên trình duyệt, ghi chú Zalo.
import { Bell, BellOff, CalendarRange, ExternalLink, MessageCircle, RefreshCw, Trash2 } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { CAT_COLORS, type CatColor } from "@/lib/dept";
import { FeedError, normalizeFeedUrl } from "@/lib/feed-url";
import {
  browserNotifyOn, browserNotifySupported, disableBrowserNotify, enableBrowserNotify,
} from "@/lib/notifications";
import { fetchFeeds, syncFeed, type CalendarFeed } from "@/lib/outlook";
import { vnDateTime } from "@/lib/datetime";
import { sb, viError } from "@/lib/supabase/client";
import { Button, Card, ErrorText, Field, Input, Notice, Select, Spinner, cx } from "./ui";

export function PersonalSettings() {
  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <h1 className="text-xl font-semibold">Cài đặt cá nhân</h1>
      <OutlookSection />
      <NotifySection />
      <Card dense className="space-y-2 p-5 text-sm">
        <h2 className="flex items-center gap-2 font-semibold"><MessageCircle size={18} className="text-cyan-300" aria-hidden /> Gửi nhắc việc qua Zalo</h2>
        <p className="text-slate-300">
          Chưa có Zalo OA nên app chưa tự gửi tin Zalo. Thay vào đó, ở mỗi <b>công việc</b>, <b>lịch họp</b> và trang <b>Tổng quan bộ môn</b> có nút
          <b> “Copy cho nhóm Zalo”</b>: bấm một lần, mở nhóm Zalo của bộ môn rồi dán (giữ ngón tay → Dán, hoặc ⌘V trên Mac).
        </p>
      </Card>
    </div>
  );
}

function OutlookSection() {
  const [feeds, setFeeds] = useState<CalendarFeed[] | null>(null);
  const [err, setErr] = useState("");
  const [info, setInfo] = useState("");
  const [name, setName] = useState("Lịch Outlook");
  const [url, setUrl] = useState("");
  const [color, setColor] = useState<CatColor>("sky");
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setFeeds(await fetchFeeds());
    } catch (e) {
      setErr(viError(e));
      setFeeds([]);
    }
  }, []);
  useEffect(() => {
    Promise.resolve().then(load);
  }, [load]);

  async function sync(id: string) {
    setBusy(id);
    setErr("");
    setInfo("");
    try {
      const n = await syncFeed(id);
      setInfo(`Đã đồng bộ ${n} sự kiện (từ 30 ngày trước đến 6 tháng tới). Xem ở Thời khoá biểu.`);
    } catch (e) {
      setErr(viError(e));
    }
    await load();
    setBusy(null);
  }

  async function add(e: React.FormEvent) {
    e.preventDefault();
    setErr("");
    setInfo("");
    let clean: string;
    try {
      clean = normalizeFeedUrl(url);
    } catch (x) {
      return setErr(x instanceof FeedError ? x.message : String(x));
    }
    if (/\/calendar\.html(\?|$)/i.test(clean)) {
      return setErr("Đây là link HTML (xem trên trình duyệt). Hãy copy link ICS — link kết thúc bằng .ics.");
    }
    setBusy("new");
    const { data, error } = await sb().from("calendar_feeds").insert({ name: name.trim() || "Lịch Outlook", url: clean, color }).select("id").single();
    if (error) {
      setBusy(null);
      return setErr(/calendar_feeds_user_id_url_key/.test(error.message) ? "Link này đã được kết nối rồi." : viError(error));
    }
    setUrl("");
    await sync(data.id);
  }

  async function update(f: CalendarFeed, patch: Partial<Pick<CalendarFeed, "name" | "color">>) {
    setFeeds((xs) => xs?.map((x) => (x.id === f.id ? { ...x, ...patch } : x)) ?? null);
    const { error } = await sb().from("calendar_feeds").update(patch).eq("id", f.id);
    if (error) {
      setErr(viError(error));
      load();
    }
  }

  async function remove(f: CalendarFeed) {
    if (!confirm(`Ngắt kết nối "${f.name}"? Các sự kiện của lịch này sẽ biến khỏi Thời khoá biểu (lịch gốc trong Outlook không bị ảnh hưởng).`)) return;
    const { error } = await sb().from("calendar_feeds").delete().eq("id", f.id);
    if (error) setErr(viError(error));
    load();
  }

  return (
    <Card dense className="space-y-4 p-5">
      <div>
        <h2 className="flex items-center gap-2 font-semibold"><CalendarRange size={18} className="text-sky-300" aria-hidden /> Kết nối Lịch Outlook</h2>
        <p className="mt-1 text-sm text-slate-300">Lịch họp trong Outlook (email trường) sẽ hiện trên Thời khoá biểu cùng lịch dạy và hạn công việc, kèm nhắc trước 24 giờ ở chuông thông báo.</p>
      </div>

      <details className="rounded-xl border border-white/10 bg-white/[0.03] p-3 text-sm" open={feeds?.length === 0}>
        <summary className="cursor-pointer font-medium text-sky-200">Cách lấy link lịch .ics từ Outlook (làm 1 lần, khoảng 2 phút)</summary>
        <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-slate-300">
          <li>
            Mở{" "}
            <a href="https://outlook.office.com/calendar" target="_blank" rel="noreferrer" className="inline-flex items-center gap-0.5 text-cyan-300 underline">
              Outlook trên web <ExternalLink size={12} aria-hidden />
            </a>{" "}
            và đăng nhập bằng email trường.
          </li>
          <li>Bấm biểu tượng <b>bánh răng ⚙ (Cài đặt / Settings)</b> ở góc trên bên phải.</li>
          <li>Chọn <b>Lịch (Calendar)</b> → <b>Lịch được chia sẻ (Shared calendars)</b>.</li>
          <li>
            Ở mục <b>Xuất bản lịch (Publish a calendar)</b>: chọn lịch <b>“Lịch” (Calendar)</b>, chọn quyền <b>“Có thể xem tất cả chi tiết” (Can view all details)</b>, bấm <b>Xuất bản (Publish)</b>.
          </li>
          <li>Hiện ra 2 đường link: bấm vào link <b>ICS</b> → <b>Sao chép liên kết (Copy link)</b>. Không dùng link HTML.</li>
          <li>Dán vào ô <b>Link lịch .ics</b> bên dưới rồi bấm <b>Kết nối & đồng bộ</b>.</li>
        </ol>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-xs text-slate-400">
          <li>Không thấy mục “Xuất bản lịch”: phòng IT của trường đã tắt tính năng này. Thầy/cô nhờ IT bật “Calendar publishing”.</li>
          <li>Chọn “Chỉ xem rảnh/bận” thì lịch chỉ hiện chữ “Busy”, không có tên cuộc họp.</li>
          <li>Link ICS giống chìa khoá: ai có link đều xem được lịch. App chỉ cho chính thầy/cô thấy link này. Muốn thu hồi: vào lại chỗ trên bấm <b>Huỷ xuất bản (Unpublish)</b>.</li>
          <li>Outlook cập nhật bản xuất bản sau vài phút (đôi khi lâu hơn). App tự đồng bộ khi mở Thời khoá biểu (nếu đã quá 30 phút) và khi bấm “Đồng bộ ngay”.</li>
          <li>Lịch Google cũng dùng được: Cài đặt lịch → “Địa chỉ bí mật ở định dạng iCal”.</li>
        </ul>
      </details>

      <ErrorText>{err}</ErrorText>
      <Notice>{info}</Notice>

      {feeds === null ? (
        <Spinner />
      ) : (
        feeds.length > 0 && (
          <ul className="space-y-2">
            {feeds.map((f) => (
              <li key={f.id} className="flex flex-wrap items-center gap-2 rounded-xl border border-white/10 bg-white/[0.03] p-3">
                <span className={cx("h-3 w-3 shrink-0 rounded-full", CAT_COLORS[f.color]?.dot)} aria-hidden />
                <div className="min-w-0 flex-1">
                  <Input
                    defaultValue={f.name}
                    aria-label="Tên lịch"
                    className="py-1 font-medium"
                    onBlur={(e) => e.target.value.trim() && e.target.value.trim() !== f.name && update(f, { name: e.target.value.trim() })}
                  />
                  <p className={cx("mt-1 text-xs", f.last_error ? "text-rose-300" : "text-slate-400")}>
                    {f.last_error
                      ? `Lỗi lần đồng bộ gần nhất: ${f.last_error}`
                      : f.last_synced_at
                        ? `${f.event_count} sự kiện · đồng bộ lúc ${vnDateTime(f.last_synced_at)}`
                        : "Chưa đồng bộ"}
                  </p>
                </div>
                <Select value={f.color} onChange={(e) => update(f, { color: e.target.value as CatColor })} aria-label="Màu trên lịch" className="w-32!">
                  {Object.entries(CAT_COLORS).map(([k, c]) => <option key={k} value={k}>{c.label}</option>)}
                </Select>
                <Button variant="secondary" onClick={() => sync(f.id)} disabled={busy != null}>
                  <RefreshCw size={15} className={cx(busy === f.id && "motion-safe:animate-spin")} aria-hidden /> {busy === f.id ? "Đang đồng bộ…" : "Đồng bộ ngay"}
                </Button>
                <Button variant="ghost" onClick={() => remove(f)} aria-label={`Ngắt kết nối ${f.name}`}>
                  <Trash2 size={15} aria-hidden />
                </Button>
              </li>
            ))}
          </ul>
        )
      )}

      <form onSubmit={add} className="grid gap-3 rounded-xl border border-dashed border-sky-300/30 p-3 sm:grid-cols-[1fr_2fr_auto]">
        <Field label="Tên hiển thị">
          <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} />
        </Field>
        <Field label="Link lịch .ics">
          <Input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://outlook.office365.com/owa/calendar/…/calendar.ics" required inputMode="url" autoComplete="off" />
        </Field>
        <Field label="Màu">
          <Select value={color} onChange={(e) => setColor(e.target.value as CatColor)} className="sm:w-32!">
            {Object.entries(CAT_COLORS).map(([k, c]) => <option key={k} value={k}>{c.label}</option>)}
          </Select>
        </Field>
        <div className="sm:col-span-3">
          <Button type="submit" disabled={busy != null || !url.trim()}>{busy === "new" ? "Đang kết nối…" : "Kết nối & đồng bộ"}</Button>
        </div>
      </form>
    </Card>
  );
}

function NotifySection() {
  const [state, setState] = useState<"unsupported" | "on" | "off" | "denied" | null>(null);
  const read = useCallback(() => {
    if (!browserNotifySupported()) return setState("unsupported");
    if (Notification.permission === "denied") return setState("denied");
    setState(browserNotifyOn() ? "on" : "off");
  }, []);
  useEffect(() => {
    Promise.resolve().then(read);
  }, [read]);

  async function enable() {
    await enableBrowserNotify();
    read();
  }
  function test() {
    try {
      new Notification("Sổ lớp: thông báo thử", { body: "Thông báo trên thiết bị này đã hoạt động.", icon: "/icon-192.png" });
    } catch {
      alert("Thiết bị này chưa hiện được thông báo. Trên iPhone: thêm app ra Màn hình chính (Chia sẻ → Thêm vào MH chính) rồi mở từ đó.");
    }
  }

  return (
    <Card dense className="space-y-3 p-5 text-sm">
      <h2 className="flex items-center gap-2 font-semibold"><Bell size={18} className="text-cyan-300" aria-hidden /> Thông báo</h2>
      <p className="text-slate-300">
        Chuông 🔔 ở góc trên báo khi thầy/cô được giao việc, có bình luận, có lịch họp mới, và nhắc trước 24 giờ: hạn công việc, họp bộ môn, họp Outlook, buổi dạy, hạn nộp bài.
        App <b>không gửi email</b>.
      </p>
      <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
        <p className="font-medium">Thông báo trên thiết bị này</p>
        <p className="mt-1 text-xs text-slate-400">
          Hiện thông báo của máy (góc màn hình) khi có mục mới, miễn là app đang mở (kể cả ở tab nền). Thông báo khi đã đóng hẳn app (Web Push) sẽ bật sau, khi thầy duyệt khoá bảo mật cho máy chủ.
        </p>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          {state === "on" && (
            <>
              <span className="text-emerald-300">✓ Đang bật trên thiết bị này</span>
              <Button variant="secondary" onClick={test}>Thử thông báo</Button>
              <Button variant="ghost" onClick={() => { disableBrowserNotify(); read(); }}><BellOff size={15} aria-hidden /> Tắt</Button>
            </>
          )}
          {state === "off" && <Button onClick={enable}><Bell size={15} aria-hidden /> Bật thông báo trên thiết bị này</Button>}
          {state === "denied" && <span className="text-amber-200">Trình duyệt đang chặn thông báo của trang này. Bấm biểu tượng ổ khoá cạnh địa chỉ web → Thông báo → Cho phép, rồi tải lại trang.</span>}
          {state === "unsupported" && <span className="text-slate-400">Trình duyệt này không hỗ trợ. Trên iPhone: thêm app ra Màn hình chính rồi mở từ đó (iOS 16.4 trở lên).</span>}
        </div>
      </div>
    </Card>
  );
}
