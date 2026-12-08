"use client";
// Bảng điểm sửa trực tiếp. Ô sửa được: nhóm TT/CK, %TT/%CK, điểm khuyến khích, điểm trừ,
// và điểm nhóm (khung "Điểm nhóm"). GK/CK hiện ngay bằng compute.ts (cùng công thức với
// v_grades), sau đó đồng bộ lại từ database.
import { Download, FileSpreadsheet, X } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { computeGrade, type GradeResult } from "@/lib/grading/compute";
import { withDefaults } from "@/lib/grading/config";
import { fmt } from "@/lib/grading/words";
import { exportDetailCsv, exportDetailXlsx, exportGradeSheet } from "@/lib/export";
import { sb, viError } from "@/lib/supabase/client";
import { n, type ClassRow, type Enrollment, type GradeRow, type Group, type GroupKind } from "@/lib/types";
import { Badge, Button, Card, cx, ErrorText, FloatingDock, Input } from "./ui";

type Props = {
  cls: ClassRow & { semesters?: { code: string } | null };
  enrollments: Enrollment[];
  setEnrollments: (f: (e: Enrollment[]) => Enrollment[]) => void;
  groups: Group[];
  setGroups: (f: (g: Group[]) => Group[]) => void;
  grades: Map<string, GradeRow>;
  reloadGrades: () => Promise<void>;
  reloadGroups: () => Promise<void>;
};

type NumField = "tt_pct" | "ck_pct" | "bonus_kk" | "minus_pts";

const COLS = ["ttg", "ttp", "ckg", "ckp", "kk", "minus"] as const;

function parseNum(s: string): number | null | "bad" {
  const t = s.trim().replace(",", ".");
  if (t === "") return null;
  const v = Number(t);
  return Number.isFinite(v) ? v : "bad";
}

/**
 * Ô nhập kiểu Excel: Enter/↓ xuống dòng, ↑ lên dòng, Tab/Shift+Tab sang ô bên, Esc huỷ.
 * Tự lưu khi rời ô; lưu xong loé viền xanh ngọc, lỗi thì viền đỏ hồng và trả giá trị cũ.
 */
function CellInput({ id, value, onCommit, className = "", placeholder, align = "right", label }: {
  id: string;
  value: string;
  onCommit: (v: string) => Promise<boolean>;
  className?: string;
  placeholder?: string;
  align?: "left" | "right";
  label: string;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const [flash, setFlash] = useState<"ok" | "err" | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const shown = draft ?? value;
  async function commit() {
    if (draft === null) return;
    const v = draft;
    if (v.trim() === value.trim()) return setDraft(null);
    const ok = await onCommit(v); // giữ chữ vừa gõ cho tới khi lưu xong (không nháy giá trị cũ)
    setDraft(null);
    clearTimeout(timer.current);
    setFlash(ok ? "ok" : "err");
    timer.current = setTimeout(() => setFlash(null), ok ? 900 : 1800);
  }
  function move(el: HTMLInputElement, dRow: number, dCol: number) {
    let next: HTMLInputElement | null | undefined;
    if (dRow) {
      const [r, c] = id.split(":");
      next = document.querySelector<HTMLInputElement>(`[data-cell="${Number(r) + dRow}:${c}"]`);
    } else {
      const all = Array.from(el.closest("table")?.querySelectorAll<HTMLInputElement>("input[data-cell]") ?? []);
      next = all[all.indexOf(el) + dCol];
    }
    if (next) next.focus();
    else el.blur();
  }
  return (
    <input
      data-cell={id}
      aria-label={label}
      value={shown}
      placeholder={placeholder}
      onFocus={(e) => {
        setDraft(value);
        e.currentTarget.select();
      }}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          setDraft(null);
          e.currentTarget.blur();
        } else if (e.key === "Enter" || e.key === "ArrowDown" || e.key === "ArrowUp") {
          e.preventDefault();
          move(e.currentTarget, e.key === "ArrowUp" ? -1 : 1, 0);
        } else if (e.key === "Tab") {
          e.preventDefault();
          move(e.currentTarget, 0, e.shiftKey ? -1 : 1);
        }
      }}
      inputMode={align === "right" ? "decimal" : "text"}
      className={cx(
        "w-full rounded-md border border-transparent bg-transparent px-1.5 py-1 text-slate-50 outline-none placeholder:text-slate-600 hover:border-white/20 focus:border-cyan-400/70 focus:bg-cyan-400/10",
        align === "right" && "text-right tabular-nums",
        flash === "ok" && "cell-saved",
        flash === "err" && "ring-2 ring-rose-400/70",
        className,
      )}
    />
  );
}

export function GradeGrid({ cls, enrollments, setEnrollments, groups, setGroups, grades, reloadGrades, reloadGroups }: Props) {
  const [q, setQ] = useState("");
  const [err, setErr] = useState("");
  const [saving, setSaving] = useState(0);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const g = useMemo(() => withDefaults(cls.grading), [cls.grading]);
  const groupById = useMemo(() => new Map(groups.map((x) => [x.id, x])), [groups]);

  const rows = useMemo(() => {
    const list = enrollments.map((e) => {
      const db = grades.get(e.id);
      const tt = e.tt_group_id ? groupById.get(e.tt_group_id) : undefined;
      const ck = e.ck_group_id ? groupById.get(e.ck_group_id) : undefined;
      const r: GradeResult = computeGrade(g, {
        sessionTotal: cls.session_total,
        heldMarked: db?.sessions_held ?? 0,
        present: db?.present_n ?? 0,
        late: db?.late_n ?? 0,
        early: db?.early_n ?? 0,
        leave: db?.absent_ok ?? 0,
        bonusPts: n(db?.bonus_pts) ?? 0,
        minusPts: n(e.minus_pts) ?? 0,
        bonusKk: n(e.bonus_kk) ?? 0,
        bt: n(db?.bt),
        ttGroupScore: n(tt?.score),
        ttPct: n(e.tt_pct),
        ckGroupScore: n(ck?.score),
        ckPct: n(e.ck_pct),
      });
      return { e, db, tt, ck, r };
    });
    const needle = q.trim().toLowerCase();
    return needle
      ? list.filter(({ e, tt, ck }) =>
          [e.students.student_code, e.students.full_name, tt?.name, ck?.name].some((s) => s?.toLowerCase().includes(needle)),
        )
      : list;
  }, [enrollments, grades, groupById, g, cls.session_total, q]);

  const stats = useMemo(() => {
    const gks = rows.map((x) => x.r.gk).filter((v) => v != null);
    return {
      avgGk: gks.length ? gks.reduce((a, b) => a + b, 0) / gks.length : null,
      fail: rows.filter((x) => x.r.status === "Rớt môn").length,
      warn: rows.filter((x) => x.r.status === "Cải thiện chuyên cần").length,
      noCk: rows.filter((x) => x.r.ck == null).length,
    };
  }, [rows]);

  async function run<T>(f: () => Promise<T>): Promise<T | undefined> {
    setSaving((s) => s + 1);
    setErr("");
    try {
      return await f();
    } catch (e) {
      setErr(viError(e));
      return undefined;
    } finally {
      setSaving((s) => s - 1);
    }
  }

  async function saveNum(e: Enrollment, field: NumField, raw: string): Promise<boolean> {
    const v = parseNum(raw);
    const isPct = field === "tt_pct" || field === "ck_pct";
    if (v === "bad" || (v != null && (v < 0 || (isPct && v > 100) || (field === "bonus_kk" && v > 10)))) {
      setErr(isPct ? "% đóng góp phải từ 0 đến 100 (để trống = 100%)." : "Giá trị không hợp lệ.");
      return false;
    }
    const value = v ?? (isPct ? null : 0);
    const before = e[field];
    setEnrollments((list) => list.map((x) => (x.id === e.id ? { ...x, [field]: value } : x))); // optimistic
    const ok = await run(async () => {
      const { error } = await sb().from("enrollments").update({ [field]: value }).eq("id", e.id);
      if (error) throw error;
      return true;
    });
    if (!ok) setEnrollments((list) => list.map((x) => (x.id === e.id ? { ...x, [field]: before } : x)));
    else reloadGrades();
    return !!ok;
  }

  async function saveGroup(e: Enrollment, kind: GroupKind, raw: string): Promise<boolean> {
    const id = await run(async () => {
      const { data, error } = await sb().rpc("set_group", { p_enrollment: e.id, p_kind: kind, p_name: raw });
      if (error) throw error;
      return (data as string | null) ?? null;
    });
    if (id === undefined) return false;
    const key = kind === "TT" ? "tt_group_id" : "ck_group_id";
    if (id && !groupById.has(id)) await reloadGroups();
    setEnrollments((list) => list.map((x) => (x.id === e.id ? { ...x, [key]: id } : x)));
    reloadGrades();
    return true;
  }

  async function saveGroupField(gr: Group, field: "score" | "topic", raw: string): Promise<boolean> {
    let value: number | string | null;
    if (field === "score") {
      const v = parseNum(raw);
      if (v === "bad" || (v != null && (v < 0 || v > 10))) {
        setErr("Điểm nhóm phải từ 0 đến 10.");
        return false;
      }
      value = v;
    } else value = raw.trim() || null;
    const before = gr[field];
    setGroups((list) => list.map((x) => (x.id === gr.id ? { ...x, [field]: value } : x)));
    const ok = await run(async () => {
      const { error } = await sb().from("class_groups").update({ [field]: value }).eq("id", gr.id);
      if (error) throw error;
      return true;
    });
    if (!ok) setGroups((list) => list.map((x) => (x.id === gr.id ? { ...x, [field]: before } : x)));
    else if (field === "score") reloadGrades();
    return !!ok;
  }

  function doExport() {
    exportGradeSheet({
      courseName: cls.courses?.name ?? "",
      sectionCode: cls.section_code,
      semester: cls.semesters?.code ?? "",
      school: cls.school ?? "",
      rows: rows.map(({ e, ck, r }) => ({
        mssv: e.students.student_code,
        name: e.students.full_name,
        ckGroup: ck?.name ?? "",
        gk: r.gk,
        ck: r.ck,
        note: r.status === "Rớt môn" ? "Cấm thi" : "",
      })),
    });
  }

  function detailRows() {
    return rows
      .filter(({ e }) => selected.has(e.id))
      .map(({ e, db, tt, ck, r }) => ({
        MSSV: e.students.student_code,
        "Họ tên": e.students.full_name,
        "Có mặt": db ? `${db.present_n}/${r.held}` : "",
        "Vắng P": r.absentOk,
        "Vắng KP": r.absentKo,
        TX: r.tx,
        "Nhóm TT": tt?.name ?? "",
        "%TT": n(e.tt_pct),
        TT: r.tt,
        BT: r.bt,
        KK: n(e.bonus_kk),
        GK: r.gk,
        "Nhóm CK": ck?.name ?? "",
        "%CK": n(e.ck_pct),
        CK: r.ck,
        "Chuyên cần": r.status ?? "",
      }));
  }
  const visibleIds = rows.map((x) => x.e.id);
  const allOn = visibleIds.length > 0 && visibleIds.every((id) => selected.has(id));
  const toggle = (id: string) =>
    setSelected((s) => {
      const t = new Set(s);
      if (t.has(id)) t.delete(id);
      else t.add(id);
      return t;
    });

  const members = (gr: Group) => enrollments.filter((e) => (gr.kind === "TT" ? e.tt_group_id : e.ck_group_id) === gr.id).length;
  const sortedGroups = (kind: GroupKind) =>
    groups
      .filter((x) => x.kind === kind)
      .sort((a, b) => a.name.localeCompare(b.name, "vi", { numeric: true }));
  const statusTone = (s: string | null) => (s === "Rớt môn" ? "red" : s === "Cải thiện chuyên cần" ? "amber" : "green");

  return (
    <div className={cx("space-y-4", selected.size > 0 && "pb-20")}>
      <div className="flex flex-wrap items-center gap-3">
        <div className="w-64">
          <Input placeholder="Tìm MSSV, tên, nhóm…" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <div className="flex flex-wrap gap-2 text-sm">
          <Badge>{rows.length} sinh viên</Badge>
          {stats.avgGk != null && <Badge tone="blue">GK trung bình {fmt(stats.avgGk, 2)}</Badge>}
          {stats.fail > 0 && <Badge tone="red">{stats.fail} cấm thi</Badge>}
          {stats.warn > 0 && <Badge tone="amber">{stats.warn} cần cải thiện chuyên cần</Badge>}
          {stats.noCk > 0 && <Badge>{stats.noCk} chưa có điểm CK</Badge>}
        </div>
        <div className="ml-auto flex items-center gap-3">
          <span className={cx("text-xs", saving > 0 ? "text-amber-200" : "text-emerald-300")} aria-live="polite">{saving > 0 ? "Đang lưu…" : "✓ Đã lưu"}</span>
          <Button variant="secondary" onClick={doExport} disabled={rows.length === 0}>
            <FileSpreadsheet size={16} /> Xuất phiếu điểm (Excel)
          </Button>
        </div>
      </div>
      <ErrorText>{err}</ErrorText>

      <Card dense className="overflow-hidden">
        <div className="max-h-[70dvh] overflow-auto">
          <table className="w-full min-w-[1140px] border-collapse text-sm text-slate-50">
            <thead className="sticky top-0 z-10 bg-galaxy-panel text-xs text-slate-300">
              <tr>
                <th className="w-8 px-2 py-2">
                  <input type="checkbox" aria-label="Chọn tất cả sinh viên đang hiện" checked={allOn} className="accent-cyan-400"
                    onChange={() => setSelected((s) => {
                      const t = new Set(s);
                      visibleIds.forEach((id) => (allOn ? t.delete(id) : t.add(id)));
                      return t;
                    })} />
                </th>
                <th className="px-2 py-2 text-right">#</th>
                <th className="px-2 py-2 text-left">MSSV</th>
                <th className="sticky left-0 bg-galaxy-panel px-2 py-2 text-left">Họ tên</th>
                <th className="px-2 py-2" title="Số buổi có mặt / số buổi đã học">Có mặt</th>
                <th className="px-2 py-2" title="Vắng có phép / không phép">Vắng P/KP</th>
                <th className="px-2 py-2" title="Điểm cộng từ đơn">Cộng</th>
                <th className="w-20 bg-cyan-400/[0.07] px-2 py-2 text-cyan-100" title="Điểm trừ nhập tay">Trừ ✎</th>
                <th className="px-2 py-2">TX</th>
                <th className="w-24 bg-cyan-400/[0.07] px-2 py-2 text-cyan-100">Nhóm TT ✎</th>
                <th className="w-16 bg-cyan-400/[0.07] px-2 py-2 text-cyan-100">%TT ✎</th>
                <th className="px-2 py-2">TT</th>
                <th className="px-2 py-2" title="Trung bình điểm bài tập">BT</th>
                <th className="w-16 bg-cyan-400/[0.07] px-2 py-2 text-cyan-100" title="Điểm khuyến khích">KK ✎</th>
                <th className="px-2 py-2 font-semibold text-slate-50">GK</th>
                <th className="w-24 bg-cyan-400/[0.07] px-2 py-2 text-cyan-100">Nhóm CK ✎</th>
                <th className="w-16 bg-cyan-400/[0.07] px-2 py-2 text-cyan-100">%CK ✎</th>
                <th className="px-2 py-2 font-semibold text-slate-50">CK</th>
                <th className="px-2 py-2 text-left">Chuyên cần</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ e, db, tt, ck, r }, i) => (
                <tr key={e.id} className={cx("border-t border-white/[0.06] hover:bg-white/[0.04]", selected.has(e.id) && "bg-violet-500/[0.12]")}>
                  <td className="px-2 py-0.5 text-center">
                    <input type="checkbox" aria-label={`Chọn ${e.students.full_name}`} checked={selected.has(e.id)} onChange={() => toggle(e.id)} className="accent-cyan-400" />
                  </td>
                  <td className="px-2 py-0.5 text-right text-slate-400 tabular-nums">{i + 1}</td>
                  <td className="px-2 py-0.5 font-mono text-xs">{e.students.student_code}</td>
                  <td className="sticky left-0 bg-galaxy-panel px-2 py-0.5 whitespace-nowrap">{e.students.full_name}</td>
                  <td className="px-2 py-0.5 text-center tabular-nums">{db ? `${db.present_n}/${r.held}` : ""}</td>
                  <td className="px-2 py-0.5 text-center tabular-nums">{r.absent ? `${r.absentOk}/${r.absentKo}` : "–"}</td>
                  <td className="px-2 py-0.5 text-right tabular-nums">{n(db?.bonus_pts) ? fmt(n(db?.bonus_pts), 1) : ""}</td>
                  <td className="bg-cyan-400/[0.04] px-0.5">
                    <CellInput label={`Trừ – ${e.students.full_name}`} id={`${i}:${COLS[5]}`} value={n(e.minus_pts) ? String(n(e.minus_pts)).replace(".", ",") : ""} onCommit={(v) => saveNum(e, "minus_pts", v)} />
                  </td>
                  <td className="px-2 py-0.5 text-right tabular-nums">{fmt(r.tx, 2)}</td>
                  <td className="bg-cyan-400/[0.04] px-0.5">
                    <CellInput label={`Nhóm TT – ${e.students.full_name}`} id={`${i}:${COLS[0]}`} align="left" value={tt?.name.replace(/^Nhóm /, "") ?? ""} onCommit={(v) => saveGroup(e, "TT", v)} />
                  </td>
                  <td className="bg-cyan-400/[0.04] px-0.5">
                    <CellInput label={`%TT – ${e.students.full_name}`} id={`${i}:${COLS[1]}`} placeholder="100" value={e.tt_pct == null ? "" : String(n(e.tt_pct))} onCommit={(v) => saveNum(e, "tt_pct", v)} />
                  </td>
                  <td className="px-2 py-0.5 text-right tabular-nums">{fmt(r.tt, 2)}</td>
                  <td className="px-2 py-0.5 text-right tabular-nums">{fmt(r.bt, 2)}</td>
                  <td className="bg-cyan-400/[0.04] px-0.5">
                    <CellInput label={`KK – ${e.students.full_name}`} id={`${i}:${COLS[4]}`} value={n(e.bonus_kk) ? String(n(e.bonus_kk)).replace(".", ",") : ""} onCommit={(v) => saveNum(e, "bonus_kk", v)} />
                  </td>
                  <td className="px-2 py-0.5 text-right font-semibold tabular-nums">{fmt(r.gk)}</td>
                  <td className="bg-cyan-400/[0.04] px-0.5">
                    <CellInput label={`Nhóm CK – ${e.students.full_name}`} id={`${i}:${COLS[2]}`} align="left" value={ck?.name.replace(/^Nhóm /, "") ?? ""} onCommit={(v) => saveGroup(e, "CK", v)} />
                  </td>
                  <td className="bg-cyan-400/[0.04] px-0.5">
                    <CellInput label={`%CK – ${e.students.full_name}`} id={`${i}:${COLS[3]}`} placeholder={g.ck_pct_trong ? "100" : "0"} value={e.ck_pct == null ? "" : String(n(e.ck_pct))} onCommit={(v) => saveNum(e, "ck_pct", v)} />
                  </td>
                  <td className="px-2 py-0.5 text-right font-semibold tabular-nums">{fmt(r.ck)}</td>
                  <td className="px-2 py-0.5">{r.status && <Badge tone={statusTone(r.status)}>{r.status}</Badge>}</td>
                </tr>
              ))}
              {rows.length === 0 && (
                <tr>
                  <td colSpan={19} className="p-6 text-center text-slate-400">Chưa có sinh viên. Vào tab “Sinh viên” để nhập danh sách.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>
      <p className="text-xs text-slate-400">
        Ô có dấu ✎ sửa được: bấm vào ô, gõ, Enter để lưu và xuống dòng, Tab sang ô bên cạnh, Esc để huỷ. Nhóm gõ số (vd. 7). %TT/%CK để trống = 100%.
      </p>

      <div className="grid gap-4 lg:grid-cols-2">
        {(["TT", "CK"] as const).map((kind) => (
          <Card key={kind} dense className="p-4">
            <h3 className="font-semibold">{kind === "TT" ? "Điểm nhóm thuyết trình" : "Điểm tiểu luận cuối kỳ"}</h3>
            {sortedGroups(kind).length === 0 ? (
              <p className="mt-2 text-sm text-slate-400">Chưa có nhóm. Gõ số nhóm vào cột “Nhóm {kind}” ở bảng trên để tạo nhóm.</p>
            ) : (
              <table className="mt-2 w-full text-sm">
                <thead className="text-xs text-slate-400">
                  <tr>
                    <th className="py-1 text-left">Nhóm</th>
                    <th className="py-1 text-left">Đề tài</th>
                    <th className="py-1 text-right">SV</th>
                    <th className="w-20 py-1 text-right">Điểm ✎</th>
                  </tr>
                </thead>
                <tbody>
                  {sortedGroups(kind).map((gr, i) => (
                    <tr key={gr.id} className="border-t border-white/[0.06]">
                      <td className="py-0.5 whitespace-nowrap">{gr.name}</td>
                      <td className="py-0.5">
                        <CellInput label={`Đề tài ${gr.name}`} id={`${i}:topic${kind}`} align="left" value={gr.topic ?? ""} placeholder="Đề tài…" onCommit={(v) => saveGroupField(gr, "topic", v)} />
                      </td>
                      <td className="py-0.5 text-right text-slate-400 tabular-nums">{members(gr)}</td>
                      <td className="bg-cyan-400/[0.04] py-0.5">
                        <CellInput label={`Điểm ${gr.name}`} id={`${i}:score${kind}`} value={gr.score == null ? "" : String(n(gr.score)).replace(".", ",")} onCommit={(v) => saveGroupField(gr, "score", v)} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Card>
        ))}
      </div>
      <FloatingDock show={selected.size > 0} label={<>Đã chọn <b className="tabular-nums">{selected.size}</b> sinh viên</>}>
        <Button variant="ghost" onClick={() => exportDetailXlsx(cls.section_code, detailRows())}>
          <FileSpreadsheet size={16} /> Xuất Excel
        </Button>
        <Button variant="ghost" onClick={() => exportDetailCsv(cls.section_code, detailRows())}>
          <Download size={16} /> Xuất CSV
        </Button>
        <Button variant="ghost" onClick={() => setSelected(new Set())} aria-label="Bỏ chọn tất cả">
          <X size={16} /> Bỏ chọn
        </Button>
      </FloatingDock>
    </div>
  );
}
