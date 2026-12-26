// Báo cáo công tác tháng theo mẫu của trường (26/12/2026, không có SQL mới).
// Kỳ báo cáo tháng M: từ ngày 25 tháng M-1 đến ngày 24 tháng M, ký ngày 25 tháng M.
// 6 mục: I. Giảng dạy, đào tạo · II. NCKH · III. Khảo thí, kiểm định, ĐBCL · IV. Sinh viên · V. Khác · VI. Phương hướng tháng sau.
// Chỉ lấy hoạt động của một trường (mặc định trường có chữ "Hùng Vương"): lớp ở trường khác bị bỏ, dòng có vẻ của nơi khác để sẵn bỏ tick.
import { sb } from "./supabase/client";
import { isMissingObject } from "./system-status";

export type SectionId = "I" | "II" | "III" | "IV" | "V" | "VI";
export const SECTIONS: { id: SectionId; title: string; short: string }[] = [
  { id: "I", title: "CÔNG TÁC TỔ CHỨC GIẢNG DẠY, ĐÀO TẠO", short: "Giảng dạy, đào tạo" },
  { id: "II", title: "CÔNG TÁC NGHIÊN CỨU KHOA HỌC", short: "Nghiên cứu khoa học" },
  { id: "III", title: "CÔNG TÁC KHẢO THÍ, KIỂM ĐỊNH, ĐẢM BẢO CHẤT LƯỢNG", short: "Khảo thí, kiểm định" },
  { id: "IV", title: "CÔNG TÁC SINH VIÊN", short: "Sinh viên" },
  { id: "V", title: "CÁC HOẠT ĐỘNG ĐÃ TỔ CHỨC/THAM GIA KHÁC", short: "Hoạt động khác" },
  { id: "VI", title: "PHƯƠNG HƯỚNG CÔNG TÁC THÁNG", short: "Phương hướng" },
];

export type LineSource = "so-lop" | "outlook" | "viec" | "bo-mon" | "minh-chung" | "tay";
export const SOURCE_LABEL: Record<LineSource, string> = {
  "so-lop": "Lịch dạy", outlook: "Outlook", viec: "Việc của tôi", "bo-mon": "Bộ môn", "minh-chung": "Minh chứng", tay: "Tự thêm",
};

export type ReportLine = {
  key: string;
  section: SectionId;
  text: string;
  on: boolean;
  source: LineSource;
  /** Lý do để sẵn bỏ tick (vd "có vẻ không thuộc Hùng Vương"). */
  hint?: string;
  /** Ngày để sắp xếp trong mục (yyyy-mm-dd). */
  day?: string;
};

// ===== Kỳ báo cáo =====

const pad = (n: number) => String(n).padStart(2, "0");
const iso = (y: number, m: number, d: number) => {
  const t = new Date(Date.UTC(y, m - 1, d));
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
};
export const addDays = (day: string, n: number) => {
  const [y, m, d] = day.split("-").map(Number);
  return iso(y, m, d + n);
};

/** Báo cáo tháng "2026-12": 25/11/2026 → 24/12/2026, ký 25/12/2026. */
export function reportPeriod(month: string): { from: string; to: string; sign: string; next: { from: string; to: string } } {
  const [y, m] = month.split("-").map(Number);
  const from = iso(y, m - 1, 25);
  const to = iso(y, m, 24);
  return { from, to, sign: iso(y, m, 25), next: { from: iso(y, m, 25), to: iso(y, m + 1, 24) } };
}

/** Tháng của báo cáo đang đến hạn theo giờ VN: tới hết ngày 25 là tháng này, sau đó là tháng sau. */
export function currentReportMonth(now = new Date()): string {
  const s = now.toLocaleString("sv-SE", { timeZone: "Asia/Ho_Chi_Minh" }).slice(0, 10);
  const [y, m, d] = s.split("-").map(Number);
  return (d <= 25 ? iso(y, m, 1) : iso(y, m + 1, 1)).slice(0, 7);
}

export const nextMonth = (month: string) => {
  const [y, m] = month.split("-").map(Number);
  return iso(y, m + 1, 1).slice(0, 7);
};
export const monthLabel = (month: string) => {
  const [y, m] = month.split("-").map(Number);
  return `${pad(m)}/${y}`;
};

/** "2026-12-15" → "15/12/2026" */
export const dmy = (day: string) => `${day.slice(8, 10)}/${day.slice(5, 7)}/${day.slice(0, 4)}`;

/** Ngày gọn kiểu văn bản: "15, 17, 19 và 24/12/2026", "28, 30/11 và 02/12/2026". */
export function fmtDays(days: string[]): string {
  const list = [...new Set(days)].sort();
  if (!list.length) return "";
  const years = new Set(list.map((d) => d.slice(0, 4)));
  const tokens = list.map((d, i) => {
    const next = list[i + 1];
    const endOfMonth = !next || next.slice(0, 7) !== d.slice(0, 7);
    let t = d.slice(8, 10);
    if (endOfMonth) t += `/${d.slice(5, 7)}`;
    if (endOfMonth && years.size > 1 && (!next || next.slice(0, 4) !== d.slice(0, 4))) t += `/${d.slice(0, 4)}`;
    return t;
  });
  const joined = tokens.length === 1 ? tokens[0] : `${tokens.slice(0, -1).join(", ")} và ${tokens[tokens.length - 1]}`;
  return years.size > 1 ? joined : `${joined}/${list[0].slice(0, 4)}`;
}

/** "2026-2027 HK2" → "học kỳ II năm học 2026-2027". */
export function semesterLabel(code: string | null | undefined, term?: string | null): string {
  const t = `${term ?? ""} ${code ?? ""}`;
  const k = t.match(/HK\s*(\d)/i)?.[1];
  const yr = t.match(/\d{4}\s*-\s*\d{4}/)?.[0]?.replace(/\s/g, "");
  const roman = k ? ["", "I", "II", "III"][Number(k)] ?? k : "";
  return [roman && `học kỳ ${roman}`, yr && `năm học ${yr}`].filter(Boolean).join(" ");
}

const n2 = (n: number) => (n < 10 ? `0${n}` : String(n));

// ===== Phân mục theo từ khoá =====

/** Có vẻ là việc của nơi khác (trường khác, học NCS của bản thân). */
export const OTHER_PLACE = /v[aă]n hi[eế]n|\bvhu\b|nghi[eê]n c[uứ]u sinh|\bncs\b|h[oọ]c vi[eê]n cao h[oọ]c|m[aã] h[oọ]c vi[eê]n/i;

const RULES: { section: SectionId; re: RegExp }[] = [
  { section: "IV", re: /sinh vi[eê]n|c[oố] v[aấ]n h[oọ]c t[aậ]p|\bcvht\b|r[eè]n luy[eệ]n|r[uú]t h[oọ]c ph[aầ]n|đăng ký h[oọ]c ph[aầ]n|sinh ho[aạ]t l[oớ]p|tuy[eể]n sinh|t[oố]t nghi[eệ]p|th[uự]c t[aậ]p/i },
  { section: "III", re: /coi thi|đ[eề] thi|ra đ[eề]|đ[eề] ti[eể]u lu[aậ]n|th[aẩ]m đ[iị]nh|ch[aấ]m (b[aà]i|thi|l[aạ]i|ti[eể]u lu[aậ]n)|b[aả]ng đi[eể]m|đi[eể]m thi|n[oộ]p đi[eể]m|ki[eể]m đ[iị]nh|t[uự] đ[aá]nh gi[aá]|đ[aả]m b[aả]o ch[aấ]t l[uư][oợ]ng|\bđbcl\b|kh[aả]o th[ií]|minh ch[uứ]ng|gi[uữ]a chu k[yỳ]|chu[aẩ]n đ[aầ]u ra/i },
  { section: "II", re: /nckh|nghi[eê]n c[uứ]u|b[aà]i b[aá]o|t[aạ]p ch[ií]|h[oộ]i th[aả]o|tham lu[aậ]n|k[yỷ] y[eế]u|đ[eề] t[aà]i|seminar|h[oọ]c thu[aậ]t|di[eễ]n đ[aà]n|c[oô]ng tr[iì]nh khoa h[oọ]c|journal|conference/i },
  { section: "I", re: /gi[aả]ng d[aạ]y|b[aà]i gi[aả]ng|slide|h[oọ]c li[eệ]u|gi[aá]o tr[iì]nh|đ[eề] c[uư][oơ]ng|\blms\b|onschool|ch[uư][oơ]ng tr[iì]nh đ[aà]o t[aạ]o|\bctđt\b|h[oọ]c ph[aầ]n|so[aạ]n b[aà]i|th[oờ]i kh[oó]a bi[eể]u|d[aạ]y (b[uù]|thay)/i },
];

const TYPE_RULES: { section: SectionId; re: RegExp }[] = [
  { section: "III", re: /coi thi|ch[aấ]m|kh[aả]o th[ií]|ki[eể]m đ[iị]nh/i },
  { section: "II", re: /nghi[eê]n c[uứ]u|b[aà]i b[aá]o|đ[eề] t[aà]i|h[oộ]i th[aả]o|nckh/i },
  { section: "I", re: /gi[aả]ng d[aạ]y|so[aạ]n b[aà]i|h[oọ]c li[eệ]u/i },
  { section: "IV", re: /sinh vi[eê]n|c[oố] v[aấ]n/i },
];

/** Mục của một dòng: theo loại việc (nếu rõ) rồi theo từ khoá; không khớp → V. Hoạt động khác. */
export function classify(text: string, typeName?: string | null): SectionId {
  if (typeName) {
    for (const r of TYPE_RULES) if (r.re.test(typeName)) return r.section;
  }
  for (const r of RULES) if (r.re.test(text)) return r.section;
  return "V";
}

// ===== Dữ liệu nguồn =====

export type SrcSession = {
  date: string; no: number; note: string | null; room: string | null;
  class_id: string; section_code: string; label: string | null; school: string | null;
  course: string; semester: string | null; term: string | null;
};
export type SrcEvent = { id: string; title: string; day: string; location: string | null; feed: string | null };
export type SrcItem = {
  id: string; kind: "task" | "event"; title: string; status: string; day: string | null; done_day: string | null;
  created_day: string; in_report: boolean; type: string | null; source: string;
};
export type SrcDeptTask = { id: string; title: string; status: string; due_day: string | null; done_day: string | null; category: string | null; department: string };
export type SrcDeptEvent = { id: string; title: string; day: string; kind: string | null };
export type SrcEvidence = { id: string; title: string; day: string; category: string | null };

export type ReportSources = {
  sessions: SrcSession[];
  events: SrcEvent[];
  items: SrcItem[];
  deptTasks: SrcDeptTask[];
  deptEvents: SrcDeptEvent[];
  evidence: SrcEvidence[];
};

/** Lớp có thuộc trường đang báo cáo không. Lớp chưa ghi trường thì tính là có. */
export const schoolMatch = (school: string | null | undefined, target: string) =>
  !school?.trim() || !target.trim() || norm(school).includes(norm(target));

export function norm(s: string): string {
  return s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D").toLowerCase().replace(/\s+/g, " ").trim();
}

/** Buổi dạy có ghi trong Outlook (đồng bộ từ chính sổ lớp) thì không lặp lại ở mục V. */
const isTeachingEvent = (title: string, courses: string[]) =>
  /^\s*📚/u.test(title) || /^\s*bu[oổ]i\s*\d+\s*$/i.test(title) || courses.some((c) => c && norm(title).startsWith(norm(c)));

// ===== Dựng các dòng của bản nháp =====

export type BuildOpts = { month: string; school: string; today: string };

export function buildLines(src: ReportSources, o: BuildOpts): { lines: ReportLine[]; skippedSessions: number } {
  const p = reportPeriod(o.month);
  const inP = (d: string | null | undefined) => !!d && d >= p.from && d <= p.to;
  const inNext = (d: string | null | undefined) => !!d && d >= p.next.from && d <= p.next.to;
  const lines: ReportLine[] = [];
  const seen = new Set<string>();
  const push = (l: ReportLine) => {
    const k = `${l.section}|${norm(l.text)}`;
    if (seen.has(k)) return;
    seen.add(k);
    lines.push(l);
  };

  // --- I. Giảng dạy: buổi đã dạy trong kỳ (chỉ trường đang báo cáo) ---
  const mine = src.sessions.filter((s) => schoolMatch(s.school, o.school));
  const skippedSessions = src.sessions.filter((s) => !schoolMatch(s.school, o.school) && inP(s.date)).length;
  const off = (s: SrcSession) => /^\s*ngh[iỉ]/i.test(s.note ?? "");
  const taught = mine.filter((s) => inP(s.date) && s.date <= o.today && !off(s));
  const firstOf = new Map<string, string>();
  for (const s of mine) if (!off(s) && (!firstOf.has(s.class_id) || s.date < firstOf.get(s.class_id)!)) firstOf.set(s.class_id, s.date);

  const bySem = new Map<string, SrcSession[]>();
  for (const s of taught) bySem.set(semesterLabel(s.semester, s.term), [...(bySem.get(semesterLabel(s.semester, s.term)) ?? []), s]);
  for (const [sem, list] of bySem) {
    const parts = courseParts(list);
    const starts = list.filter((s) => s.no === 1).map((s) => s.date).sort();
    const semStart = [...new Set(list.map((s) => s.class_id))].map((c) => firstOf.get(c)!).sort()[0];
    const began = starts.length > 0 && inP(semStart);
    const lead = began
      ? `Bắt đầu giảng dạy ${sem || "học kỳ mới"} (từ ${dmy(semStart)}) theo thời khóa biểu`
      : `Giảng dạy ${sem ? `${sem} ` : ""}theo thời khóa biểu`;
    push({ key: `day:${sem}`, section: "I", text: `${lead}: ${parts.join("; ")}.`, on: true, source: "so-lop", day: `0a${list[0].date}` });
  }

  // Lớp đã phân công nhưng chưa tới buổi đầu (buổi đầu sau kỳ báo cáo, trong 4 tháng tới)
  const later = new Map<string, SrcSession>();
  for (const s of mine) {
    const f = firstOf.get(s.class_id);
    if (f && f > p.to && f <= addDays(p.to, 120) && s.date === f) later.set(s.class_id, s);
  }
  if (later.size) {
    const sem = semesterLabel([...later.values()][0].semester, [...later.values()][0].term);
    const byCourse = groupBy([...later.values()], (s) => s.course);
    const parts = [...byCourse].map(([course, ss]) => (ss.length > 1 ? `${course} (${n2(ss.length)} lớp)` : `${course} (lớp ${ss[0].section_code})`));
    push({ key: "chua-day", section: "I", text: `Nhận phân công và chuẩn bị các lớp ${sem ? `${sem} ` : ""}chưa đến lịch dạy: ${parts.join(", ")}.`, on: true, source: "so-lop", day: "0b" });
  }

  // --- Việc của tôi ---
  for (const i of src.items) {
    if (isReminderTitle(i.title)) continue; // việc nhắc nộp chính báo cáo này
    const done = i.status === "done";
    const other = OTHER_PLACE.test(i.title) || /h[oọ]c c[aá] nh[aâ]n/i.test(i.type ?? "");
    const hint = other ? "Có vẻ không thuộc trường này" : undefined;
    if (i.kind === "event" && inP(i.day)) {
      push({ key: `item:${i.id}`, section: classify(i.title, i.type), text: `${clean(i.title)}${when(i.title, i.day!)}.`, on: !other, hint, source: "viec", day: i.day! });
    } else if (i.kind === "task" && done && inP(i.done_day)) {
      push({ key: `item:${i.id}`, section: classify(i.title, i.type), text: `${clean(i.title)} (hoàn thành ${dmy(i.done_day!)}).`, on: !other, hint, source: "viec", day: i.done_day! });
    } else if (i.kind === "task" && !done && i.created_day <= p.to && (i.status === "doing" || i.in_report)) {
      push({ key: `item:${i.id}`, section: classify(i.title, i.type), text: `${clean(i.title)} (đang thực hiện).`, on: !other, hint, source: "viec", day: i.created_day });
    }
    if (i.kind === "task" && !done && (i.status === "doing" || i.in_report || (!!i.day && i.day >= p.from && i.day <= p.next.to))) {
      const due = i.day && i.day >= p.next.from ? ` (hạn ${dmy(i.day)})` : "";
      push({ key: `next:item:${i.id}`, section: "VI", text: `Hoàn tất ${lowerFirst(clean(i.title))}${due}.`, on: !other, hint, source: "viec", day: i.day ?? "9" });
    }
    if (i.kind === "event" && inNext(i.day) && !other) {
      push({ key: `next:item:${i.id}`, section: "VI", text: `Tham gia ${lowerFirst(clean(i.title))}${when(i.title, i.day!)}.`, on: false, source: "viec", day: i.day! });
    }
  }

  // --- Việc bộ môn giao cho tôi ---
  for (const t of src.deptTasks) {
    const done = t.status === "done";
    if (done && inP(t.done_day)) {
      push({ key: `dept:${t.id}`, section: classify(t.title, t.category), text: `${clean(t.title)} (hoàn thành ${dmy(t.done_day!)}).`, on: true, source: "bo-mon", day: t.done_day! });
    } else if (!done && (t.status === "doing" || t.status === "review")) {
      push({ key: `dept:${t.id}`, section: classify(t.title, t.category), text: `${clean(t.title)} (đang thực hiện).`, on: true, source: "bo-mon", day: t.due_day ?? "9" });
    }
    if (!done && (t.status !== "todo" || inNext(t.due_day) || inP(t.due_day))) {
      const due = t.due_day && t.due_day >= p.next.from ? ` (hạn ${dmy(t.due_day)})` : "";
      push({ key: `next:dept:${t.id}`, section: "VI", text: `Hoàn tất ${lowerFirst(clean(t.title))}${due}.`, on: true, source: "bo-mon", day: t.due_day ?? "9" });
    }
  }

  // --- Lịch Outlook (bỏ buổi dạy đã có ở mục I) và lịch bộ môn ---
  const courses = [...new Set(src.sessions.map((s) => s.course))];
  for (const e of src.events) {
    if (isTeachingEvent(e.title, courses)) continue;
    const other = OTHER_PLACE.test(`${e.title} ${e.location ?? ""} ${e.feed ?? ""}`);
    const hint = other ? "Có vẻ không thuộc trường này" : undefined;
    if (inP(e.day)) {
      const where = e.location && !/teams|zoom|meet|tr[uự]c tuy[eế]n/i.test(e.location) && e.location.length <= 60 ? `, ${e.location}` : "";
      push({ key: `cal:${e.id}`, section: classify(e.title), text: `${clean(e.title)}${when(e.title, e.day, where)}.`, on: !other, hint, source: "outlook", day: e.day });
    } else if (inNext(e.day) && !other) {
      push({ key: `next:cal:${e.id}`, section: "VI", text: `Tham gia ${lowerFirst(clean(e.title))}${when(e.title, e.day)}.`, on: false, source: "outlook", day: e.day });
    }
  }
  for (const e of src.deptEvents) {
    if (inP(e.day)) push({ key: `dev:${e.id}`, section: classify(e.title), text: `${clean(e.title)}${when(e.title, e.day)}.`, on: true, source: "bo-mon", day: e.day });
    else if (inNext(e.day)) push({ key: `next:dev:${e.id}`, section: "VI", text: `Tham gia ${lowerFirst(clean(e.title))}${when(e.title, e.day)}.`, on: true, source: "bo-mon", day: e.day });
  }

  // --- Minh chứng có ngày diễn ra trong kỳ ---
  for (const e of src.evidence) {
    if (!inP(e.day)) continue;
    push({ key: `mc:${e.id}`, section: classify(e.title), text: `${clean(e.title)}${when(e.title, e.day)}.`, on: true, source: "minh-chung", day: e.day });
  }

  // --- VI. Phương hướng: dạy tiếp + lớp bắt đầu tháng sau ---
  const nextSessions = mine.filter((s) => inNext(s.date) && !off(s));
  if (nextSessions.length) {
    const sem = semesterLabel(nextSessions[0].semester, nextSessions[0].term);
    push({ key: "next:day", section: "VI", text: `Tiếp tục giảng dạy các lớp ${sem ? `${sem} ` : ""}theo thời khóa biểu; hoàn thiện bài giảng, học liệu và cập nhật lên LMS cho các lớp chưa bắt đầu.`, on: true, source: "so-lop", day: "0a" });
    const starting = [...later.values()].filter((s) => inNext(s.date)).sort((a, b) => a.date.localeCompare(b.date));
    if (starting.length) {
      const parts = starting.map((s) => `${s.course} (lớp ${s.section_code}) từ ${dmy(s.date)}`);
      push({ key: "next:bat-dau", section: "VI", text: `Bắt đầu giảng dạy: ${parts.join("; ")}.`, on: true, source: "so-lop", day: "0b" });
    }
  }

  return { lines: sortLines(lines), skippedSessions };
}

function courseParts(list: SrcSession[]): string[] {
  const byCourse = groupBy(list, (s) => s.course);
  return [...byCourse].map(([course, ss]) => {
    const classes = [...new Map(ss.map((s) => [s.class_id, s])).values()].sort((a, b) => a.section_code.localeCompare(b.section_code));
    const online = ss.every((s) => /tr[uự]c tuy[eế]n|online|\blms\d*/i.test(s.room ?? "")) ? ", trực tuyến" : "";
    const labels = [...new Set(classes.map((c) => c.label?.trim() ?? ""))];
    const label = classes.length > 1 && labels.length === 1 && labels[0] && labels[0].length <= 12 ? ` – ${labels[0]}` : "";
    const cls = classes.length > 1 ? `${n2(classes.length)} lớp ${classes.map((c) => c.section_code).join(", ")}${label}` : `lớp ${classes[0].section_code}`;
    const nos = [...new Set(ss.map((s) => s.no))];
    const count = ss.length === classes.length && nos.length === 1 ? `buổi ${nos[0]}` : `${n2(ss.length)} buổi`;
    return `${course} (${cls}${online}) ${count} ngày ${fmtDays(ss.map((s) => s.date))}`;
  });
}

function groupBy<T>(list: T[], key: (t: T) => string): Map<string, T[]> {
  const m = new Map<string, T[]>();
  for (const t of list) m.set(key(t), [...(m.get(key(t)) ?? []), t]);
  return m;
}

const clean = (s: string) => upperFirst(s.replace(/^[\s\-–•*]+/, "").replace(/[\s.;]+$/, "").replace(/\s+/g, " "));
const upperFirst = (s: string) => (s ? s[0].toLocaleUpperCase("vi-VN") + s.slice(1) : s);
/** Tiêu đề đã ghi ngày (vd "Từ ngày 25 – 26/11/2026") thì không thêm ngày nữa. */
const hasDate = (s: string) => /\b\d{1,2}\s*\/\s*\d{1,2}\b/.test(s);
const when = (title: string, day: string, extra = "") => (hasDate(title) ? (extra ? ` (${extra.replace(/^, /, "")})` : "") : ` (${dmy(day)}${extra})`);
/** Viết thường chữ đầu khi ghép sau "Hoàn tất", "Tham gia" (giữ nguyên tên viết tắt như NCKH, UFM). */
const lowerFirst = (s: string) => {
  const [a, b] = [...s];
  const isUp = (c?: string) => !!c && c !== c.toLowerCase();
  const isLow = (c?: string) => !!c && c !== c.toUpperCase();
  return isUp(a) && isLow(b) ? a.toLowerCase() + s.slice(a.length) : s;
};

const ORDER: Record<SectionId, number> = { I: 1, II: 2, III: 3, IV: 4, V: 5, VI: 6 };
export function sortLines(lines: ReportLine[]): ReportLine[] {
  return [...lines].sort((a, b) => ORDER[a.section] - ORDER[b.section] || (a.day ?? "").localeCompare(b.day ?? ""));
}

// ===== Bản sửa tay (giữ trên máy) =====

export type ReportHeader = { org: string; unit: string; place: string; signer: string };
export type ReportEdits = {
  /** Sửa trên dòng tự tạo, theo key. */
  edits: Record<string, { text?: string; on?: boolean; section?: SectionId }>;
  /** Dòng tự thêm. */
  manual: ReportLine[];
  /** Thứ tự dòng theo key (sau khi đổi chỗ). */
  order: string[];
};
export const emptyEdits = (): ReportEdits => ({ edits: {}, manual: [], order: [] });

/** Ghép dòng tự tạo + bản sửa tay + dòng tự thêm, theo thứ tự đã đổi. */
export function applyEdits(auto: ReportLine[], e: ReportEdits): ReportLine[] {
  const merged = [
    ...auto.map((l) => ({ ...l, ...(e.edits[l.key] ?? {}) })),
    ...e.manual,
  ];
  const pos = new Map(e.order.map((k, i) => [k, i]));
  const base = new Map(merged.map((l, i) => [l.key, i]));
  return merged.sort((a, b) => {
    const s = ORDER[a.section] - ORDER[b.section];
    if (s) return s;
    const pa = pos.get(a.key), pb = pos.get(b.key);
    if (pa != null && pb != null) return pa - pb;
    return base.get(a.key)! - base.get(b.key)!;
  });
}

const PREFIX = "solop.workreport.";
export function loadEdits(month: string): ReportEdits {
  try {
    const raw = typeof localStorage !== "undefined" ? localStorage.getItem(PREFIX + month) : null;
    if (raw) return { ...emptyEdits(), ...JSON.parse(raw) };
  } catch {}
  return emptyEdits();
}
export function saveEdits(month: string, e: ReportEdits) {
  localStorage.setItem(PREFIX + month, JSON.stringify(e));
}
export function clearEdits(month: string) {
  localStorage.removeItem(PREFIX + month);
}

const HEADER_KEY = "solop.workreport.header";
export function loadHeader(fallback: ReportHeader): ReportHeader {
  try {
    const raw = localStorage.getItem(HEADER_KEY);
    if (raw) return { ...fallback, ...JSON.parse(raw) };
  } catch {}
  return fallback;
}
export function saveHeader(h: ReportHeader) {
  localStorage.setItem(HEADER_KEY, JSON.stringify(h));
}

/** "Trường Đại học Hùng Vương TP.HCM" → "TRƯỜNG ĐẠI HỌC HÙNG VƯƠNG THÀNH PHỐ HỒ CHÍ MINH". */
export function orgHeading(school: string): string {
  return school.replace(/\bTP\.?\s*HCM\b|\bTP\.?\s*Hồ Chí Minh\b/i, "Thành phố Hồ Chí Minh").toLocaleUpperCase("vi-VN").trim();
}

/** Bản chữ thường (để chép). */
export function reportText(month: string, lines: ReportLine[], h: ReportHeader): string {
  const p = reportPeriod(month);
  const [y, m] = month.split("-");
  const out = [`BÁO CÁO CÔNG TÁC THÁNG ${Number(m)} NĂM ${y}`, `(Từ ngày ${dmy(p.from)} đến ngày ${dmy(p.to)})`, ""];
  for (const s of SECTIONS) {
    out.push(`${s.id}. ${sectionTitle(s.id, month)}`);
    const ls = lines.filter((l) => l.on && l.section === s.id && l.text.trim());
    out.push(...(ls.length ? ls.map((l) => `- ${l.text.trim()}`) : ["- Không có."]));
  }
  out.push("", "NGƯỜI BÁO CÁO", h.signer);
  return out.join("\n");
}

export function sectionTitle(id: SectionId, month: string): string {
  const s = SECTIONS.find((x) => x.id === id)!;
  if (id !== "VI") return s.title;
  const [y, m] = nextMonth(month).split("-");
  return `${s.title} ${m}/${y}`;
}

// ===== Đọc dữ liệu (theo quyền của người đang đăng nhập, không có SQL mới) =====

const vnDay = (ts: string | null | undefined) => (ts ? new Date(ts).toLocaleString("sv-SE", { timeZone: "Asia/Ho_Chi_Minh" }).slice(0, 10) : null);
const lo = (d: string) => new Date(`${d}T00:00:00+07:00`).toISOString();
const hi = (d: string) => new Date(`${d}T23:59:59.999+07:00`).toISOString();
export const isReminderTitle = (t: string) => /^n[oộ]p b[aá]o c[aá]o c[oô]ng t[aá]c th[aá]ng/i.test(t);

async function soft<T>(p: PromiseLike<{ data: unknown; error: { message: string; code?: string } | null }>, map: (rows: never[]) => T[]): Promise<T[]> {
  const r = await p;
  if (r.error) {
    if (isMissingObject(r.error)) return [];
    throw r.error;
  }
  return map((r.data ?? []) as never[]);
}

export async function fetchReportSources(month: string, userId: string): Promise<ReportSources> {
  const p = reportPeriod(month);
  const sFrom = addDays(p.from, -150), sTo = addDays(p.to, 125);
  type SRow = { date: string; no: number; note: string | null; room: string | null; class_id: string;
    schedule: { room: string | null } | null;
    class: { section_code: string; label: string | null; school: string | null; course: { name: string } | null; semester: { code: string | null; term: string | null; teacher_id: string } | null } | null };
  type IRow = { id: string; kind: "task" | "event"; title: string; status?: string; starts_at: string | null; done_at: string | null; created_at: string; in_report?: boolean; type_id?: string | null; source: string };

  const [sessions, events, itemsRaw, types, deptTasks, deptEvents, evidence] = await Promise.all([
    soft<SrcSession>(
      sb().from("sessions")
        .select("date, no, note, room, class_id, schedule:class_schedules(room), class:classes!inner(section_code, label, school, course:courses(name), semester:semesters!inner(code, term, teacher_id))")
        .eq("class.semester.teacher_id", userId)
        .gte("date", sFrom).lte("date", sTo).order("date").limit(3000),
      (rows: SRow[]) => rows.filter((r) => r.class).map((r) => ({
        date: r.date, no: r.no, note: r.note, room: r.room ?? r.schedule?.room ?? null, class_id: r.class_id,
        section_code: r.class!.section_code, label: r.class!.label, school: r.class!.school, course: r.class!.course?.name ?? "",
        semester: r.class!.semester?.code ?? null, term: r.class!.semester?.term ?? null,
      })),
    ),
    soft<SrcEvent>(
      sb().from("calendar_events").select("id, title, starts_at, location, feed:calendar_feeds(name)")
        .gte("starts_at", lo(p.from)).lte("starts_at", hi(p.next.to)).order("starts_at").limit(1000),
      (rows: { id: string; title: string; starts_at: string; location: string | null; feed: { name: string } | null }[]) =>
        rows.map((r) => ({ id: r.id, title: r.title ?? "", day: vnDay(r.starts_at)!, location: r.location, feed: r.feed?.name ?? null })),
    ),
    soft<IRow>(
      sb().from("my_items").select("id, kind, title, status, starts_at, done_at, created_at, in_report, type_id, source")
        .lte("created_at", hi(p.next.to))
        .or(`done_at.is.null,done_at.gte.${lo(p.from)}`)
        .order("created_at").limit(1500),
      (rows: IRow[]) => rows,
    ),
    soft<{ id: string; name: string }>(sb().from("my_item_types").select("id, name"), (rows: { id: string; name: string }[]) => rows),
    soft<SrcDeptTask>(
      sb().from("dept_tasks")
        .select("id, title, status, due_at, completed_at, departments(name), task_categories(name), dept_task_assignees!inner(user_id)")
        .eq("dept_task_assignees.user_id", userId)
        .or(`status.neq.done,completed_at.gte.${lo(p.from)}`)
        .limit(500),
      (rows: { id: string; title: string; status: string; due_at: string | null; completed_at: string | null; departments: { name: string } | null; task_categories: { name: string } | null }[]) =>
        rows.map((r) => ({ id: r.id, title: r.title, status: r.status, due_day: vnDay(r.due_at), done_day: vnDay(r.completed_at), category: r.task_categories?.name ?? null, department: r.departments?.name ?? "" })),
    ),
    soft<SrcDeptEvent>(
      sb().from("dept_events").select("id, title, kind, starts_at, participants")
        .gte("starts_at", lo(p.from)).lte("starts_at", hi(p.next.to)).limit(500),
      (rows: { id: string; title: string; kind: string | null; starts_at: string; participants: string[] | null }[]) =>
        rows.filter((r) => !r.participants?.length || r.participants.includes(userId))
          .map((r) => ({ id: r.id, title: r.title, kind: r.kind, day: vnDay(r.starts_at)! })),
    ),
    soft<SrcEvidence>(
      sb().from("evidence").select("id, title, category, happened_on").gte("happened_on", p.from).lte("happened_on", p.to).limit(500),
      (rows: { id: string; title: string; category: string | null; happened_on: string }[]) =>
        rows.map((r) => ({ id: r.id, title: r.title, category: r.category, day: r.happened_on })),
    ),
  ]);
  const typeName = new Map(types.map((t) => [t.id, t.name]));
  const items: SrcItem[] = itemsRaw.map((i) => ({
    id: i.id, kind: i.kind, title: i.title, status: i.status ?? (i.done_at ? "done" : "todo"),
    day: vnDay(i.starts_at), done_day: vnDay(i.done_at), created_day: vnDay(i.created_at)!,
    in_report: !!i.in_report, type: i.type_id ? typeName.get(i.type_id) ?? null : null, source: i.source,
  }));
  // Việc tạo từ lời mời Outlook trùng với sự kiện lịch → bỏ bản ở lịch.
  const itemKeys = new Set(items.filter((i) => i.kind === "event").map((i) => `${i.day}|${norm(i.title)}`));
  return {
    sessions, items, deptTasks, deptEvents, evidence,
    events: events.filter((e) => !itemKeys.has(`${e.day}|${norm(e.title)}`)),
  };
}
