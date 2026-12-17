// Tạo file lịch .ics (RFC 5545) để Google Calendar / Lịch iPhone / Outlook đăng ký theo dõi.
// Giờ ghi theo UTC (đuôi Z) nên mọi app tự đổi sang giờ máy; sự kiện cả ngày dùng VALUE=DATE.

export type ExportItem = {
  uid: string;
  kind: "session" | "deadline" | "task" | "event";
  title: string;
  starts_at: string | null;
  ends_at: string | null;
  all_day: boolean;
  on_date: string; // YYYY-MM-DD (giờ Việt Nam)
  location: string | null;
  description: string | null;
};

/** Thoát ký tự đặc biệt trong giá trị TEXT. */
export function icsText(s: string) {
  return s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
}

/** Gập dòng dài quá 75 byte (UTF-8), không cắt đôi ký tự tiếng Việt. */
export function foldLine(line: string) {
  const enc = new TextEncoder();
  if (enc.encode(line).length <= 75) return line;
  const out: string[] = [];
  let cur = "";
  let size = 0;
  for (const ch of line) {
    const n = enc.encode(ch).length;
    if (size + n > (out.length ? 74 : 75)) {
      out.push(cur);
      cur = "";
      size = 0;
    }
    cur += ch;
    size += n;
  }
  out.push(cur);
  return out.join("\r\n ");
}

const utc = (iso: string) => new Date(iso).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
const ymd = (d: string) => d.replace(/-/g, "");
const nextDay = (d: string) => {
  const [y, m, dd] = d.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, dd + 1)).toISOString().slice(0, 10);
};

const ALARM: Partial<Record<ExportItem["kind"], string>> = { session: "-PT30M", event: "-PT30M", deadline: "-P1D", task: "-P1D" };

export function buildIcs(items: ExportItem[], opts: { name: string; host: string; now?: Date }) {
  const stamp = utc((opts.now ?? new Date()).toISOString());
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//So lop//Lich day//VI",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${icsText(opts.name)}`,
    "X-WR-TIMEZONE:Asia/Ho_Chi_Minh",
    "REFRESH-INTERVAL;VALUE=DURATION:PT1H",
    "X-PUBLISHED-TTL:PT1H",
  ];
  for (const it of items) {
    lines.push("BEGIN:VEVENT", `UID:${it.uid}@${opts.host}`, `DTSTAMP:${stamp}`);
    if (it.all_day || !it.starts_at) {
      lines.push(`DTSTART;VALUE=DATE:${ymd(it.on_date)}`, `DTEND;VALUE=DATE:${ymd(nextDay(it.on_date))}`, "TRANSP:TRANSPARENT");
    } else {
      lines.push(`DTSTART:${utc(it.starts_at)}`, `DTEND:${utc(it.ends_at ?? it.starts_at)}`);
      if (it.kind === "deadline" || it.kind === "task") lines.push("TRANSP:TRANSPARENT");
    }
    lines.push(`SUMMARY:${icsText(it.title)}`);
    if (it.location) lines.push(`LOCATION:${icsText(it.location)}`);
    if (it.description) lines.push(`DESCRIPTION:${icsText(it.description)}`);
    lines.push(`CATEGORIES:${{ session: "Buổi dạy", deadline: "Hạn chót", task: "Công việc", event: "Lịch" }[it.kind]}`);
    const alarm = ALARM[it.kind];
    // Cả ngày: hạn chót / việc nhắc 9 giờ sáng hôm trước; buổi dạy, sự kiện cả ngày không nhắc.
    const trigger = it.all_day || !it.starts_at ? (it.kind === "deadline" || it.kind === "task" ? "-PT15H" : null) : alarm;
    if (trigger && !it.title.startsWith("✓")) lines.push("BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${icsText(it.title)}`, `TRIGGER:${trigger}`, "END:VALARM");
    lines.push("END:VEVENT");
  }
  lines.push("END:VCALENDAR");
  return lines.map(foldLine).join("\r\n") + "\r\n";
}

/** Link mở thẳng app lịch để đăng ký theo dõi. */
export function subscribeLinks(httpsUrl: string, name: string) {
  const webcal = httpsUrl.replace(/^https?:\/\//, "webcal://");
  return {
    webcal,
    google: `https://calendar.google.com/calendar/r?cid=${encodeURIComponent(webcal)}`,
    outlookWork: `https://outlook.office.com/calendar/0/addfromweb?url=${encodeURIComponent(httpsUrl)}&name=${encodeURIComponent(name)}`,
    outlookPersonal: `https://outlook.live.com/calendar/0/addfromweb?url=${encodeURIComponent(httpsUrl)}&name=${encodeURIComponent(name)}`,
  };
}
