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

// ===== Màu (sáng / tối) =====
const C = {
  bg: Color.dynamic(new Color("#F7F7F5"), new Color("#101317")),
  card: Color.dynamic(new Color("#FFFFFF"), new Color("#1A1E24")),
  ink: Color.dynamic(new Color("#16181D"), new Color("#F2F3F5")),
  sub: Color.dynamic(new Color("#5B616B"), new Color("#A3A9B3")),
  faint: Color.dynamic(new Color("#8A9099"), new Color("#7C838E")),
  line: Color.dynamic(new Color("#E4E4E0"), new Color("#2A2F37")),
  teal: Color.dynamic(new Color("#0F766E"), new Color("#2DD4BF")),
  violet: Color.dynamic(new Color("#6D28D9"), new Color("#C4B5FD")),
  blue: Color.dynamic(new Color("#1D4ED8"), new Color("#93C5FD")),
  rose: Color.dynamic(new Color("#BE123C"), new Color("#FDA4AF")),
  amber: Color.dynamic(new Color("#B45309"), new Color("#FCD34D")),
  sun: Color.dynamic(new Color("#D97706"), new Color("#FBBF24")),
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
function ymdLabel(ymd, today) {
  const n = dayDiff(ymd, today);
  if (n === 0) return "Hôm nay";
  if (n === 1) return "Ngày mai";
  const d = new Date(ymd + "T05:00:00Z");
  const v = vn(d);
  return `${WD[v.wd]} ${v.d}/${v.m}`;
}
function dueLabel(t, today) {
  if (!t.date) return { text: "Chưa có hạn", color: C.faint };
  const n = dayDiff(t.date, today);
  if (t.overdue) return { text: n === 0 ? "Quá giờ" : `Trễ ${-n} ngày`, color: C.rose };
  const time = t.due && !t.allDay ? " " + vn(new Date(t.due)).hm : "";
  if (n === 0) return { text: "Hôm nay" + time, color: C.amber };
  if (n === 1) return { text: "Mai" + time, color: C.ink };
  return { text: ymdLabel(t.date, today), color: n <= 3 ? C.ink : C.sub };
}
function schoolShort(s) {
  if (!s) return "";
  if (/văn hiến/i.test(s)) return "VHU";
  if (/hùng vương/i.test(s)) return "DHV";
  return s.length > 10 ? s.slice(0, 10) : s;
}
function itemTitle(a) {
  if (a.kind === "teach") return a.code ? `${a.code} · ${a.title}` : a.title;
  if (a.kind === "exam") return `Thi ${a.code || ""} · ${a.title}`;
  return a.title;
}
function itemMeta(a) {
  return [a.place ? "Phòng " + a.place.replace(/^phòng\s*/i, "") : "", a.detail, schoolShort(a.school)].filter(Boolean).join(" · ");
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
async function getJson(url, cacheName) {
  let status = 0;
  try {
    const r = new Request(url);
    r.timeoutInterval = 12;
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

const key = ((args.widgetParameter || "").trim() || KHOA).toLowerCase();
const hasKey = /^[0-9a-f]{64}$/.test(key);
const wxUrl = `https://api.open-meteo.com/v1/forecast?latitude=${NOI.lat}&longitude=${NOI.lon}&current=temperature_2m,weather_code,is_day&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=Asia%2FHo_Chi_Minh&forecast_days=2`;
const [feedRes, wxRes] = await Promise.all([
  hasKey ? getJson(`${APP}/api/widget/${key}`, "feed.json") : Promise.resolve({ data: null, stale: true, error: "Chưa có khoá widget" }),
  getJson(wxUrl, "weather.json"),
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
  };
}

// Buổi dạy / họp kế tiếp (có giờ, chưa kết thúc); nếu đang diễn ra thì đếm tới lúc kết thúc.
const timed = agenda.filter((a) => !a.allDay && a.start && a.end && new Date(a.end) > now)
  .sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
const nextItem = timed[0] || null;
const nextNow = nextItem && new Date(nextItem.start) <= now;
const todayItems = agenda.filter((a) => a.date === today);

// ===== Vẽ =====
const fam = config.widgetFamily || "large";
const w = new ListWidget();
w.backgroundColor = C.bg;
w.url = appUrl;

function txt(stack, s, size, opt = {}) {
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

function header(stack, big) {
  const h = row(stack, 6);
  const v = vn(now);
  const left = col(h, 0);
  txt(left, `${WD_FULL[v.wd]}`, big ? 13 : 11, { color: C.teal, weight: "semibold" });
  txt(left, `${v.d}/${v.m}`, big ? 20 : 17, { weight: "bold" });
  h.addSpacer();
  if (weather) {
    const r = col(h, 0);
    const t = row(r, 4);
    icon(t, weather.icon, big ? 16 : 14, C.sun);
    txt(t, `${weather.temp}°`, big ? 20 : 17, { weight: "bold" });
    if (big) {
      const sub = [weather.text, weather.hi != null ? `${weather.lo}–${weather.hi}°` : "", weather.rain != null ? `mưa ${weather.rain}%` : ""].filter(Boolean).join(" · ");
      const rr = row(r, 0); rr.addSpacer(); txt(rr, sub, 11, { color: C.sub });
    } else if (weather.rain != null && weather.rain >= 40) {
      const rr = row(r, 0); rr.addSpacer(); txt(rr, `mưa ${weather.rain}%`, 10, { color: C.blue });
    }
  }
}

// Thẻ "Tiếp theo": giờ lớn, tên, phòng, đếm ngược trực tiếp.
function nextCard(stack, size) {
  const card = col(stack, 2);
  card.backgroundColor = C.card;
  card.cornerRadius = 14;
  card.setPadding(9, 11, 9, 11);
  card.borderColor = C.line;
  card.borderWidth = 1;
  if (!nextItem) {
    const r = row(card, 6);
    icon(r, "checkmark.circle", 13, C.teal);
    txt(r, "Không còn lịch trong 7 ngày", size === "small" ? 12 : 13, { color: C.sub, lines: 2 });
    if (size !== "small") card.addSpacer();
    return card;
  }
  const k = KIND[nextItem.kind] || KIND.event;
  if (nextItem.kind === "teach") card.url = `${appUrl}/len-lop`;
  else card.url = `${appUrl}/lich`;
  const top = row(card, 5);
  icon(top, k.icon, 11, k.color);
  const when = nextNow ? "Đang diễn ra" : nextItem.date === today ? `${k.label} lúc ${vn(new Date(nextItem.start)).hm}` : `${k.label} ${ymdLabel(nextItem.date, today)} ${vn(new Date(nextItem.start)).hm}`;
  txt(top, when, 11, { color: k.color, weight: "semibold" });
  if (size === "small") txt(card, nextItem.kind === "teach" && nextItem.code ? nextItem.code : itemTitle(nextItem), 15, { weight: "bold", lines: 1, scale: 0.8 });
  else txt(card, itemTitle(nextItem), size === "medium" ? 14 : 16, { weight: "bold", lines: 2, scale: 0.85 });
  const meta = itemMeta(nextItem);
  if (meta) txt(card, meta, 11, { color: C.sub, lines: 1, scale: 0.8 });
  const cd = row(card, 3);
  txt(cd, nextNow ? "Kết thúc" : "Bắt đầu", 11, { color: C.faint });
  const d = cd.addDate(new Date(nextNow ? nextItem.end : nextItem.start));
  d.applyRelativeStyle();
  d.font = Font.semiboldRoundedSystemFont(11);
  d.textColor = nextNow ? C.amber : C.teal;
  d.lineLimit = 1;
  return card;
}

function taskRow(stack, t, size) {
  const r = row(stack, 6);
  r.url = t.kind === "assign" || t.kind === "grade" ? `${appUrl}/lich` : t.kind === "dept" ? `${appUrl}/bo-mon` : `${appUrl}/viec`;
  const m = TASK[t.kind] || TASK.item;
  icon(r, t.overdue ? "exclamationmark.circle.fill" : m.icon, size, t.overdue ? C.rose : m.color);
  const prefix = t.kind === "assign" ? "Hạn nộp bài: " : "";
  txt(r, prefix + t.title, size + 1, { lines: 1, weight: t.priority === "urgent" || t.overdue ? "semibold" : "regular" });
  r.addSpacer(4);
  const due = dueLabel(t, today);
  txt(r, due.text, size, { color: due.color, weight: "medium" });
  return r;
}
function agendaRow(stack, a) {
  const r = row(stack, 6);
  r.url = a.kind === "teach" && a.date === today ? `${appUrl}/len-lop` : `${appUrl}/lich`;
  const k = KIND[a.kind] || KIND.event;
  const bar = r.addStack();
  bar.size = new Size(3, 24);
  bar.backgroundColor = k.color;
  bar.cornerRadius = 1.5;
  const time = col(r, 0);
  time.size = new Size(40, 0);
  txt(time, a.allDay || !a.start ? "Cả ngày" : vn(new Date(a.start)).hm, 12, { mono: !a.allDay && !!a.start, color: a.allDay ? C.sub : C.ink, scale: 0.8 });
  const body = col(r, 0);
  txt(body, itemTitle(a), 13, { weight: "medium", lines: 1 });
  const meta = itemMeta(a);
  if (meta) txt(body, meta, 10, { color: C.sub, lines: 1 });
  r.addSpacer();
  return r;
}
function sectionTitle(stack, s, extra) {
  const r = row(stack, 4);
  txt(r, s.toUpperCase(), 10, { color: C.faint, weight: "semibold" });
  r.addSpacer();
  if (extra) txt(r, extra.text, 10, { color: extra.color || C.faint, weight: "semibold" });
}
function taskSummary() {
  if (!feed) return null;
  const n = counts.open || 0;
  const o = counts.overdue || 0;
  return { text: o ? `${n} việc · ${o} trễ hạn` : `${n} việc đang mở`, color: o ? C.rose : C.faint };
}
function footer(stack) {
  if (!feedRes.stale && !wxRes.stale) return;
  const r = row(stack, 4);
  if (!hasKey) { txt(r, "Chưa có khoá widget: dán khoá vào dòng KHOA", 10, { color: C.rose, lines: 2 }); return; }
  if (!feed) { txt(r, feedRes.error || "Không tải được Sổ lớp", 10, { color: C.rose, lines: 2 }); return; }
  icon(r, "wifi.slash", 9, C.faint);
  txt(r, "Dữ liệu lúc " + vn(new Date(feedRes.at)).hm, 10, { color: C.faint });
}
function tasksSorted() {
  return tasks.slice().sort((a, b) => (b.overdue === true) - (a.overdue === true));
}

function noKeyBody(stack, big) {
  const c = col(stack, 4);
  txt(c, "Sổ lớp", big ? 17 : 15, { weight: "bold" });
  txt(c, hasKey ? (feedRes.error || "Không tải được dữ liệu") : "Mở Sổ lớp → Cài đặt → Widget màn hình chính, chép mã rồi dán vào Scriptable.", 12, { color: C.sub, lines: 4 });
}

if (fam === "accessoryInline") {
  const t = nextItem ? `${nextNow ? "Đang" : vn(new Date(nextItem.start)).hm} ${nextItem.code || nextItem.title}` : `${counts.open || 0} việc`;
  txt(w, (weather ? `${weather.temp}° · ` : "") + t, 12);
} else if (fam === "accessoryCircular") {
  w.addAccessoryWidgetBackground = true;
  const c = col(w, 0);
  c.centerAlignContent();
  const r1 = row(c, 0); r1.addSpacer(); txt(r1, String(counts.open || 0), 20, { weight: "bold" }); r1.addSpacer();
  const r2 = row(c, 0); r2.addSpacer(); txt(r2, counts.overdue ? `${counts.overdue} trễ` : "việc", 10); r2.addSpacer();
  w.url = `${appUrl}/viec`;
} else if (fam === "accessoryRectangular") {
  const c = col(w, 1);
  if (nextItem) {
    const k = KIND[nextItem.kind] || KIND.event;
    const r = row(c, 4);
    icon(r, k.icon, 11, Color.white());
    txt(r, nextNow ? "Đang diễn ra" : `${nextItem.date === today ? "" : ymdLabel(nextItem.date, today) + " "}${vn(new Date(nextItem.start)).hm}`, 12, { weight: "semibold" });
    txt(c, itemTitle(nextItem), 13, { weight: "bold", lines: 1 });
    const meta = itemMeta(nextItem);
    txt(c, [meta, `${counts.open || 0} việc`].filter(Boolean).join(" · "), 11, { lines: 1 });
  } else {
    txt(c, "Sổ lớp", 13, { weight: "bold" });
    txt(c, `${counts.open || 0} việc đang mở${counts.overdue ? `, ${counts.overdue} trễ` : ""}`, 12, { lines: 2 });
  }
} else if (fam === "small") {
  w.setPadding(12, 12, 12, 12);
  header(w, false);
  w.addSpacer(6);
  if (!feed) noKeyBody(w, false);
  else nextCard(w, "small");
  w.addSpacer();
  const s = taskSummary();
  if (s) {
    const r = row(w, 4);
    icon(r, counts.overdue ? "exclamationmark.circle.fill" : "checklist", 10, s.color);
    txt(r, s.text, 11, { color: s.color, weight: "semibold" });
  }
  if (nextItem && nextItem.kind === "teach" && nextItem.date === today) w.url = `${appUrl}/len-lop`;
} else if (fam === "medium") {
  w.setPadding(12, 14, 12, 14);
  const main = row(w, 12);
  main.topAlignContent();
  const left = col(main, 6);
  left.size = new Size(140, 0);
  header(left, false);
  if (!feed) noKeyBody(left, false);
  else nextCard(left, "medium");
  const right = col(main, 5);
  sectionTitle(right, "Việc & hạn", taskSummary());
  const list = tasksSorted().slice(0, 4);
  if (!feed) txt(right, "", 11);
  else if (!list.length) txt(right, "Không còn việc mở.", 12, { color: C.sub, lines: 2 });
  for (const t of list) taskRow(right, t, 10);
  right.addSpacer();
  footer(right);
} else {
  // large / extraLarge
  const xl = fam === "extraLarge";
  w.setPadding(14, 16, 14, 16);
  header(w, true);
  w.addSpacer(8);
  if (!feed) { noKeyBody(w, true); w.addSpacer(); footer(w); }
  else {
    const body = xl ? row(w, 16) : w;
    if (xl) body.topAlignContent();
    const first = xl ? col(body, 6) : body;
    nextCard(first, "large");
    first.addSpacer(8);
    const rest = todayItems.filter((a) => a !== nextItem);
    const upcoming = agenda.filter((a) => a.date !== today && a !== nextItem);
    const show = (rest.length ? rest : upcoming).slice(0, xl ? 6 : 2);
    sectionTitle(first, rest.length ? "Còn lại hôm nay" : "Sắp tới", counts.teachToday ? { text: `${counts.teachToday} buổi dạy hôm nay`, color: C.teal } : null);
    first.addSpacer(3);
    if (!show.length) txt(first, "Không còn lịch.", 12, { color: C.sub });
    for (const a of show) {
      if (!rest.length) {
        const r = row(first, 0);
        txt(r, ymdLabel(a.date, today), 10, { color: C.faint, weight: "semibold" });
      }
      agendaRow(first, a);
    }
    const second = xl ? col(body, 6) : w;
    if (!xl) second.addSpacer(8);
    sectionTitle(second, "Việc & hạn", taskSummary());
    second.addSpacer(3);
    const list = tasksSorted().slice(0, xl ? 12 : 5);
    if (!list.length) txt(second, "Không còn việc mở.", 12, { color: C.sub });
    for (const t of list) { taskRow(second, t, 11); }
    w.addSpacer();
    footer(w);
  }
}

// Làm mới: ngay sau khi buổi kế tiếp bắt đầu / kết thúc, và ít nhất 30 phút một lần.
let refresh = Date.now() + 30 * 60000;
if (nextItem) {
  const edge = Date.parse(nextNow ? nextItem.end : nextItem.start) + 60000;
  if (edge > Date.now() && edge < refresh) refresh = edge;
}
w.refreshAfterDate = new Date(refresh);

if (config.runsInWidget || config.runsInAccessoryWidget) Script.setWidget(w);
else await w.presentLarge();
Script.complete();
