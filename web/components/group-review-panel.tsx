"use client";
// Tab Thuyết trình → "Các nhóm chấm nhau" (29/12/2026, thầy Kiên: "các nhóm nhận xét nhóm thuyết trình + chấm điểm cho
// nhóm đó luôn … điểm có thể tới lẻ 0,1"; SQL 0054).
// Giảng viên chọn nhóm đang thuyết trình để mở chấm (portal.review_group), các nhóm khác gửi nhận xét + điểm ở Cổng sinh
// viên → Thuyết trình. Ở đây xem số nhóm đã chấm, điểm trung bình, từng nhận xét; bấm ghi điểm trung bình (làm tròn 0,1)
// vào điểm nhóm nếu muốn. Điểm chéo không tự vào bảng điểm.
import { ChevronDown, MessageSquareText, RefreshCw, Trash2 } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { fmtScore, reviewSummary, type GroupReview } from "@/lib/group-review";
import type { PRow } from "@/lib/presentations";
import { sb, viError } from "@/lib/supabase/client";
import type { ClassRow } from "@/lib/types";
import { Badge, Button, Card, cx, ErrorText, Notice, Select } from "./ui";
import { Xh } from "./xh";

const isTeamName = (n: string) => /^Nhóm \d+$/.test(n);
const teamNo = (n: string) => Number(n.match(/\d+/)?.[0] ?? 0);

export function GroupReviewPanel({ cls, groups, memberCount, onPortal, onScore }: {
  cls: ClassRow;
  groups: PRow[];
  memberCount: Map<string, number>;
  onPortal?: (patch: Record<string, unknown>) => Promise<boolean>;
  onScore: (g: PRow, score: number) => Promise<boolean>;
}) {
  const teams = useMemo(
    () => groups.filter((g) => g.kind === "TT" && isTeamName(g.name)).sort((a, b) => teamNo(a.name) - teamNo(b.name)),
    [groups],
  );
  const openId = typeof cls.portal?.review_group === "string" ? (cls.portal.review_group as string) : "";
  const portalOpen = cls.portal?.open === true;
  const [reviews, setReviews] = useState<GroupReview[] | null>(null);
  const [missing, setMissing] = useState(false); // database chưa chạy 0054
  const [show, setShow] = useState<string | null>(null);
  const [fold, setFold] = useState(!openId);
  const [err, setErr] = useState("");
  const [info, setInfo] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const { data, error } = await sb().from("group_reviews").select("id, target_id, reviewer_id, score, comment, updated_at").eq("class_id", cls.id);
    if (error) {
      if (/group_reviews/.test(error.message)) return setMissing(true);
      return setErr(viError(error));
    }
    setMissing(false);
    setReviews((data ?? []).map((r) => ({ ...r, score: Number(r.score) })) as GroupReview[]);
  }, [cls.id]);

  useEffect(() => {
    Promise.resolve().then(load);
    if (!openId) return;
    // Đang mở chấm trong giờ học: tải lại mỗi 15 giây để thấy các nhóm gửi tới đâu
    const t = setInterval(load, 15000);
    return () => clearInterval(t);
  }, [load, openId]);

  const byTarget = useMemo(() => {
    const m = new Map<string, GroupReview[]>();
    for (const r of reviews ?? []) m.set(r.target_id, [...(m.get(r.target_id) ?? []), r]);
    return m;
  }, [reviews]);
  const nameOf = (id: string) => groups.find((g) => g.id === id)?.name ?? "Nhóm đã xoá";
  // số nhóm có thể chấm một nhóm: các nhóm "Nhóm N" khác đang có sinh viên
  const raters = (id: string) => teams.filter((t) => t.id !== id && (memberCount.get(t.id) ?? 0) > 0).length;

  async function openFor(id: string) {
    if (!onPortal) return;
    setErr("");
    setInfo("");
    setBusy(true);
    const ok = await onPortal({ review_group: id || null, ...(id && !portalOpen ? { open: true } : {}) });
    setBusy(false);
    if (ok) setInfo(id ? `Đã mở cho các nhóm chấm ${nameOf(id)}. Sinh viên vào Cổng sinh viên → Thuyết trình để gửi nhận xét và điểm.` : "Đã đóng chấm. Sinh viên không gửi / sửa được nữa.");
  }

  async function writeScore(g: PRow, avg1: number) {
    if (g.score != null && !confirm(`${g.name} đang có điểm nhóm ${fmtScore(Number(g.score), 2)}. Ghi đè bằng điểm trung bình các nhóm chấm ${fmtScore(avg1)}?`)) return;
    setErr("");
    if (await onScore(g, avg1)) setInfo(`Đã ghi ${fmtScore(avg1)} vào điểm nhóm của ${g.name}.`);
  }

  async function remove(r: GroupReview) {
    if (!confirm(`Xoá nhận xét ${nameOf(r.reviewer_id)} gửi cho ${nameOf(r.target_id)}? Nhóm đó gửi lại được nếu còn mở chấm.`)) return;
    const { error } = await sb().from("group_reviews").delete().eq("id", r.id);
    if (error) return setErr(viError(error));
    await load();
  }

  if (missing) {
    return <Notice>Muốn cho các nhóm nhận xét và chấm điểm nhau, <Xh /> chạy file nâng cấp 0054 (Tình trạng hệ thống).</Notice>;
  }
  if (!teams.length) return null;

  return (
    <Card className="space-y-3 p-3" aria-label="Các nhóm chấm nhau">
      <button type="button" onClick={() => setFold(!fold)} aria-expanded={!fold} className="flex w-full flex-wrap items-center gap-2 text-left">
        <MessageSquareText size={16} className="text-cyan-200" aria-hidden />
        <h3 className="mr-auto text-sm font-semibold">Các nhóm nhận xét và chấm nhau</h3>
        {openId ? <Badge tone="green">Đang chấm {nameOf(openId)}</Badge> : <Badge>Đang đóng</Badge>}
        <ChevronDown size={16} className={cx("text-slate-400 transition-transform", !fold && "rotate-180")} aria-hidden />
      </button>
      {!fold && (<>
        <div className="flex flex-wrap items-end gap-2">
          <label className="text-xs text-slate-300">
            Nhóm đang thuyết trình
            <Select aria-label="Mở chấm cho nhóm" disabled={busy || !onPortal} value={openId} onChange={(e) => openFor(e.target.value)} className="mt-1 min-w-56 py-1.5">
              <option value="">— Đóng chấm —</option>
              {teams.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}{t.present_session ? ` · buổi ${t.present_session}` : ""}{t.topic?.trim() ? ` · ${t.topic.trim().slice(0, 40)}` : ""}
                </option>
              ))}
            </Select>
          </label>
          <Button variant="ghost" onClick={load}><RefreshCw size={15} aria-hidden /> Tải lại</Button>
        </div>
        <p className="text-xs text-slate-300">
          Mỗi nhóm khác gửi 1 nhận xét + 1 điểm (0–10, lẻ tới 0,1). Điểm chéo chỉ để tham khảo, không tự vào bảng điểm; bấm <b>Ghi vào điểm nhóm</b> nếu <Xh /> muốn dùng.
        </p>
        {!portalOpen && <p className="text-xs text-amber-200">Cổng sinh viên của lớp đang tắt. Chọn nhóm ở trên sẽ bật Cổng.</p>}

        <div className="overflow-x-auto rounded-xl border border-white/10">
          <table className="w-full text-sm">
            <thead className="bg-galaxy-panel text-left text-xs text-slate-300">
              <tr>
                <th className="px-2 py-2">Nhóm</th>
                <th className="px-2 py-2 text-right">Đã chấm</th>
                <th className="px-2 py-2 text-right">Điểm TB</th>
                <th className="px-2 py-2 text-right">Điểm nhóm</th>
                <th className="px-2 py-2" />
              </tr>
            </thead>
            <tbody>
              {teams.map((t) => {
                const rs = byTarget.get(t.id) ?? [];
                const s = reviewSummary(rs);
                const isOpen = show === t.id;
                return (
                  <tr key={t.id} className={cx("border-t border-white/[0.06] align-top", openId === t.id && "bg-[#0f766e]/[0.06]")}>
                    <td className="px-2 py-1.5">
                      <Badge tone="violet">{t.name}</Badge>
                      {isOpen && (
                        <ul className="mt-2 space-y-1.5">
                          {rs.length === 0 && <li className="text-xs text-slate-400">Chưa nhóm nào chấm.</li>}
                          {[...rs].sort((a, b) => teamNo(nameOf(a.reviewer_id)) - teamNo(nameOf(b.reviewer_id))).map((r) => (
                            <li key={r.id} className="rounded-lg border border-white/10 px-2 py-1.5">
                              <div className="flex items-center gap-2 text-xs text-slate-300">
                                <b className="text-slate-100">{nameOf(r.reviewer_id)}</b> · {fmtScore(r.score)} điểm
                                <button type="button" onClick={() => remove(r)} aria-label={`Xoá nhận xét của ${nameOf(r.reviewer_id)}`} className="ml-auto text-rose-300 hover:text-rose-200">
                                  <Trash2 size={14} aria-hidden />
                                </button>
                              </div>
                              <p className="mt-0.5 whitespace-pre-wrap text-slate-200">{r.comment}</p>
                            </li>
                          ))}
                        </ul>
                      )}
                    </td>
                    <td className="px-2 py-1.5 text-right tabular-nums text-slate-200">{s.count}/{raters(t.id)}</td>
                    <td className="px-2 py-1.5 text-right tabular-nums text-slate-50">{s.avg != null ? fmtScore(s.avg, 2) : "—"}</td>
                    <td className="px-2 py-1.5 text-right tabular-nums text-slate-300">{t.score != null ? fmtScore(Number(t.score), 2) : "—"}</td>
                    <td className="px-2 py-1.5">
                      <div className="flex flex-wrap justify-end gap-1">
                        <Button variant="ghost" className="py-1" onClick={() => setShow(isOpen ? null : t.id)}>{isOpen ? "Thu gọn" : "Xem nhận xét"}</Button>
                        {s.avg1 != null && (
                          <Button variant="secondary" className="py-1" onClick={() => writeScore(t, s.avg1!)}>Ghi {fmtScore(s.avg1)} vào điểm nhóm</Button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </>)}
      <ErrorText>{err}</ErrorText>
      <Notice>{info}</Notice>
    </Card>
  );
}
