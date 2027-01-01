// Sổ lớp · Widget màn hình chính cho app Scriptable (iPhone / iPad, miễn phí trên App Store).
// Hiện: buổi dạy / họp kế tiếp (đếm ngược), lịch hôm nay, việc và hạn chót, thời tiết TP.HCM.
// Cỡ: nhỏ, vừa, lớn, rất lớn (iPad) và màn hình khoá (chữ nhật, tròn, một dòng).
// Dữ liệu chỉ đọc từ Sổ lớp bằng khoá widget riêng (Cài đặt → Widget màn hình chính). Không có tên / MSSV sinh viên.
// Thời tiết: Open-Meteo (miễn phí, không cần khoá).

// ===== Cài đặt =====
const KHOA = "__KHOA_WIDGET__"; // khoá widget 64 ký tự; cũng có thể dán vào ô "Parameter" khi sửa widget
const APP = "https://so-lop-two.vercel.app";
const NOI = { ten: "TP.HCM", lat: 10.78, lon: 106.7 }; // vị trí xem thời tiết
const TZ = "Asia/Ho_Chi_Minh";

// ===== Màu (nền trắng, chữ đậm; giữ nguyên cả khi máy để chế độ tối) =====
const C = {
  bg: new Color("#FFFFFF"),
  card: new Color("#F2F5F7"),
  ink: new Color("#111418"),
  sub: new Color("#4B525C"),
  faint: new Color("#6F7680"),
  line: new Color("#E3E6EA"),
  teal: new Color("#0F766E"),
  violet: new Color("#6D28D9"),
  blue: new Color("#1D4ED8"),
  rose: new Color("#BE123C"),
  amber: new Color("#B45309"),
  sun: new Color("#D97706"),
  tealSoft: new Color("#0F766E", 0.1),
  amberSoft: new Color("#B45309", 0.12),
};
const KIND = {
  teach: { color: C.teal, icon: "graduationcap.fill", label: "Dạy" },
  meet: { color: C.violet, icon: "person.3.fill", label: "Họp" },
  event: { color: C.blue, icon: "calendar", label: "Lịch" },
  cal: { color: C.blue, icon: "calendar", label: "Lịch" },
  exam: { color: C.rose, icon: "pencil.and.list.clipboard", label: "Thi" },
};
const TASK = {
  item: { icon: "circle", color: C.sub },
  dept: { icon: "person.2", color: C.violet },
  assign: { icon: "tray.and.arrow.down", color: C.blue },
  grade: { icon: "doc.text", color: C.amber },
};

// ===== Ngày giờ theo giờ Việt Nam =====
const fmt = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23", weekday: "short" });
function vn(d) {
  const p = {};
  for (const x of fmt.formatToParts(d)) p[x.type] = x.value;
  return { ymd: `${p.year}-${p.month}-${p.day}`, d: p.day, m: p.month, hm: `${p.hour}:${p.minute}`, wd: p.weekday };
}
const WD = { Sun: "CN", Mon: "T2", Tue: "T3", Wed: "T4", Thu: "T5", Fri: "T6", Sat: "T7" };
const WD_FULL = { Sun: "Chủ nhật", Mon: "Thứ Hai", Tue: "Thứ Ba", Wed: "Thứ Tư", Thu: "Thứ Năm", Fri: "Thứ Sáu", Sat: "Thứ Bảy" };
function dayDiff(ymdA, ymdB) {
  return Math.round((Date.parse(ymdA + "T00:00:00Z") - Date.parse(ymdB + "T00:00:00Z")) / 86400000);
}
function ymdLabel(ymd, today, lower) {
  const n = dayDiff(ymd, today);
  if (n === 0) return lower ? "hôm nay" : "Hôm nay";
  if (n === 1) return lower ? "ngày mai" : "Ngày mai";
  const v = vn(new Date(ymd + "T05:00:00Z"));
  return `${WD[v.wd]} ${v.d}/${v.m}`;
}
// Nhãn ngắn cho cột giờ: "Nay", "Mai", "T3 22/12".
function dayShort(ymd, today) {
  const n = dayDiff(ymd, today);
  if (n === 0) return "Hôm nay";
  if (n === 1) return "Mai";
  const v = vn(new Date(ymd + "T05:00:00Z"));
  return `${WD[v.wd]} ${v.d}/${v.m}`;
}
function dueLabel(t, today) {
  if (!t.date) return null;
  const n = dayDiff(t.date, today);
  if (t.overdue) return { text: n === 0 ? "Quá giờ" : `Trễ ${-n} ngày`, color: C.rose };
  const time = t.due && !t.allDay ? " " + vn(new Date(t.due)).hm : "";
  if (n === 0) return { text: "Hôm nay" + time, color: C.amber };
  if (n === 1) return { text: "Mai" + time, color: C.ink };
  return { text: ymdLabel(t.date, today), color: n <= 3 ? C.ink : C.sub };
}
// Đếm ngược bằng tiếng Việt: "còn 1 ngày 6 giờ", "còn 2 giờ 15 phút", "còn 40 phút".
function countdown(target) {
  const m = Math.max(0, Math.round((target - Date.now()) / 60000));
  const d = Math.floor(m / 1440), h = Math.floor((m % 1440) / 60), mm = m % 60;
  if (d > 0) return `còn ${d} ngày${h ? ` ${h} giờ` : ""}`;
  if (h > 0) return `còn ${h} giờ${mm ? ` ${mm} phút` : ""}`;
  return `còn ${mm} phút`;
}
function schoolShort(s) {
  if (!s) return "";
  if (/văn hiến/i.test(s)) return "VHU";
  if (/hùng vương/i.test(s)) return "DHV";
  return s.length > 10 ? s.slice(0, 10) : s;
}
function placeShort(p) {
  if (!p) return "";
  return p.replace(/^phòng\s+/i, "").replace(/cơ sở\s*/i, "CS ").replace(/\s*-\s*phòng\s*/i, " · P.").replace(/phòng\s+(\d)/i, "P.$1").trim();
}
// Tên môn trước, mã lớp để ở dòng phụ.
function itemTitle(a) {
  if (a.kind === "exam") return `Thi · ${a.title}`;
  return a.title;
}
function itemMeta(a, opt = {}) {
  const parts = [opt.noCode ? "" : a.code, placeShort(a.place), opt.noDetail ? "" : a.detail, schoolShort(a.school)];
  return parts.filter(Boolean).join(" · ");
}

// ===== Thời tiết (WMO) =====
function wx(code, day) {
  if (code === 0) return { icon: day ? "sun.max.fill" : "moon.stars.fill", text: "Trời quang" };
  if (code <= 2) return { icon: day ? "cloud.sun.fill" : "cloud.moon.fill", text: "Ít mây" };
  if (code === 3) return { icon: "cloud.fill", text: "Nhiều mây" };
  if (code === 45 || code === 48) return { icon: "cloud.fog.fill", text: "Sương mù" };
  if (code >= 51 && code <= 57) return { icon: "cloud.drizzle.fill", text: "Mưa phùn" };
  if ((code >= 61 && code <= 65) || (code >= 80 && code <= 81)) return { icon: "cloud.rain.fill", text: "Có mưa" };
  if (code === 66 || code === 67 || code === 82) return { icon: "cloud.heavyrain.fill", text: "Mưa to" };
  if (code >= 95) return { icon: "cloud.bolt.rain.fill", text: "Dông" };
  return { icon: "cloud.fill", text: "Nhiều mây" };
}

// ===== Tải dữ liệu (có bộ nhớ đệm khi mất mạng) =====
const fm = FileManager.local();
const cacheDir = fm.joinPath(fm.documentsDirectory(), "so-lop-widget");
if (!fm.fileExists(cacheDir)) fm.createDirectory(cacheDir, true);
function readCache(name) {
  const p = fm.joinPath(cacheDir, name);
  if (!fm.fileExists(p)) return null;
  try { return JSON.parse(fm.readString(p)); } catch { return null; }
}
function writeCache(name, data) {
  fm.writeString(fm.joinPath(cacheDir, name), JSON.stringify({ at: Date.now(), data }));
}
async function getJson(url, cacheName, opt = {}) {
  let status = 0;
  // Thời tiết đổi chậm: còn bản lưu dưới 30 phút thì dùng lại, đỡ một lần gọi mạng và widget hiện nhanh hơn.
  if (opt.fresh) {
    const c = readCache(cacheName);
    if (c && Date.now() - c.at < opt.fresh) return { data: c.data, at: c.at, stale: false };
  }
  try {
    const r = new Request(url);
    r.timeoutInterval = opt.timeout || 10;
    const data = await r.loadJSON();
    status = r.response ? r.response.statusCode : 200;
    if (status >= 400) {
      const err = new Error((data && data.error) || "Sổ lớp đang bận (lỗi " + status + ")");
      err.fromServer = true;
      throw err;
    }
    writeCache(cacheName, data);
    return { data, at: Date.now(), stale: false };
  } catch (e) {
    const msg = e.fromServer ? String(e.message) : "Chưa có mạng, widget sẽ tự thử lại.";
    // Khoá đã tắt hoặc đã đổi: bỏ dữ liệu cũ để không hiện lịch lỗi thời.
    if (status === 404) return { data: null, at: 0, stale: true, error: msg };
    const c = readCache(cacheName);
    if (c) return { data: c.data, at: c.at, stale: true, error: msg };
    return { data: null, at: 0, stale: true, error: msg };
  }
}

// Ô "Parameter" của widget có thể chứa khoá và/hoặc chữ "cao" (ép kiểu khung đứng cao nếu máy báo sai cỡ).
const params = (args.widgetParameter || "").trim().toLowerCase().split(/\s+/).filter(Boolean);
const key = params.find((x) => /^[0-9a-f]{64}$/.test(x)) || KHOA.toLowerCase();
const forceTall = params.includes("cao");
const hasKey = /^[0-9a-f]{64}$/.test(key);
const wxUrl = `https://api.open-meteo.com/v1/forecast?latitude=${NOI.lat}&longitude=${NOI.lon}&current=temperature_2m,weather_code,is_day&hourly=temperature_2m,weather_code,precipitation_probability,is_day&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=Asia%2FHo_Chi_Minh&forecast_days=2`;
const [feedRes, wxRes] = await Promise.all([
  hasKey ? getJson(`${APP}/api/widget/${key}`, "feed.json") : Promise.resolve({ data: null, stale: true, error: "Chưa có khoá widget" }),
  getJson(wxUrl, "weather.json", { fresh: 30 * 60000, timeout: 6 }),
]);

const now = new Date();
const today = vn(now).ymd;
const feed = feedRes.data;
const agenda = feed ? feed.agenda || [] : [];
const tasks = feed ? feed.tasks || [] : [];
const counts = feed ? feed.counts || {} : {};
const appUrl = (feed && feed.app) || APP;

let weather = null;
if (wxRes.data && wxRes.data.current) {
  const w = wxRes.data;
  const day = w.current.is_day === 1;
  weather = {
    temp: Math.round(w.current.temperature_2m),
    ...wx(w.current.weather_code, day),
    hi: w.daily ? Math.round(w.daily.temperature_2m_max[0]) : null,
    lo: w.daily ? Math.round(w.daily.temperature_2m_min[0]) : null,
    rain: w.daily ? w.daily.precipitation_probability_max[0] : null,
    hours: [],
  };
  // Dự báo theo giờ cho khung cao: 5 mốc, cách nhau 3 giờ, từ giờ tới.
  const h = w.hourly;
  if (h && h.time) {
    const nowKey = `${today}T${vn(now).hm.slice(0, 2)}:00`;
    const start = h.time.findIndex((t) => t > nowKey);
    for (let i = start; start >= 0 && i < h.time.length && weather.hours.length < 5; i += 3) {
      weather.hours.push({
        hm: h.time[i].slice(11, 13) + "h",
        temp: Math.round(h.temperature_2m[i]),
        rain: h.precipitation_probability ? h.precipitation_probability[i] : null,
        ...wx(h.weather_code[i], h.is_day ? h.is_day[i] === 1 : true),
      });
    }
  }
}


// Buổi dạy / họp kế tiếp (có giờ, chưa kết thúc); nếu đang diễn ra thì hiện giờ kết thúc.
const timed = agenda.filter((a) => !a.allDay && a.start && a.end && new Date(a.end) > now)
  .sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
const nextItem = timed[0] || null;
const nextNow = !!nextItem && new Date(nextItem.start) <= now;
// Các mục sau buổi kế tiếp (cả mục cả ngày từ hôm nay).
const later = agenda.filter((a) => a !== nextItem && (a.allDay || !a.end || new Date(a.end) > now));

// ===== Vẽ =====
const fam = forceTall && config.widgetFamily !== "small" && config.widgetFamily !== "medium" && !String(config.widgetFamily || "").startsWith("accessory") ? "extraLarge" : config.widgetFamily || "large";
const w = new ListWidget();
w.backgroundColor = C.bg;
w.url = appUrl;

// Hệ số cỡ chữ: cỡ lớn dùng chữ to hơn để đọc nhanh trên màn hình chính.
let FS = 1;
// Bề rộng ô ngày trong dải 7 ngày.
const cellW = typeof Device !== "undefined" && Device.screenSize().width >= 428 ? 40 : 36;
function txt(stack, s, size, opt = {}) {
  size = Math.round(size * FS * 2) / 2;
  const t = stack.addText(String(s));
  t.font = opt.mono ? Font.semiboldMonospacedSystemFont(size)
    : opt.weight === "bold" ? Font.boldRoundedSystemFont(size)
    : opt.weight === "semibold" ? Font.semiboldRoundedSystemFont(size)
    : opt.weight === "medium" ? Font.mediumRoundedSystemFont(size)
    : Font.regularRoundedSystemFont(size);
  t.textColor = opt.color || C.ink;
  t.lineLimit = opt.lines || 1;
  if (opt.scale) t.minimumScaleFactor = opt.scale;
  return t;
}
function icon(stack, name, size, color) {
  size = Math.round(size * FS);
  const sym = SFSymbol.named(name) || SFSymbol.named("circle");
  sym.applyFont(Font.semiboldSystemFont(size));
  const img = stack.addImage(sym.image);
  img.imageSize = new Size(size + 2, size + 2);
  img.tintColor = color;
  img.resizable = true;
  return img;
}
function row(stack, spacing = 4) {
  const s = stack.addStack();
  s.layoutHorizontally();
  s.centerAlignContent();
  s.spacing = spacing;
  return s;
}
function col(stack, spacing = 2) {
  const s = stack.addStack();
  s.layoutVertically();
  s.spacing = spacing;
  return s;
}
function centered(stack, fn) {
  const r = row(stack, 0);
  r.addSpacer();
  fn(r);
  r.addSpacer();
  return r;
}
function hm(d) {
  return vn(new Date(d)).hm;
}

// Dòng đầu: thứ, ngày bên trái; thời tiết bên phải.
function header(stack, size, tall) {
  const v = vn(now);
  const h = row(stack, 6);
  if (size === "large") {
    txt(h, `${WD_FULL[v.wd]} ${v.d}/${v.m}`, 17, { weight: "bold", scale: 0.8 });
  } else {
    txt(h, `${WD[v.wd]} ${v.d}/${v.m}`, 14, { weight: "bold" });
  }
  h.addSpacer();
  if (!weather) return h;
  icon(h, weather.icon, size === "large" ? 14 : 12, C.sun);
  txt(h, `${weather.temp}°`, size === "large" ? 17 : 14, { weight: "bold" });
  if (size === "large") {
    // Cỡ lớn trên iPhone chỉ giữ % mưa để dòng đầu không tràn ngang (tràn làm cả widget lệch trái).
    const sub = [weather.hi != null && (tall || FS === 1) ? `${weather.lo}–${weather.hi}°` : "", weather.rain != null ? `mưa ${weather.rain}%` : ""].filter(Boolean).join(" · ");
    if (sub) txt(h, sub, 11, { color: weather.rain >= 50 ? C.blue : C.sub, scale: 0.7 });
  }
  return h;
}

// Dòng "Dạy · ngày mai lúc 18:00".
function whenText(a) {
  const k = KIND[a.kind] || KIND.event;
  if (a === nextItem && nextNow) return `${k.label} · đang diễn ra`;
  const at = FS > 1 ? " " : " lúc ";
  if (a.date === today) return `${k.label} · hôm nay${at}${hm(a.start)}`;
  return `${k.label} · ${ymdLabel(a.date, today, true)}${at}${hm(a.start)}`;
}
// Ô đếm ngược: "còn 1 ngày 6 giờ" / "đến 20:30".
function countdownPill(stack, size) {
  const pill = row(stack, 3);
  pill.setPadding(2, 7, 2, 7);
  pill.cornerRadius = 8;
  if (nextNow) {
    pill.backgroundColor = C.amberSoft;
    txt(pill, `đến ${hm(nextItem.end)}`, size, { color: C.amber, weight: "semibold", scale: 0.75 });
  } else if (Date.parse(nextItem.start) - Date.now() < 3600000) {
    pill.backgroundColor = C.tealSoft;
    txt(pill, "còn", size, { color: C.teal, weight: "semibold" });
    const d = pill.addDate(new Date(nextItem.start));
    d.applyTimerStyle();
    d.font = Font.semiboldMonospacedSystemFont(Math.round(size * FS));
    d.textColor = C.teal;
    d.lineLimit = 1;
  } else {
    pill.backgroundColor = C.tealSoft;
    txt(pill, countdown(Date.parse(nextItem.start)), size, { color: C.teal, weight: "semibold", scale: 0.75 });
  }
  return pill;
}

// Thẻ buổi kế tiếp: tên môn lớn, mã lớp + phòng + tiết ở dòng dưới, đếm ngược.
function nextCard(stack, size) {
  const big = size === "large" || size === "tall";
  const card = col(stack, big ? 3 : 2);
  if (big) {
    card.backgroundColor = C.card;
    card.cornerRadius = 16;
    card.setPadding(8, 12, 8, 12);
    card.borderColor = C.line;
    card.borderWidth = 1;
  }
  if (!nextItem) {
    const r = row(card, 6);
    icon(r, "checkmark.circle", 13, C.teal);
    txt(r, "Không còn lịch trong 7 ngày tới", 13, { color: C.sub, lines: 2 });
    if (big) r.addSpacer();
    return card;
  }
  const k = KIND[nextItem.kind] || KIND.event;
  card.url = nextItem.kind === "teach" ? `${appUrl}/len-lop` : `${appUrl}/lich`;
  const top = row(card, 5);
  icon(top, k.icon, 11, nextNow ? C.amber : k.color);
  txt(top, whenText(nextItem), 12, { color: nextNow ? C.amber : k.color, weight: "semibold", scale: 0.85 });
  if (big) {
    top.addSpacer();
    countdownPill(top, 11);
  }
  txt(card, itemTitle(nextItem), size === "tall" ? 20 : big ? 17 : 15, { weight: "bold", lines: size === "large" ? 1 : 2, scale: 0.75 });
  const meta = itemMeta(nextItem, { noCode: size === "small" || FS > 1 });
  if (meta) txt(card, meta, 11, { color: C.sub, lines: 1, scale: 0.8 });
  if (!big) {
    card.addSpacer(2);
    const r = row(card, 0);
    countdownPill(r, 11);
    r.addSpacer();
  }
  return card;
}

// Dải 7 ngày: mỗi ngày một chấm cho mỗi buổi dạy / họp / thi.
// Một dòng trong ô cố định cellW, căn giữa bằng lề trái (est = bề rộng ước lượng của nội dung).
function midRow(cell, est, fn) {
  const r = row(cell, 0);
  r.setPadding(0, Math.max(0, Math.round((cellW - est) / 2)), 0, 0);
  fn(r);
  return r;
}
function weekStrip(stack) {
  const strip = row(stack, 0);
  strip.url = `${appUrl}/lich`;
  for (let i = 0; i < 7; i++) {
    const ymd = vn(new Date(Date.parse(today + "T05:00:00Z") + i * 86400000)).ymd;
    const v = vn(new Date(ymd + "T05:00:00Z"));
    const items = agenda.filter((a) => a.date === ymd && !(a.kind === "cal" && a.allDay));
    if (i) strip.addSpacer();
    const cell = col(strip, 1);
    // Ô rộng 40 trên máy lớn (Pro Max/Plus), 36 trên máy nhỏ: 7 ô + 6 khoảng trống (mỗi khoảng
    // tối thiểu ~8) vẫn lọt khung, nếu không cả widget bị đẩy lệch sang trái.
    cell.size = new Size(cellW, Math.round(39 * FS));
    cell.setPadding(4, 0, 4, 0);
    cell.cornerRadius = 10;
    if (i === 0) cell.backgroundColor = C.tealSoft;
    // Scriptable không căn giữa ngang trong khung dọc, còn khoảng trống co giãn thì quá rộng cho ô nhỏ,
    // nên mỗi dòng được đẩy vào giữa bằng lề trái tính theo bề rộng ước lượng của chữ.
    const label = i === 0 ? "Nay" : WD[v.wd];
    const num = v.d.replace(/^0/, "");
    midRow(cell, label.length * 10 * FS * 0.62, (r) => txt(r, label, 10, { color: i === 0 ? C.teal : C.faint, weight: "semibold" }));
    midRow(cell, num.length * 15 * FS * 0.64, (r) => txt(r, num, 15, { weight: "bold", color: i === 0 ? C.teal : C.ink }));
    const dots = Math.max(1, Math.min(items.length, 3));
    midRow(cell, dots * 6 * FS * 0.8 + (dots - 1) * 2, (r) => {
      r.spacing = 2;
      // Ngày trống vẫn có một chấm trong suốt để số ngày thẳng hàng với các ngày có lịch.
      if (!items.length) txt(r, "●", 6, { color: new Color("#FFFFFF", 0) });
      else for (const a of items.slice(0, 3)) txt(r, "●", 6, { color: (KIND[a.kind] || KIND.event).color });
    });
  }
  return strip;
}

// Dải thời tiết theo giờ (chỉ khung cao).
function hourStrip(stack) {
  const r = row(stack, 0);
  weather.hours.forEach((x, i) => {
    if (i) r.addSpacer();
    const c = col(r, 2);
    c.size = new Size(52, 0);
    c.centerAlignContent();
    txt(c, x.hm, 10, { color: C.faint, weight: "semibold" });
    {
      const q = row(c, 3);
      icon(q, x.icon, 11, x.rain >= 50 ? C.blue : C.sun);
      txt(q, `${x.temp}°`, 13, { weight: "semibold" });
    }
    txt(c, x.rain != null ? `mưa ${x.rain}%` : " ", 9, { color: x.rain >= 50 ? C.blue : C.faint });
  });
  return r;
}

// Một dòng lịch: vạch màu, cột ngày-giờ, tên môn và phòng.
function agendaRow(stack, a, opt = {}) {
  const r = row(stack, 7);
  r.url = a.kind === "teach" && a.date === today ? `${appUrl}/len-lop` : `${appUrl}/lich`;
  const k = KIND[a.kind] || KIND.event;
  const bar = r.addStack();
  bar.size = new Size(3, Math.round((opt.compact ? 28 : 30) * FS));
  bar.backgroundColor = k.color;
  bar.cornerRadius = 1.5;
  const when = a.allDay || !a.start ? "Cả ngày" : hm(a.start);
  if (opt.compact) {
    // Cỡ vừa: ngày giờ ở dòng nhỏ phía trên để tên môn có đủ chỗ.
    const body = col(r, 0);
    txt(body, `${dayShort(a.date, today)} · ${when}`, 10, { color: a.date === today ? C.teal : C.faint, weight: "semibold" });
    txt(body, itemTitle(a), 12, { weight: "semibold", lines: 1, scale: 0.85 });
    r.addSpacer();
    return r;
  }
  const time = col(r, 0);
  time.size = new Size(Math.round(50 * FS), 0);
  // Cùng ngày với dòng trên thì ẩn nhãn ngày (giữ chỗ để các dòng cao bằng nhau).
  if (!a.sameDay) txt(time, dayShort(a.date, today), 10, { color: a.date === today ? C.teal : C.faint, weight: "semibold", scale: 0.8 });
  txt(time, when, 13, { mono: !a.allDay && !!a.start, color: C.ink, scale: 0.8 });
  const body = col(r, 0);
  txt(body, itemTitle(a), 13, { weight: "semibold", lines: 1, scale: 0.85 });
  const meta = itemMeta(a, { noCode: FS > 1 });
  if (meta) txt(body, meta, 11, { color: C.sub, lines: 1, scale: 0.85 });
  r.addSpacer();
  return r;
}

function taskRow(stack, t, size, lines) {
  const r = row(stack, 6);
  r.url = t.kind === "assign" || t.kind === "grade" ? `${appUrl}/lich` : t.kind === "dept" ? `${appUrl}/bo-mon` : `${appUrl}/viec`;
  if (lines > 1) r.topAlignContent();
  const m = TASK[t.kind] || TASK.item;
  icon(r, t.overdue ? "exclamationmark.circle.fill" : m.icon, size, t.overdue ? C.rose : m.color);
  // Bài tập của sinh viên: bỏ mã lớp ở cuối tên (đã có ở trang lịch) để tên bài không bị cắt.
  const title = t.kind === "assign" ? "Nộp bài: " + String(t.title).replace(/\s·\s[\w.-]+$/, "") : t.title;
  txt(r, title, size + 1, { lines, scale: 0.9, weight: t.priority === "urgent" || t.overdue ? "semibold" : "regular" });
  // Khoảng trống co giãn để nhãn hạn luôn nằm sát phải, thẳng hàng giữa các dòng.
  r.addSpacer();
  const due = dueLabel(t, today);
  if (due) {
    // Ô hạn có bề rộng cố định để tên việc dài không đè mất hạn.
    const box = r.addStack();
    box.size = new Size(Math.ceil(due.text.length * size * FS * 0.62) + 4, 0);
    box.addSpacer();
    txt(box, due.text, size, { color: due.color, weight: "semibold" });
  }
  return r;
}
function sectionTitle(stack, s, extra) {
  const r = row(stack, 4);
  txt(r, s.toUpperCase(), 10, { color: C.faint, weight: "semibold" });
  r.addSpacer();
  if (extra) txt(r, extra.text, 10, { color: extra.color || C.faint, weight: "semibold" });
  return r;
}
function taskSummary() {
  if (!feed) return null;
  const n = counts.open || 0;
  const o = counts.overdue || 0;
  if (!n && !tasks.length) return { text: "Không còn việc", color: C.faint };
  return { text: o ? `${n} việc · ${o} trễ hạn` : `${n} việc đang mở`, color: o ? C.rose : C.faint };
}
function tasksSorted() {
  // Trễ hạn trước, rồi theo ngày; việc chưa có hạn để cuối.
  return tasks.slice().sort((a, b) => (b.overdue === true) - (a.overdue === true) || (a.date || "9999").localeCompare(b.date || "9999"));
}
// Dòng cuối: giờ cập nhật (hoặc báo mất mạng) và đường vào Sổ lớp.
function footer(stack) {
  const r = row(stack, 4);
  if (!feed) {
    // Lý do đã hiện ở thân widget (noKeyBody), dòng cuối chỉ còn đường vào Sổ lớp.
    r.addSpacer();
    txt(r, "Mở Sổ lớp ›", 10, { color: C.faint, weight: "semibold" });
    return r;
  }
  icon(r, feedRes.stale ? "wifi.slash" : "arrow.clockwise", 8, feedRes.stale ? C.amber : C.faint);
  txt(r, feedRes.stale ? `Chưa có mạng · dữ liệu lúc ${hm(feedRes.at)}` : `Cập nhật ${hm(feedRes.at)}`, 10, { color: feedRes.stale ? C.amber : C.faint });
  r.addSpacer();
  txt(r, "Mở Sổ lớp ›", 10, { color: C.faint, weight: "semibold" });
  return r;
}
function noKeyBody(stack, big) {
  const c = col(stack, 4);
  txt(c, "Sổ lớp", big ? 17 : 15, { weight: "bold" });
  txt(c, hasKey ? (feedRes.error || "Không tải được dữ liệu") : "Mở Sổ lớp → Cài đặt → Widget màn hình chính, chép mã rồi dán vào Scriptable.", 12, { color: C.sub, lines: 4 });
}

if (fam === "accessoryInline") {
  const t = nextItem ? `${nextNow ? "Đến " + hm(nextItem.end) : (nextItem.date === today ? "" : dayShort(nextItem.date, today) + " ") + hm(nextItem.start)} ${nextItem.title}` : `${counts.open || 0} việc`;
  txt(w, (weather ? `${weather.temp}° · ` : "") + t, 12);
} else if (fam === "accessoryCircular") {
  w.addAccessoryWidgetBackground = true;
  const c = col(w, 0);
  centered(c, (r) => txt(r, String(counts.open || 0), 20, { weight: "bold" }));
  centered(c, (r) => txt(r, counts.overdue ? `${counts.overdue} trễ` : "việc", 10));
  w.url = `${appUrl}/viec`;
} else if (fam === "accessoryRectangular") {
  const c = col(w, 1);
  if (nextItem) {
    const k = KIND[nextItem.kind] || KIND.event;
    const r = row(c, 4);
    icon(r, k.icon, 11, Color.white());
    txt(r, nextNow ? `Đến ${hm(nextItem.end)}` : `${nextItem.date === today ? "" : dayShort(nextItem.date, today) + " "}${hm(nextItem.start)} · ${countdown(Date.parse(nextItem.start))}`, 12, { weight: "semibold", scale: 0.8 });
    txt(c, itemTitle(nextItem), 13, { weight: "bold", lines: 1, scale: 0.8 });
    txt(c, [placeShort(nextItem.place), `${counts.open || 0} việc`].filter(Boolean).join(" · "), 11, { lines: 1 });
  } else {
    txt(c, "Sổ lớp", 13, { weight: "bold" });
    txt(c, `${counts.open || 0} việc đang mở${counts.overdue ? `, ${counts.overdue} trễ` : ""}`, 12, { lines: 2 });
  }
} else if (fam === "small") {
  w.setPadding(14, 14, 12, 14);
  header(w, "small");
  w.addSpacer();
  if (!feed) noKeyBody(w, false);
  else nextCard(w, "small");
  w.addSpacer();
  const s = taskSummary();
  if (s) {
    const r = row(w, 4);
    r.url = `${appUrl}/viec`;
    icon(r, counts.overdue ? "exclamationmark.circle.fill" : "checklist", 10, s.color);
    txt(r, s.text, 11, { color: s.color, weight: "semibold" });
  }
  if (nextItem && nextItem.kind === "teach" && nextItem.date === today) w.url = `${appUrl}/len-lop`;
} else if (fam === "medium") {
  w.setPadding(14, 16, 12, 16);
  const main = row(w, 12);
  main.topAlignContent();
  const left = col(main, 0);
  left.size = new Size(150, 0);
  header(left, "medium");
  left.addSpacer();
  if (!feed) noKeyBody(left, false);
  else nextCard(left, "medium");
  const sep = main.addStack();
  sep.size = new Size(1, 120);
  sep.backgroundColor = C.line;
  const right = col(main, 4);
  if (!feed) { right.addSpacer(); }
  else {
    sectionTitle(right, "Sắp tới");
    const show = later.slice(0, 2);
    if (!show.length) txt(right, "Không còn lịch trong tuần.", 12, { color: C.sub });
    for (const a of show) agendaRow(right, a, { compact: true });
    right.addSpacer();
    sectionTitle(right, "Việc", taskSummary());
    // Hai việc gần nhất (một dòng mỗi việc) cho kín cột phải.
    tasksSorted().slice(0, 2).forEach((t) => taskRow(right, t, 10, 1));
  }
} else {
  // large / extraLarge.
  // extraLarge trên iPhone (iOS 27) là khung đứng cao gần gấp rưỡi cỡ lớn; trên iPad là khung ngang.
  const isPad = typeof Device !== "undefined" && typeof Device.isPad === "function" && Device.isPad();
  const wide = fam === "extraLarge" && isPad && !forceTall;
  const tall = fam === "extraLarge" && (!isPad || forceTall);
  const shortScreen = typeof Device !== "undefined" && Device.screenSize().height < 900;
  FS = wide ? 1.1 : 1.2;
  // Dòng "Cập nhật" chỉ hiện khi mất mạng (cả widget đã bấm được để mở Sổ lớp), nhường chỗ cho chữ to.
  const showFooter = wide || !feed || (feedRes && feedRes.stale);
  w.setPadding(14, 16, 12, 16);
  header(w, "large", tall);
  w.addSpacer(8);
  if (!feed) { noKeyBody(w, true); w.addSpacer(); footer(w); }
  else {
    nextCard(w, tall ? "tall" : "large");
    w.addSpacer();
    weekStrip(w);
    w.addSpacer();
    if (tall && weather && weather.hours.length >= 3) {
      hourStrip(w);
      w.addSpacer();
    }
    const list = tasksSorted();
    // Số dòng vừa khung (đã thử với khung Pro Max và khung máy 6,1 inch).
    let nTask, taskLines, nAgenda;
    if (wide) {
      nTask = Math.min(list.length, 8); taskLines = 1; nAgenda = 8;
    } else if (tall) {
      nTask = Math.min(list.length, 3);
      taskLines = nTask <= 1 ? 2 : 1;
      nAgenda = (nTask === 0 ? 6 : nTask <= 2 ? 5 : 4) - (shortScreen ? 1 : 0);
    } else {
      nTask = Math.min(list.length, 2);
      taskLines = shortScreen || showFooter || nTask === 1 ? 1 : 2;
      nAgenda = (nTask <= 1 ? 3 : 2) - (shortScreen ? 1 : 0);
    }
    const body = wide ? row(w, 16) : w;
    if (wide) body.topAlignContent();
    const first = wide ? col(body, 5) : body;
    sectionTitle(first, "Sắp tới", counts.teachToday ? { text: `${counts.teachToday} buổi dạy hôm nay`, color: C.teal } : null);
    first.addSpacer(5);
    const show = later.slice(0, nAgenda);
    if (!show.length) txt(first, "Không còn lịch trong 7 ngày tới.", 12, { color: C.sub });
    show.forEach((a, i) => {
      a.sameDay = i > 0 && show[i - 1].date === a.date;
      if (i && !wide) first.addSpacer(tall ? 7 : 5);
      agendaRow(first, a);
    });
    if (!wide) w.addSpacer();
    const second = wide ? col(body, 5) : w;
    sectionTitle(second, "Việc & hạn", taskSummary());
    second.addSpacer(4);
    if (!nTask && FS === 1) txt(second, "Không còn việc mở.", 12, { color: C.sub });
    list.slice(0, nTask).forEach((t, i) => {
      if (i && !wide) second.addSpacer(tall ? 6 : 3);
      taskRow(second, t, tall ? 12 : 11, taskLines);
    });
    w.addSpacer();
    if (showFooter) footer(w);
  }
}

// Làm mới: ngay khi buổi kế tiếp bắt đầu / kết thúc; 15 phút một lần khi sắp tới giờ, còn lại 30 phút.
let refresh = Date.now() + 30 * 60000;
if (nextItem) {
  const edge = Date.parse(nextNow ? nextItem.end : nextItem.start) + 60000;
  if (edge - Date.now() < 6 * 3600000) refresh = Date.now() + 15 * 60000;
  if (edge > Date.now() && edge < refresh) refresh = edge;
}
w.refreshAfterDate = new Date(refresh);

if (config.runsInWidget || config.runsInAccessoryWidget) Script.setWidget(w);
else await w.presentLarge();
Script.complete();
