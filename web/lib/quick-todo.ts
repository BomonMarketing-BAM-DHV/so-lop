// To-do nhanh + planner: đọc câu gõ nhanh ("Nộp đề thi t6 9h !"), dời việc sang ngày khác.
// Thuần (không gọi database) để kiểm thử được. Ngày giờ theo giờ Việt Nam.
import { addDays, weekdayOf } from "./schedule";

export type QuickParse = {
  /** Tên việc sau khi bỏ phần ngày / giờ / dấu ! */
  title: string;
  /** yyyy-mm-dd, null = không gõ ngày */
  date: string | null;
  /** "HH:MM", null = không gõ giờ */
  time: string | null;
  priority: "normal" | "high" | "urgent";
  /** Các cụm đã hiểu, để hiện cho người dùng biết app đọc được gì */
  matched: string[];
};

// Ranh giới từ cho chữ có dấu (\b của JS không hiểu chữ tiếng Việt).
const L = "(?<![\\p{L}\\p{N}])";
const R = "(?![\\p{L}\\p{N}])";
const re = (s: string) => new RegExp(`${L}(?:${s})${R}`, "iu");

// Chỉ nhận chữ không dấu khi không lẫn với từ thường ("thu 6" được, "thu sau" thì không).
const WD: [string, number][] = [
  ["chủ nhật|chu nhat|cn", 0],
  ["thứ hai|thứ 2|thu 2|t2", 1],
  ["thứ ba|thứ 3|thu 3|t3", 2],
  ["thứ tư|thứ 4|thu 4|t4", 3],
  ["thứ năm|thứ 5|thu 5|t5", 4],
  ["thứ sáu|thứ 6|thu 6|t6", 5],
  ["thứ bảy|thứ 7|thu 7|t7", 6],
];

// "mai" / "mốt" đứng riêng: chỉ chữ thường, hoặc viết hoa ở đầu câu ("Mai họp khoa"),
// để tên người ("gọi cô Mai") không bị hiểu thành ngày mai.
const MAI = new RegExp(`(?:^\\s*[Mm]ai|${L}mai)${R}`, "u");
const MOT = new RegExp(`(?:^\\s*[Mm]ốt|${L}mốt)${R}`, "u");

/** Đọc câu gõ nhanh. `today` = yyyy-mm-dd giờ VN. */
export function parseQuick(input: string, today: string): QuickParse {
  let s = ` ${input.trim()} `;
  const matched: string[] = [];
  const take = (r: RegExp): RegExpMatchArray | null => {
    const m = s.match(r);
    if (m) {
      matched.push(m[0].trim());
      s = s.slice(0, m.index) + " " + s.slice(m.index! + m[0].length);
    }
    return m;
  };

  // Ưu tiên: "!!" = gấp, "!" = quan trọng (ở cuối hoặc đứng riêng)
  let priority: QuickParse["priority"] = "normal";
  const bang = s.match(/(?:^|\s)(!{1,3})(?=\s|$)/u);
  if (bang) {
    priority = bang[1].length >= 2 ? "urgent" : "high";
    s = s.replace(bang[0], " ");
  }

  // Giờ: 9h, 9h30, 9g, 14:00, 7 giờ
  let time: string | null = null;
  const tm = take(re("(\\d{1,2})\\s*(?:h|g|giờ|gio)\\s*(\\d{2})?|(\\d{1,2}):(\\d{2})"));
  if (tm) {
    const h = Number(tm[1] ?? tm[3]);
    const mi = Number(tm[2] ?? tm[4] ?? 0);
    if (h <= 23 && mi <= 59) time = `${String(h).padStart(2, "0")}:${String(mi).padStart(2, "0")}`;
    else matched.pop();
  }
  // "sáng / chiều / tối" đi với giờ: "3h chiều" → 15:00
  if (time) {
    const pm = take(re("chiều|tối|pm"));
    if (!pm) take(re("sáng|am"));
    const h = Number(time.slice(0, 2));
    if (pm && h < 12) time = `${String(h + 12).padStart(2, "0")}${time.slice(2)}`;
  }

  // Ngày
  let date: string | null = null;
  const nextWeek = take(re("tuần sau|tuan sau|tuần tới|tuan toi"));
  // "15/1", "15-1", "15/1/2027", "15.1.2027" (dấu chấm chỉ khi có năm, kẻo "phòng 2.03" thành ngày)
  const dmY = take(re("(\\d{1,2})[/-](\\d{1,2})(?:[/-](\\d{2,4}))?|(\\d{1,2})\\.(\\d{1,2})\\.(\\d{4})"));
  if (dmY) {
    const d = Number(dmY[1] ?? dmY[4]);
    const mo = Number(dmY[2] ?? dmY[5]);
    const yy = dmY[3] ?? dmY[6];
    let y = yy ? Number(yy) : Number(today.slice(0, 4));
    if (y < 100) y += 2000;
    if (d >= 1 && d <= 31 && mo >= 1 && mo <= 12) {
      let iso = `${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
      if (!yy && iso < today) iso = `${y + 1}${iso.slice(4)}`; // "5/1" gõ vào cuối năm = năm sau
      if (validDate(iso)) date = iso;
    }
    if (!date) matched.splice(matched.indexOf(dmY[0].trim()), 1);
  }
  if (!date) {
    if (take(re("hôm nay|hom nay|hnay"))) date = today;
    else if (take(re("ngày mốt|ngay mot|ngày kia|ngay kia")) || take(MOT)) date = addDays(today, 2);
    else if (take(re("ngày mai|ngay mai")) || take(MAI)) date = addDays(today, 1);
    else {
      for (const [words, wd] of WD) {
        if (take(re(words))) {
          const ahead = (wd - weekdayOf(today) + 7) % 7; // hôm nay đúng thứ đó → hôm nay
          date = addDays(today, ahead);
          if (nextWeek) date = addDays(mondayAfter(today), (wd + 6) % 7);
          break;
        }
      }
    }
    if (!date && nextWeek) date = mondayAfter(today);
  }
  if (nextWeek && date && dmY) matched.splice(matched.indexOf(nextWeek[0].trim()), 1);

  const title = s.replace(/\s+/g, " ").trim().replace(/^[-–,:·]+\s*|\s*[-–,:·]+$/g, "");
  return { title: title || input.trim(), date, time, priority, matched };
}

function validDate(iso: string) {
  const [y, m, d] = iso.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
}

/** Thứ Hai tuần sau. */
function mondayAfter(today: string) {
  return addDays(today, 7 - ((weekdayOf(today) + 6) % 7));
}

/** yyyy-mm-dd + HH:MM giờ VN → ISO. */
export function vnIso(date: string, time = "00:00") {
  return new Date(`${date}T${time}:00+07:00`).toISOString();
}

/** ISO → yyyy-mm-dd giờ VN. */
export function vnDay(iso: string) {
  return new Date(new Date(iso).getTime() + 7 * 3600_000).toISOString().slice(0, 10);
}

/** ISO → HH:MM giờ VN. */
export function vnHm(iso: string) {
  return new Date(new Date(iso).getTime() + 7 * 3600_000).toISOString().slice(11, 16);
}

/**
 * Hạn / giờ của việc từ câu gõ nhanh.
 * Có giờ → đúng giờ đó. Chỉ có ngày → việc "cả ngày", hạn 23:59 hôm đó (không báo quá hạn từ sáng).
 * Không gõ ngày thì dùng `fallbackDate` (Hôm nay → hôm nay; trang Việc → không hạn).
 */
export function quickWhen(p: QuickParse, fallbackDate: string | null, today: string): { starts_at: string | null; all_day: boolean } {
  let date = p.date ?? fallbackDate;
  if (!date && p.time) date = today;
  if (!date) return { starts_at: null, all_day: false };
  if (p.time) return { starts_at: vnIso(date, p.time), all_day: false };
  return { starts_at: vnIso(date, "23:59"), all_day: true };
}

/**
 * Dời việc sang ngày khác: giữ nguyên giờ trong ngày và độ dài (ends_at).
 * `day = null` → bỏ hạn (đưa về "Chưa xếp ngày").
 */
export function moveToDay(
  it: { starts_at: string | null; ends_at: string | null; all_day: boolean },
  day: string | null,
): { starts_at: string | null; ends_at: string | null; all_day: boolean } {
  if (!day) return { starts_at: null, ends_at: null, all_day: false };
  if (!it.starts_at) return { starts_at: vnIso(day, "23:59"), ends_at: null, all_day: true };
  const start = vnIso(day, vnHm(it.starts_at));
  const shift = new Date(start).getTime() - new Date(it.starts_at).getTime();
  const ends = it.ends_at ? new Date(new Date(it.ends_at).getTime() + shift).toISOString() : null;
  return { starts_at: start, ends_at: ends, all_day: it.all_day };
}

const DOW = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"];
/** "T6 26/12", "Hôm nay", "Ngày mai" */
export function dayLabel(day: string, today: string) {
  if (day === today) return "Hôm nay";
  if (day === addDays(today, 1)) return "Ngày mai";
  if (day === addDays(today, -1)) return "Hôm qua";
  return `${DOW[weekdayOf(day)]} ${day.slice(8, 10)}/${day.slice(5, 7)}`;
}

/** Chữ ngắn cho phần app đọc được: "T6 26/12 · 09:00 · Quan trọng". */
export function parseHint(p: QuickParse, fallbackDate: string | null, today: string): string {
  const w = quickWhen(p, fallbackDate, today);
  const parts: string[] = [];
  if (w.starts_at) parts.push(dayLabel(vnDay(w.starts_at), today));
  else parts.push("Chưa có hạn");
  if (w.starts_at && !w.all_day) parts.push(vnHm(w.starts_at));
  if (p.priority === "high") parts.push("Quan trọng");
  if (p.priority === "urgent") parts.push("Gấp");
  return parts.join(" · ");
}
