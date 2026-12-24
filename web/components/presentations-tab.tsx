"use client";
// Tab "Thuyết trình" của lớp (24/12/2026, thầy Kiên yêu cầu): bảng đề tài, mỗi dòng chọn Buổi và Nhóm,
// điểm nhóm; mở "Chi tiết" để xem hướng dẫn, thành viên, ghi nhận xét. Mỗi đề tài là một dòng class_groups;
// chọn nhóm = đặt tên "Nhóm N" (chưa chọn: "Đề tài k"), nên sinh viên xếp vào nhóm ở Bảng điểm như cũ. Dữ liệu là `class_groups` sẵn có
// (present_session, topic, score, comment, detail.guide), không cần SQL mới. Điểm nhóm vẫn tự áp cho
// mọi thành viên như ở "Quản lý nhóm" của Bảng điểm.
import { ChevronDown, Plus, Presentation } from "lucide-react";
import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import { shortDate } from "@/lib/schedule";
import { sb, viError } from "@/lib/supabase/client";
import type { ClassRow, Enrollment, GroupKind } from "@/lib/types";
import { groupNo, parseNum } from "./grade-cells";
import { Button, Card, cx, ErrorText, Input, Notice, Select, Spinner, Textarea } from "./ui";

type PGroup = {
  id: string;
  kind: GroupKind;
  name: string;
  topic: string | null;
  present_session: number | null;
  score: number | null;
  comment: string | null;
  leader_id: string | null;
  detail: Record<string, unknown> | null;
};
type Sess = { no: number; date: string | null };

const COLS = "id, kind, name, topic, present_session, score, comment, leader_id, detail";
const KINDS: { k: GroupKind; label: string }[] = [
  { k: "TT", label: "Thuyết trình (giữa kỳ)" },
  { k: "CK", label: "Cuối kỳ" },
];

export function PresentationsTab({ cls, enrollments, onChanged }: { cls: ClassRow; enrollments: Enrollment[]; onChanged: () => void }) {
  const [kind, setKind] = useState<GroupKind>("TT");
  const [groups, setGroups] = useState<PGroup[] | null>(null);
  const [sessions, setSessions] = useState<Sess[]>([]);
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [err, setErr] = useState("");

  const load = useCallback(async () => {
    const [g, s] = await Promise.all([
      sb().from("class_groups").select(COLS).eq("class_id", cls.id),
      sb().from("sessions").select("no, date").eq("class_id", cls.id).order("no"),
    ]);
    if (g.error) return setErr(viError(g.error));
    setGroups((g.data ?? []) as PGroup[]);
    setSessions((s.data ?? []) as Sess[]);
  }, [cls.id]);

  useEffect(() => {
    Promise.resolve().then(load);
  }, [load]);

  const list = useMemo(
    () => (groups ?? []).filter((g) => g.kind === kind).sort((a, b) => orderOf(a) - orderOf(b) || a.name.localeCompare(b.name, "vi", { numeric: true })),
    [groups, kind],
  );
  const dateOf = (no: number | null) => (no == null ? null : sessions.find((s) => s.no === no)?.date ?? null);
  const total = Math.max(cls.session_total ?? 0, sessions.length);
  const groupCount = Math.max(list.length, ...list.map((g) => teamNo(g.name) ?? 0));

  async function save(g: PGroup, patch: Partial<PGroup>): Promise<boolean> {
    setErr("");
    const { error } = await sb().from("class_groups").update(patch).eq("id", g.id);
    if (error) {
      setErr(viError(error));
      return false;
    }
    setGroups((xs) => (xs ?? []).map((x) => (x.id === g.id ? { ...x, ...patch } : x)));
    if ("score" in patch) onChanged();
    return true;
  }

  /** Chọn nhóm cho đề tài. Nhóm (và sinh viên trong nhóm) nhận diện theo tên "Nhóm N" như ở Bảng điểm.
   *  - Chưa có dòng "Nhóm N": đổi tên dòng đề tài này thành "Nhóm N".
   *  - Đã có "Nhóm N" (vd tạo bằng Chia nhóm tự động, hoặc đang gắn đề tài khác): đổi chỗ nội dung
   *    (đề tài, buổi, điểm, nhận xét, hướng dẫn) giữa hai dòng, sinh viên giữ nguyên nhóm của mình.
   *    Dòng cũ không còn nội dung, không tên "Nhóm …" và không có sinh viên thì xoá đi. */
  async function pickTeam(g: PGroup, no: number | null) {
    setErr("");
    const c = () => sb().from("class_groups");
    if (no == null) {
      let name = `Đề tài ${orderOf(g) < 1e6 ? orderOf(g) : list.indexOf(g) + 1}`;
      while (list.some((x) => x.id !== g.id && x.name === name)) name += "*";
      const { error } = await c().update({ name }).eq("id", g.id);
      if (error) setErr(viError(error));
      return load();
    }
    const target = `Nhóm ${no}`;
    if (target === g.name) return;
    const other = list.find((x) => x.id !== g.id && x.name === target);
    if (!other) {
      const { error } = await c().update({ name: target }).eq("id", g.id);
      if (error) setErr(viError(error));
    } else {
      const content = (x: PGroup) => ({ topic: x.topic, present_session: x.present_session, score: x.score, comment: x.comment, detail: x.detail ?? {} });
      const r1 = await c().update(content(g)).eq("id", other.id);
      const r2 = r1.error ? r1 : await c().update(content(other)).eq("id", g.id);
      if (r2.error) setErr(viError(r2.error));
      else {
        const key = g.kind === "TT" ? "tt_group_id" : "ck_group_id";
        const left = content(other);
        const empty = !left.topic && !left.detail?.guide && left.score == null && !left.comment;
        if (empty && teamNo(g.name) == null && !enrollments.some((e) => e[key] === g.id)) await c().delete().eq("id", g.id);
      }
    }
    await load();
    onChanged();
  }

  async function add() {
    const next = Math.max(0, ...list.map((x) => (orderOf(x) < 1e6 ? orderOf(x) : 0))) + 1;
    let name = `Đề tài ${next}`;
    while (list.some((x) => x.name === name)) name += "*";
    const { data, error } = await sb()
      .from("class_groups")
      .insert({ class_id: cls.id, kind, name, detail: { no: next } })
      .select(COLS)
      .single();
    if (error) return setErr(viError(error));
    setGroups((xs) => [...(xs ?? []), data as PGroup]);
    setOpen((o) => new Set(o).add((data as PGroup).id));
    onChanged();
  }

  const toggle = (id: string) =>
    setOpen((o) => {
      const n = new Set(o);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  if (!groups) return err ? <ErrorText>{err}</ErrorText> : <Spinner />;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex gap-1 rounded-xl bg-white/[0.04] p-1" role="tablist" aria-label="Loại nhóm">
          {KINDS.map((x) => (
            <button
              key={x.k}
              role="tab"
              aria-selected={kind === x.k}
              onClick={() => setKind(x.k)}
              className={cx("rounded-lg px-3 py-1.5 text-sm", kind === x.k ? "bg-violet-500/30 text-violet-50" : "text-slate-200 hover:text-white")}
            >
              {x.label}
            </button>
          ))}
        </div>
        <Button variant="secondary" className="ml-auto" onClick={add}>
          <Plus size={16} aria-hidden /> Thêm đề tài
        </Button>
      </div>
      <ErrorText>{err}</ErrorText>

      {list.length === 0 ? (
        <Card className="flex flex-col items-center gap-2 px-4 py-8 text-center">
          <Presentation size={22} className="text-cyan-200" aria-hidden />
          <p className="text-sm text-slate-300">Chưa có đề tài nào. Bấm <b>Thêm đề tài</b> để tạo.</p>
        </Card>
      ) : (
        <Card dense className="overflow-hidden">
          <div className="sm:overflow-x-auto">
            {/* Điện thoại: mỗi đề tài là một thẻ (đề tài trên, Buổi + Nhóm, Điểm + Chi tiết bên dưới), không phải kéo ngang */}
            <table className="w-full text-sm max-sm:block sm:min-w-[46rem]">
              <thead className="bg-galaxy-panel text-left text-xs text-slate-300 max-sm:hidden">
                <tr>
                  <th className="w-10 px-3 py-2">#</th>
                  <th className="px-3 py-2">Đề tài</th>
                  <th className="w-40 px-3 py-2">Buổi</th>
                  <th className="w-36 px-3 py-2">Nhóm</th>
                  <th className="w-24 px-3 py-2 text-right">Điểm nhóm</th>
                  <th className="w-28 px-3 py-2" />
                </tr>
              </thead>
              <tbody className="max-sm:block">
                {list.map((g, i) => {
                  const key = g.kind === "TT" ? "tt_group_id" : "ck_group_id";
                  const members = enrollments.filter((e) => e[key] === g.id);
                  const team = teamNo(g.name);
                  const isOpen = open.has(g.id);
                  return (
                    <Fragment key={g.id}>
                      <tr className="border-t border-white/[0.06] align-top max-sm:grid max-sm:grid-cols-[1.25rem_minmax(0,1fr)_minmax(0,1fr)] max-sm:gap-2 max-sm:px-3 max-sm:py-3">
                        <td className="px-3 py-2 text-slate-400 tabular-nums max-sm:p-0 max-sm:pt-2">{i + 1}</td>
                        <td className="px-3 py-1.5 max-sm:col-span-2 max-sm:p-0">
                          <AutoText label={`Đề tài ${i + 1}`} value={g.topic ?? ""} rows={1} placeholder="Tên đề tài…" onSave={(v) => save(g, { topic: v || null })} />
                        </td>
                        <td className="px-3 py-1.5 max-sm:col-start-2 max-sm:p-0">
                          <Select
                            aria-label={`Buổi thuyết trình đề tài ${i + 1}`}
                            className="py-1"
                            value={g.present_session ?? ""}
                            onChange={(e) => save(g, { present_session: e.target.value ? Number(e.target.value) : null })}
                          >
                            <option value="">Chọn buổi</option>
                            {Array.from({ length: total }, (_, k) => k + 1).map((no) => (
                              <option key={no} value={no}>
                                Buổi {no}
                                {dateOf(no) ? ` · ${shortDate(dateOf(no))}` : ""}
                              </option>
                            ))}
                          </Select>
                        </td>
                        <td className="px-3 py-1.5 max-sm:p-0">
                          <Select aria-label={`Nhóm thực hiện đề tài ${i + 1}`} className="py-1" value={team ?? ""} onChange={(e) => pickTeam(g, e.target.value ? Number(e.target.value) : null)}>
                            <option value="">Chọn nhóm</option>
                            {Array.from({ length: Math.max(groupCount, 1) + 1 }, (_, k) => k + 1).map((no) => (
                              <option key={no} value={no}>
                                Nhóm {no}
                              </option>
                            ))}
                          </Select>
                        </td>
                        <td className="px-3 py-1.5 text-right max-sm:col-start-2 max-sm:flex max-sm:items-center max-sm:gap-2 max-sm:p-0 max-sm:text-left">
                          <span className="whitespace-nowrap text-xs text-slate-400 sm:hidden">Điểm nhóm</span>
                          <ScoreInput g={g} onSave={save} />
                        </td>
                        <td className="px-3 py-1.5 max-sm:flex max-sm:justify-end max-sm:p-0">
                          <button type="button" onClick={() => toggle(g.id)} aria-expanded={isOpen} className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-cyan-300 hover:bg-white/[0.06]">
                            <ChevronDown size={14} className={cx("transition-transform", isOpen && "rotate-180")} aria-hidden />
                            {isOpen ? "Thu gọn" : "Chi tiết"}
                          </button>
                        </td>
                      </tr>
                      {isOpen && (
                        <tr className="bg-white/[0.02] max-sm:block">
                          <td className="max-sm:hidden" />
                          <td colSpan={5} className="space-y-3 px-3 pb-4 pt-1 max-sm:block">
                            <AutoText
                              label={`Hướng dẫn chi tiết đề tài ${i + 1}`}
                              title="Hướng dẫn chi tiết"
                              value={typeof g.detail?.guide === "string" ? g.detail.guide : ""}
                              rows={6}
                              placeholder="Yêu cầu nội dung, gợi ý cấu trúc, thời lượng, tiêu chí chấm…"
                              onSave={(v) => save(g, { detail: { ...(g.detail ?? {}), guide: v || undefined } })}
                            />
                            <div>
                              <span className="font-medium text-slate-200">Thành viên ({members.length}): </span>
                              {team == null ? (
                                <span className="text-slate-400">chọn nhóm trước.</span>
                              ) : members.length === 0 ? (
                                <span className="text-slate-400">chưa có. Xếp sinh viên vào Nhóm {team} ở cột Nhóm {g.kind} trong Bảng điểm.</span>
                              ) : (
                                <span className="text-slate-300">
                                  {members.map((m, k) => (
                                    <span key={m.id}>
                                      {k > 0 && ", "}
                                      {m.students.full_name}
                                      {g.leader_id === m.id && <b> (nhóm trưởng)</b>}
                                    </span>
                                  ))}
                                </span>
                              )}
                            </div>
                            <AutoText
                              label={`Nhận xét đề tài ${i + 1}`}
                              title="Nhận xét của giảng viên"
                              value={g.comment ?? ""}
                              rows={3}
                              placeholder="Nhận xét sau buổi thuyết trình…"
                              onSave={(v) => save(g, { comment: v || null })}
                            />
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {list.length > 0 && (
        <Notice>
          Chọn buổi và nhóm cho từng đề tài; mọi ô tự lưu khi bấm ra ngoài. Bấm <b>Chi tiết</b> để xem hướng dẫn, thành viên và ghi nhận xét. Điểm nhóm tự áp cho các thành viên của nhóm đó.
        </Notice>
      )}
    </div>
  );
}

/** "Nhóm 3" → 3; tên khác (vd "Đề tài 2") → null = chưa chọn nhóm. */
function teamNo(name: string): number | null {
  const m = name.match(/^Nhóm (\d+)$/);
  return m ? Number(m[1]) : null;
}
/** Thứ tự đề tài: detail.no nếu có, sau đó số trong tên. */
function orderOf(g: PGroup): number {
  const no = g.detail?.no;
  return typeof no === "number" ? no : groupNo(g.name);
}

function ScoreInput({ g, onSave }: { g: PGroup; onSave: (g: PGroup, p: Partial<PGroup>) => Promise<boolean> }) {
  const [draft, setDraft] = useState<string | null>(null);
  const [bad, setBad] = useState(false);
  const shown = draft ?? (g.score == null ? "" : String(g.score).replace(".", ","));
  async function commit() {
    if (draft === null) return;
    const v = parseNum(draft);
    if (v === "bad" || (v != null && (v < 0 || v > 10))) {
      setBad(true);
      return;
    }
    setBad(false);
    if (v !== g.score) await onSave(g, { score: v });
    setDraft(null);
  }
  return (
    <Input
      aria-label={`Điểm nhóm ${g.name}`}
      inputMode="decimal"
      className={cx("w-20 py-1 text-right", bad && "border-rose-400")}
      value={shown}
      placeholder="0–10"
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
      title={bad ? "Điểm nhóm phải từ 0 đến 10" : undefined}
    />
  );
}

function AutoText({ label, title, value, rows, placeholder, onSave }: {
  label: string;
  title?: string;
  value: string;
  rows: number;
  placeholder: string;
  onSave: (v: string) => Promise<boolean>;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const [state, setState] = useState<"" | "saving" | "saved" | "error">("");
  async function commit() {
    if (draft === null) return;
    const v = draft.trim();
    if (v === value.trim()) return setDraft(null);
    setState("saving");
    const ok = await onSave(v);
    setState(ok ? "saved" : "error");
    if (ok) setDraft(null);
  }
  return (
    <label className="block space-y-1">
      <span className={cx("flex items-center gap-2 text-sm font-medium text-slate-200", !title && state === "" && "hidden")}>
        {title}
        {state === "saving" && <span className="text-xs font-normal text-slate-400">Đang lưu…</span>}
        {state === "saved" && <span className="text-xs font-normal text-teal-300">Đã lưu</span>}
        {state === "error" && <span className="text-xs font-normal text-rose-300">Chưa lưu được</span>}
      </span>
      <Textarea
        aria-label={label}
        rows={rows}
        className={rows === 1 ? "min-h-0" : undefined}
        value={draft ?? value}
        placeholder={placeholder}
        onFocus={() => setState("")}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
      />
    </label>
  );
}
