"use client";
// Tab "Thuyết trình" của lớp (24/12/2026, thầy Kiên yêu cầu): bảng đề tài, mỗi dòng chọn Buổi và Nhóm,
// điểm nhóm; mở "Chi tiết" để xem hướng dẫn, thành viên, ghi nhận xét. Dữ liệu là `class_groups` sẵn có
// (topic, present_session, score, comment, detail.guide / detail.no), không cần SQL mới.
// - Dòng NHÓM: tên "Nhóm N" hoặc đang có sinh viên. Không bao giờ đổi tên / xoá dòng nhóm ở đây, để sinh viên
//   (kể cả bạn tự chọn nhóm ở Cổng) giữ nguyên nhóm của mình.
// - Dòng ĐỀ TÀI chưa có nhóm: tên "Đề tài k", không có sinh viên.
// Chọn nhóm cho đề tài = chuyển nội dung đề tài sang dòng nhóm đó (nhóm đang có đề tài khác thì đổi chỗ hai đề tài).
// Bỏ chọn nhóm = chuyển nội dung ra một dòng "Đề tài k" mới. (Sửa 24/12/2026: bản trước đổi tên dòng nhóm khi bỏ chọn,
// làm sinh viên rơi khỏi "Nhóm N".)
import { ChevronDown, Plus, Presentation, Trash2 } from "lucide-react";
import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import { shortDate } from "@/lib/schedule";
import { sb, viError } from "@/lib/supabase/client";
import type { ClassRow, Enrollment, GroupKind } from "@/lib/types";
import { parseNum } from "./grade-cells";
import { hasContent, isTeam as isTeamRow, orderOf, planPick, planRemove, teamRows, topicRows, freeTopicName, type Op, type PRow } from "@/lib/presentations";
import { Button, Card, cx, ErrorText, Input, Notice, Select, Spinner, Textarea } from "./ui";

type PGroup = PRow;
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

  const memberCount = useMemo(() => {
    const m = new Map<string, number>();
    for (const e of enrollments) for (const id of [e.tt_group_id, e.ck_group_id]) if (id) m.set(id, (m.get(id) ?? 0) + 1);
    return m;
  }, [enrollments]);
  const isTeam = useCallback((g: PGroup) => isTeamRow(g, memberCount), [memberCount]);
  const all = useMemo(() => (groups ?? []).filter((g) => g.kind === kind), [groups, kind]);
  const list = useMemo(() => topicRows(all, memberCount), [all, memberCount]);
  const teams = useMemo(() => teamRows(all, memberCount), [all, memberCount]);
  const dateOf = (no: number | null) => (no == null ? null : sessions.find((s) => s.no === no)?.date ?? null);
  const total = Math.max(cls.session_total ?? 0, sessions.length, ...all.map((g) => g.present_session ?? 0));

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

  /** Chạy lần lượt các thao tác (dừng ở lỗi đầu tiên), rồi tải lại. */
  async function run(ops: Op[]) {
    setErr("");
    const c = () => sb().from("class_groups");
    for (const o of ops) {
      const r = o.op === "insert" ? await c().insert({ class_id: cls.id, ...o.values }) : o.op === "update" ? await c().update(o.values).eq("id", o.id) : await c().delete().eq("id", o.id);
      if (r.error) {
        setErr(viError(r.error));
        break;
      }
    }
    await load();
    onChanged();
  }

  const pickTeam = (g: PGroup, target: string | "new" | null) => run(planPick(all, memberCount, g, target));

  function remove(g: PGroup) {
    const label = g.topic ? `“${g.topic.length > 60 ? `${g.topic.slice(0, 60)}…` : g.topic}”` : "này";
    const team = isTeam(g);
    if (!confirm(`Xoá đề tài ${label}?${team ? ` ${g.name} vẫn giữ nguyên sinh viên, chỉ bỏ đề tài, buổi, hướng dẫn, nhận xét${g.score != null ? " và điểm nhóm" : ""}.` : ""}`)) return;
    return run(planRemove(memberCount, g));
  }

  async function add() {
    setErr("");
    const next = Math.max(0, ...list.map((x) => (orderOf(x) < 1e6 ? orderOf(x) : 0))) + 1;
    const { data, error } = await sb()
      .from("class_groups")
      .insert({ class_id: cls.id, kind, name: freeTopicName(all, next), detail: { no: next } })
      .select(COLS)
      .single();
    if (error) return setErr(viError(error));
    setGroups((xs) => [...(xs ?? []), data as PGroup]);
    setOpen((o) => new Set(o).add((data as PGroup).id));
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
            <table className="w-full text-sm max-sm:block sm:min-w-[52rem]">
              <thead className="bg-galaxy-panel text-left text-xs text-slate-300 max-sm:hidden">
                <tr>
                  <th className="w-10 px-3 py-2">#</th>
                  <th className="px-3 py-2">Đề tài</th>
                  <th className="w-48 px-3 py-2">Buổi</th>
                  <th className="w-52 px-3 py-2">Nhóm</th>
                  <th className="w-24 px-3 py-2 text-right">Điểm nhóm</th>
                  <th className="w-36 px-3 py-2" />
                </tr>
              </thead>
              <tbody className="max-sm:block">
                {list.map((g, i) => {
                  const key = g.kind === "TT" ? "tt_group_id" : "ck_group_id";
                  const members = enrollments.filter((e) => e[key] === g.id);
                  const team = isTeam(g);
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
                          <Select aria-label={`Nhóm thực hiện đề tài ${i + 1}`} className="py-1" value={team ? g.id : ""}
                            onChange={(e) => pickTeam(g, e.target.value === NEW_TEAM ? "new" : e.target.value || null)}>
                            <option value="">Chọn nhóm</option>
                            {teams.map((t) => (
                              <option key={t.id} value={t.id}>
                                {t.name} · {memberCount.get(t.id) ?? 0} SV{t.id !== g.id && hasContent(t) ? " · đã có đề tài" : ""}
                              </option>
                            ))}
                            <option value={NEW_TEAM}>+ Nhóm mới</option>
                          </Select>
                        </td>
                        <td className="px-3 py-1.5 text-right max-sm:col-start-2 max-sm:flex max-sm:items-center max-sm:gap-2 max-sm:p-0 max-sm:text-left">
                          <span className="whitespace-nowrap text-xs text-slate-400 sm:hidden">Điểm nhóm</span>
                          <ScoreInput g={g} onSave={save} />
                        </td>
                        <td className="px-3 py-1.5 max-sm:flex max-sm:justify-end max-sm:p-0">
                          <div className="flex items-center justify-end gap-1">
                            <button type="button" onClick={() => toggle(g.id)} aria-expanded={isOpen} className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-white/10 px-2 py-1 text-cyan-300 hover:border-cyan-300/50 hover:bg-white/[0.06]">
                              <ChevronDown size={14} className={cx("transition-transform", isOpen && "rotate-180")} aria-hidden />
                              {isOpen ? "Thu gọn" : "Chi tiết"}
                            </button>
                            <button type="button" onClick={() => remove(g)} aria-label={`Xoá đề tài ${i + 1}`} title="Xoá đề tài"
                              className="grid h-9 w-9 place-items-center rounded-lg border border-white/10 text-slate-400 hover:border-rose-300/60 hover:bg-rose-400/10 hover:text-rose-300">
                              <Trash2 size={15} aria-hidden />
                            </button>
                          </div>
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
                              {!team ? (
                                <span className="text-slate-400">chọn nhóm trước.</span>
                              ) : members.length === 0 ? (
                                <span className="text-slate-400">chưa có. Xếp sinh viên vào {g.name} ở Quản lý nhóm hoặc cột Nhóm {g.kind} của Bảng điểm.</span>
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

const NEW_TEAM = "__new__";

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
        className={rows === 1 ? "min-h-0! resize-none field-sizing-content" : undefined}
        value={draft ?? value}
        placeholder={placeholder}
        onFocus={() => setState("")}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
      />
    </label>
  );
}
