"use client";
// Cột "Chuyên cần" ở tab Sinh viên (24/12/2026): dãy chấm màu theo buổi + số buổi có mặt, cảnh báo vắng.
import { useEffect, useState } from "react";
import { sb } from "@/lib/supabase/client";
import { fetchAllRows } from "@/lib/supabase/fetch-all";
import { attCols, cleanTracker, markKey, type MarkMap } from "@/lib/tracker";
import { dotBackground, heldSessions, type AttSession, type AttSummary, type ClassAtt } from "@/lib/att-summary";
import { dmy } from "@/lib/schedule";
import { cx } from "./ui";

async function loadClassAtt(classId: string): Promise<ClassAtt> {
  const { data: ss, error } = await sb().from("sessions").select("id, no, date, counted").eq("class_id", classId).order("no");
  if (error) throw error;
  const sessions = (ss ?? []) as AttSession[];
  const ids = sessions.map((s) => s.id);
  const present = new Set<string>();
  const marks: MarkMap = new Map();
  // Database chưa có cột tracker (trước 0035) → chỉ dùng bảng attendance.
  const { data: tr, error: te } = await sb().from("classes").select("tracker").eq("id", classId).maybeSingle();
  const cfg = te ? null : cleanTracker((tr as { tracker: unknown } | null)?.tracker);
  if (ids.length) {
    type A = { session_id: string; enrollment_id: string };
    type M = { session_id: string; enrollment_id: string; col: string; value: string };
    const cols = attCols(cfg).map((c) => c.id);
    const [at, mk] = await Promise.all([
      fetchAllRows<A>(() => sb().from("attendance").select("session_id, enrollment_id").in("session_id", ids).eq("present", true).order("session_id").order("enrollment_id")),
      cols.length
        ? fetchAllRows<M>(() => sb().from("tracker_marks").select("session_id, enrollment_id, col, value").in("session_id", ids).in("col", cols).order("session_id").order("enrollment_id").order("col"))
        : Promise.resolve({ data: [] as M[], error: null }),
    ]);
    if (at.error) throw at.error;
    for (const a of at.data) present.add(`${a.session_id}|${a.enrollment_id}`);
    if (!mk.error) for (const m of mk.data) marks.set(markKey(m.session_id, m.enrollment_id, m.col), m.value);
  }
  return { sessions, present, cfg, marks, held: heldSessions(sessions, present) };
}

/** Điểm danh của lớp này và các lớp học ghép (theo id lớp). Chỉ đọc khi đang mở tab Sinh viên. */
export function useClassAtt(classIds: string[], enabled: boolean) {
  const key = [...new Set(classIds)].sort().join(",");
  const [data, setData] = useState<{ key: string; map: Map<string, ClassAtt> } | null>(null);
  const [err, setErr] = useState<unknown>(null);
  useEffect(() => {
    if (!enabled || !key) return;
    let live = true;
    Promise.all(key.split(",").map(async (id) => [id, await loadClassAtt(id)] as const))
      .then((rows) => { if (live) { setData({ key, map: new Map(rows) }); setErr(null); } })
      .catch((e) => { if (live) setErr(e); });
    return () => { live = false; };
  }, [key, enabled]);
  return { map: data?.key === key ? data.map : null, err };
}

const KIND_TEXT = { present: "", absent: "", pending: "Chưa điểm danh", future: "Chưa tới buổi" } as const;

function Dots({ s, size = "md" }: { s: AttSummary; size?: "sm" | "md" }) {
  const dim = size === "sm" ? "h-2 w-2" : "h-2.5 w-2.5";
  return (
    <span className="flex flex-wrap items-center gap-[3px]">
      {s.dots.map((d) => (
        <span
          key={d.sessionId}
          title={`Buổi ${d.no}${d.date ? ` · ${dmy(d.date)}` : ""}: ${d.label || KIND_TEXT[d.kind]}`}
          className={cx(
            "inline-block shrink-0 rounded-full",
            dim,
            d.kind === "pending" && "ring-1 ring-inset ring-slate-400/60",
            d.kind === "future" && "ring-1 ring-inset ring-slate-500/30",
          )}
          style={{ background: dotBackground(d.colors) }}
        />
      ))}
    </span>
  );
}

export type AttWarn = { tone: "rose" | "amber"; text: string; detail: string } | null;

/**
 * Ô Chuyên cần: "8/10 · 80%" + dãy chấm + cảnh báo. Bấm vào để mở danh sách từng buổi
 * (trên điện thoại không rê chuột được).
 */
export function AttendanceCell({ s, warn, compact }: { s: AttSummary | undefined; warn: AttWarn; compact?: boolean }) {
  const [open, setOpen] = useState(false);
  if (!s) return <span className="text-xs text-slate-500">…</span>;
  if (!s.dots.length) return <span className="text-xs text-slate-500">Lớp chưa có buổi học</span>;
  return (
    <div className="min-w-0">
      <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open}
        className="flex w-full min-w-0 flex-wrap items-center gap-x-2 gap-y-1 rounded-md text-left">
        <span className={cx("shrink-0 text-xs tabular-nums", warn?.tone === "rose" ? "font-semibold text-rose-300" : "text-slate-200")}>
          {s.held > 0 ? <>{s.present}/{s.held}<span className="text-slate-400"> · {s.pct}%</span></> : <span className="text-slate-400">Chưa điểm danh</span>}
        </span>
        <Dots s={s} size={compact ? "sm" : "md"} />
        {warn && (
          <span title={warn.detail} className={cx("shrink-0 rounded-full px-1.5 py-px text-[11px] font-medium ring-1 ring-inset",
            warn.tone === "rose" ? "bg-rose-500/15 text-rose-200 ring-rose-400/40" : "bg-amber-400/10 text-amber-200 ring-amber-300/30")}>
            {warn.text}
          </span>
        )}
      </button>
      {open && (
        <ul className="mt-1.5 space-y-0.5 rounded-lg bg-white/[0.03] p-2 text-xs text-slate-300 ring-1 ring-inset ring-white/10">
          {warn && <li className={warn.tone === "rose" ? "text-rose-200" : "text-amber-200"}>{warn.detail}</li>}
          {s.dots.filter((d) => d.kind !== "future").map((d) => (
            <li key={d.sessionId} className="flex items-center gap-2">
              <span className={cx("inline-block h-2 w-2 shrink-0 rounded-full", !d.colors.length && "ring-1 ring-inset ring-slate-400/60")} style={{ background: dotBackground(d.colors) }} />
              <span className="tabular-nums text-slate-400">Buổi {d.no}{d.date ? ` · ${dmy(d.date)}` : ""}</span>
              <span>{d.label}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
