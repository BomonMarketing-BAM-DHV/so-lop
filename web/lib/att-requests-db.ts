// Phần gọi database của att-requests.ts (chạy trên trình duyệt, quyền theo RLS của giảng viên chủ lớp).
import { AUTO_REASON, cellsForRequest, kindsInMarks, planReqSync, REQ_KINDS, type ReqKind, type ReqLite } from "./att-requests";
import { sb, viError } from "./supabase/client";
import { cleanTracker, derivePresent, markKey, type MarkMap, type TrackerConfig } from "./tracker";

type ReqForMark = { enrollment_id: string; type: string; for_date: string | null };

/**
 * Đơn vừa đổi trạng thái → cập nhật điểm danh buổi trùng ngày đơn.
 * Duyệt: ô điểm danh đổi sang lựa chọn tương ứng (lớp chưa có mẫu: có mặt khi trễ / về sớm, vắng khi xin phép).
 * Bỏ duyệt (từ chối / về chờ duyệt): gỡ đúng những ô app đã đặt theo đơn. Trả lỗi bằng chữ, "" = xong hoặc không có gì để đổi.
 */
export async function markFromRequest(classId: string, r: ReqForMark, approved: boolean): Promise<string> {
  if (!r.for_date || !REQ_KINDS.includes(r.type as ReqKind)) return "";
  const kind = r.type as ReqKind;
  const [cRes, sRes] = await Promise.all([
    sb().from("classes").select("tracker").eq("id", classId).maybeSingle(),
    sb().from("sessions").select("id").eq("class_id", classId).eq("date", r.for_date).order("no").limit(1),
  ]);
  const sid = (sRes.data as { id: string }[] | null)?.[0]?.id;
  if (!sid) return ""; // không có buổi học ngày đó: đơn vẫn tính vào điểm như trước
  const cfg = cRes.error ? null : cleanTracker((cRes.data as { tracker: unknown } | null)?.tracker);
  const now = new Date().toISOString();
  const e = r.enrollment_id;

  if (!cfg || !cfg.cols.some((c) => c.att)) {
    if (!approved) return "";
    const { error } = await sb().from("attendance").upsert({ session_id: sid, enrollment_id: e, present: kind !== "leave", source: "teacher", marked_at: now });
    return error ? viError(error) : "";
  }
  const cells = cellsForRequest(cfg, kind);
  if (!cells.length) return "";
  const { data, error } = await sb().from("tracker_marks").select("col, value").eq("session_id", sid).eq("enrollment_id", e);
  if (error) return viError(error);
  const marks: MarkMap = new Map((data as { col: string; value: string }[]).map((x) => [markKey(sid, e, x.col), x.value]));
  const put: { col: string; v: string }[] = [];
  const del: string[] = [];
  for (const c of cells) {
    const cur = marks.get(markKey(sid, e, c.col));
    if (approved && cur !== c.v) { put.push(c); marks.set(markKey(sid, e, c.col), c.v); }
    if (!approved && cur === c.v) { del.push(c.col); marks.delete(markKey(sid, e, c.col)); }
  }
  if (!put.length && !del.length) return "";
  let err = put.length
    ? (await sb().from("tracker_marks").upsert(put.map((c) => ({ session_id: sid, enrollment_id: e, col: c.col, value: c.v, updated_at: now })))).error
    : null;
  if (!err && del.length) err = (await sb().from("tracker_marks").delete().eq("session_id", sid).eq("enrollment_id", e).in("col", del)).error;
  if (err) return viError(err);
  const p = derivePresent(cfg, sid, e, marks);
  err = p === null
    ? (await sb().from("attendance").delete().eq("session_id", sid).eq("enrollment_id", e)).error
    : (await sb().from("attendance").upsert({ session_id: sid, enrollment_id: e, present: p, source: "teacher", marked_at: now })).error;
  return err ? viError(err) : "";
}

/**
 * Giảng viên vừa bấm ô điểm danh → ghi / duyệt / gỡ đơn cho khớp (xem planReqSync).
 * pairs: các bạn vừa đổi cột điểm danh, kèm ngày buổi học (buổi chưa có ngày thì bỏ qua).
 * Trả số đơn đã đổi và lỗi (nếu có).
 */
export async function syncRequestsFromMarks(classId: string, cfg: TrackerConfig, pairs: { s: string; e: string; date: string | null }[], marks: MarkMap): Promise<{ changed: number; error: string }> {
  const list = pairs.filter((p) => p.date);
  if (!list.length) return { changed: 0, error: "" };
  const { data, error } = await sb().from("requests").select("id, enrollment_id, type, for_date, status, reason")
    .eq("class_id", classId).in("enrollment_id", [...new Set(list.map((p) => p.e))]).in("for_date", [...new Set(list.map((p) => p.date!))]);
  if (error) return { changed: 0, error: viError(error) };
  const rows = data as (ReqLite & { enrollment_id: string; for_date: string })[];
  const ins: { class_id: string; enrollment_id: string; type: ReqKind; for_date: string; reason: string; status: "approved"; decided_at: string }[] = [];
  const approve: string[] = [];
  const remove: string[] = [];
  const now = new Date().toISOString();
  for (const p of list) {
    const plan = planReqSync(kindsInMarks(cfg, p.s, p.e, marks), rows.filter((r) => r.enrollment_id === p.e && r.for_date === p.date));
    for (const k of plan.insert) ins.push({ class_id: classId, enrollment_id: p.e, type: k, for_date: p.date!, reason: AUTO_REASON, status: "approved", decided_at: now });
    approve.push(...plan.approve);
    remove.push(...plan.remove);
  }
  if (ins.length) {
    const { error: e1 } = await sb().from("requests").insert(ins);
    if (e1) return { changed: 0, error: viError(e1) };
  }
  for (const id of approve) {
    const { error: e2 } = await sb().rpc("decide_request", { p_id: id, p_status: "approved" });
    if (e2) return { changed: ins.length, error: viError(e2) };
  }
  if (remove.length) {
    const { error: e3 } = await sb().from("requests").delete().in("id", remove);
    if (e3) return { changed: ins.length + approve.length, error: viError(e3) };
  }
  return { changed: ins.length + approve.length + remove.length, error: "" };
}
