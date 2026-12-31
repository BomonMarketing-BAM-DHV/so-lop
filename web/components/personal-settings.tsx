"use client";
// Cài đặt cá nhân: tên hiển thị, kết nối lịch Outlook (.ics), widget iPhone, bật thông báo trên trình duyệt, ghi chú Zalo.
import { publicOrigin } from "@/lib/brand";
import { ArrowDown, ArrowUp, Bell, BellOff, CalendarRange, LayoutList, Orbit, SunMoon, UserRound, Copy, ExternalLink, MessageCircle, RefreshCw, Share2, Smile, Trash2 } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { CAT_COLORS, type CatColor } from "@/lib/dept";
import { FeedError, normalizeFeedUrl } from "@/lib/feed-url";
import {
  browserNotifyOn, browserNotifySupported, disableBrowserNotify, enableBrowserNotify,
} from "@/lib/notifications";
import { fetchFeeds, syncFeed, type CalendarFeed } from "@/lib/outlook";
import { disablePush, enablePush, pushState, type PushState } from "@/lib/push-client";
import { subscribeLinks } from "@/lib/ics-export";
import { vnDateTime } from "@/lib/datetime";
import { sb, viError } from "@/lib/supabase/client";
import { useAuth } from "./auth";
import { TEACHER_NAV } from "./app-shell";
import { applyNav, NAV_LOCKED, saveNav, useNavPrefs, type NavPrefs } from "@/lib/prefs";
import { isMissingObject } from "@/lib/system-status";
import { FX_OPTIONS, getFx, setFx, type FxLevel } from "@/lib/fx";
import { THEME_OPTIONS, getTheme, setTheme, type ThemeMode } from "@/lib/theme";
import { XUNG_HO_OPTIONS, cleanTen, defaultTen, saveXungHo, useXungHo, xhCall, type XungHo } from "@/lib/xung-ho";
import { Button, Card, ErrorText, Field, Input, Notice, Select, Spinner, cx } from "./ui";
import { WidgetSection } from "./widget-settings";
import { Xh } from "./xh";
import { xhWord } from "@/lib/xung-ho";

export function PersonalSettings() {
  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <h1 className="text-xl font-semibold">Cài đặt cá nhân</h1>
      <NameSection />
      <XungHoSection />
      <MenuSection />
      <OutlookSection />
      <ExportSection />
      <WidgetSection />
      <NotifySection />
      <ThemeSection />
      <FxSection />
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

// Menu của tôi (0025): đổi thứ tự, ẩn mục ít dùng. Lưu theo tài khoản, áp cho mọi máy.
export function MenuSection() {
  const { session } = useAuth();
  const prefs = useNavPrefs(!!session);
  const [err, setErr] = useState("");
  const list = applyNav(TEACHER_NAV, prefs, true);
  const hidden = new Set(prefs.hidden ?? []);
  const save = (p: NavPrefs) => {
    setErr("");
    saveNav(p).catch((e) => setErr(isMissingObject(e) ? "Database chưa chạy file nâng cấp 2026-12-15-danh-muc-menu.sql nên menu chỉ lưu trên máy này." : viError(e)));
  };
  const move = (i: number, j: number) => {
    const order = list.map((n) => n.href);
    [order[i], order[j]] = [order[j], order[i]];
    save({ ...prefs, order });
  };
  const btn = "grid h-9 w-9 place-items-center rounded-lg text-slate-400 hover:bg-white/10 hover:text-white disabled:opacity-30";
  return (
    <Card dense className="space-y-3 p-5 text-sm">
      <h2 className="flex items-center gap-2 font-semibold"><LayoutList size={18} className="text-cyan-300" aria-hidden /> Menu của tôi</h2>
      <p className="text-slate-300">Sắp xếp và ẩn các mục trên thanh menu (trên điện thoại là thanh dưới đáy). Mục ẩn vẫn mở được bằng đường dẫn. Lớp học luôn hiện.</p>
      <ul className="divide-y divide-white/10">
        {list.map(({ href, label, icon: Icon }, i) => {
          const off = hidden.has(href);
          return (
            <li key={href} className={cx("flex items-center gap-2 py-1.5", off && "opacity-60")}>
              <Icon size={16} className="shrink-0 text-slate-300" aria-hidden />
              <span className="min-w-0 flex-1">{label}</span>
              <label className="flex items-center gap-1.5 text-xs text-slate-300">
                <input type="checkbox" className="h-4 w-4 accent-cyan-400" checked={!off} disabled={href === NAV_LOCKED}
                  onChange={(e) => save({ ...prefs, hidden: e.target.checked ? [...hidden].filter((h) => h !== href) : [...hidden, href] })} />
                Hiện
              </label>
              <button type="button" className={btn} disabled={i === 0} aria-label={`Đưa ${label} lên trước`} onClick={() => move(i, i - 1)}><ArrowUp size={15} aria-hidden /></button>
              <button type="button" className={btn} disabled={i === list.length - 1} aria-label={`Đưa ${label} ra sau`} onClick={() => move(i, i + 1)}><ArrowDown size={15} aria-hidden /></button>
            </li>
          );
        })}
      </ul>
      {(prefs.order || prefs.hidden) && <Button variant="ghost" onClick={() => save({})}>Về như mặc định</Button>}
      <ErrorText>{err}</ErrorText>
    </Card>
  );
}

// Sáng / Tối / Theo máy: lưu trên từng máy (lib/theme.ts).
export function ThemeSection() {
  const [mode, set] = useState<ThemeMode>("light");
  useEffect(() => {
    Promise.resolve().then(() => set(getTheme()));
  }, []);
  return (
    <Card dense className="space-y-3 p-5 text-sm">
      <h2 className="flex items-center gap-2 font-semibold"><SunMoon size={18} className="text-[var(--accent)]" aria-hidden /> Giao diện</h2>
      <div role="radiogroup" aria-label="Giao diện sáng hay tối" className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        {THEME_OPTIONS.map((o) => (
          <button key={o.v} type="button" role="radio" aria-checked={mode === o.v} onClick={() => { setTheme(o.v); set(o.v); }}
            className={cx("tap rounded-xl p-3 text-left ring-1",
              mode === o.v ? "bg-[var(--accent-soft)] ring-[var(--accent-ring)]" : "ring-white/10 hover:bg-white/5")}>
            <span className="block font-medium">{o.label}</span>
            <span className="mt-0.5 block text-xs text-slate-400">{o.hint}</span>
          </button>
        ))}
      </div>
      <p className="text-xs text-slate-400">Chỉ áp cho máy này. Cũng đổi nhanh được ở nút giao diện góc dưới thanh menu bên trái (bấm lần lượt Sáng → Tối → Neon).</p>
    </Card>
  );
}

// Hiệu ứng nền + chuyển trang: lưu trên từng máy.
export function FxSection() {
  const [fx, set] = useState<FxLevel>("full");
  useEffect(() => {
    Promise.resolve().then(() => set(getFx()));
  }, []);
  const reduced = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  return (
    <Card dense className="space-y-3 p-5 text-sm">
      <h2 className="flex items-center gap-2 font-semibold"><Orbit size={18} className="text-violet-300" aria-hidden /> Hiệu ứng</h2>
      <div role="radiogroup" aria-label="Mức hiệu ứng" className="grid gap-2 sm:grid-cols-3">
        {FX_OPTIONS.map((o) => (
          <button key={o.v} type="button" role="radio" aria-checked={fx === o.v} onClick={() => { setFx(o.v); set(o.v); }}
            className={cx("rounded-xl p-3 text-left ring-1 transition-colors",
              fx === o.v ? "bg-violet-500/15 ring-violet-300/50" : "ring-white/10 hover:bg-white/5")}>
            <span className="block font-medium">{o.label}</span>
            <span className="mt-0.5 block text-xs text-slate-400">{o.hint}</span>
          </button>
        ))}
      </div>
      <p className="text-xs text-slate-400">
        Chỉ áp cho máy này. {reduced ? "Máy đang bật “Giảm chuyển động” nên mọi chuyển cảnh đã tự tắt." : "Nếu máy bật “Giảm chuyển động” (iPhone: Cài đặt → Trợ năng → Chuyển động) thì chuyển cảnh tự tắt."}
      </p>
    </Card>
  );
}

// Tên hiển thị của chính mình (góc trên, danh sách thành viên bộ môn, phiếu điểm)
function NameSection() {
  const { profile, refreshProfile } = useAuth();
  const [name, setName] = useState(profile?.full_name ?? "");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [info, setInfo] = useState("");
  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!profile || !name.trim()) return setErr("Nhập họ tên.");
    setBusy(true);
    setErr("");
    const { error } = await sb().from("profiles").update({ full_name: name.trim().replace(/\s+/g, " ") }).eq("id", profile.id);
    setBusy(false);
    if (error) return setErr(viError(error));
    await refreshProfile();
    setInfo("Đã lưu tên hiển thị.");
  }
  return (
    <Card dense className="space-y-3 p-5">
      <h2 className="flex items-center gap-2 font-semibold"><UserRound size={18} className="text-cyan-300" aria-hidden /> Tên hiển thị</h2>
      <form onSubmit={save} className="space-y-1.5">
        <label htmlFor="ten-hien-thi" className="block text-sm text-slate-200">Họ tên</label>
        <div className="flex flex-wrap gap-2">
          <Input id="ten-hien-thi" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} placeholder="VD: Trần Xuân Hoàng Hải" className="min-w-0 flex-[1_1_14rem] sm:max-w-md" />
          <Button type="submit" className="max-sm:flex-1" disabled={busy || name.trim() === (profile?.full_name ?? "")}>{busy ? "Đang lưu…" : "Lưu"}</Button>
        </div>
        <p className="text-xs text-slate-400">Hiện ở góc trên màn hình, danh sách thành viên bộ môn và phiếu điểm Excel. Mỗi người chỉ sửa được tên của mình.</p>
      </form>
      <ErrorText>{err}</ErrorText>
      <Notice>{info}</Notice>
    </Card>
  );
}

// Xưng hô (31/12/2026): thầy / cô + tên gọi. Dùng cho lời chào, thẻ tên ở thanh menu, các câu nhắc và chuông thông báo,
// thông báo lớp do AI soạn. Lưu ở user_prefs.layout (lib/xung-ho.ts).
function XungHoSection() {
  const { profile } = useAuth();
  const cur = useXungHo();
  const [xh, setXh] = useState<XungHo | null>(cur.xh);
  const [ten, setTen] = useState(cur.ten);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [info, setInfo] = useState("");
  const [seen, setSeen] = useState(cur);
  if (seen !== cur) {
    // Bản trên database về sau khi vẽ: cập nhật ô nhập theo
    setSeen(cur);
    setXh(cur.xh);
    setTen(cur.ten);
  }
  const placeholder = defaultTen(profile?.full_name) || "VD: Hải";
  const preview = xhCall({ xh, ten: cleanTen(ten) || defaultTen(profile?.full_name) });
  const changed = xh !== cur.xh || cleanTen(ten) !== cur.ten;
  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr("");
    setInfo("");
    try {
      const ok = await saveXungHo({ xh, ten });
      setInfo(ok ? "Đã lưu xưng hô." : "Đã lưu trên máy này. Database chưa nhận, thử lại sau.");
    } catch (e) {
      setErr(viError(e));
    }
    setBusy(false);
  }
  return (
    <Card dense id="xung-ho" className="scroll-mt-20 space-y-3 p-5 text-sm">
      <h2 className="flex items-center gap-2 font-semibold"><Smile size={18} className="text-[var(--accent)]" aria-hidden /> Xưng hô</h2>
      <p className="text-slate-300">App gọi mình thế nào trong lời chào, thẻ tên, câu nhắc, chuông thông báo và thông báo lớp do AI soạn. Chỉ áp cho tài khoản của mình.</p>
      <form onSubmit={save} className="space-y-3">
        <div role="radiogroup" aria-label="Xưng hô" className="grid grid-cols-3 gap-2 sm:max-w-md">
          {[...XUNG_HO_OPTIONS, { v: null, label: "Chưa chọn" }].map((o) => (
            <button key={o.label} type="button" role="radio" aria-checked={xh === o.v} onClick={() => setXh(o.v)}
              className={cx("tap rounded-xl px-3 py-2.5 text-center font-medium ring-1",
                xh === o.v ? "bg-[var(--accent-soft)] text-[var(--accent)] ring-[var(--accent-ring)]" : "ring-white/10 hover:bg-white/5")}>
              {o.label}
            </button>
          ))}
        </div>
        <div className="space-y-1.5">
          <label htmlFor="ten-goi" className="block text-slate-200">Tên gọi</label>
          <div className="flex flex-wrap gap-2">
            <Input id="ten-goi" value={ten} onChange={(e) => setTen(e.target.value)} maxLength={30} placeholder={placeholder} className="min-w-0 flex-[1_1_10rem] sm:max-w-xs" />
            <Button type="submit" className="max-sm:flex-1" disabled={busy || !changed}>{busy ? "Đang lưu…" : "Lưu"}</Button>
          </div>
          <p className="text-xs text-slate-400">Để trống thì lấy chữ cuối của họ tên. App sẽ chào: <b className="text-slate-200">“Chào buổi sáng, {preview}”</b>.</p>
        </div>
      </form>
      <ErrorText>{err}</ErrorText>
      <Notice>{info}</Notice>
    </Card>
  );
}

function OutlookSection() {
  const [feeds, setFeeds] = useState<CalendarFeed[] | null>(null);
  const [err, setErr] = useState("");
  const [info, setInfo] = useState("");
  const [src, setSrc] = useState<"outlook" | "google" | "school">("outlook");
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
    if (/calendar\.google\.com/i.test(clean) && !/\/ical\//i.test(clean)) {
      return setErr("Đây là link xem / nhúng của Google Calendar. Hãy copy “Địa chỉ bí mật ở định dạng iCal” (link có chữ /ical/ và kết thúc bằng .ics).");
    }
    setBusy("new");
    const { data, error } = await sb().from("calendar_feeds").insert({ name: name.trim() || (src === "google" ? "Lịch Google" : "Lịch Outlook"), url: clean, color }).select("id").single();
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
    if (!confirm(`Ngắt kết nối "${f.name}"? Các sự kiện của lịch này sẽ biến khỏi Thời khoá biểu (lịch gốc trong Outlook / Google không bị ảnh hưởng).`)) return;
    const { error } = await sb().from("calendar_feeds").delete().eq("id", f.id);
    if (error) setErr(viError(error));
    load();
  }

  return (
    <Card dense className="space-y-4 p-5">
      <div>
        <h2 className="flex items-center gap-2 font-semibold"><CalendarRange size={18} className="text-sky-300" aria-hidden /> Thêm lịch từ Outlook / Google (Gmail)</h2>
        <p className="mt-1 text-sm text-slate-300">Lịch họp trong Outlook, Google Calendar hoặc lịch sự kiện của trường hiện trên Thời khoá biểu cùng lịch dạy và hạn công việc, tự cập nhật 30 phút / lần, nhắc trước 24 giờ ở chuông và thông báo trên điện thoại. Email công việc → việc + hạn chót: xem <a href="/viec#tu-dong" className="text-cyan-300 underline">Việc của tôi</a>.</p>
      </div>

      <div className="mirror flex w-fit rounded-xl p-0.5" role="tablist" aria-label="Lấy lịch từ">
        {([["outlook", "Outlook (email trường)"], ["google", "Google (Gmail)"], ["school", "Lịch sự kiện của trường"]] as const).map(([k, label]) => (
          <button
            key={k}
            role="tab"
            aria-selected={src === k}
            onClick={() => {
              setSrc(k);
              setName((n) => (["Lịch Outlook", "Lịch Google", "Lịch của trường"].includes(n) ? ({ outlook: "Lịch Outlook", google: "Lịch Google", school: "Lịch của trường" } as const)[k] : n));
              setColor((c) => (["sky", "emerald", "amber"].includes(c) ? ({ outlook: "sky", google: "emerald", school: "amber" } as const)[k] : c));
            }}
            className={cx("rounded-lg px-3 py-1 text-sm", src === k ? "bg-violet-500/30 text-violet-50" : "text-slate-300 hover:text-white")}
          >
            {label}
          </button>
        ))}
      </div>

      {src === "outlook" ? (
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
          <li>Không thấy mục “Xuất bản lịch”: phòng IT của trường đã tắt tính năng này. <Xh cap /> nhờ IT bật “Calendar publishing”.</li>
          <li>Chọn “Chỉ xem rảnh/bận” thì lịch chỉ hiện chữ “Busy”, không có tên cuộc họp.</li>
          <li>Link ICS giống chìa khoá: ai có link đều xem được lịch. App chỉ cho chính <Xh /> thấy link này. Muốn thu hồi: vào lại chỗ trên bấm <b>Huỷ xuất bản (Unpublish)</b>.</li>
          <li>Outlook cập nhật bản xuất bản sau vài phút (đôi khi lâu hơn). App tự đồng bộ 30 phút / lần kể cả khi đã tắt app (nếu quản trị đã chạy file SQL 0019), khi mở Thời khoá biểu và khi bấm “Đồng bộ ngay”.</li>
        </ul>
      </details>
      ) : src === "school" ? (
        <details className="rounded-xl border border-white/10 bg-white/[0.03] p-3 text-sm" open>
          <summary className="cursor-pointer font-medium text-sky-200">Lịch sự kiện do trường / khoa tạo</summary>
          <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-slate-300">
            <li><b>Trường mời họp qua Outlook</b> (lời mời gửi tới email trường): bấm <b>Chấp nhận</b> trong Outlook là đủ. Sự kiện nằm trong lịch Outlook của <Xh /> và tự về Sổ lớp qua link ở tab “Outlook”.</li>
            <li><b>Trang web / cổng thông tin của trường có lịch sự kiện</b>: tìm nút “Đăng ký lịch”, “iCal”, “.ics”, “Thêm vào lịch” (Subscribe). Chép link đó, dán vào ô bên dưới.</li>
            <li><b>Lịch nhóm Microsoft 365 / Teams của khoa</b>: người quản lý nhóm vào Outlook → lịch nhóm → <b>Xuất bản lịch</b> → gửi link ICS cho các thầy cô dán vào đây.</li>
            <li><b>Sự kiện chỉ gửi bằng email</b> (thông báo hội thảo, lịch coi thi…): bật “Tự động lấy email” ở trang <a href="/viec#tu-dong" className="text-cyan-300 underline">Việc của tôi</a>. AI tự ghi thành lịch họp.</li>
          </ol>
        </details>
      ) : (
        <details className="rounded-xl border border-white/10 bg-white/[0.03] p-3 text-sm" open>
          <summary className="cursor-pointer font-medium text-sky-200">Cách lấy link lịch .ics từ Google Calendar (Gmail), khoảng 1 phút</summary>
          <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-slate-300">
            <li>
              Mở{" "}
              <a href="https://calendar.google.com/calendar/r/settings" target="_blank" rel="noreferrer" className="inline-flex items-center gap-0.5 text-cyan-300 underline">
                Cài đặt Google Calendar <ExternalLink size={12} aria-hidden />
              </a>{" "}
              trên <b>máy tính</b> (app Google Calendar trên điện thoại không có mục này), đăng nhập Gmail.
            </li>
            <li>Cột bên trái, mục <b>Cài đặt cho lịch của tôi</b>: bấm vào tên lịch cần lấy (thường là tên của <Xh />).</li>
            <li>Kéo xuống gần cuối, mục <b>Tích hợp lịch</b> (Integrate calendar).</li>
            <li>Ở ô <b>Địa chỉ bí mật ở định dạng iCal</b> (Secret address in iCal format): bấm biểu tượng <b>sao chép</b>. Link có dạng <code className="text-xs">https://calendar.google.com/calendar/ical/…/private-…/basic.ics</code>.</li>
            <li>Dán vào ô <b>Link lịch .ics</b> bên dưới rồi bấm <b>Kết nối & đồng bộ</b>.</li>
          </ol>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-xs text-slate-400">
            <li>Không dùng “Địa chỉ công khai” hay link “Nhúng” (embed): hai link đó không có chi tiết cuộc họp nếu lịch không công khai.</li>
            <li>Gmail của trường (Google Workspace) không có ô “Địa chỉ bí mật”: quản trị của trường đã tắt; <Xh /> dùng Gmail cá nhân hoặc nhờ IT bật.</li>
            <li>Link bí mật giống chìa khoá: ai có link đều xem được lịch. Muốn thu hồi: cũng ở chỗ đó bấm <b>Đặt lại</b> (Reset), rồi dán link mới vào app.</li>
            <li>Muốn lấy nhiều lịch Google (lịch cá nhân, lịch lớp…): lặp lại cho từng lịch, tối đa 10 lịch.</li>
          </ul>
        </details>
      )}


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
          <Input value={url} onChange={(e) => setUrl(e.target.value)} placeholder={src === "google" ? "https://calendar.google.com/calendar/ical/…/basic.ics" : "https://outlook.office365.com/owa/calendar/…/calendar.ics"} required inputMode="url" autoComplete="off" />
        </Field>
        <Field label="Màu">
          <Select value={color} onChange={(e) => setColor(e.target.value as CatColor)}>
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

type ExportRow = { token: string; created_at: string; last_fetched_at: string | null };

/** Xuất lịch dạy + công việc ra link .ics để Google Calendar / Lịch iPhone / Outlook đăng ký theo dõi. */
function ExportSection() {
  const [row, setRow] = useState<ExportRow | null | undefined>(undefined);
  const [err, setErr] = useState("");
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const { data, error } = await sb().from("calendar_exports").select("token, created_at, last_fetched_at").maybeSingle();
    if (error) {
      setErr(viError(error));
      setRow(null);
    } else setRow(data as ExportRow | null);
  }, []);
  useEffect(() => {
    Promise.resolve().then(load);
  }, [load]);

  async function enable(again: boolean) {
    if (again && !confirm(`Tạo link mới? Link cũ ngừng hoạt động ngay: các app lịch đang dùng link cũ sẽ không cập nhật nữa, ${xhWord()} cần thêm lại link mới.`)) return;
    setBusy(true);
    setErr("");
    const { error } = await sb().rpc("calendar_export_enable");
    if (error) setErr(viError(error));
    await load();
    setBusy(false);
  }
  async function disable() {
    if (!confirm(`Tắt xuất lịch? Link hiện tại ngừng hoạt động; lịch đã thêm vào Google / iPhone / Outlook sẽ không cập nhật nữa (${xhWord()} xoá lịch đó bên app kia).`)) return;
    setBusy(true);
    const { error } = await sb().rpc("calendar_export_disable");
    if (error) setErr(viError(error));
    await load();
    setBusy(false);
  }

  const url = row && typeof window !== "undefined" ? `${publicOrigin()}/api/calendar/export/${row.token}.ics` : "";
  const links = url ? subscribeLinks(url, "Sổ lớp") : null;
  async function copy() {
    await navigator.clipboard.writeText(url);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <Card dense className="space-y-3 p-5 text-sm">
      <div>
        <h2 className="flex items-center gap-2 font-semibold"><Share2 size={18} className="text-emerald-300" aria-hidden /> Xuất lịch sang app khác</h2>
        <p className="mt-1 text-slate-300">
          Đưa <b>lịch dạy</b>, <b>ngày thi</b>, <b>hạn nộp điểm</b>, <b>hạn nộp bài</b>, <b>Việc của tôi</b>, <b>hạn công việc bộ môn</b> và <b>lịch họp bộ môn</b> sang Google Calendar, Lịch trên iPhone / Mac hoặc Outlook. App kia tự cập nhật (khoảng 1–12 giờ một lần, tuỳ app), có nhắc trước 30 phút với buổi dạy và trước 1 ngày với hạn chót. Widget lịch trên iPhone và lịch trên Mac hiện luôn các mục này.
        </p>
      </div>
      <ErrorText>{err}</ErrorText>
      {row === undefined ? (
        <Spinner />
      ) : !row ? (
        <Button onClick={() => enable(false)} disabled={busy}><Share2 size={15} aria-hidden /> Tạo link lịch của tôi</Button>
      ) : (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <Input readOnly value={url} aria-label="Link lịch .ics" className="min-w-0 flex-1 font-mono text-xs" onFocus={(e) => e.target.select()} />
            <Button variant="secondary" onClick={copy}><Copy size={15} aria-hidden /> {copied ? "Đã copy" : "Copy link"}</Button>
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            <a href={links!.google} target="_blank" rel="noreferrer" className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 hover:bg-white/[0.08]">
              <span><b>Google Calendar</b><br /><span className="text-xs text-slate-400">Mở trên máy tính → bấm “Thêm”</span></span><ExternalLink size={14} aria-hidden />
            </a>
            <a href={links!.webcal} className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 hover:bg-white/[0.08]">
              <span><b>Lịch iPhone / Mac</b><br /><span className="text-xs text-slate-400">Bấm trên iPhone/Mac → “Đăng ký”</span></span><ExternalLink size={14} aria-hidden />
            </a>
            <a href={links!.outlookWork} target="_blank" rel="noreferrer" className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 hover:bg-white/[0.08]">
              <span><b>Outlook (email trường)</b><br /><span className="text-xs text-slate-400">Microsoft 365 → “Nhập”</span></span><ExternalLink size={14} aria-hidden />
            </a>
            <a href={links!.outlookPersonal} target="_blank" rel="noreferrer" className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 hover:bg-white/[0.08]">
              <span><b>Outlook.com cá nhân</b><br /><span className="text-xs text-slate-400">Hotmail / Outlook.com</span></span><ExternalLink size={14} aria-hidden />
            </a>
          </div>
          <details className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
            <summary className="cursor-pointer font-medium text-emerald-200">Thêm bằng tay (nếu nút trên không mở được)</summary>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-slate-300">
              <li><b>Google Calendar</b> (trên máy tính): bên trái, cạnh “Lịch khác” bấm <b>+</b> → <b>Từ URL</b> → dán link → <b>Thêm lịch</b>.</li>
              <li><b>iPhone</b>: Cài đặt → Lịch → Tài khoản → Thêm tài khoản → Khác → <b>Thêm lịch đã đăng ký</b> → dán link.</li>
              <li><b>Mac</b>: app Lịch → Tệp → <b>Đăng ký lịch mới</b> → dán link.</li>
              <li><b>Outlook trên web</b>: Lịch → <b>Thêm lịch</b> → <b>Đăng ký từ web</b> → dán link.</li>
            </ul>
          </details>
          <p className="text-xs text-slate-400">
            {row.last_fetched_at ? `App lịch tải lần gần nhất: ${vnDateTime(row.last_fetched_at)}.` : "Chưa app nào tải link này."} Lịch chỉ đọc (sửa trên app kia không đổi dữ liệu ở đây) và không có tên / MSSV sinh viên.
            Link giống chìa khoá: ai có link đều xem được lịch, đừng gửi lên nhóm chung.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" onClick={() => enable(true)} disabled={busy}><RefreshCw size={15} aria-hidden /> Tạo link mới</Button>
            <Button variant="ghost" onClick={disable} disabled={busy}><Trash2 size={15} aria-hidden /> Tắt xuất lịch</Button>
          </div>
        </div>
      )}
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
        Chuông 🔔 ở góc trên báo khi <Xh /> được giao việc, có bình luận, có lịch họp mới, và nhắc trước 24 giờ: hạn công việc, họp bộ môn, họp Outlook, buổi dạy, hạn nộp bài.
        App <b>không gửi email</b>.
      </p>
      <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
        <p className="font-medium">Thông báo trên thiết bị này</p>
        <p className="mt-1 text-xs text-slate-400">
          Hiện thông báo của máy (góc màn hình) khi có mục mới, miễn là app đang mở (kể cả ở tab nền). Muốn nhận cả khi đã đóng hẳn app: dùng mục bên dưới.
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
      <PushBox />
    </Card>
  );
}

/** Nhắc việc cả khi đã đóng hẳn app (Web Push, 0018): máy chủ kiểm mỗi 10 phút, gửi tới các thiết bị đã bật. */
function PushBox() {
  const [st, setSt] = useState<PushState | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const read = useCallback(() => {
    pushState().then(setSt, () => setSt("unsupported"));
  }, []);
  useEffect(() => {
    Promise.resolve().then(read);
  }, [read]);
  async function run(f: () => Promise<void>) {
    setBusy(true);
    setErr("");
    try {
      await f();
    } catch (e) {
      setErr(viError(e));
    } finally {
      setBusy(false);
      read();
    }
  }
  return (
    <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
      <p className="font-medium">Nhắc cả khi đã tắt app</p>
      <p className="mt-1 text-xs text-slate-400">
        Máy chủ kiểm mỗi 10 phút và gửi thông báo tới thiết bị này: việc mới được giao, lịch họp, nhắc trước 24 giờ (buổi dạy, hạn việc, hạn bài tập) và hạn nộp điểm.
        Bật riêng trên từng thiết bị (điện thoại, máy tính).
      </p>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        {st === null && <span className="text-slate-400">Đang kiểm tra…</span>}
        {st === "on" && (
          <>
            <span className="text-emerald-300">✓ Đang bật trên thiết bị này</span>
            <Button variant="ghost" disabled={busy} onClick={() => run(disablePush)}><BellOff size={15} aria-hidden /> Tắt</Button>
          </>
        )}
        {st === "off" && <Button disabled={busy} onClick={() => run(enablePush)}><Bell size={15} aria-hidden /> {busy ? "Đang bật…" : "Bật nhắc khi đã tắt app"}</Button>}
        {st === "ios-install" && (
          <span className="text-amber-200">
            Trên iPhone / iPad: mở trang này bằng Safari → bấm nút Chia sẻ (ô vuông có mũi tên) → “Thêm vào MH chính”. Sau đó mở Sổ lớp từ biểu tượng trên màn hình chính, vào lại Cài đặt và bấm bật (cần iOS 16.4 trở lên).
          </span>
        )}
        {st === "no-server" && <span className="text-slate-400">Máy chủ chưa bật tính năng này (quản trị app cần thêm khoá VAPID trên Vercel, xem trang Quản trị).</span>}
        {st === "denied" && <span className="text-amber-200">Thiết bị đang chặn thông báo của Sổ lớp. Vào Cài đặt của máy / trình duyệt → Thông báo → cho phép Sổ lớp, rồi tải lại trang.</span>}
        {st === "unsupported" && <span className="text-slate-400">Trình duyệt này chưa hỗ trợ nhắc khi đã tắt app.</span>}
      </div>
      <ErrorText>{err}</ErrorText>
    </div>
  );
}
