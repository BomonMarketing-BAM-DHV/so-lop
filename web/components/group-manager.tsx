"use client";
// Quản lý nhóm Giữa kỳ (TT) và Cuối kỳ (CK): thêm nhóm, đặt đề tài, chấm điểm nhóm
// (tự áp cho mọi thành viên), chia sinh viên tự động (đều theo MSSV hoặc ngẫu nhiên), xoá nhóm,
// và cho sinh viên tự chọn nhóm ở Cổng sinh viên (group-pick-setup.tsx).
import { Percent, Plus, Shuffle, Trash2 } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { fmt } from "@/lib/grading/words";
import { sb, viError } from "@/lib/supabase/client";
import { n, type Enrollment, type Group, type GroupKind } from "@/lib/types";
import { CellInput } from "./grade-cells";
import { GroupPickSetup } from "./group-pick-setup";
import { Badge, Button, cx, Dialog, ErrorText, Input, Notice } from "./ui";
import { xhWord } from "@/lib/xung-ho";

const KINDS: { k: GroupKind; label: string }[] = [
  { k: "TT", label: "Nhóm Giữa kỳ (Thuyết trình)" },
  { k: "CK", label: "Nhóm Cuối kỳ (Tiểu luận)" },
];

export function GroupManager({ onClose, classId, classLabel, portal, onPortal, enrollments, groupsOf, setGroups, setEnrollments, addGroup, saveGroupField, err, afterBulk }: {
  onClose: () => void;
  classId: string;
  classLabel: string;
  portal: Record<string, unknown>;
  onPortal?: (patch: Record<string, unknown>) => Promise<boolean>;
  enrollments: Enrollment[];
  groupsOf: Record<GroupKind, Group[]>;
  setGroups: (f: (g: Group[]) => Group[]) => void;
  setEnrollments: (f: (e: Enrollment[]) => Enrollment[]) => void;
  addGroup: (kind: GroupKind) => Promise<Group | undefined>;
  saveGroupField: (gr: Group, field: "score" | "topic", raw: string) => Promise<boolean>;
  err: string;
  afterBulk: () => Promise<void>;
}) {
  const [kind, setKind] = useState<GroupKind>("TT");
  const key = kind === "TT" ? "tt_group_id" : "ck_group_id";
  const list = groupsOf[kind];
  const unassigned = enrollments.filter((e) => !e[key]).length;
  const [count, setCount] = useState(() => Math.max(1, Math.ceil(enrollments.length / 5)));
  const [random, setRandom] = useState(false);
  const [onlyEmpty, setOnlyEmpty] = useState(true);
  const [busy, setBusy] = useState(false);
  const [myErr, setMyErr] = useState("");
  const [info, setInfo] = useState("");
  const [peer, setPeer] = useState<Group | null>(null);

  const members = (gr: Group) => enrollments.filter((e) => e[key] === gr.id);
  const assignedSome = enrollments.length - unassigned > 0;

  async function autoSplit() {
    const full = !onlyEmpty || !assignedSome;
    if (full && assignedSome && !confirm(`Chia lại TOÀN BỘ ${enrollments.length} sinh viên vào ${count} nhóm ${kind}? Nhóm hiện tại của các bạn sẽ bị thay.`)) return;
    setBusy(true);
    setMyErr("");
    setInfo("");
    const { data, error } = await sb().rpc("auto_group", { p_class: classId, p_kind: kind, p_count: count, p_random: random, p_only_empty: !full });
    if (error) setMyErr(viError(error));
    else {
      await afterBulk();
      setInfo(`Đã xếp ${data} sinh viên vào ${count} nhóm${random ? " (ngẫu nhiên)" : " (đều theo MSSV)"}.`);
    }
    setBusy(false);
  }

  async function removeGroup(gr: Group) {
    const m = members(gr).length;
    if (!confirm(`Xoá ${gr.name}${m ? ` (${m} sinh viên sẽ thành "chưa có nhóm")` : ""}?${n(gr.score) != null ? " Điểm nhóm cũng bị xoá." : ""}`)) return;
    setBusy(true);
    setMyErr("");
    const { error } = await sb().from("class_groups").delete().eq("id", gr.id);
    setBusy(false);
    if (error) return setMyErr(viError(error));
    setGroups((l) => l.filter((x) => x.id !== gr.id));
    setEnrollments((l) => l.map((e) => (e[key] === gr.id ? { ...e, [key]: null } : e)));
    await afterBulk();
  }

  return (
    <Dialog open onClose={onClose} title="Quản lý nhóm" wide>
      <div className="space-y-4">
        <div className="mirror flex w-fit rounded-xl p-0.5" role="tablist" aria-label="Loại nhóm">
          {KINDS.map((x) => (
            <button
              key={x.k}
              role="tab"
              aria-selected={kind === x.k}
              onClick={() => {
                setKind(x.k);
                setInfo("");
                setPeer(null);
              }}
              className={cx("rounded-lg px-3 py-1.5 text-sm", kind === x.k ? "bg-violet-500/30 text-violet-50" : "text-slate-200 hover:text-white")}
            >
              {x.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-end gap-3 rounded-xl border border-white/10 bg-white/[0.03] p-3">
          <Button variant="secondary" disabled={busy} onClick={() => addGroup(kind)}>
            <Plus size={16} /> Thêm nhóm
          </Button>
          <span className="hidden h-8 w-px bg-white/10 sm:block" />
          <label className="text-xs text-slate-300">
            Số nhóm
            <Input type="number" min={1} max={100} value={count} onChange={(e) => setCount(Math.max(1, Math.min(100, Number(e.target.value) || 1)))} className="w-20" />
          </label>
          <div className="flex flex-col gap-1 text-sm text-slate-200">
            <label className="flex items-center gap-2">
              <input type="radio" name="mode" checked={!random} onChange={() => setRandom(false)} className="accent-cyan-400" /> Chia đều theo MSSV
            </label>
            <label className="flex items-center gap-2">
              <input type="radio" name="mode" checked={random} onChange={() => setRandom(true)} className="accent-cyan-400" /> Chia ngẫu nhiên
            </label>
          </div>
          {assignedSome && (
            <label className="flex items-center gap-2 text-sm text-slate-200">
              <input type="checkbox" checked={onlyEmpty} onChange={(e) => setOnlyEmpty(e.target.checked)} className="accent-cyan-400" />
              Chỉ xếp {unassigned} bạn chưa có nhóm
            </label>
          )}
          <Button disabled={busy || enrollments.length === 0 || (assignedSome && onlyEmpty && unassigned === 0)} onClick={autoSplit}>
            <Shuffle size={16} /> {busy ? "Đang chia…" : "Chia nhóm tự động"}
          </Button>
        </div>

        {onPortal && (
          <GroupPickSetup key={kind} classId={classId} classLabel={classLabel} kind={kind} enrollments={enrollments} groups={list} otherGroups={groupsOf[kind === "TT" ? "CK" : "TT"]}
            portal={portal} onPortal={onPortal} afterBulk={afterBulk} />
        )}

        <ErrorText>{myErr || err}</ErrorText>
        <Notice>{info}</Notice>

        <div className="flex flex-wrap gap-2 text-sm">
          <Badge>{list.length} nhóm</Badge>
          <Badge tone={unassigned ? "amber" : "green"}>{unassigned ? `${unassigned} sinh viên chưa có nhóm` : "Mọi sinh viên đã có nhóm"}</Badge>
        </div>

        {list.length === 0 ? (
          <p className="text-sm text-slate-300">Chưa có nhóm {kind}. Bấm <b>Thêm nhóm</b> hoặc <b>Chia nhóm tự động</b>.</p>
        ) : (
          <div className="max-h-[50dvh] overflow-auto rounded-xl border border-white/10">
            <table className="w-full min-w-[38rem] text-sm">
              <thead className="sticky top-0 z-10 bg-galaxy-panel text-left text-xs text-slate-300">
                <tr>
                  <th className="px-2 py-2">Nhóm</th>
                  <th className="px-2 py-2">Đề tài ✎</th>
                  <th className="px-2 py-2">Thành viên</th>
                  <th className="w-24 px-2 py-2 text-right">Điểm nhóm ✎</th>
                  <th className="w-10" />
                  <th className="w-10" />
                </tr>
              </thead>
              <tbody>
                {list.map((gr, i) => {
                  const m = members(gr);
                  return (
                    <tr key={gr.id} className="border-t border-white/[0.06] align-top">
                      <td className="px-2 py-1.5">
                        <Badge tone={kind === "TT" ? "violet" : "cyan"}>{gr.name}</Badge>
                      </td>
                      <td className="min-w-48 px-0.5 py-0.5">
                        <CellInput id={`${i}:gtopic`} align="left" label={`Đề tài ${gr.name}`} value={gr.topic ?? ""} placeholder="Đề tài / thương hiệu…" onCommit={(v) => saveGroupField(gr, "topic", v)} />
                      </td>
                      <td className="px-2 py-1.5 text-xs text-slate-300">
                        <span className="font-medium text-slate-100 tabular-nums">{m.length} SV</span>
                        {m.length > 0 && <span>: {m.map((e) => e.students.full_name.split(/\s+/).at(-1)).join(", ")}</span>}
                      </td>
                      <td className="bg-cyan-400/[0.04] px-0.5 py-0.5">
                        <CellInput id={`${i}:gscore`} label={`Điểm ${gr.name}`} placeholder="—" value={gr.score == null ? "" : fmt(n(gr.score), 2)} onCommit={(v) => saveGroupField(gr, "score", v)} />
                      </td>
                      <td className="px-1 py-0.5 text-right">
                        <Button variant="ghost" className={cx("px-2 py-1", peer?.id === gr.id && "bg-violet-500/25 text-violet-50")} aria-label={`% đóng góp ${gr.name}`} title="% đóng góp do sinh viên chấm" onClick={() => setPeer(peer?.id === gr.id ? null : gr)}>
                          <Percent size={15} />
                        </Button>
                      </td>
                      <td className="px-1 py-0.5 text-right">
                        <Button variant="ghost" className="px-2 py-1" aria-label={`Xoá ${gr.name}`} disabled={busy} onClick={() => removeGroup(gr)}>
                          <Trash2 size={15} />
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {peer && list.some((g) => g.id === peer.id) && (
          <PeerPanel key={peer.id} group={peer} members={members(peer)} kind={kind} afterApply={afterBulk} />
        )}
        <p className="text-xs text-slate-300">
          Điểm nhóm tự áp cho mọi thành viên ({kind === "TT" ? "điểm TT" : "điểm CK"} = điểm nhóm × % đóng góp của từng bạn). Đổi nhóm của từng bạn ngay ở cột
          “Nhóm {kind}” trong bảng điểm.
        </p>
      </div>
    </Dialog>
  );
}

type PeerRow = { enrollment_id: string; n_reviews: number; avg_pct: number | null; self_pct: number | null; lead_pct: number | null; warn: boolean };

/** % đóng góp sinh viên chấm cho nhau (Cổng sinh viên) → áp vào %TT / %CK. */
function PeerPanel({ group, members, kind, afterApply }: { group: Group; members: Enrollment[]; kind: GroupKind; afterApply: () => Promise<void> }) {
  const [rows, setRows] = useState<PeerRow[] | null>(null);
  const [err, setErr] = useState("");
  const [info, setInfo] = useState("");
  const load = useCallback(async () => {
    const { data, error } = await sb().rpc("peer_summary", { p_group: group.id });
    if (error) return setErr(viError(error));
    setRows(data as PeerRow[]);
  }, [group.id]);
  useEffect(() => {
    Promise.resolve().then(load);
  }, [load]);

  async function apply() {
    setErr("");
    const { data, error } = await sb().rpc("apply_peer_pct", { p_group: group.id });
    if (error) return setErr(viError(error));
    await afterApply();
    setInfo(`Đã áp % cho ${data} bạn. Bạn bị cảnh báo lệch: ${xhWord()} tự nhập % ở bảng điểm.`);
  }

  const by = new Map((rows ?? []).map((r) => [r.enrollment_id, r]));
  const pctKey = kind === "TT" ? "tt_pct" : "ck_pct";
  return (
    <div className="space-y-2 rounded-xl border border-violet-300/30 bg-violet-500/[0.06] p-3">
      <div className="flex flex-wrap items-center gap-2">
        <h4 className="mr-auto text-sm font-semibold">% đóng góp · {group.name}</h4>
        <Button variant="secondary" className="py-1 text-xs" onClick={apply} disabled={!rows?.some((r) => r.avg_pct != null && !r.warn)}>
          Áp % trung bình vào {kind === "TT" ? "%TT" : "%CK"}
        </Button>
      </div>
      <ErrorText>{err}</ErrorText>
      <Notice>{info}</Notice>
      {!rows ? (
        <p className="text-xs text-slate-400">Đang tải…</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[30rem] text-xs">
          <thead className="text-left text-slate-300">
            <tr>
              <th className="py-1">Thành viên</th>
              <th className="py-1 text-right">Số phiếu</th>
              <th className="py-1 text-right">TB bạn chấm</th>
              <th className="py-1 text-right">Tự chấm</th>
              <th className="py-1 text-right">Nhóm trưởng</th>
              <th className="py-1 text-right">% hiện tại</th>
              <th className="py-1" />
            </tr>
          </thead>
          <tbody>
            {members.map((e) => {
              const r = by.get(e.id);
              const cur = n(e[pctKey]);
              return (
                <tr key={e.id} className="border-t border-white/[0.06]">
                  <td className="py-1">{e.students.full_name}</td>
                  <td className="py-1 text-right tabular-nums">{r?.n_reviews ?? 0}</td>
                  <td className="py-1 text-right tabular-nums">{r?.avg_pct == null ? "—" : `${r.avg_pct}%`}</td>
                  <td className="py-1 text-right tabular-nums">{r?.self_pct == null ? "—" : `${n(r.self_pct)}%`}</td>
                  <td className="py-1 text-right tabular-nums">{r?.lead_pct == null ? "—" : `${n(r.lead_pct)}%`}</td>
                  <td className="py-1 text-right tabular-nums">{cur == null ? "100%" : `${cur}%`}</td>
                  <td className="py-1 pl-2">{r?.warn && <Badge tone="amber">Lệch</Badge>}</td>
                </tr>
              );
            })}
          </tbody>
          </table>
        </div>
      )}
      <p className="text-[11px] text-slate-400">Sinh viên chấm khi lớp bật “Mở đánh giá % đóng góp” ở Cài đặt. “Lệch” = tự chấm hoặc nhóm trưởng chấm khác trung bình quá ngưỡng.</p>
    </div>
  );
}
