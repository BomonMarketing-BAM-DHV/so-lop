"use client";
// Tab "Thuyết trình" của lớp (24/12/2026, thầy Kiên yêu cầu): bảng đề tài, mỗi dòng chọn Buổi và Nhóm,
// điểm nhóm; mở "Chi tiết" để xem hướng dẫn, thành viên, ghi nhận xét. Dữ liệu là `class_groups` sẵn có
// (topic, present_session, score, comment, detail.guide / detail.no), không cần SQL mới.
// 0056: khung "Bài thuyết trình các nhóm nộp" (group-deck-panel.tsx) dưới phần các nhóm chấm nhau.
// - Dòng NHÓM: tên "Nhóm N" hoặc đang có sinh viên. Không bao giờ đổi tên / xoá dòng nhóm ở đây, để sinh viên
//   (kể cả bạn tự chọn nhóm ở Cổng) giữ nguyên nhóm của mình.
// - Dòng ĐỀ TÀI chưa có nhóm: tên "Đề tài k", không có sinh viên.
// Chọn nhóm cho đề tài = chuyển nội dung đề tài sang dòng nhóm đó (nhóm đang có đề tài khác thì đổi chỗ hai đề tài).
// Bỏ chọn nhóm = chuyển nội dung ra một dòng "Đề tài k" mới. (Sửa 24/12/2026: bản trước đổi tên dòng nhóm khi bỏ chọn,
// làm sinh viên rơi khỏi "Nhóm N".)
import { ChevronDown, Plus, Presentation, Trash2 } from "lucide-react";
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { shortDate } from "@/lib/schedule";
import type { SupabaseClient } from "@supabase/supabase-js";
import { sb, viError } from "@/lib/supabase/client";
import type { ClassRow, Enrollment, GroupKind } from "@/lib/types";
import { parseNum } from "./grade-cells";
import { GroupDeckPanel } from "./group-deck-panel";
import { GroupReviewPanel } from "./group-review-panel";
import { hasContent, isTeam as isTeamRow, planAdd, planPick, planRemove, teamRows, topicRows, type Op, type PRow } from "@/lib/presentations";
import { Kbd } from "./hotkeys";
import { Button, Card, cx, ErrorText, Input, Notice, Select, Spinner, Textarea } from "./ui";
import { xhWord } from "@/lib/xung-ho";

type PGroup = PRow;
type Sess = { no: number; date: string | null };

const COLS = "id, kind, name, topic, present_session, score, comment, leader_id, detail";
const KINDS: { k: GroupKind; label: string }[] = [
  { k: "TT", label: "Thuyết trình (giữa kỳ)" },
  { k: "CK", label: "Cuối kỳ" },
];

/** db: chỉ để trang thử nghiệm truyền dữ liệu giả; app thật dùng Supabase. */
export function PresentationsTab({ cls, enrollments, onChanged, onPortal, db = sb }: { cls: ClassRow; enrollments: Enrollment[]; onChanged: () => void; onPortal?: (patch: Record<string, unknown>) => Promise<boolean>; db?: () => Pick<SupabaseClient, "from"> }) {
  const [kind, setKind] = useState<GroupKind>("TT");
  const [groups, setGroups] = useState<PGroup[] | null>(null);
  const [sessions, setSessions] = useState<Sess[]>([]);
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const rowsRef = useRef<PGroup[]>([]);

  const load = useCallback(async () => {
    const [g, s] = await Promise.all([
      db().from("class_groups").select(COLS).eq("class_id", cls.id),
      db().from("sessions").select("no, date").eq("class_id", cls.id).order("no"),
    ]);
    if (g.error) return setErr(viError(g.error));
    rowsRef.current = (g.data ?? []) as PGroup[];
    setGroups(rowsRef.current);
    setSessions((s.data ?? []) as Sess[]);
  }, [cls.id, db]);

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

  // Nhóm sinh viên tự ghi tên đề tài ở Cổng (0042); thầy khoá bằng portal.topic_lock.
  const [topicLock, setTopicLock] = useState(cls.portal?.topic_lock === true);
  async function toggleTopicLock(lock: boolean) {
    setErr("");
    if (!onPortal) return;
    if (await onPortal({ topic_lock: lock })) setTopicLock(lock);
  }

  async function save(g: PGroup, patch: Partial<PGroup>): Promise<boolean> {
    setErr("");
    const { error } = await db().from("class_groups").update(patch).eq("id", g.id);
    if (error) {
      setErr(viError(error));
      return false;
    }
    setGroups((xs) => (xs ?? []).map((x) => (x.id === g.id ? { ...x, ...patch } : x)));
    if ("score" in patch) onChanged();
    return true;
  }

  /** Chạy lần lượt các thao tác (dừng ở lỗi đầu tiên), rồi tải lại. */
  async function run(ops: Op[]): Promise<boolean> {
    setErr("");
    setBusy(true);
    const c = () => db().from("class_groups");
    let ok = true;
    for (const o of ops) {
      const r = o.op === "insert" ? await c().insert({ class_id: cls.id, ...o.values }) : o.op === "update" ? await c().update(o.values).eq("id", o.id) : await c().delete().eq("id", o.id);
      if (r.error) {
        setErr(viError(r.error));
        ok = false;
        break;
      }
    }
    await load();
    setBusy(false);
    onChanged();
    return ok;
  }

  function pickTeam(g: PGroup, target: string | "new" | null) {
    const t = target && target !== "new" ? all.find((x) => x.id === target) : undefined;
    // Nhóm đang làm đề tài khác: hỏi trước, vì đề tài kia sẽ thành "chưa có nhóm"
    if (t?.topic?.trim() && !confirm(`${t.name} đang làm đề tài “${short(t.topic)}”.\n\nGiao ${t.name} sang đề tài “${short(g.topic) || "này"}”? Đề tài “${short(t.topic)}” sẽ chưa có nhóm (vẫn giữ buổi, hướng dẫn).`)) return;
    return run(planPick(all, memberCount, g, target));
  }

  function remove(g: PGroup) {
    const label = g.topic ? `“${short(g.topic)}”` : "này";
    const team = isTeam(g);
    if (!confirm(`Xoá đề tài ${label}?${team ? ` ${g.name} vẫn giữ nguyên sinh viên, chỉ bỏ đề tài, buổi, hướng dẫn, nhận xét${g.score != null ? " và điểm nhóm" : ""}.` : ""}`)) return;
    return run(planRemove(memberCount, g));
  }

  async function add() {
    const before = new Set(all.map((x) => x.id));
    if (!(await run(planAdd(all, memberCount, kind)))) return;
    // Mở dòng mới, cuộn tới và đặt con trỏ vào ô đề tài
    const n = rowsRef.current.find((x) => x.kind === kind && !before.has(x.id));
    if (!n) return;
    setOpen((o) => new Set(o).add(n.id));
    setTimeout(() => {
      const el = document.querySelector<HTMLTextAreaElement>(`[data-topic="${n.id}"]`);
      el?.scrollIntoView({ block: "center", behavior: "smooth" });
      el?.focus({ preventScroll: true });
    }, 50);
  }

  /** Đổi buổi thì dòng chuyển tới đúng chỗ theo buổi: cuộn tới dòng đó và tô sáng một lúc để thầy / cô thấy nó đi đâu. */
  function showRow(id: string) {
    setTimeout(() => {
      const el = document.querySelector<HTMLElement>(`[data-row="${id}"]`);
      if (!el) return;
      el.scrollIntoView({ block: "nearest", behavior: "smooth" });
      el.dataset.flash = "1";
      setTimeout(() => delete el.dataset.flash, 1200);
    }, 30);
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
        <div className="flex gap-1 rounded-xl border border-white/15 bg-white/[0.04] p-1" role="tablist" aria-label="Loại nhóm">
          {KINDS.map((x) => (
            <button
              key={x.k}
              role="tab"
              aria-selected={kind === x.k}
              onClick={() => setKind(x.k)}
              className={cx("tap min-h-9 rounded-lg px-3 py-1.5 text-sm", kind === x.k ? "bg-[#0f766e] font-medium text-[#fff]" : "text-slate-200 hover:bg-[#0f766e]/[0.08] hover:text-white")}
            >
              {x.label}
            </button>
          ))}
        </div>
        {onPortal && <label className="ml-auto flex items-center gap-2 text-sm text-slate-300" title={`Sinh viên ghi ở Cổng sinh viên → Nhóm. Không ghi đè đề tài ${xhWord()} đã đặt.`}>
          <input type="checkbox" className="h-4 w-4 accent-[#0f766e]" checked={!topicLock} onChange={(e) => toggleTopicLock(!e.target.checked)} />
          Nhóm tự ghi tên đề tài
        </label>}
        <Button className={onPortal ? undefined : "ml-auto"} onClick={add} disabled={busy} data-hotkey="n">
          <Plus size={16} aria-hidden /> Thêm đề tài <Kbd k="N" />
        </Button>
      </div>
      {list.length > 0 && (() => {
        const noSession = list.filter((g) => g.present_session == null).length;
        const noTeam = list.filter((g) => !isTeam(g)).length;
        const scored = list.filter((g) => g.score != null).length;
        return (
          <p className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-slate-300" aria-label="Tình trạng đề tài">
            <span>{list.length} đề tài</span>
            <span className={noTeam ? "text-amber-200" : "text-teal-300"}>{noTeam ? `${noTeam} chưa có nhóm` : "Đủ nhóm"}</span>
            <span className={noSession ? "text-amber-200" : "text-teal-300"}>{noSession ? `${noSession} chưa chọn buổi` : "Đủ buổi"}</span>
            <span className={scored === list.length ? "text-teal-300" : undefined}>Đã chấm {scored}/{list.length}</span>
          </p>
        );
      })()}
      <ErrorText>{err}</ErrorText>

      {kind === "TT" && <GroupReviewPanel cls={cls} groups={groups} memberCount={memberCount} onPortal={onPortal} onScore={(g, score) => save(g, { score })} />}
      {kind === "TT" && db === sb && <GroupDeckPanel cls={cls} memberCount={memberCount} version={groups.length + groups.reduce((n, g) => n + (g.present_session ?? 0), 0)} />}

      {list.length === 0 ? (
        <Card className="flex flex-col items-center gap-2 px-4 py-8 text-center">
          <Presentation size={22} className="text-cyan-200" aria-hidden />
          <p className="text-sm text-slate-300">Chưa có đề tài nào. Bấm <b>Thêm đề tài</b> để tạo.</p>
        </Card>
      ) : (
        <Card dense className="overflow-hidden">
          <div className="sm:overflow-x-auto">
            {/* Điện thoại: mỗi đề tài là một thẻ (đề tài trên, Buổi + Nhóm, Điểm + Chi tiết bên dưới), không phải kéo ngang */}
            <table className="w-full text-sm max-sm:block sm:min-w-[56rem]">
              <thead className="bg-galaxy-panel text-left text-xs text-slate-300 max-sm:hidden">
                <tr>
                  <th className="w-10 px-3 py-2">#</th>
                  <th className="px-3 py-2">Đề tài</th>
                  <th className="w-48 px-3 py-2">Buổi</th>
                  <th className="w-52 px-3 py-2">Nhóm</th>
                  <th className="w-24 px-3 py-2 text-right">Điểm nhóm</th>
                  <th className="w-48 px-3 py-2" />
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
                      <tr data-row={g.id} className="border-t border-white/[0.06] align-top transition-colors duration-700 data-[flash]:bg-[#0f766e]/10 max-sm:grid max-sm:grid-cols-[1.25rem_minmax(0,1fr)_minmax(0,1fr)] max-sm:gap-2 max-sm:px-3 max-sm:py-3">
                        <td className="px-3 py-2 text-slate-400 tabular-nums max-sm:p-0 max-sm:pt-2">{i + 1}</td>
                        <td className="px-3 py-1.5 max-sm:col-span-2 max-sm:p-0">
                          <AutoText dataTopic={g.id} label={`Đề tài ${i + 1}`} value={g.topic ?? ""} rows={1} placeholder="Tên đề tài…" onSave={(v) => save(g, { topic: v || null, ...(g.detail?.topic_by ? { detail: withoutKey(g.detail, "topic_by") } : {}) })} />
                          {g.detail?.topic_by === "sv" && g.topic && <span className="mt-0.5 block text-xs text-teal-300">Nhóm tự ghi ở Cổng sinh viên</span>}
                        </td>
                        <td className="px-3 py-1.5 max-sm:col-start-2 max-sm:p-0">
                          <Select
                            aria-label={`Buổi thuyết trình đề tài ${i + 1}`}
                            className={SEL}
                            disabled={busy}
                            value={g.present_session ?? ""}
                            onChange={async (e) => {
                              if (await save(g, { present_session: e.target.value ? Number(e.target.value) : null })) showRow(g.id);
                            }}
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
                          <Select aria-label={`Nhóm thực hiện đề tài ${i + 1}`} className={SEL} disabled={busy} value={team ? g.id : ""}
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
                          <ScoreInput g={g} idx={i} onSave={save} />
                        </td>
                        <td className="px-3 py-1.5 max-sm:flex max-sm:justify-end max-sm:p-0">
                          <div className="flex items-center justify-end gap-1">
                            <button type="button" onClick={() => toggle(g.id)} aria-expanded={isOpen} className="tap inline-flex min-h-9 items-center gap-1 whitespace-nowrap rounded-lg border border-white/20 px-2 py-1 text-[#0f766e] hover:border-[#0f766e]/60 hover:bg-[#0f766e]/[0.06]">
                              <ChevronDown size={14} className={cx("transition-transform", isOpen && "rotate-180")} aria-hidden />
                              {isOpen ? "Thu gọn" : "Chi tiết"}
                            </button>
                            <button type="button" onClick={() => remove(g)} disabled={busy} aria-label={`Xoá đề tài ${i + 1}`} title="Xoá đề tài"
                              className="tap inline-flex min-h-9 items-center gap-1 rounded-lg border border-rose-300/40 px-2 py-1 text-rose-300 hover:border-rose-300/80 hover:bg-rose-400/10">
                              <Trash2 size={15} aria-hidden /> Xoá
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
                            <div className="flex flex-wrap gap-1.5" aria-label="Nhận xét nhanh">
                              {QUICK.filter((c) => !(g.comment ?? "").includes(c)).map((c) => (
                                <button key={c} type="button" disabled={busy} onClick={() => save(g, { comment: [(g.comment ?? "").trim(), c].filter(Boolean).join(" ") })}
                                  className="tap rounded-full px-2.5 py-1 text-xs text-slate-300 ring-1 ring-white/15 hover:bg-white/[0.06] disabled:opacity-50">
                                  + {c}
                                </button>
                              ))}
                            </div>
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
// Nhận xét nhanh sau buổi thuyết trình: bấm là thêm vào cuối nhận xét và lưu luôn.
const QUICK = ["Nội dung đầy đủ, đúng trọng tâm.", "Trình bày tự tin, rõ ràng.", "Slide đẹp, dễ theo dõi.", "Cần thêm ví dụ thực tế.", "Cần bám sát thời gian.", "Phần trả lời câu hỏi còn yếu.", "Các thành viên phối hợp tốt."];
/** Ô chọn Buổi / Nhóm: khung đậm, rê chuột viền xanh ngọc để thấy rõ chỗ bấm. */
const SEL = "tap py-1.5 disabled:opacity-60";
const short = (t: string | null | undefined) => { const v = (t ?? "").trim(); return v.length > 60 ? `${v.slice(0, 60)}…` : v; };

function ScoreInput({ g, idx, onSave }: { g: PGroup; idx: number; onSave: (g: PGroup, p: Partial<PGroup>) => Promise<boolean> }) {
  const [draft, setDraft] = useState<string | null>(null);
  const [bad, setBad] = useState(false);
  const [ok, setOk] = useState(false);
  const shown = draft ?? (g.score == null ? "" : String(g.score).replace(".", ","));
  async function commit() {
    if (draft === null) return;
    const v = parseNum(draft);
    if (v === "bad" || (v != null && (v < 0 || v > 10))) {
      setBad(true);
      return;
    }
    setBad(false);
    if (v !== g.score && (await onSave(g, { score: v }))) {
      setOk(true);
      setTimeout(() => setOk(false), 1500);
    }
    setDraft(null);
  }
  // Enter / ↓: lưu rồi sang ô điểm đề tài kế tiếp; ↑: đề tài trên. Chấm cả buổi không cần chuột.
  function move(e: React.KeyboardEvent<HTMLInputElement>, d: number) {
    e.preventDefault();
    const next = document.querySelector<HTMLInputElement>(`[data-pscore="${idx + d}"]`);
    if (next) { next.focus(); next.select(); }
    else e.currentTarget.blur();
  }
  return (
    <Input
      data-pscore={idx}
      aria-label={`Điểm nhóm ${g.name}`}
      inputMode="decimal"
      className={cx("w-20 py-1 text-right transition-colors", bad && "border-rose-400", ok && "border-teal-400 bg-teal-400/10")}
      value={shown}
      placeholder="0–10"
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onFocus={(e) => e.currentTarget.select()}
      onKeyDown={(e) => (e.key === "Enter" || e.key === "ArrowDown" ? move(e, 1) : e.key === "ArrowUp" ? move(e, -1) : undefined)}
      title={bad ? "Điểm nhóm phải từ 0 đến 10" : "Enter: lưu và sang đề tài kế tiếp"}
    />
  );
}

function AutoText({ dataTopic, label, title, value, rows, placeholder, onSave }: {
  dataTopic?: string;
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
        data-topic={dataTopic}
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

function withoutKey(o: Record<string, unknown>, k: string): Record<string, unknown> {
  const rest = { ...o };
  delete rest[k];
  return rest;
}
