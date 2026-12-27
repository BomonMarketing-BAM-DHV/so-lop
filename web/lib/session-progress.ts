// Tiến độ buổi dạy của một lớp (27/12/2026, thầy Kiên: "để biết lớp đó dạy tới buổi thứ mấy rồi", nhiều khi báo nghỉ / bù).
// Buổi nghỉ chờ bù: sessions.date null + session_moves.kind = 'nghi'. Buổi bù đã xếp: kind 'nghi' + có ngày (giữ số buổi cũ).
// Đã dạy = buổi có ngày trước hôm nay (buổi bù tính khi đã qua ngày bù).

export type ProgSession = { id?: string; no: number; date: string | null };
export type ProgMove = { session_id: string; kind: string };
export type SegState = "done" | "today" | "wait" | "makeup" | "todo";

export type SessionProgress = {
  taught: number;
  total: number;
  waiting: number[]; // số buổi nghỉ đang chờ bù
  next: { no: number; date: string; makeup: boolean } | null;
  segs: { no: number; state: SegState; date: string | null }[];
};

export function sessionProgress(sessions: ProgSession[], moves: ProgMove[] | null | undefined, sessionTotal: number, today: string): SessionProgress {
  const nghi = new Set((moves ?? []).filter((m) => m.kind === "nghi").map((m) => m.session_id));
  const byNo = new Map(sessions.map((s) => [s.no, s]));
  const total = Math.max(sessionTotal || 0, sessions.length, 1);
  const segs: SessionProgress["segs"] = [];
  const waiting: number[] = [];
  let taught = 0;
  for (let no = 1; no <= total; no++) {
    const s = byNo.get(no);
    const off = !!s?.id && nghi.has(s.id);
    let state: SegState = "todo";
    if (s?.date) {
      if (s.date < today) state = "done";
      else if (s.date === today) state = "today";
      else if (off) state = "makeup";
    } else if (off) state = "wait";
    if (state === "done") taught++;
    if (state === "wait") waiting.push(no);
    segs.push({ no, state, date: s?.date ?? null });
  }
  const up = sessions.filter((s) => s.date && s.date >= today).sort((a, b) => (a.date! < b.date! ? -1 : a.date! > b.date! ? 1 : a.no - b.no))[0];
  const next = up ? { no: up.no, date: up.date!, makeup: !!up.id && nghi.has(up.id) } : null;
  return { taught, total, waiting, next, segs };
}
