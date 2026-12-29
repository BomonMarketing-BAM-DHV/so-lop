"use client";
// Bảng điểm sửa trực tiếp. Ô sửa được: nhóm TT/CK (chọn nhanh), %TT/%CK, điểm khuyến khích, điểm trừ.
// Điểm nhóm nhập ở "Quản lý nhóm". GK/CK hiện ngay bằng compute.ts (cùng công thức với v_grades),
// sau đó đồng bộ lại từ database.
import { memberCounts, splitTeams } from "@/lib/presentations";
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronRight, Download, FileSpreadsheet, Send, UsersRound, X } from "lucide-react";
import dynamic from "next/dynamic";
import { useMemo, useState } from "react";
import { computeGrade, type GradeResult } from "@/lib/grading/compute";
import { withDefaults } from "@/lib/grading/config";
import { fmt } from "@/lib/grading/words";
import { exportDetailCsv, exportDetailXlsx, exportGradeSheet } from "@/lib/export";
import { sb, viError } from "@/lib/supabase/client";
import { useAuth } from "./auth";
import { n, type ClassRow, type Enrollment, type GradeRow, type Group, type GroupKind } from "@/lib/types";
import { byGroupName, CellInput, groupNo, GroupSelect, parseNum } from "./grade-cells";
import { GroupManager } from "./group-manager";
import { HocGhepBadge } from "./hoc-ghep";
import { gradeFromRow, type HocGhep } from "@/lib/hoc-ghep";
import { Badge, Button, Card, cx, Dialog, ErrorText, FloatingDock, Input } from "./ui";
import type { ClassScore } from "@/lib/school-paste";
import { byVnName } from "@/lib/vn-name";

// Hộp "Đưa điểm sang cổng trường" chỉ tải khi bấm.
const SchoolPasteDialog = dynamic(() => import("./school-paste").then((m) => m.SchoolPasteDialog), { ssr: false });

type Props = {
  cls: ClassRow & { semesters?: { code: string } | null };
  enrollments: Enrollment[];
  setEnrollments: (f: (e: Enrollment[]) => Enrollment[]) => void;
  groups: Group[];
  setGroups: (f: (g: Group[]) => Group[]) => void;
  grades: Map<string, GradeRow>;
  /** Học ghép (0041): dòng "home" lấy nguyên số liệu từ lớp học ghép, không sửa ở đây. */
  hocGhep?: Map<string, HocGhep>;
  reloadGrades: () => Promise<void>;
  reloadGroups: () => Promise<void>;
  reloadEnrollments: () => Promise<void>;
  /** Lưu cờ Cổng sinh viên (classes.portal) — dùng cho "Sinh viên tự chọn nhóm" trong Quản lý nhóm. */
  onPortal?: (patch: Record<string, unknown>) => Promise<boolean>;
};

type NumField = "tt_pct" | "ck_pct" | "bonus_kk" | "minus_pts";
type SortKey = "mssv" | "name";

/** Mọi cột điểm: đúng 2 chữ số thập phân, dấu phẩy. */
const f2 = (v: number | null | undefined) => fmt(v, 2);
const SEP = "border-r border-white/10";

export function GradeGrid({ cls, enrollments, setEnrollments, groups, setGroups, grades, hocGhep, reloadGrades, reloadGroups, reloadEnrollments, onPortal }: Props) {
  const [fullBusy, setFullBusy] = useState(false);
  const { profile } = useAuth();
  const [q, setQ] = useState("");
  const [err, setErr] = useState("");
  const [saving, setSaving] = useState(0);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  // Mặc định ABC theo tên (28/12/2026); bấm MSSV để xếp theo mã.
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: "name", dir: 1 });
  const [managing, setManaging] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [toSchool, setToSchool] = useState(false);
  const g = useMemo(() => withDefaults(cls.grading), [cls.grading]);
  const groupById = useMemo(() => new Map(groups.map((x) => [x.id, x])), [groups]);
  // Chỉ dòng nhóm ("Nhóm N" hoặc đang có sinh viên); đề tài chưa giao nhóm không hiện thành nhóm để chọn (29/12/2026).
  const groupsOf = useMemo(() => {
    const counts = memberCounts(enrollments);
    return {
      TT: splitTeams(groups.filter((x) => x.kind === "TT"), counts).teams.sort(byGroupName),
      CK: splitTeams(groups.filter((x) => x.kind === "CK"), counts).teams.sort(byGroupName),
    };
  }, [groups, enrollments]);

  const allRows = useMemo(() => {
    const list = enrollments.map((e) => {
      const db = grades.get(e.id);
      const hg = hocGhep?.get(e.id);
      const lock = hg?.role === "home" ? hg.otherCode : null;
      const tt = e.tt_group_id ? groupById.get(e.tt_group_id) : undefined;
      const ck = e.ck_group_id ? groupById.get(e.ck_group_id) : undefined;
      const r: GradeResult = lock && db ? gradeFromRow(db) : computeGrade(g, {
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
      return { e, db, tt, ck, r, hg, lock };
    });
    const cmp =
      sort.key === "mssv"
        ? (a: (typeof list)[0], b: (typeof list)[0]) => a.e.students.student_code.localeCompare(b.e.students.student_code, "vi", { numeric: true })
        : (a: (typeof list)[0], b: (typeof list)[0]) => byVnName(a.e, b.e);
    list.sort((a, b) => cmp(a, b) * sort.dir);
    return list;
  }, [enrollments, grades, hocGhep, groupById, g, cls.session_total, sort]);
  // Ô tìm kiếm chỉ lọc phần hiển thị; xuất file và "đã chọn" luôn dùng cả lớp (allRows).
  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return needle
      ? allRows.filter(({ e, tt, ck }) =>
          [e.students.student_code, e.students.full_name, tt?.name, ck?.name].some((s) => s?.toLowerCase().includes(needle)),
        )
      : allRows;
  }, [allRows, q]);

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

  /** Tạo "Nhóm N" kế tiếp (N = số lớn nhất + 1). */
  async function addGroup(kind: GroupKind): Promise<Group | undefined> {
    const max = Math.max(0, ...groupsOf[kind].map((x) => groupNo(x.name)).filter((x) => x < 1e9));
    return run(async () => {
      const { data, error } = await sb()
        .from("class_groups")
        .insert({ class_id: cls.id, kind, name: `Nhóm ${max + 1}` })
        .select("id, kind, name, topic, score, leader_id")
        .single();
      if (error) throw error;
      setGroups((list) => [...list, data as Group]);
      return data as Group;
    });
  }

  async function assignGroup(e: Enrollment, kind: GroupKind, pick: string | null | "new"): Promise<boolean> {
    let id = pick;
    if (pick === "new") {
      const gr = await addGroup(kind);
      if (!gr) return false;
      id = gr.id;
    }
    const key = kind === "TT" ? "tt_group_id" : "ck_group_id";
    const before = e[key];
    setEnrollments((list) => list.map((x) => (x.id === e.id ? { ...x, [key]: id } : x)));
    const ok = await run(async () => {
      const { error } = await sb().from("enrollments").update({ [key]: id }).eq("id", e.id);
      if (error) throw error;
      return true;
    });
    if (!ok) setEnrollments((list) => list.map((x) => (x.id === e.id ? { ...x, [key]: before } : x)));
    else reloadGrades();
    return !!ok;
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
      lecturer: profile?.full_name ?? "",
      courseName: cls.courses?.name ?? "",
      sectionCode: cls.section_code,
      semester: cls.semesters?.code ?? "",
      school: cls.school ?? "",
      rows: allRows.map(({ e, ck, r }) => ({
        mssv: e.students.student_code,
        name: e.students.full_name,
        ckGroup: ck?.name ?? "",
        gk: r.gk,
        ck: r.ck,
        note: r.status === "Rớt môn" ? "Cấm thi" : "",
      })),
    });
  }

  const schoolList = (): ClassScore[] =>
    allRows.map(({ e, r }) => ({
      mssv: e.students.student_code,
      name: e.students.full_name,
      scores: { tx: r.tx, tt: r.tt, bt: r.bt, gk: r.gk, ck: r.ck },
      banned: r.status === "Rớt môn",
    }));

  const pickedRows = () => allRows.filter(({ e }) => selected.has(e.id));
  function detailRows() {
    return pickedRows().map(({ e, db, tt, ck, r }) => ({
      MSSV: e.students.student_code,
      "Họ tên": e.students.full_name,
      "Có mặt": db ? `${db.present_n}/${r.held}` : "",
      "Vắng P": r.absentOk,
      "Vắng KP": r.absentKo,
      TX: r.tx,
      "Nhóm TT": tt?.name ?? "",
      "%TT": n(e.tt_pct) ?? 100,
      TT: r.tt,
      BT: r.bt,
      KK: n(e.bonus_kk),
      GK: r.gk,
      "Nhóm CK": ck?.name ?? "",
      "%CK": n(e.ck_pct) ?? (g.ck_pct_trong ? 100 : 0),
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
  const statusTone = (s: string | null) => (s === "Rớt môn" ? "red" : s === "Cải thiện chuyên cần" ? "amber" : "green");
  const pctText = (v: number | null) => (v == null ? "" : `${String(v).replace(".", ",")}%`);
  const ckDefault = g.ck_pct_trong ? "100%" : "0%";

  return (
    <div className={cx("space-y-4", selected.size > 0 && "pb-24")}>
      <div className="flex flex-wrap items-center gap-3">
        <div className="w-64">
          <Input placeholder="Tìm MSSV, tên, nhóm…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Tìm sinh viên" />
        </div>
        <div className="flex flex-wrap gap-2 text-sm">
          <Badge>{rows.length} sinh viên</Badge>
          {stats.avgGk != null && <Badge tone="blue">Điểm quá trình TB {f2(stats.avgGk)}</Badge>}
          {stats.fail > 0 && <Badge tone="red">{stats.fail} cấm thi</Badge>}
          {stats.warn > 0 && <Badge tone="amber">{stats.warn} cần cải thiện chuyên cần</Badge>}
          {stats.noCk > 0 && <Badge>{stats.noCk} chưa có điểm CK</Badge>}
        </div>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <span className={cx("text-xs", saving > 0 ? "text-amber-200" : "text-emerald-300")} aria-live="polite">{saving > 0 ? "Đang lưu…" : "✓ Đã lưu"}</span>
          <Button variant="secondary" onClick={() => setManaging(true)}>
            <UsersRound size={16} /> Quản lý nhóm
          </Button>
          <Button variant="secondary" onClick={doExport} disabled={rows.length === 0}>
            <FileSpreadsheet size={16} /> Xuất phiếu điểm (Excel)
          </Button>
          <Button variant="secondary" onClick={() => setToSchool(true)} disabled={rows.length === 0} title="Dán danh sách MSSV của LMS / trang đào tạo, nhận cột điểm đúng thứ tự">
            <Send size={16} /> Đưa điểm sang cổng trường
          </Button>
          <Button variant="ghost" disabled={fullBusy || enrollments.length === 0} title="Danh sách, điểm danh, bài nộp, điểm, nhóm, đơn từ: mỗi mục 1 trang"
            onClick={async () => {
              setFullBusy(true);
              try {
                const { exportWholeClass } = await import("@/lib/class-export");
                await exportWholeClass(cls, enrollments);
              } catch (e) {
                alert(viError(e));
              } finally {
                setFullBusy(false);
              }
            }}>
            <Download size={16} /> {fullBusy ? "Đang xuất…" : "Xuất cả lớp"}
          </Button>
        </div>
      </div>
      <ErrorText>{err}</ErrorText>
      {toSchool && <SchoolPasteDialog open onClose={() => setToSchool(false)} list={schoolList()} sectionCode={cls.section_code} />}

      {/* Điện thoại: mỗi sinh viên một dòng gọn, bấm để mở thẻ sửa điểm; không còn bảng rộng phải kéo ngang */}
      <div className="md:hidden">
        <div className="mb-2 flex items-center gap-2 text-xs text-slate-400">
          <span>Sắp xếp:</span>
          {(["mssv", "name"] as const).map((k) => (
            <button
              key={k}
              onClick={() => setSort({ key: k, dir: sort.key === k ? ((sort.dir * -1) as 1 | -1) : 1 })}
              className={cx(
                "inline-flex min-h-8 items-center gap-1 rounded-full px-3 ring-1 ring-inset",
                sort.key === k ? "bg-cyan-500/15 font-semibold text-cyan-50 ring-cyan-400" : "text-slate-300 ring-white/20",
              )}
            >
              {k === "mssv" ? "MSSV" : "Tên"}
              {sort.key === k && (sort.dir === 1 ? <ArrowUp size={12} aria-hidden /> : <ArrowDown size={12} aria-hidden />)}
            </button>
          ))}
        </div>
        <Card dense className="overflow-hidden">
          <ul className="divide-y divide-white/[0.06]">
            {rows.map(({ e, db, r, lock }, i) => (
              <li key={e.id}>
                <button
                  onClick={() => setEditId(e.id)}
                  className="flex w-full items-center gap-3 px-3 py-2.5 text-left active:bg-white/[0.06]"
                  aria-label={`Xem và sửa điểm ${e.students.full_name}`}
                >
                  <span className="w-6 shrink-0 text-right text-xs text-slate-400 tabular-nums">{i + 1}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold text-slate-50">{e.students.full_name}</span>
                    <span className="block truncate text-xs text-slate-400">
                      <span className="font-mono">{e.students.student_code}</span>
                      {db ? ` · Có mặt ${db.present_n}/${r.held}` : ""}
                      {r.status && r.status !== "Đạt chuyên cần" ? ` · ${r.status}` : ""}
                      {lock ? ` · Học ghép ở ${lock}` : ""}
                    </span>
                  </span>
                  <span className="shrink-0 text-right text-xs leading-tight tabular-nums">
                    <span className="block"><span className="text-slate-400">QT </span><b className="text-sm text-slate-50">{r.gk == null ? "–" : f2(r.gk)}</b></span>
                    <span className="block"><span className="text-slate-400">CK </span><b className="text-sm text-slate-50">{r.ck == null ? "–" : f2(r.ck)}</b></span>
                  </span>
                  <ChevronRight size={16} className="shrink-0 text-slate-500" aria-hidden />
                </button>
              </li>
            ))}
            {rows.length === 0 && <li className="p-6 text-center text-slate-400">Chưa có sinh viên. Vào tab “Sinh viên” để nhập danh sách.</li>}
          </ul>
        </Card>
      </div>

      <Card dense className="hidden overflow-hidden md:block">
        <div className="max-h-[70dvh] overflow-auto">
          <table className="w-full min-w-[1220px] border-collapse text-sm text-slate-50">
            <thead className="sticky top-0 z-10 bg-galaxy-panel text-xs text-slate-300">
              <tr className="border-b border-white/10 text-[11px] uppercase tracking-wide text-slate-400">
                <th colSpan={4} className={cx(SEP, "px-2 py-1.5 text-left")}>Sinh viên</th>
                <th colSpan={4} className={cx(SEP, "px-2 py-1.5")}>Chuyên cần</th>
                <th colSpan={7} className={cx(SEP, "px-2 py-1.5 text-violet-200")}>Quá trình</th>
                <th colSpan={3} className={cx(SEP, "px-2 py-1.5 text-cyan-200")}>Cuối kỳ</th>
                <th className="px-2 py-1.5">Trạng thái</th>
              </tr>
              <tr>
                <th className="w-8 px-2 py-2">
                  <input
                    type="checkbox"
                    aria-label="Chọn tất cả sinh viên đang hiện"
                    checked={allOn}
                    className="accent-cyan-400"
                    onChange={() =>
                      setSelected((s) => {
                        const t = new Set(s);
                        visibleIds.forEach((id) => (allOn ? t.delete(id) : t.add(id)));
                        return t;
                      })
                    }
                  />
                </th>
                <th className="px-2 py-2 text-right">#</th>
                <SortHead sort={sort} setSort={setSort} k="mssv" className="px-1 py-2 text-left">MSSV</SortHead>
                <SortHead sort={sort} setSort={setSort} k="name" className={cx(SEP, "sticky left-0 bg-galaxy-panel px-1 py-2 text-left")}>Họ tên</SortHead>
                <th className="px-2 py-2 text-center" title="Số buổi có mặt / số buổi đã học">Có mặt</th>
                <th className="px-2 py-2 text-center" title="Vắng có phép / không phép">Vắng P/KP</th>
                <th className="px-2 py-2 text-right" title="Điểm cộng từ đơn">Cộng</th>
                <th className={cx(SEP, "w-20 bg-cyan-400/[0.07] px-2 py-2 text-right text-cyan-100")} title="Điểm trừ nhập tay">Trừ ✎</th>
                <th className="px-2 py-2 text-right">TX</th>
                <th className="w-28 bg-cyan-400/[0.07] px-2 py-2 text-center text-cyan-100">Nhóm TT ✎</th>
                <th className="w-20 bg-cyan-400/[0.07] px-2 py-2 text-center text-cyan-100">%TT ✎</th>
                <th className="px-2 py-2 text-right">TT</th>
                <th className="px-2 py-2 text-right" title="Trung bình điểm bài tập">BT</th>
                <th className="w-20 bg-cyan-400/[0.07] px-2 py-2 text-right text-cyan-100" title="Điểm khuyến khích">KK ✎</th>
                <th className={cx(SEP, "px-2 py-2 text-right font-semibold text-slate-50")} title="Điểm quá trình">Điểm QT</th>
                <th className="w-28 bg-cyan-400/[0.07] px-2 py-2 text-center text-cyan-100">Nhóm CK ✎</th>
                <th className="w-20 bg-cyan-400/[0.07] px-2 py-2 text-center text-cyan-100">%CK ✎</th>
                <th className={cx(SEP, "px-2 py-2 text-right font-semibold text-slate-50")} title="Điểm cuối kỳ">Điểm CK</th>
                <th className="px-2 py-2 text-left">Chuyên cần</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ e, db, r, hg, lock }, i) => {
                const locked = <span className="block px-2 text-center text-slate-500" title={`Học ghép: sửa ở lớp ${lock}`}>–</span>;
                const bonus = n(db?.bonus_pts) ?? 0;
                return (
                  <tr key={e.id} className={cx("border-t border-white/[0.06] hover:bg-white/[0.04]", selected.has(e.id) && "bg-violet-500/[0.12]")}>
                    <td className="p-0 text-center">
                      <label className="flex min-h-8 min-w-9 cursor-pointer items-center justify-center">
                        <input type="checkbox" aria-label={`Chọn ${e.students.full_name}`} checked={selected.has(e.id)} onChange={() => toggle(e.id)} className="accent-cyan-400" />
                      </label>
                    </td>
                    <td className="px-2 py-0.5 text-right text-slate-400 tabular-nums">{i + 1}</td>
                    <td className="px-2 py-0.5 font-mono text-xs tabular-nums">{e.students.student_code}</td>
                    <td className={cx(SEP, "sticky left-0 bg-galaxy-panel px-2 py-0.5 whitespace-nowrap")}>{e.students.full_name}{hg && <> <HocGhepBadge h={hg} /></>}</td>
                    <td className="px-2 py-0.5 text-center tabular-nums">{db ? `${db.present_n}/${r.held}` : ""}</td>
                    <td className="px-2 py-0.5 text-center tabular-nums">{r.absent ? `${r.absentOk}/${r.absentKo}` : "–"}</td>
                    <td className={cx("px-2 py-0.5 text-right tabular-nums", !bonus && "text-slate-500")}>{f2(bonus)}</td>
                    <td className={cx(SEP, "bg-cyan-400/[0.04] px-0.5")}>
                      {lock ? locked : <CellInput id={`${i}:minus`} label={`Trừ – ${e.students.full_name}`} placeholder="0,00" value={n(e.minus_pts) ? f2(n(e.minus_pts)) : ""} onCommit={(v) => saveNum(e, "minus_pts", v)} />}
                    </td>
                    <td className="px-2 py-0.5 text-right tabular-nums">{f2(r.tx)}</td>
                    <td className="bg-cyan-400/[0.04] px-1 py-0.5">
                      {lock ? locked : <GroupSelect id={`${i}:ttg`} kind="TT" value={e.tt_group_id} groups={groupsOf.TT} label={`Nhóm TT – ${e.students.full_name}`} onPick={(p) => assignGroup(e, "TT", p)} />}
                    </td>
                    <td className="bg-cyan-400/[0.04] px-0.5">
                      {lock ? locked : <CellInput id={`${i}:ttp`} align="center" label={`%TT – ${e.students.full_name}`} placeholder="100%" bright value={pctText(n(e.tt_pct))} onCommit={(v) => saveNum(e, "tt_pct", v)} />}
                    </td>
                    <td className="px-2 py-0.5 text-right tabular-nums">{f2(r.tt)}</td>
                    <td className="px-2 py-0.5 text-right tabular-nums">{f2(r.bt)}</td>
                    <td className="bg-cyan-400/[0.04] px-0.5">
                      {lock ? locked : <CellInput id={`${i}:kk`} label={`KK – ${e.students.full_name}`} placeholder="0,00" value={n(e.bonus_kk) ? f2(n(e.bonus_kk)) : ""} onCommit={(v) => saveNum(e, "bonus_kk", v)} />}
                    </td>
                    <td className={cx(SEP, "px-2 py-0.5 text-right font-semibold tabular-nums")}>{f2(r.gk)}</td>
                    <td className="bg-cyan-400/[0.04] px-1 py-0.5">
                      {lock ? locked : <GroupSelect id={`${i}:ckg`} kind="CK" value={e.ck_group_id} groups={groupsOf.CK} label={`Nhóm CK – ${e.students.full_name}`} onPick={(p) => assignGroup(e, "CK", p)} />}
                    </td>
                    <td className="bg-cyan-400/[0.04] px-0.5">
                      {lock ? locked : <CellInput id={`${i}:ckp`} align="center" label={`%CK – ${e.students.full_name}`} placeholder={ckDefault} bright value={pctText(n(e.ck_pct))} onCommit={(v) => saveNum(e, "ck_pct", v)} />}
                    </td>
                    <td className={cx(SEP, "px-2 py-0.5 text-right font-semibold tabular-nums")}>{f2(r.ck)}</td>
                    <td className="px-2 py-0.5">{r.status && <Badge tone={statusTone(r.status)}>{r.status}</Badge>}</td>
                  </tr>
                );
              })}
              {rows.length === 0 && (
                <tr>
                  <td colSpan={19} className="p-6 text-center text-slate-400">Chưa có sinh viên. Vào tab “Sinh viên” để nhập danh sách.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>
      <p className="text-xs text-slate-300 md:hidden">Bấm vào tên sinh viên để xem đủ cột điểm và sửa điểm trừ, khuyến khích, nhóm, % đóng góp.</p>
      <p className="hidden text-xs text-slate-300 md:block">
        Ô có dấu ✎ sửa được: bấm vào ô, gõ, Enter để lưu và xuống dòng, Tab sang ô bên cạnh, Esc để huỷ. Ô nhóm: bấm để chọn nhóm.
        %TT/%CK để trống = {"100%"}. Điểm nhóm nhập trong <b>Quản lý nhóm</b> và tự áp cho cả nhóm.
      </p>

      {(() => {
        const row = editId ? rows.find((x) => x.e.id === editId) : undefined;
        if (!row) return null;
        const { e, db, r, lock } = row;
        const bonus = n(db?.bonus_pts) ?? 0;
        const facts: [string, string][] = [
          ["Có mặt", db ? `${db.present_n}/${r.held}` : "–"],
          ["Vắng P/KP", r.absent ? `${r.absentOk}/${r.absentKo}` : "–"],
          ["Cộng", f2(bonus)],
          ["TX", f2(r.tx)],
          ["TT", f2(r.tt)],
          ["BT", f2(r.bt)],
          ["Điểm QT", f2(r.gk)],
          ["Điểm CK", f2(r.ck)],
        ];
        const box = "rounded-lg border border-white/20 bg-white/[0.03] px-3 py-2 text-base";
        return (
          <Dialog open onClose={() => setEditId(null)} title={e.students.full_name}>
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-2 text-sm text-slate-400">
                <span className="font-mono">{e.students.student_code}</span>
                {r.status && <Badge tone={statusTone(r.status)}>{r.status}</Badge>}
              </div>
              <dl className="grid grid-cols-4 gap-2 text-center">
                {facts.map(([k, v]) => (
                  <div key={k} className="rounded-lg bg-white/[0.04] px-1 py-1.5">
                    <dt className="text-[11px] text-slate-400">{k}</dt>
                    <dd className={cx("tabular-nums", k === "Điểm QT" || k === "Điểm CK" ? "text-base font-bold text-slate-50" : "text-sm text-slate-100")}>{v}</dd>
                  </div>
                ))}
              </dl>
              {lock ? (
                <p className="rounded-lg bg-amber-500/10 px-3 py-2 text-sm text-amber-100">
                  Bạn này học ghép ở lớp {lock}. Điểm danh, nhóm, điểm trừ, khuyến khích, % đóng góp sửa ở lớp {lock}; điểm ở đây tự lấy từ lớp đó.
                </p>
              ) : (
              <div className="grid grid-cols-2 gap-3 text-sm">
                <label className="space-y-1">
                  <span className="text-slate-300">Điểm trừ</span>
                  <CellInput id="m:minus" label={`Trừ – ${e.students.full_name}`} placeholder="0,00" className={box} value={n(e.minus_pts) ? f2(n(e.minus_pts)) : ""} onCommit={(v) => saveNum(e, "minus_pts", v)} />
                </label>
                <label className="space-y-1">
                  <span className="text-slate-300">Khuyến khích</span>
                  <CellInput id="m:kk" label={`KK – ${e.students.full_name}`} placeholder="0,00" className={box} value={n(e.bonus_kk) ? f2(n(e.bonus_kk)) : ""} onCommit={(v) => saveNum(e, "bonus_kk", v)} />
                </label>
                <div className="space-y-1">
                  <span className="text-slate-300">Nhóm giữa kỳ</span>
                  <GroupSelect id="m:ttg" kind="TT" value={e.tt_group_id} groups={groupsOf.TT} label={`Nhóm TT – ${e.students.full_name}`} onPick={(p) => assignGroup(e, "TT", p)} />
                </div>
                <label className="space-y-1">
                  <span className="text-slate-300">% đóng góp giữa kỳ</span>
                  <CellInput id="m:ttp" align="center" label={`%TT – ${e.students.full_name}`} placeholder="100%" bright className={box} value={pctText(n(e.tt_pct))} onCommit={(v) => saveNum(e, "tt_pct", v)} />
                </label>
                <div className="space-y-1">
                  <span className="text-slate-300">Nhóm cuối kỳ</span>
                  <GroupSelect id="m:ckg" kind="CK" value={e.ck_group_id} groups={groupsOf.CK} label={`Nhóm CK – ${e.students.full_name}`} onPick={(p) => assignGroup(e, "CK", p)} />
                </div>
                <label className="space-y-1">
                  <span className="text-slate-300">% đóng góp cuối kỳ</span>
                  <CellInput id="m:ckp" align="center" label={`%CK – ${e.students.full_name}`} placeholder={ckDefault} bright className={box} value={pctText(n(e.ck_pct))} onCommit={(v) => saveNum(e, "ck_pct", v)} />
                </label>
              </div>
              )}
              <ErrorText>{err}</ErrorText>
              <p className="text-xs text-slate-400">Gõ xong là tự lưu. Điểm nhóm nhập trong Quản lý nhóm.</p>
              <Button className="w-full" onClick={() => setEditId(null)}>Xong</Button>
            </div>
          </Dialog>
        );
      })()}

      {managing && (
        <GroupManager
          onClose={() => setManaging(false)}
          classId={cls.id}
          classLabel={[cls.courses?.name, cls.section_code].filter(Boolean).join(" – ")}
          portal={cls.portal ?? {}}
          onPortal={onPortal}
          enrollments={enrollments}
          groupsOf={groupsOf}
          setGroups={setGroups}
          setEnrollments={setEnrollments}
          addGroup={addGroup}
          saveGroupField={saveGroupField}
          err={err}
          afterBulk={async () => {
            await Promise.all([reloadGroups(), reloadEnrollments()]);
            await reloadGrades();
          }}
        />
      )}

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

function SortHead({ k, children, className, sort, setSort }: {
  k: SortKey;
  children: string;
  className?: string;
  sort: { key: SortKey; dir: 1 | -1 };
  setSort: (s: { key: SortKey; dir: 1 | -1 }) => void;
}) {
  const on = sort.key === k;
  const Icon = !on ? ArrowUpDown : sort.dir === 1 ? ArrowUp : ArrowDown;
  return (
    <th className={className} aria-sort={on ? (sort.dir === 1 ? "ascending" : "descending") : "none"}>
      <button
        className="inline-flex items-center gap-1 rounded px-1 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/60"
        onClick={() => setSort({ key: k, dir: on ? ((sort.dir * -1) as 1 | -1) : 1 })}
        title={`Sắp xếp theo ${children}`}
      >
        {children} <Icon size={12} aria-hidden className={on ? "text-cyan-300" : "text-slate-500"} />
      </button>
    </th>
  );
}
