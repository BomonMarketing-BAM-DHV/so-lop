// Mẫu điểm danh riêng của lớp (0035, cột classes.tracker + bảng tracker_marks), gộp vào tab Điểm danh (22/12/2026).
// Giảng viên tự đặt các cột lặp lại ở MỖI buổi: trạng thái (vd Có mặt / Nghỉ có phép / Nghỉ không phép),
// mức theo màu (vd 3 mức hoạt động), hoặc ghi chú.
// Cột trạng thái có cờ `att` = cột điểm danh: app tự ghi bảng attendance (có mặt / vắng) từ các cột này
// (`derivePresent`), nên điểm danh vẫn vào công thức điểm cũ như trước, không đổi công thức.

export type TrackerColor = "emerald" | "teal" | "sky" | "blue" | "violet" | "amber" | "orange" | "yellow" | "rose" | "slate";
export const TRACKER_COLORS: { v: TrackerColor; label: string }[] = [
  { v: "emerald", label: "Xanh lá" },
  { v: "teal", label: "Xanh ngọc" },
  { v: "blue", label: "Xanh dương" },
  { v: "sky", label: "Xanh da trời" },
  { v: "violet", label: "Tím" },
  { v: "amber", label: "Vàng cam" },
  { v: "orange", label: "Cam" },
  { v: "yellow", label: "Vàng" },
  { v: "rose", label: "Đỏ" },
  { v: "slate", label: "Xám" },
];
/** Màu nền / chữ cho ô (giao diện sáng). */
export const COLOR_CLS: Record<TrackerColor, string> = {
  emerald: "bg-[#16a34a] text-[#fff]",
  teal: "bg-[#0d9488] text-[#fff]",
  sky: "bg-[#0ea5e9] text-[#fff]",
  blue: "bg-[#2563eb] text-[#fff]",
  violet: "bg-[#7c3aed] text-[#fff]",
  amber: "bg-[#f59e0b] text-[#fff]",
  orange: "bg-[#ea580c] text-[#fff]",
  // Vàng sáng: chữ tối để đủ tương phản.
  yellow: "bg-[#facc15] text-[#1f2937]",
  rose: "bg-[#e11d48] text-[#fff]",
  slate: "bg-[#64748b] text-[#fff]",
};

export type TrackerKind = "state" | "level" | "note";
/** present: lựa chọn này tính là có mặt (chỉ dùng ở cột điểm danh). */
export type TrackerOption = { v: string; label: string; color: TrackerColor; present?: boolean };
/** att: cột điểm danh (chỉ cột trạng thái), ghi kèm vào bảng attendance. */
export type TrackerCol = { id: string; label: string; kind: TrackerKind; options?: TrackerOption[]; att?: boolean };
/** rule: lớp có ≥ 2 cột điểm danh thì tính có mặt khi "all" = không lần nào vắng, "any" = có mặt ít nhất 1 lần. */
/** v: 2 = cấu hình từ khi có cột điểm danh (22/12/2026); thiếu v = mẫu cũ của Sổ theo dõi, tự nhận cột "Có mặt" là cột điểm danh. */
export type TrackerConfig = { cols: TrackerCol[]; rule?: "all" | "any"; v?: 2 };

export const MAX_COLS = 12;
export const MAX_OPTIONS = 8;
export const NOTE_MAX = 500;
const ID_RE = /^[a-z0-9_-]{1,20}$/;
const COLOR_SET = new Set<string>(TRACKER_COLORS.map((c) => c.v));

// Màu và thứ tự chuẩn điểm danh (thầy Kiên chốt 28/12/2026): Nghỉ không phép đỏ, Nghỉ có phép cam,
// Đi trễ / về sớm vàng, Có mặt xanh dương.
export const ATTEND: TrackerOption[] = [
  { v: "kp", label: "Nghỉ không phép", color: "rose", present: false },
  { v: "cp", label: "Nghỉ có phép", color: "orange", present: false },
  { v: "tre", label: "Đi trễ/về sớm", color: "yellow", present: true },
  { v: "cm", label: "Có mặt", color: "blue", present: true },
];
const ATTEND2: TrackerOption[] = [
  { v: "v", label: "Vắng", color: "rose", present: false },
  { v: "cm", label: "Có mặt", color: "blue", present: true },
];
/** Mức tham gia hoạt động (28/12/2026): Có tham gia xanh lá, Tích cực xanh ngọc, Đỉnh xanh dương. */
export const LEVEL3: TrackerOption[] = [
  { v: "m1", label: "Có tham gia", color: "emerald" },
  { v: "m2", label: "Tích cực", color: "teal" },
  { v: "m3", label: "Đỉnh", color: "blue" },
];
/** Mẫu cũ đặt tên mức theo màu: đổi sang tên mức tham gia khi đọc (lớp thầy Hải dùng mẫu này). */
const OLD_LEVEL_LABEL: Record<string, string> = { "Xanh lá": "Có tham gia", "Xanh ngọc": "Tích cực", "Xanh dương": "Đỉnh" };

const plain = (s: string) => ` ${s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[đĐ]/g, "d").toLowerCase().replace(/[^a-z0-9]+/g, " ")} `;
/**
 * Màu chuẩn của một lựa chọn điểm danh theo nhãn (không dấu), null = nhãn lạ, giữ màu giảng viên chọn.
 * Áp cho mọi lớp khi đọc mẫu, nên lớp cũ cũng đổi màu mà không cần sửa dữ liệu.
 */
export function standardAttColor(label: string): TrackerColor | null {
  const t = plain(label);
  if (t.includes(" khong phep ")) return "rose";
  if (t.includes(" co phep ")) return "orange";
  if (t.includes(" tre ") || t.includes(" som ")) return "yellow";
  if (t.trim() === "co mat" || t.trim() === "cm") return "blue";
  if (t.trim() === "vang" || t.trim() === "v") return "rose";
  return null;
}

/** Thứ tự hiển thị chuẩn của trạng thái điểm danh: không phép → có phép → trễ / sớm → có mặt; nhãn lạ xếp sau, giữ thứ tự cũ. */
const ATT_RANK: Partial<Record<TrackerColor, number>> = { rose: 0, orange: 1, yellow: 2, blue: 3 };
export const attRank = (label: string) => ATT_RANK[standardAttColor(label) ?? "slate"] ?? 9;
const byAttRank = (a: TrackerOption, b: TrackerOption) => attRank(a.label) - attRank(b.label);

/** Lựa chọn "có mặt" chính của cột điểm danh (ưu tiên "Có mặt", không lấy "Đi trễ/về sớm"). */
export function presentOption(col: TrackerCol): TrackerOption | undefined {
  const opts = col.options ?? [];
  return opts.find((o) => o.present && standardAttColor(o.label) === "blue") ?? opts.find((o) => o.present) ?? opts[0];
}
/** Lựa chọn "vắng chưa rõ lý do" của cột điểm danh (ưu tiên "Nghỉ không phép" / "Vắng"). */
export function absentOption(col: TrackerCol): TrackerOption | undefined {
  const abs = (col.options ?? []).filter((o) => o.present !== true);
  return abs.find((o) => standardAttColor(o.label) === "rose") ?? abs.at(-1);
}

/** Mẫu có sẵn. Mẫu đầu = yêu cầu của anh Hải (Kỹ năng khám phá bản thân, 5 buổi). */
export const ATTEND_SIMPLE: TrackerConfig = { cols: [{ id: "dd1", label: "Điểm danh", kind: "state", att: true, options: ATTEND2 }], rule: "all", v: 2 };
export const TRACKER_PRESETS: { key: string; name: string; hint: string; config: TrackerConfig }[] = [
  {
    key: "2dd-2hd-gc",
    name: "2 điểm danh + 2 hoạt động + ghi chú",
    hint: "Mỗi buổi: 2 cột điểm danh (Có mặt / Đi trễ, về sớm / Nghỉ có phép / Nghỉ không phép), 2 cột hoạt động 3 mức (Có tham gia, Tích cực, Đỉnh), 1 cột ghi chú.",
    config: {
      cols: [
        { id: "dd1", label: "Điểm danh 1", kind: "state", att: true, options: ATTEND },
        { id: "dd2", label: "Điểm danh 2", kind: "state", att: true, options: ATTEND },
        { id: "hd1", label: "Hoạt động 1", kind: "level", options: LEVEL3 },
        { id: "hd2", label: "Hoạt động 2", kind: "level", options: LEVEL3 },
        { id: "gc", label: "Ghi chú", kind: "note" },
      ],
      rule: "all",
      v: 2,
    },
  },
  {
    key: "1dd-gc",
    name: "1 điểm danh 4 trạng thái + ghi chú",
    hint: "Mỗi buổi: 1 cột điểm danh 4 trạng thái và 1 cột ghi chú.",
    config: { cols: [{ id: "dd1", label: "Điểm danh", kind: "state", att: true, options: ATTEND }, { id: "gc", label: "Ghi chú", kind: "note" }], rule: "all", v: 2 },
  },
  {
    key: "1dd-hd-gc",
    name: "Có mặt / Vắng + 1 hoạt động + ghi chú",
    hint: "Mỗi buổi: điểm danh Có mặt / Vắng, 1 cột hoạt động 3 mức (Có tham gia, Tích cực, Đỉnh), 1 cột ghi chú.",
    config: { cols: [ATTEND_SIMPLE.cols[0], { id: "hd1", label: "Hoạt động", kind: "level", options: LEVEL3 }, { id: "gc", label: "Ghi chú", kind: "note" }], rule: "all", v: 2 },
  },
];

/** Chuẩn hoá cấu hình (đọc từ database hoặc từ ô sửa): bỏ cột / lựa chọn hỏng, cắt độ dài, mã không trùng. */
export function cleanTracker(raw: unknown): TrackerConfig | null {
  if (!raw || typeof raw !== "object") return null;
  const list = (raw as { cols?: unknown }).cols;
  if (!Array.isArray(list)) return null;
  const seen = new Set<string>();
  const cols: TrackerCol[] = [];
  // Mẫu cũ (trước 22/12/2026) chưa có cờ điểm danh: cột trạng thái có lựa chọn "cm" (Có mặt) là cột điểm danh.
  const legacy = (raw as { v?: unknown }).v !== 2 && !list.some((c) => c && typeof c === "object" && (c as { att?: unknown }).att === true);
  for (const c of list) {
    if (!c || typeof c !== "object" || cols.length >= MAX_COLS) continue;
    let o = c as Record<string, unknown>;
    if (legacy && o.kind === "state" && Array.isArray(o.options) && o.options.some((p) => (p as { v?: unknown })?.v === "cm"))
      o = { ...o, att: true, options: o.options.map((p) => (p && typeof p === "object" ? { ...p, present: (p as { v?: unknown }).v === "cm" } : p)) };
    const kind = o.kind === "state" || o.kind === "level" || o.kind === "note" ? o.kind : null;
    const label = typeof o.label === "string" ? o.label.trim().slice(0, 40) : "";
    let id = typeof o.id === "string" && ID_RE.test(o.id) ? o.id : "";
    if (!kind || !label) continue;
    if (!id || seen.has(id)) id = nextId(seen);
    seen.add(id);
    if (kind === "note") {
      cols.push({ id, label, kind });
      continue;
    }
    const opts: TrackerOption[] = [];
    const vs = new Set<string>();
    for (const p of Array.isArray(o.options) ? o.options : []) {
      if (!p || typeof p !== "object" || opts.length >= MAX_OPTIONS) continue;
      const q = p as Record<string, unknown>;
      const l = typeof q.label === "string" ? q.label.trim().slice(0, 30) : "";
      if (!l) continue;
      let v = typeof q.v === "string" && ID_RE.test(q.v) ? q.v : "";
      if (!v || vs.has(v)) v = nextId(vs, "o");
      vs.add(v);
      let color = typeof q.color === "string" && COLOR_SET.has(q.color) ? (q.color as TrackerColor) : "slate";
      let label2 = l;
      if (kind === "state" && o.att === true) color = standardAttColor(l) ?? color;
      if (kind === "level" && OLD_LEVEL_LABEL[l]) label2 = OLD_LEVEL_LABEL[l];
      const opt: TrackerOption = { v, label: label2, color };
      if (kind === "state" && o.att === true) opt.present = q.present === true;
      opts.push(opt);
    }
    if (!opts.length) continue;
    const col: TrackerCol = { id, label, kind, options: opts };
    if (kind === "state" && o.att === true) {
      col.att = true;
      // Thứ tự chuẩn khi đọc (lớp cũ cũng đổi theo, không sửa dữ liệu): không phép, có phép, trễ / sớm, có mặt.
      opts.sort(byAttRank);
      // Cột điểm danh phải có ít nhất 1 lựa chọn "có mặt": không có thì coi lựa chọn đầu là có mặt.
      if (!opts.some((x) => x.present)) opts[0].present = true;
    }
    cols.push(col);
  }
  if (!cols.length) return null;
  const out: TrackerConfig = { cols, v: 2 };
  if (cols.some((c) => c.att)) out.rule = (raw as { rule?: unknown }).rule === "any" ? "any" : "all";
  return out;
}

/**
 * Đặt số lần điểm danh mỗi buổi (1 hoặc 2) trong ô thiết lập mẫu: thêm / bớt cột điểm danh, giữ các cột khác.
 * Bớt cột không xoá dữ liệu đã ghi (thêm lại cột cùng mã thì hiện lại).
 */
export function setAttCount(cols: TrackerCol[], n: 1 | 2): TrackerCol[] {
  const isAtt = (c: TrackerCol) => c.kind === "state" && !!c.att;
  let out = cols;
  if (!out.some(isAtt)) {
    const id = nextId(new Set(out.map((c) => c.id)), "dd");
    out = [{ id, label: "Điểm danh", kind: "state", att: true, options: structuredClone(ATTEND) }, ...out];
  }
  const att = out.filter(isAtt);
  if (att.length === n) return out;
  if (n === 1) {
    return out.filter((c) => !isAtt(c) || c === att[0])
      .map((c) => (c === att[0] && /^Điểm danh \d$/.test(c.label) ? { ...c, label: "Điểm danh" } : c));
  }
  if (att.length >= 2) return out.filter((c) => !isAtt(c) || c === att[0] || c === att[1]);
  const first = att[0];
  const second: TrackerCol = { ...structuredClone(first), id: nextId(new Set(out.map((c) => c.id)), "dd"), label: first.label === "Điểm danh" ? "Điểm danh 2" : `${first.label} 2` };
  const i = out.indexOf(first);
  return [...out.slice(0, i), first.label === "Điểm danh" ? { ...first, label: "Điểm danh 1" } : first, second, ...out.slice(i + 1)];
}

/** Các cột điểm danh của mẫu. */
export const attCols = (cfg: TrackerConfig | null | undefined) => (cfg?.cols ?? []).filter((c) => c.att);

/**
 * Có mặt hay vắng của 1 bạn ở 1 buổi, suy ra từ các cột điểm danh (null = chưa điểm danh cột nào).
 * "all": vắng nếu có 1 lần vắng; "any": có mặt nếu có 1 lần có mặt. Ô còn trống không tính.
 */
export function derivePresent(cfg: TrackerConfig, sessionId: string, enrollmentId: string, marks: MarkMap): boolean | null {
  const vals: boolean[] = [];
  for (const c of attCols(cfg)) {
    const o = optionOf(c, marks.get(markKey(sessionId, enrollmentId, c.id)));
    if (o) vals.push(o.present === true);
  }
  if (!vals.length) return null;
  return cfg.rule === "any" ? vals.some(Boolean) : vals.every(Boolean);
}

/**
 * Điểm danh có sẵn trong bảng attendance (QR, lớp trưởng, cách điểm danh cũ) mà sổ chưa có ô nào:
 * hiện vào cột điểm danh đầu (lựa chọn có mặt đầu tiên / vắng cuối cùng), để không phải điểm danh lại.
 */
export function attendanceToMark(cfg: TrackerConfig, present: boolean): { col: string; v: string } | null {
  const c = attCols(cfg)[0];
  // Vắng chưa rõ lý do: lấy lựa chọn vắng cuối (thường là "Nghỉ không phép"), không tự ghi thành "có phép".
  const o = c ? (present ? presentOption(c) : absentOption(c)) : undefined;
  return c && o ? { col: c.id, v: o.v } : null;
}

/** Nhãn ngắn trong ô: "Nghỉ có phép" → "NCP", "Có mặt" → "CM"; nhãn ≤ 4 ký tự giữ nguyên. */
export function shortLabel(label: string) {
  if (label.length <= 4) return label;
  return label.split(/\s+/).map((w) => w[0]?.toUpperCase() ?? "").join("").slice(0, 4);
}

export function nextId(used: Set<string>, prefix = "c"): string {
  for (let i = 1; ; i++) if (!used.has(`${prefix}${i}`)) return `${prefix}${i}`;
}

/**
 * Bấm vào ô trạng thái / mức: chưa có → lựa chọn 1 → 2 → … → trống.
 * Cột điểm danh bấm theo thứ tự dùng nhiều trước: Có mặt → Đi trễ/về sớm → Nghỉ có phép → Nghỉ không phép.
 */
export function cycleValue(col: TrackerCol, cur: string | undefined): string | null {
  const base = col.options ?? [];
  const known = base.filter((o) => attRank(o.label) < 9).sort((x, y) => attRank(y.label) - attRank(x.label));
  const opts = col.att ? [...known, ...base.filter((o) => attRank(o.label) === 9)] : base;
  if (!opts.length) return null;
  const i = cur ? opts.findIndex((o) => o.v === cur) : -1;
  return i + 1 < opts.length ? opts[i + 1].v : null;
}

export function optionOf(col: TrackerCol, v: string | undefined): TrackerOption | undefined {
  return v ? col.options?.find((o) => o.v === v) : undefined;
}

export type MarkMap = Map<string, string>; // khoá session|enrollment|col
export const markKey = (s: string, e: string, c: string) => `${s}|${e}|${c}`;

/** Đếm số lần từng lựa chọn của 1 cột trên mọi buổi (vd số buổi nghỉ không phép của 1 bạn). */
export function countByOption(col: TrackerCol, sessionIds: string[], enrollmentId: string, marks: MarkMap): Record<string, number> {
  const out: Record<string, number> = {};
  for (const s of sessionIds) {
    const v = marks.get(markKey(s, enrollmentId, col.id));
    if (v) out[v] = (out[v] ?? 0) + 1;
  }
  return out;
}

/** Bảng xuất Excel: mỗi buổi × mỗi cột một cột; ô là nhãn lựa chọn (vd "Mức 2") hoặc ghi chú. */
export function trackerSheet(
  cfg: TrackerConfig,
  sessions: { id: string; no: number; date: string | null }[],
  students: { id: string; code: string; name: string }[],
  marks: MarkMap,
): { header: string[]; rows: (string | number)[][] } {
  const header = ["STT", "MSSV", "Họ tên"];
  for (const s of sessions) for (const c of cfg.cols) header.push(`B${s.no} · ${c.label}`);
  const rows: (string | number)[][] = [];
  students.forEach((st, i) => {
    const row: (string | number)[] = [i + 1, st.code, st.name];
    for (const s of sessions)
      for (const c of cfg.cols) {
        const v = marks.get(markKey(s.id, st.id, c.id));
        const o = c.kind === "note" ? undefined : optionOf(c, v);
        row.push(c.kind === "note" ? v ?? "" : o?.label ?? "");
      }
    rows.push(row);
  });
  return { header, rows };
}
