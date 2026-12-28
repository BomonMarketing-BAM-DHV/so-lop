"use client";
// Điểm danh 1 buổi theo mẫu (24/12/2026): mỗi bạn một dòng, mỗi lựa chọn một nút có khung (bấm thẳng, không phải bấm vòng),
// thanh tóm tắt đếm từng trạng thái (bấm để lọc, đồng thời là chú thích), nút "Còn lại có mặt" nổi bật.
// Trên điện thoại nút hiện chữ tắt (CM, VKP…), từ màn hình vừa trở lên hiện đủ nhãn.
// Đơn trễ / sớm / xin phép của buổi này hiện ngay trên dòng của bạn đó, duyệt được tại chỗ.
// Mẫu nhiều cột (24/12/2026, theo ý thầy Kiên): các cột cùng loại xếp chồng thành một khối (vd Điểm danh 1 / Điểm danh 2
// một khối, Hoạt động 1 / Hoạt động 2 khối kế bên, Ghi chú bên phải). Nhãn cùng độ rộng, nút cùng loại cùng độ rộng,
// nên từ màn hình sm trở lên các nút thẳng hàng tuyệt đối giữa các bạn.
import { CheckCheck, Search, UserX } from "lucide-react";
import { useMemo, useState, type CSSProperties } from "react";
import { absentOption, attCols, COLOR_CLS, markKey, NOTE_MAX, optionOf, presentOption, shortLabel as short, type MarkMap, type TrackerCol, type TrackerConfig } from "@/lib/tracker";
import type { Enrollment } from "@/lib/types";
import type { SessionRow } from "./attendance-tab";
import { Button, Card, cx, Input } from "./ui";

export type SessionReq = { id: string; enrollment_id: string; type: "leave" | "late" | "early"; status: "pending" | "approved"; reason: string | null };
const REQ_TEXT = { leave: "Xin vắng có phép", late: "Xin vào trễ", early: "Xin về sớm" } as const;

type Cellset = { s: string; e: string; c: string; v: string | null }[];

export function SessionSheet({ cfg, session, enrollments, marks, qrSrc, reqs, absences, onSave, onApprove }: {
  cfg: TrackerConfig;
  session: SessionRow;
  enrollments: Enrollment[];
  marks: MarkMap;
  qrSrc: Set<string>;
  reqs: SessionReq[];
  absences: Map<string, number>;
  onSave: (cells: Cellset) => void;
  onApprove: (r: SessionReq) => void;
}) {
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<string>("all"); // "all" | "none" | mã lựa chọn của cột điểm danh đầu
  const att = useMemo(() => attCols(cfg), [cfg]);
  const main = att[0];
  const sid = session.id;
  const reqBy = useMemo(() => {
    const m = new Map<string, SessionReq[]>();
    for (const r of reqs) m.set(r.enrollment_id, [...(m.get(r.enrollment_id) ?? []), r]);
    return m;
  }, [reqs]);

  const counts = useMemo(() => {
    const out = new Map<string, number>();
    if (!main) return out;
    for (const e of enrollments) {
      const v = marks.get(markKey(sid, e.id, main.id)) ?? "none";
      out.set(v, (out.get(v) ?? 0) + 1);
    }
    return out;
  }, [main, enrollments, marks, sid]);

  const needle = q.trim().toLowerCase();
  const shown = enrollments.filter((e) => {
    if (needle && !e.students.full_name.toLowerCase().includes(needle) && !e.students.student_code.toLowerCase().includes(needle)) return false;
    if (filter === "all" || !main) return true;
    return (marks.get(markKey(sid, e.id, main.id)) ?? "none") === filter;
  });

  // Gom cột theo loại (trạng thái, mức, ghi chú) theo thứ tự xuất hiện; mỗi khối xếp chồng các cột cùng loại.
  const aligned = cfg.cols.length > 1;
  const blocks = useMemo(() => {
    const out: { kind: TrackerCol["kind"]; cols: TrackerCol[]; slots: number }[] = [];
    for (const c of cfg.cols) {
      let b = out.find((x) => x.kind === c.kind);
      if (!b) out.push((b = { kind: c.kind, cols: [], slots: 0 }));
      b.cols.push(c);
      b.slots = Math.max(b.slots, c.options?.length ?? 0);
    }
    return out;
  }, [cfg.cols]);

  const firstPresent = (c: TrackerCol) => presentOption(c) ?? c.options![0];
  // Buổi này đã có bạn tự quét QR: nút chính là "còn lại vắng", vì bạn có mặt đã tự điểm danh.
  const usedQr = enrollments.some((e) => qrSrc.has(`${sid}|${e.id}`));
  const rest = (c: TrackerCol) => enrollments.filter((e) => !marks.has(markKey(sid, e.id, c.id)));

  return (
    <Card dense className="overflow-hidden">
      <div className="sticky top-0 z-10 space-y-2 border-b border-white/10 bg-galaxy-panel p-3">
        {main && (
          <div className="-mx-3 flex gap-1.5 overflow-x-auto px-3 pb-0.5 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0" role="group" aria-label="Lọc theo trạng thái">
            <Chip on={filter === "all"} onClick={() => setFilter("all")} label="Tất cả" n={enrollments.length} />
            {main.options!.map((o) => (
              <Chip key={o.v} on={filter === o.v} onClick={() => setFilter(filter === o.v ? "all" : o.v)} label={o.label} code={short(o.label)} color={COLOR_CLS[o.color]} n={counts.get(o.v) ?? 0} />
            ))}
            <Chip on={filter === "none"} onClick={() => setFilter(filter === "none" ? "all" : "none")} label="Chưa điểm danh" n={counts.get("none") ?? 0} warn />
          </div>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[12rem] flex-1 sm:max-w-md">
            <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tìm tên hoặc MSSV" className="pl-8" aria-label="Tìm sinh viên" />
          </div>
          {att.map((c) => {
            const n = rest(c).length;
            const abs = absentOption(c);
            const suffix = att.length > 1 ? ` (${c.label})` : "";
            return (
              <div key={c.id} className="flex flex-wrap gap-2">
                <Button variant={usedQr ? "secondary" : "primary"} disabled={!n} onClick={() => onSave(rest(c).map((e) => ({ s: sid, e: e.id, c: c.id, v: firstPresent(c).v })))}
                  title={`Đánh dấu ${firstPresent(c).label} cho các bạn chưa điểm danh`}>
                  <CheckCheck size={16} /> Còn lại {firstPresent(c).label.toLowerCase()}{suffix}: {n}
                </Button>
                {/* Chiếu QR xong, các bạn chưa quét thường là vắng: ghi hẳn vào sổ (trước đây chỉ có nút "còn lại có mặt"). */}
                {abs && (
                  <Button variant={usedQr ? "primary" : "secondary"} disabled={!n}
                    onClick={() => {
                      if (!confirm(`Ghi "${abs.label}" cho ${n} bạn chưa điểm danh${suffix}? Bấm lại từng ô nếu có bạn ghi nhầm.`)) return;
                      onSave(rest(c).map((e) => ({ s: sid, e: e.id, c: c.id, v: abs.v })));
                    }}
                    title={`Đánh dấu ${abs.label} cho các bạn chưa điểm danh`}>
                    <UserX size={16} /> Còn lại {abs.label.toLowerCase()}{suffix}: {n}
                  </Button>
                )}
              </div>
            );
          })}
        </div>
      </div>

      <ul className="max-h-[70dvh] divide-y divide-white/[0.06] overflow-auto">
        {shown.map((e) => {
          const i = enrollments.indexOf(e);
          const abs = absences.get(e.id) ?? 0;
          const rq = reqBy.get(e.id) ?? [];
          const unmarked = main && !marks.has(markKey(sid, e.id, main.id));
          return (
            <li key={e.id} className={cx("flex flex-col gap-2 px-3 py-2 lg:flex-row lg:items-center", unmarked && "bg-amber-500/[0.04]")}>
              <div className={cx("flex min-w-0 items-start gap-2 lg:shrink-0", aligned ? "lg:w-56" : "lg:w-72")}>
                <span className="w-7 shrink-0 pt-0.5 text-right text-xs tabular-nums text-slate-400">{i + 1}</span>
                <div className="min-w-0">
                  <div className="truncate font-medium">{e.students.full_name}</div>
                  <div className="flex flex-wrap items-center gap-x-2 text-xs text-slate-400">
                    <span className="font-mono">{e.students.student_code}</span>
                    {abs > 0 && <span className="text-amber-300">đã vắng {abs}</span>}
                    {qrSrc.has(`${sid}|${e.id}`) && <span className="text-cyan-300">quét QR</span>}
                  </div>
                  {rq.map((r) => (
                    <div key={r.id} className="mt-1 flex flex-wrap items-center gap-1.5 text-xs">
                      <span className={cx("rounded-md px-1.5 py-0.5 font-medium ring-1 ring-inset", r.status === "pending" ? "bg-amber-500/15 text-amber-200 ring-amber-300/40" : "text-slate-300 ring-white/20")}
                        title={r.reason ?? undefined}>
                        {REQ_TEXT[r.type]}{r.status === "pending" ? " · chờ duyệt" : " · đã duyệt"}
                      </span>
                      {r.status === "pending" && (
                        <button onClick={() => onApprove(r)} className="tap rounded-md border border-[#0f766e]/60 px-1.5 py-0.5 font-medium text-[#0f766e] hover:bg-[#0f766e]/10">Duyệt</button>
                      )}
                    </div>
                  ))}
                </div>
              </div>
              {aligned ? (
                <div className="flex flex-wrap items-start gap-x-4 gap-y-2 pl-9 lg:pl-0">
                  {blocks.map((b) => (
                    <div key={b.kind} className="flex w-full flex-col gap-1.5 sm:w-auto">
                      {b.cols.map((c) => (
                        <ColPicker key={c.id} col={c} showLabel slots={b.slots} value={marks.get(markKey(sid, e.id, c.id))} who={e.students.full_name}
                          onSet={(v) => onSave([{ s: sid, e: e.id, c: c.id, v }])} />
                      ))}
                    </div>
                  ))}
                </div>
              ) : (
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2 pl-9 lg:pl-0">
                  {cfg.cols.map((c) => (
                    <ColPicker key={c.id} col={c} showLabel={false} value={marks.get(markKey(sid, e.id, c.id))} who={e.students.full_name}
                      onSet={(v) => onSave([{ s: sid, e: e.id, c: c.id, v }])} />
                  ))}
                </div>
              )}
            </li>
          );
        })}
        {shown.length === 0 && <li className="p-6 text-center text-sm text-slate-400">{enrollments.length ? "Không có bạn nào ở mục này." : "Lớp chưa có sinh viên."}</li>}
      </ul>
    </Card>
  );
}

function Chip({ on, onClick, label, code, color, n, warn }: { on: boolean; onClick: () => void; label: string; code?: string; color?: string; n: number; warn?: boolean }) {
  return (
    <button onClick={onClick} aria-pressed={on}
      className={cx("tap inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border px-2 py-1 text-xs",
        on ? "border-[#0f766e] bg-[#0f766e]/10 text-slate-100" : "border-white/20 text-slate-300 hover:border-[#0f766e]/55")}>
      {code && color && <span className={cx("rounded px-1 text-[10px] font-semibold", color)}>{code}</span>}
      <span>{label}</span>
      <b className={cx("tabular-nums", warn && n > 0 ? "text-amber-300" : "text-slate-100")}>{n}</b>
    </button>
  );
}

// Canh thẳng hàng (từ màn hình sm): nhãn rộng LABEL_W, nút trạng thái rộng BTN_W.state, nút mức rộng BTN_W.level,
// mỗi dòng của khối rộng = nhãn + `slots` nút (slots = số lựa chọn nhiều nhất trong khối). Ô ghi chú rộng BTN_W.note,
// nhãn "Ghi chú" chỉ để đọc màn hình (đã có chữ gợi ý trong ô).
const LABEL_W = "4.5rem";
const BTN_W = { state: "7rem", level: "6.25rem", note: "9rem" } as const;
const GAP = "0.25rem";

/** Một cột của 1 bạn: nút cho từng lựa chọn (bấm lại lựa chọn đang chọn = bỏ trống), hoặc ô ghi chú. */

function ColPicker({ col, value, who, showLabel, slots = 0, onSet }: { col: TrackerCol; value: string | undefined; who: string; showLabel: boolean; slots?: number; onSet: (v: string | null) => void }) {
  const al = showLabel;
  const head = showLabel && <span className="w-full whitespace-nowrap text-[11px] text-slate-400 sm:w-[var(--lw)] sm:shrink-0">{col.label}</span>;
  const vars = al
    ? ({ "--lw": LABEL_W, "--bw": BTN_W[col.kind], "--gw": `calc(${LABEL_W} + ${Math.max(1, slots)} * (${BTN_W[col.kind]} + ${GAP}))` } as CSSProperties)
    : undefined;
  if (col.kind === "note")
    return (
      <label style={vars} className={cx("flex w-full flex-wrap items-center gap-1", al ? "sm:flex-nowrap sm:w-auto" : "sm:w-auto")}>
        {al ? <span className="w-full whitespace-nowrap text-[11px] text-slate-400 sm:sr-only">{col.label}</span> : head}
        <Input key={value ?? ""} defaultValue={value ?? ""} maxLength={NOTE_MAX} aria-label={`${col.label}: ${who}`} placeholder="Ghi chú"
          className={cx("h-9 w-40 px-2 py-1 text-xs", al && "sm:w-[var(--bw)]")}
          onBlur={(ev) => { const v = ev.target.value.trim(); if (v !== (value ?? "")) onSet(v || null); }} />
      </label>
    );
  const cur = optionOf(col, value);
  return (
    <div style={vars} className={cx("flex w-full flex-wrap items-center gap-1", al ? "sm:w-[var(--gw)] sm:flex-nowrap" : "sm:w-auto")} role="group" aria-label={`${col.label}: ${who}`}>
      {head}
      {col.options!.map((o) => {
        const on = cur?.v === o.v;
        return (
          <button key={o.v} onClick={() => onSet(on ? null : o.v)} aria-pressed={on} title={o.label}
            aria-label={`${col.label}: ${o.label}`}
            className={cx("tap inline-flex h-9 min-w-[2.75rem] items-center justify-center gap-1 rounded-lg border px-2 text-xs font-semibold",
              al && "sm:w-[var(--bw)] sm:shrink-0 sm:whitespace-nowrap sm:px-1",
              on ? cx(COLOR_CLS[o.color], "border-transparent shadow-sm") : "border-white/25 bg-white/[0.02] text-slate-300 hover:border-[#0f766e]/55")}>
            {col.kind === "level" ? (
              <>
                <span className={cx("inline-block h-3 w-3 rounded-full", on ? "bg-[#fff]" : COLOR_CLS[o.color])} aria-hidden />
                <span className="hidden sm:inline">{o.label}</span>
              </>
            ) : (
              <>
                <span className="sm:hidden">{short(o.label)}</span>
                <span className="hidden sm:inline">{o.label}</span>
              </>
            )}
          </button>
        );
      })}
    </div>
  );
}
