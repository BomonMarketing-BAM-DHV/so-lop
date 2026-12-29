"use client";
// Hoạt động không cần nộp bài (28/12/2026): giảng viên chấm mức tham gia từng bạn bằng 3 nút màu
// Có tham gia (xanh lá) · Tích cực (xanh ngọc) · Đỉnh (xanh dương). Bấm lại đúng mức = bỏ chấm.
// Lưu vào submissions.level (0050); không đổi thành điểm.
import { Search, Sparkles } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { countLevels, LEVELS, asLevel, toggleLevel, type Level } from "@/lib/participation";
import { COLOR_CLS } from "@/lib/tracker";
import { sb, viError } from "@/lib/supabase/client";
import { fetchAllRows } from "@/lib/supabase/fetch-all";
import type { Enrollment } from "@/lib/types";
import { AttachmentList, type Assignment } from "./assignments-tab";
import { Button, Card, cx, ErrorText, Input, Spinner } from "./ui";

type Filter = "all" | "none" | Level;

export function ParticipationPanel({ a, enrollments, onChanged }: { a: Assignment; enrollments: Enrollment[]; onChanged: () => void }) {
  const [levels, setLevels] = useState<Map<string, Level>>(new Map());
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const { data, error } = await fetchAllRows<{ enrollment_id: string; level: unknown }>(() =>
      sb().from("submissions").select("enrollment_id, level").eq("assignment_id", a.id).not("level", "is", null).order("enrollment_id"),
    );
    if (error) return setErr(viError(error));
    const m = new Map<string, Level>();
    for (const r of data) {
      const l = asLevel(r.level);
      if (l) m.set(r.enrollment_id, l);
    }
    setLevels(m);
  }, [a.id]);

  useEffect(() => {
    Promise.resolve().then(load).finally(() => setLoading(false));
  }, [load]);

  const ids = useMemo(() => enrollments.map((e) => e.id), [enrollments]);
  const stats = useMemo(() => countLevels(levels, ids), [levels, ids]);
  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    return enrollments.filter((e) => {
      const l = levels.get(e.id) ?? null;
      if (filter === "none" ? l !== null : filter !== "all" && l !== filter) return false;
      return !t || e.students.full_name.toLowerCase().includes(t) || e.students.student_code.toLowerCase().includes(t);
    });
  }, [enrollments, levels, q, filter]);

  async function save(list: Enrollment[], level: Level | null) {
    if (!list.length) return;
    setErr("");
    const before = new Map(levels);
    setLevels((m) => {
      const n = new Map(m);
      for (const e of list) if (level) n.set(e.id, level); else n.delete(e.id);
      return n;
    });
    const { error } = await sb().from("submissions").upsert(
      list.map((e) => ({ assignment_id: a.id, enrollment_id: e.id, level })),
      { onConflict: "assignment_id,enrollment_id" },
    );
    if (error) {
      setLevels(before);
      setErr(viError(error));
      return;
    }
    onChanged();
  }

  async function fillRest() {
    const rest = enrollments.filter((e) => !levels.has(e.id));
    if (!rest.length) return;
    setBusy(true);
    await save(rest, 1);
    setBusy(false);
  }

  const chip = (k: Filter, label: string, n: number, color?: string) => (
    <button key={String(k)} type="button" role="tab" aria-selected={filter === k} onClick={() => setFilter(filter === k ? "all" : k)}
      className={cx("inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs ring-1 ring-inset",
        filter === k ? "bg-violet-500/30 text-violet-50 ring-violet-300/40" : "text-slate-200 ring-white/15 hover:bg-white/[0.06]")}>
      {color && <span className={cx("inline-block h-2.5 w-2.5 rounded-full", color)} aria-hidden />}
      {label} <b className="tabular-nums">{n}</b>
    </button>
  );

  return (
    <Card dense className="overflow-hidden">
      <div className="space-y-2 border-b border-white/10 px-4 py-3">
        <div className="flex flex-wrap items-start gap-2">
          <div className="mr-auto min-w-0">
            <div className="text-xs text-slate-400">Hoạt động {a.no} · Không cần nộp bài · chấm mức tham gia</div>
            <h3 className="font-semibold text-slate-50">{a.title}</h3>
          </div>
          <Button variant="secondary" className="px-2.5 py-1 text-xs" disabled={busy || stats.none === 0} onClick={fillRest}
            title="Các bạn chưa chấm thành Có tham gia; sau đó bấm từng bạn tích cực / đỉnh">
            <Sparkles size={14} /> Còn lại: Có tham gia ({stats.none})
          </Button>
        </div>
        {a.description && <p className="whitespace-pre-wrap text-sm text-slate-200">{a.description}</p>}
        <AttachmentList files={a.attachments} onError={setErr} />
        <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Lọc theo mức tham gia">
          {chip("all", "Tất cả", enrollments.length)}
          {LEVELS.map((l) => chip(l.v, l.label, stats.by[l.v], COLOR_CLS[l.color]))}
          {chip("none", "Chưa chấm", stats.none, "ring-1 ring-inset ring-slate-400/60")}
          <label className="relative ml-auto">
            <Search size={14} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tìm tên / MSSV" aria-label="Tìm sinh viên" className="w-48 py-1 pl-8 text-sm" />
          </label>
        </div>
      </div>
      {err && <div className="px-4 pt-3"><ErrorText>{err}</ErrorText></div>}
      {loading ? (
        <Spinner />
      ) : (
        <ul className="max-h-[65dvh] divide-y divide-white/[0.06] overflow-auto">
          {shown.map((e, i) => {
            const cur = levels.get(e.id) ?? null;
            return (
              <li key={e.id} className="flex flex-wrap items-center gap-x-3 gap-y-1.5 px-4 py-2">
                <span className="w-7 shrink-0 text-right text-xs tabular-nums text-slate-400">{i + 1}</span>
                <span className="min-w-0 flex-1 basis-40">
                  <span className="block truncate text-sm font-medium">{e.students.full_name}</span>
                  <span className="block font-mono text-xs text-slate-400">{e.students.student_code}</span>
                </span>
                <span className="flex shrink-0 gap-1.5" role="group" aria-label={`Mức tham gia của ${e.students.full_name}`}>
                  {LEVELS.map((l) => {
                    const on = cur === l.v;
                    return (
                      <button key={l.v} type="button" aria-pressed={on} onClick={() => save([e], toggleLevel(cur, l.v))}
                        className={cx("min-h-9 w-[5.75rem] rounded-lg border px-2 text-xs font-medium transition-colors",
                          on ? cx(COLOR_CLS[l.color], "border-transparent shadow-sm") : "border-white/25 bg-white/[0.02] text-slate-300 hover:border-[#0f766e]/55")}>
                        {l.label}
                      </button>
                    );
                  })}
                </span>
              </li>
            );
          })}
          {shown.length === 0 && <li className="p-6 text-center text-sm text-slate-400">{enrollments.length ? "Không có bạn nào ở mục này." : "Lớp chưa có sinh viên."}</li>}
        </ul>
      )}
      <p className="border-t border-white/10 px-4 py-2 text-xs text-slate-400">
        Bấm lại đúng mức để bỏ chấm. Mức tham gia chỉ để theo dõi, không đổi thành điểm.{a.published ? " Sinh viên thấy mức của mình ở Cổng sinh viên." : ""}
      </p>
    </Card>
  );
}
