// Lịch nghỉ / bù (0043): mỗi buổi đã báo nghỉ, dạy bù, đổi phòng, đổi giờ, kèm trạng thái gốc.
// Thời khoá biểu vẽ buổi nghỉ ở ngày gốc (gạch ngang) để không lẫn với lịch trường đồng bộ về; trang /lich/nghi-bu để xem, sửa, huỷ.
import type { AgendaItem } from "./agenda";
import { sb } from "./supabase/client";
import { isMissingObject } from "./system-status";

export type MoveKind = "nghi" | "doi_phong" | "doi_gio";
export type SessionMove = {
  id: string;
  session_id: string;
  class_id: string;
  section_code: string;
  course_name: string | null;
  session_no: number;
  kind: MoveKind;
  reason: string | null;
  source: "ai" | "tay";
  created_at: string;
  updated_at: string;
  orig_date: string | null;
  orig_start_time: string | null;
  orig_end_time: string | null;
  orig_period_from: number | null;
  orig_period_to: number | null;
  orig_room: string | null;
  new_date: string | null;
  new_start_time: string | null;
  new_end_time: string | null;
  new_period_from: number | null;
  new_period_to: number | null;
  new_room: string | null;
  note: string | null;
  attendance_n: number;
};

export type MovePatch = {
  date?: string | null;
  room?: string | null;
  start_time?: string | null;
  end_time?: string | null;
  period_from?: number | null;
  period_to?: number | null;
  note?: string | null;
};

/** "cho_bu": nghỉ, chưa có ngày bù · "da_bu": nghỉ, đã xếp ngày bù · "doi_phong" / "doi_gio": cùng ngày, đổi phòng / giờ. */
export type MoveStatus = "cho_bu" | "da_bu" | "doi_phong" | "doi_gio";
export function moveStatus(m: Pick<SessionMove, "kind" | "orig_date" | "new_date">): MoveStatus {
  if (m.kind === "nghi" || (m.new_date ?? null) !== (m.orig_date ?? null)) return m.new_date ? "da_bu" : "cho_bu";
  return m.kind;
}
export const STATUS_LABEL: Record<MoveStatus, string> = {
  cho_bu: "Nghỉ, chờ bù",
  da_bu: "Nghỉ, đã có lịch bù",
  doi_phong: "Đổi phòng",
  doi_gio: "Đổi giờ",
};

const dm = (d: string | null) => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}` : "?");
export const noteNghi = (orig: string | null) => `Nghỉ ${dm(orig)}, chưa có lịch bù`;
export const noteBu = (orig: string | null) => `Dạy bù cho buổi nghỉ ${dm(orig)}`;

/** Chưa chạy 0043 → null (trang báo cần nâng cấp, lịch vẫn hiện như cũ). */
export async function fetchMoves(from: string | null = null, to: string | null = null): Promise<SessionMove[] | null> {
  const { data, error } = await sb().rpc("my_session_moves", { p_from: from, p_to: to });
  if (error) {
    if (isMissingObject(error)) return null;
    throw error;
  }
  return (data ?? []) as SessionMove[];
}

/** Sửa buổi + ghi trạng thái gốc. Database chưa có 0043 thì sửa thẳng buổi như trước (không có lịch sử). */
export async function applyMove(sessionId: string, kind: MoveKind, patch: MovePatch, reason: string | null, source: "ai" | "tay" = "tay") {
  const { error } = await sb().rpc("session_move_apply", {
    p_session: sessionId, p_kind: kind, p_patch: patch, p_reason: reason, p_source: source,
  });
  if (!error) return;
  if (!isMissingObject(error)) throw error;
  const { error: e2 } = await sb().from("sessions").update(patch).eq("id", sessionId);
  if (e2) throw e2;
}

export async function undoMove(id: string) {
  const { error } = await sb().rpc("session_move_undo", { p_move: id });
  if (error) throw error;
}

/** Buổi nghỉ → mục "cancel" vẽ ở ngày gốc (trong khoảng from..to); buổi bù được đánh dấu makeup_of. */
export function mergeMoves(items: AgendaItem[], moves: SessionMove[], from: string, to: string): AgendaItem[] {
  if (!moves.length) return items;
  const bySession = new Map(moves.map((m) => [`${m.class_id}:${m.session_no}`, m]));
  const marked = items.map((it) => {
    if (it.kind !== "session") return it;
    const m = bySession.get(`${it.class_id}:${it.session_no}`);
    const st = m ? moveStatus(m) : null;
    return m && st === "da_bu" ? { ...it, makeup_of: m.orig_date } : it;
  });
  const extra = moves
    .filter((m) => m.orig_date && m.orig_date >= from && m.orig_date <= to && m.orig_date !== m.new_date)
    .map((m): AgendaItem => ({
      kind: "cancel", at_date: m.orig_date!, start_time: m.orig_start_time, end_time: m.orig_end_time,
      period_from: m.orig_period_from, period_to: m.orig_period_to, room: m.orig_room,
      class_id: m.class_id, section_code: m.section_code, course_name: m.course_name ?? "", session_no: m.session_no,
      assignment_id: m.id, title: m.reason, due_at: null, submitted: null, total: null, makeup_date: m.new_date,
    }));
  return [...marked, ...extra];
}
