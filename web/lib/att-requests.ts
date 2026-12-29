// Nối Đơn từ (bảng requests: xin phép vắng / đi trễ / về sớm) với sổ điểm danh theo mẫu (tracker), 24/12/2026.
// - Giảng viên duyệt đơn → ô điểm danh của buổi trùng ngày đơn tự đổi sang lựa chọn tương ứng (vd "Vào trễ").
// - Giảng viên tự bấm "Vắng có phép" / "Vào trễ" / "Về sớm" trong sổ → app ghi kèm một đơn đã duyệt cùng ngày,
//   vì công thức điểm (v_grades) chỉ tính có phép / trễ / sớm theo đơn đã duyệt. Bỏ ô đó thì gỡ đơn app đã ghi.
// Lựa chọn nào là trễ / sớm / có phép: đoán theo nhãn giảng viên đặt (không dấu): "tre", "som", "co phep".
import { attCols, markKey, type MarkMap, type TrackerCol, type TrackerConfig } from "./tracker";

export type ReqKind = "leave" | "late" | "early";
export const REQ_KINDS: ReqKind[] = ["leave", "late", "early"];
/** Lý do của đơn do app tự ghi khi giảng viên bấm ô điểm danh (để biết đơn nào được gỡ khi đổi ô). */
export const AUTO_REASON = "Giảng viên ghi khi điểm danh";

const norm = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[đĐ]/g, "d").toLowerCase();

/** Lựa chọn điểm danh này ứng với loại đơn nào (null = không có đơn, vd Có mặt, Vắng không phép). */
export function reqKindOfLabel(label: string): ReqKind | null {
  const t = ` ${norm(label).replace(/[^a-z0-9]+/g, " ")} `;
  if (t.includes(" tre ")) return "late";
  if (t.includes(" som ")) return "early";
  if (t.includes(" co phep ") && !t.includes(" khong phep ")) return "leave";
  return null;
}

/**
 * Lựa chọn của 1 cột ứng với loại đơn (mã lựa chọn), hoặc undefined. Không có lựa chọn riêng cho về sớm / đi trễ
 * thì dùng lựa chọn chung "Đi trễ/về sớm" (mẫu có sẵn từ 28/12/2026).
 */
export function optionForKind(col: TrackerCol, kind: ReqKind): string | undefined {
  const exact = col.options?.find((o) => reqKindOfLabel(o.label) === kind)?.v;
  if (exact || kind === "leave") return exact;
  const word = kind === "late" ? " tre " : " som ";
  return col.options?.find((o) => ` ${norm(o.label).replace(/[^a-z0-9]+/g, " ")} `.includes(word))?.v;
}

/**
 * Duyệt đơn thì đổi những ô nào: xin phép vắng → mọi cột điểm danh; đi trễ → cột điểm danh đầu;
 * về sớm → cột điểm danh cuối. Cột không có lựa chọn tương ứng thì bỏ qua.
 */
export function cellsForRequest(cfg: TrackerConfig, kind: ReqKind): { col: string; v: string }[] {
  const att = attCols(cfg);
  if (!att.length) return [];
  const cols = kind === "leave" ? att : kind === "late" ? [att.find((c) => optionForKind(c, kind)) ?? att[0]] : [[...att].reverse().find((c) => optionForKind(c, kind)) ?? att[att.length - 1]];
  const out: { col: string; v: string }[] = [];
  for (const c of cols) {
    const v = optionForKind(c, kind);
    if (v) out.push({ col: c.id, v });
  }
  return out;
}

/** Các loại đơn mà ô điểm danh của 1 bạn ở 1 buổi đang thể hiện. */
export function kindsInMarks(cfg: TrackerConfig, sessionId: string, enrollmentId: string, marks: MarkMap): Set<ReqKind> {
  const out = new Set<ReqKind>();
  for (const c of attCols(cfg)) {
    const v = marks.get(markKey(sessionId, enrollmentId, c.id));
    const o = v ? c.options?.find((x) => x.v === v) : undefined;
    const k = o ? reqKindOfLabel(o.label) : null;
    if (k) out.add(k);
  }
  return out;
}

export type ReqLite = { id: string; type: string; status: string; reason: string | null };

/**
 * Đồng bộ đơn theo ô điểm danh vừa bấm (1 bạn, 1 ngày):
 * - loại đơn ô đang thể hiện mà chưa có đơn → ghi đơn đã duyệt (AUTO_REASON); có đơn chờ duyệt → duyệt luôn;
 * - đơn app tự ghi mà ô không còn thể hiện → gỡ. Đơn sinh viên gửi không bao giờ bị gỡ.
 */
export function planReqSync(implied: Set<ReqKind>, existing: ReqLite[]): { insert: ReqKind[]; approve: string[]; remove: string[] } {
  const live = existing.filter((r) => r.status === "pending" || r.status === "approved");
  const insert: ReqKind[] = [];
  const approve: string[] = [];
  for (const k of REQ_KINDS) {
    if (!implied.has(k)) continue;
    const ex = live.find((r) => r.type === k);
    if (!ex) insert.push(k);
    else if (ex.status === "pending") approve.push(ex.id);
  }
  const remove = live.filter((r) => REQ_KINDS.includes(r.type as ReqKind) && !implied.has(r.type as ReqKind) && r.status === "approved" && r.reason === AUTO_REASON).map((r) => r.id);
  return { insert, approve, remove };
}
