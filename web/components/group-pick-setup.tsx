"use client";
// "Sinh viên tự chọn nhóm" trong Quản lý nhóm (24/12/2026, thầy Kiên yêu cầu; SQL 0039).
// Giảng viên: đặt số nhóm (tạo đủ "Nhóm 1" … "Nhóm N"), sĩ số tối đa mỗi nhóm, chọn nhóm trưởng từng nhóm,
// rồi Mở / Khoá cho sinh viên chọn ở Cổng sinh viên → Nhóm. Cấu hình lưu trong classes.portal:
// self_register (đang mở), pick_kind (TT / CK), pick_max, pick_both (vào nhóm TT nào thì nhóm CK cùng tên),
// pick_fit (28/12/2026, SQL 0051): tối đa mỗi nhóm tự khớp sĩ số, vd 60 SV ÷ 8 nhóm → 4 nhóm 8 bạn, 4 nhóm 7 bạn.
import { ChevronDown, ClipboardCopy, Lock, Unlock, Users } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { fitCaps, fitPlan, fitText, initialFit, splitHint } from "@/lib/group-fit";
import { byVnName } from "@/lib/vn-name";
import { publicOrigin } from "@/lib/brand";
import { groupPickText } from "@/lib/portal-invite";
import { sb, viError } from "@/lib/supabase/client";
import type { Enrollment, Group, GroupKind } from "@/lib/types";
import { copyText } from "@/lib/zalo";
import { Badge, Button, cx, ErrorText, Input, Notice, Select } from "./ui";
import { Xh } from "./xh";
import { xhWord } from "@/lib/xung-ho";

const KIND_TEXT: Record<GroupKind, string> = { TT: "nhóm thuyết trình (giữa kỳ)", CK: "nhóm cuối kỳ (tiểu luận)" };
const teamNo = (name: string) => Number(name.match(/^Nhóm (\d+)$/)?.[1] ?? NaN);

export function GroupPickSetup({ classId, classLabel, kind, enrollments, groups, otherGroups, portal, onPortal, afterBulk }: {
  classId: string;
  classLabel: string;
  kind: GroupKind;
  enrollments: Enrollment[];
  groups: Group[];
  /** Nhóm loại kia (để gợi ý khi nhóm cuối kỳ tách từ nhóm thuyết trình). */
  otherGroups: Group[];
  portal: Record<string, unknown>;
  onPortal: (patch: Record<string, unknown>) => Promise<boolean>;
  afterBulk: () => Promise<void>;
}) {
  const key = kind === "TT" ? "tt_group_id" : "ck_group_id";
  const teams = useMemo(
    () => groups.filter((g) => Number.isFinite(teamNo(g.name))).sort((a, b) => teamNo(a.name) - teamNo(b.name)),
    [groups],
  );
  const pickKind: GroupKind = portal.pick_kind === "CK" ? "CK" : "TT";
  const openHere = portal.self_register === true && pickKind === kind;
  const openOther = portal.self_register === true && pickKind !== kind;
  const savedMax = typeof portal.pick_max === "number" ? portal.pick_max : Number(portal.pick_max) || null;
  const [count, setCount] = useState(() => teams.length || Math.max(1, Math.ceil(enrollments.length / 5)));
  // Sĩ số thực tế: không tính bạn học ghép ở lớp khác (0041). Database chưa có cột thì dùng cả danh sách.
  const [realN, setRealN] = useState<number | null>(null);
  useEffect(() => {
    sb().from("enrollments").select("id", { count: "exact", head: true }).eq("class_id", classId).is("host_enrollment_id", null)
      .then(({ count: c, error }) => setRealN(error || c == null ? null : c));
  }, [classId, enrollments.length]);
  const n = realN ?? enrollments.length;
  // Tự khớp sĩ số (mặc định): đã bật, chưa đặt số, hoặc số đã lưu chính là số gợi ý cũ (làm tròn lên) → coi như chưa tự đặt.
  const [fit, setFit] = useState(() => initialFit(portal.pick_fit, savedMax, enrollments.length, teams.length || 1));
  const [maxText, setMaxText] = useState(savedMax ? String(savedMax) : "");
  const [both, setBoth] = useState(portal.pick_both === true);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [info, setInfo] = useState("");
  const [show, setShow] = useState(portal.self_register === true);

  const plan = fitPlan(n, count);
  const suggest = plan?.big ?? 0;
  const typed = /^\d+$/.test(maxText.trim()) && Number(maxText) > 0 ? Number(maxText) : null;
  // Số chặn chung: tự khớp thì là số lớn (ceil), để Cổng sinh viên / database bản cũ vẫn chặn đúng mức trên.
  const max = fit ? plan?.big ?? null : typed;
  const members = (g: Group) => enrollments.filter((e) => e[key] === g.id).length;
  const caps = useMemo(() => {
    const p = fitPlan(n, teams.length);
    if (!fit || !p) return null;
    return new Map(fitCaps(p, teams.map((g) => enrollments.filter((e) => e[key] === g.id).length)).map((c, i) => [teams[i].id, c]));
  }, [fit, n, teams, enrollments, key]);
  const byName = useMemo(() => [...enrollments].sort(byVnName), [enrollments]);
  const noLeader = teams.filter((g) => !g.leader_id).length;
  const missing = Math.max(0, count - teams.filter((g) => teamNo(g.name) <= count).length);
  const peerOpen = portal[kind === "TT" ? "peer_tt" : "peer_ck"] === true;
  // Nhóm loại kia: số bạn từng nhóm "Nhóm N" (gợi ý tách đều) và số bạn chưa có nhóm loại đang mở (cảnh báo khi chuyển).
  const otherKey = kind === "TT" ? "ck_group_id" : "tt_group_id";
  const otherSizes = useMemo(
    () => otherGroups.filter((g) => Number.isFinite(teamNo(g.name))).map((g) => enrollments.filter((e) => e[otherKey] === g.id).length),
    [otherGroups, enrollments, otherKey],
  );
  const split = fit ? splitHint(otherSizes, teams.length, fitPlan(n, teams.length)) : null;
  const openKey = pickKind === "TT" ? "tt_group_id" : "ck_group_id";
  const openMissing = openOther ? enrollments.filter((e) => !e[openKey]).length : 0;

  async function run(f: () => Promise<void>) {
    setBusy(true);
    setErr("");
    setInfo("");
    try {
      await f();
    } catch (e) {
      setErr(viError(e as Error));
    }
    setBusy(false);
  }

  const createTeams = () =>
    run(async () => {
      const rows = Array.from({ length: count }, (_, i) => ({ class_id: classId, kind, name: `Nhóm ${i + 1}` }));
      const { error } = await sb().from("class_groups").upsert(rows, { onConflict: "class_id,kind,name", ignoreDuplicates: true });
      if (error) throw error;
      await afterBulk();
      setInfo(missing ? `Đã tạo thêm ${missing} nhóm. Giờ chọn nhóm trưởng cho từng nhóm.` : `Đã có đủ ${count} nhóm.`);
    });

  const setLeader = (g: Group, enrollment: string) =>
    run(async () => {
      const { error } = await sb().rpc("set_group_leader", { p_group: g.id, p_enrollment: enrollment || null });
      if (error) throw error;
      await afterBulk();
    });

  const toggleOpen = (open: boolean) =>
    run(async () => {
      if (open && !fit && maxText.trim() && !typed) throw new Error("Số bạn tối đa mỗi nhóm phải là số nguyên dương (hoặc để trống).");
      if (open && openMissing > 0 && !confirm(
        `Còn ${openMissing} bạn chưa có ${KIND_TEXT[pickKind]}. Chuyển sang cho chọn ${KIND_TEXT[kind]} thì các bạn này không tự chọn ${KIND_TEXT[pickKind]} được nữa, ${xhWord()} phải xếp tay. Vẫn chuyển?`,
      )) return;
      const patch: Record<string, unknown> = open
        ? { open: true, self_register: true, pick_kind: kind, pick_max: max, pick_fit: fit, pick_both: kind === "TT" && both }
        : { self_register: false };
      if (!(await onPortal(patch))) throw new Error(`Chưa lưu được, ${xhWord()} thử lại.`);
      setInfo(open ? "Đã mở. Sinh viên vào Cổng sinh viên → Nhóm để chọn. Bấm “Chép tin gửi lớp” để báo cả lớp." : "Đã khoá. Sinh viên chỉ xem được nhóm của mình.");
    });

  async function copy() {
    const text = groupPickText(publicOrigin(), {
      className: classLabel,
      kindLabel: KIND_TEXT[kind],
      max,
      fit: fit && plan ? fitText(plan) : null,
      groups: teams.map((g) => ({ name: g.name, leader: enrollments.find((e) => e.id === g.leader_id)?.students.full_name ?? null })),
    });
    setInfo((await copyText(text)) ? "Đã chép tin, dán vào nhóm Zalo của lớp." : `Chưa chép được, ${xhWord()} thử lại.`);
  }

  return (
    <section className="space-y-3 rounded-xl border border-cyan-300/25 bg-cyan-400/[0.04] p-3" aria-label="Sinh viên tự chọn nhóm">
      <button type="button" onClick={() => setShow(!show)} aria-expanded={show} className="flex w-full flex-wrap items-center gap-2 text-left">
        <Users size={16} className="text-cyan-200" aria-hidden />
        <h4 className="mr-auto text-sm font-semibold">Sinh viên tự chọn nhóm</h4>
        {openHere ? <Badge tone="green">Đang mở cho sinh viên chọn</Badge> : openOther ? <Badge tone="amber">Đang mở cho {KIND_TEXT[pickKind]}</Badge> : <Badge>Chưa mở</Badge>}
        <ChevronDown size={16} className={cx("text-slate-400 transition-transform", show && "rotate-180")} aria-hidden />
      </button>
      {show && (<>
      <p className="text-xs text-slate-300">
        1. Đặt số nhóm và số bạn tối đa · 2. Chọn nhóm trưởng (nhóm trưởng thấy ngay mình ở nhóm số mấy) · 3. Mở cho sinh viên tự vào nhóm còn chỗ ở Cổng sinh viên → Nhóm. <Xh cap /> vẫn đổi tay ở bảng điểm được.
      </p>

      <div className="flex flex-wrap items-end gap-3">
        <label className="text-xs text-slate-300">
          Số nhóm
          <Input type="number" inputMode="numeric" min={1} max={100} value={count} onChange={(e) => setCount(Math.max(1, Math.min(100, Number(e.target.value) || 1)))} className="w-20" />
        </label>
        <Button variant="secondary" disabled={busy || missing === 0} onClick={createTeams}>
          {missing ? `Tạo thêm ${missing} nhóm` : `Đã có đủ ${count} nhóm`}
        </Button>
        <fieldset className="text-xs text-slate-300">
          <legend>Tối đa mỗi nhóm</legend>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <label className={cx("flex min-h-10 cursor-pointer items-center gap-1.5 rounded-lg px-2.5 text-sm ring-1 ring-inset", fit ? "bg-violet-500/15 text-slate-50 ring-violet-300/40" : "text-slate-300 ring-white/15")}>
              <input type="radio" name={`pick-fit-${kind}`} checked={fit} onChange={() => setFit(true)} className="accent-cyan-400" /> Tự khớp sĩ số
            </label>
            <label className={cx("flex min-h-10 cursor-pointer items-center gap-1.5 rounded-lg px-2.5 text-sm ring-1 ring-inset", !fit ? "bg-violet-500/15 text-slate-50 ring-violet-300/40" : "text-slate-300 ring-white/15")}>
              <input type="radio" name={`pick-fit-${kind}`} checked={!fit} onChange={() => { setFit(false); if (!maxText.trim() && suggest) setMaxText(String(suggest)); }} className="accent-cyan-400" /> Tự đặt
            </label>
            {!fit && <Input inputMode="numeric" value={maxText} placeholder={suggest ? `vd ${suggest}` : "—"} onChange={(e) => setMaxText(e.target.value)} className="w-20" aria-label="Số bạn tối đa mỗi nhóm" aria-describedby="pick-max-hint" />}
          </div>
        </fieldset>
      </div>
      <p id="pick-max-hint" className="text-xs text-slate-300">
        {plan ? <><b className="text-slate-50">{fitText(plan)}</b>{realN != null && realN !== enrollments.length && ` (không tính ${enrollments.length - realN} bạn học ghép ở lớp khác)`}.</> : "Chưa có sinh viên."}
        {fit ? " Sĩ số hoặc số nhóm đổi thì tự chia lại; ai đã vào nhóm vẫn giữ nguyên." : maxText.trim() ? ` Đang tự đặt ${maxText.trim()} bạn/nhóm cho mọi nhóm.` : " Để trống = không giới hạn."}
      </p>
      {split && (
        <p className="text-xs text-amber-200">
          Có {teams.length} nhóm, gấp {split.ratio} lần {otherSizes.length} {KIND_TEXT[kind === "TT" ? "CK" : "TT"]}. Nếu sinh viên tách mỗi nhóm kia thành {split.ratio} nhóm thì Tự khớp sẽ chặn nhóm {split.maxOther} bạn tách đều. Nên chọn Tự đặt {split.suggest} bạn.
          {" "}<button type="button" className="underline" onClick={() => { setFit(false); setMaxText(String(split.suggest)); }}>Đặt {split.suggest} bạn</button>
        </p>
      )}
      {openMissing > 0 && (
        <p className="text-xs text-amber-200">Đang mở cho {KIND_TEXT[pickKind]} và còn {openMissing} bạn chưa có nhóm loại đó. Chuyển sang loại này thì các bạn đó phải để <Xh /> xếp tay.</p>
      )}
      {kind === "TT" && (
        <label className="flex items-start gap-2 text-sm text-slate-200">
          <input type="checkbox" checked={both} onChange={(e) => setBoth(e.target.checked)} className="mt-0.5 accent-cyan-400" />
          Vào nhóm thuyết trình nào thì xếp luôn vào nhóm cuối kỳ cùng số
        </label>
      )}

      {teams.length > 0 && (
        <div className="max-h-[40dvh] overflow-auto rounded-xl border border-white/10">
          <table className="w-full text-sm">
            <thead className="sticky top-0 z-10 bg-galaxy-panel text-left text-xs text-slate-300">
              <tr>
                <th className="w-20 px-2 py-2">Nhóm</th>
                <th className="px-2 py-2">Nhóm trưởng</th>
                <th className="w-20 px-2 py-2 text-right">Đã vào</th>
              </tr>
            </thead>
            <tbody>
              {teams.map((g) => {
                const m = members(g);
                return (
                  <tr key={g.id} className="border-t border-white/[0.06]">
                    <td className="px-2 py-1.5"><Badge tone={kind === "TT" ? "violet" : "cyan"}>{g.name}</Badge></td>
                    <td className="px-1 py-1">
                      <Select value={g.leader_id ?? ""} disabled={busy} onChange={(e) => setLeader(g, e.target.value)} aria-label={`Nhóm trưởng ${g.name}`} className="w-full min-w-0 py-1.5">
                        <option value="">— Chưa chọn —</option>
                        {byName.map((e) => (
                          <option key={e.id} value={e.id}>{e.students.full_name} · {e.students.student_code}</option>
                        ))}
                      </Select>
                    </td>
                    {(() => {
                      const cap = caps?.get(g.id) ?? max;
                      return (
                        <td className={`px-2 py-1.5 text-right tabular-nums ${cap && m >= cap ? "text-amber-200" : "text-slate-200"}`}>
                          {m}{cap ? `/${cap}` : ""}
                        </td>
                      );
                    })()}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {peerOpen && <p className="text-xs text-amber-200">Lớp đang mở đánh giá % đóng góp cho loại nhóm này, nên sinh viên không tự đổi nhóm được. Tắt ở tab Cài đặt nếu cần cho chọn lại.</p>}
      {teams.length > 0 && noLeader > 0 && <p className="text-xs text-slate-400">Còn {noLeader} nhóm chưa có nhóm trưởng. Mở chọn vẫn được, sinh viên vào nhóm trống bình thường.</p>}
      <ErrorText>{err}</ErrorText>
      <Notice>{info}</Notice>

      <div className="flex flex-wrap gap-2">
        {openHere ? (
          <>
            <Button variant={fit !== (portal.pick_fit === true) || max !== savedMax ? "primary" : "secondary"} disabled={busy} onClick={() => toggleOpen(true)}>
              {fit !== (portal.pick_fit === true) || max !== savedMax ? "Lưu cách chia mới" : "Lưu số bạn tối đa"}
            </Button>
            <Button variant="danger" disabled={busy} onClick={() => toggleOpen(false)}><Lock size={16} aria-hidden /> Khoá chọn nhóm</Button>
          </>
        ) : (
          <Button disabled={busy || teams.length === 0} onClick={() => toggleOpen(true)}>
            <Unlock size={16} aria-hidden /> {openOther ? `Chuyển sang cho chọn ${KIND_TEXT[kind]}` : "Mở cho sinh viên chọn nhóm"}
          </Button>
        )}
        <Button variant="ghost" disabled={teams.length === 0} onClick={copy}><ClipboardCopy size={16} aria-hidden /> Chép tin gửi lớp</Button>
      </div>
      </>)}
    </section>
  );
}
