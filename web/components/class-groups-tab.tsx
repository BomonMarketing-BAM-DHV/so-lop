"use client";
// Mục "Nhóm" (nhóm Sinh viên & nhóm, 24/12/2026): xem nhanh mọi nhóm giữa kỳ / cuối kỳ: đề tài, buổi thuyết trình,
// nhóm trưởng, thành viên, điểm nhóm. Nút "Quản lý nhóm" mở đúng hộp thoại Quản lý nhóm như ở Bảng điểm (thêm nhóm,
// chia tự động, sinh viên tự chọn nhóm…). Không đổi dữ liệu hay công thức điểm.
import { Check, Copy, Crown, Search, UsersRound } from "lucide-react";
import { useMemo, useState } from "react";
import { sb, viError } from "@/lib/supabase/client";
import type { ClassRow, Enrollment, Group, GroupKind } from "@/lib/types";
import { memberCounts, orderOf, splitTeams, type PRow } from "@/lib/presentations";
import { byGroupName, groupNo, parseNum } from "./grade-cells";
import { GroupManager } from "./group-manager";
import { Kbd } from "./hotkeys";
import { Badge, Button, Card, cx, ErrorText, Input } from "./ui";

const fold = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[đĐ]/g, "d").toLowerCase();

export function ClassGroupsTab({ cls, enrollments, setEnrollments, groups, setGroups, reloadGroups, reloadEnrollments, reloadGrades, onPortal, go }: {
  cls: ClassRow;
  enrollments: Enrollment[];
  setEnrollments: (f: (e: Enrollment[]) => Enrollment[]) => void;
  groups: Group[];
  setGroups: (f: (g: Group[]) => Group[]) => void;
  reloadGroups: () => Promise<void>;
  reloadEnrollments: () => Promise<void>;
  reloadGrades: () => Promise<void>;
  onPortal: (patch: Record<string, unknown>) => Promise<boolean>;
  go: (tab: string) => void;
}) {
  const [kind, setKind] = useState<GroupKind>("TT");
  const [managing, setManaging] = useState(false);
  const [err, setErr] = useState("");
  // Đề tài chưa giao nhóm ("Đề tài k", không sinh viên) nằm chung bảng class_groups với nhóm; ở đây chỉ coi dòng nhóm là nhóm,
  // đề tài hiện thành danh sách riêng bên dưới (29/12/2026, thầy Kiên: "đề tài bị trùng cấp với nhóm thuyết trình, tách ra").
  const counts = useMemo(() => memberCounts(enrollments), [enrollments]);
  const { groupsOf, topicsOf } = useMemo(() => {
    const tt = splitTeams(groups.filter((x) => x.kind === "TT"), counts);
    const ck = splitTeams(groups.filter((x) => x.kind === "CK"), counts);
    const byNo = (a: Group, b: Group) => orderOf(a as unknown as PRow) - orderOf(b as unknown as PRow);
    return {
      groupsOf: { TT: tt.teams.sort(byGroupName), CK: ck.teams.sort(byGroupName) },
      topicsOf: { TT: tt.topics.sort(byNo), CK: ck.topics.sort(byNo) },
    };
  }, [groups, counts]);
  const topics = topicsOf[kind];
  const key = kind === "TT" ? "tt_group_id" : "ck_group_id";
  const list = groupsOf[kind];
  const unassigned = enrollments.filter((e) => !e[key]);
  // Tìm nhanh "bạn này ở nhóm nào" theo tên / MSSV / tên nhóm / đề tài (không dấu cũng được).
  const [q, setQ] = useState("");
  const [copied, setCopied] = useState(false);
  const fq = fold(q.trim());
  const hit = (e: Enrollment) => !!fq && (fold(e.students.full_name).includes(fq) || e.students.student_code.toLowerCase().includes(fq));
  const shown = fq ? list.filter((g) => fold(`${g.name} ${g.topic ?? ""}`).includes(fq) || enrollments.some((e) => e[key] === g.id && hit(e))) : list;
  async function copyList() {
    const text = list.map((g) => {
      const ms = enrollments.filter((e) => e[key] === g.id);
      const lead = ms.find((e) => e.id === g.leader_id);
      return [`${g.name}${g.topic ? `: ${g.topic}` : ""}`, ...ms.map((e) => `- ${e.students.full_name} (${e.students.student_code})${e === lead ? " · nhóm trưởng" : ""}`)].join("\n");
    }).join("\n\n");
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setErr("Trình duyệt chưa cho chép. Thử lại sau khi bấm vào trang.");
    }
  }

  async function addGroup(k: GroupKind): Promise<Group | undefined> {
    setErr("");
    const max = Math.max(0, ...groupsOf[k].map((x) => groupNo(x.name)).filter((x) => x < 1e9));
    const { data, error } = await sb().from("class_groups").insert({ class_id: cls.id, kind: k, name: `Nhóm ${max + 1}` }).select("id, kind, name, topic, score, leader_id").single();
    if (error) {
      setErr(viError(error));
      return undefined;
    }
    setGroups((l) => [...l, data as Group]);
    return data as Group;
  }

  async function saveGroupField(gr: Group, field: "score" | "topic", raw: string): Promise<boolean> {
    setErr("");
    let value: number | string | null;
    if (field === "score") {
      const v = parseNum(raw);
      if (v === "bad" || (v != null && (v < 0 || v > 10))) {
        setErr("Điểm nhóm phải từ 0 đến 10.");
        return false;
      }
      value = v;
    } else value = raw.trim() || null;
    const { error } = await sb().from("class_groups").update({ [field]: value }).eq("id", gr.id);
    if (error) {
      setErr(viError(error));
      return false;
    }
    setGroups((l) => l.map((x) => (x.id === gr.id ? { ...x, [field]: value } : x)));
    if (field === "score") reloadGrades();
    return true;
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="inline-flex rounded-xl border border-white/15 p-0.5" role="tablist" aria-label="Loại nhóm">
          {(["TT", "CK"] as const).map((k) => (
            <button key={k} type="button" role="tab" aria-selected={kind === k} onClick={() => setKind(k)}
              className={cx("tap min-h-9 rounded-lg px-3 text-sm font-medium", kind === k ? "bg-[#0f766e] text-[#fff]" : "text-slate-200 hover:bg-white/[0.06]")}>
              {k === "TT" ? "Giữa kỳ (thuyết trình)" : "Cuối kỳ"} <span className="tabular-nums opacity-80">({groupsOf[k].length})</span>
            </button>
          ))}
        </div>
        <div className="ml-auto flex flex-wrap gap-2">
          {list.length > 0 && (
            <Button variant="ghost" onClick={copyList} title="Chép danh sách nhóm để dán vào Zalo, Teams…">
              {copied ? <Check size={15} aria-hidden /> : <Copy size={15} aria-hidden />} {copied ? "Đã chép" : "Chép danh sách"}
            </Button>
          )}
          <Button variant="secondary" onClick={() => go("thuyet-trinh")}>Xếp buổi thuyết trình</Button>
          <Button onClick={() => setManaging(true)} data-hotkey="n"><UsersRound size={16} aria-hidden /> Quản lý nhóm <Kbd k="N" /></Button>
        </div>
      </div>
      {list.length > 3 && (
        <label className="relative block max-w-sm">
          <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden />
          <Input value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === "Escape" && setQ("")} className="pl-9" placeholder="Tìm bạn, MSSV, nhóm hay đề tài…" aria-label="Tìm trong các nhóm" />
        </label>
      )}
      <ErrorText>{err}</ErrorText>
      {unassigned.length > 0 && enrollments.length > 0 && (
        <details className="text-sm text-amber-200">
          <summary className="cursor-pointer">{unassigned.length}/{enrollments.length} sinh viên chưa vào nhóm {kind === "TT" ? "giữa kỳ" : "cuối kỳ"}. Bấm “Quản lý nhóm” để chia tự động hoặc cho sinh viên tự chọn. <span className="underline">Xem tên</span></summary>
          <p className="mt-1 text-slate-300">{unassigned.map((e) => e.students.full_name).join(", ")}</p>
        </details>
      )}

      {list.length === 0 ? (
        <Card className="p-5 text-sm text-slate-300">Chưa có nhóm {kind === "TT" ? "giữa kỳ" : "cuối kỳ"}. Bấm “Quản lý nhóm” để tạo nhóm hoặc chia tự động.</Card>
      ) : (
        <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {fq && shown.length === 0 && <li className="text-sm text-slate-400">Không thấy “{q.trim()}” trong nhóm nào{unassigned.some(hit) ? " (bạn này chưa vào nhóm)" : ""}.</li>}
          {shown.map((g) => {
            const members = enrollments.filter((e) => e[key] === g.id)
              .sort((a, b) => (a.id === g.leader_id ? -1 : b.id === g.leader_id ? 1 : a.students.student_code.localeCompare(b.students.student_code, "vi", { numeric: true })));
            const ps = (g as Group & { present_session?: number | null }).present_session;
            return (
              <li key={g.id}>
                <Card className="h-full space-y-1.5 p-3">
                  <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                    <span className="font-semibold text-slate-50">{g.name}</span>
                    <span className="text-xs text-slate-400">{members.length} SV</span>
                    {ps != null && <Badge tone="blue">Buổi {ps}</Badge>}
                    {g.score != null && <Badge tone="emerald">Điểm {String(g.score).replace(".", ",")}</Badge>}
                    {!g.leader_id && members.length > 0 && <span className="text-xs text-amber-200">Chưa có nhóm trưởng</span>}
                  </div>
                  <div className="text-sm text-slate-200">{g.topic ? g.topic : <span className="text-slate-400">Chưa ghi đề tài</span>}</div>
                  {members.length > 0 && (
                    <ul className="space-y-0.5 text-sm">
                      {members.map((e) => (
                        <li key={e.id} className="flex min-w-0 items-center gap-1.5">
                          {e.id === g.leader_id ? <Crown size={13} className="shrink-0 text-amber-300" aria-label="Nhóm trưởng" /> : <span className="w-[13px] shrink-0" aria-hidden />}
                          <span className={cx("truncate rounded px-0.5", e.id === g.leader_id ? "font-semibold text-slate-50" : "text-slate-200", hit(e) && "bg-amber-300/25 text-slate-50")}>{e.students.full_name}</span>
                          <span className="shrink-0 font-mono text-[11px] text-slate-400">{e.students.student_code}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </Card>
              </li>
            );
          })}
        </ul>
      )}

      {topics.length > 0 && (
        <Card className="space-y-2 p-4">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold text-slate-50">Đề tài chưa giao cho nhóm ({topics.length})</span>
            <Button variant="secondary" className="ml-auto" onClick={() => go("thuyet-trinh")}>Giao đề tài cho nhóm</Button>
          </div>
          <p className="text-sm text-slate-400">Đây là danh sách đề tài, không phải nhóm. Mở tab Thuyết trình, chọn nhóm cho từng đề tài thì đề tài chuyển vào thẻ của nhóm đó.</p>
          <ol className="space-y-1 text-sm">
            {topics.map((t, i) => {
              const ps = (t as Group & { present_session?: number | null }).present_session;
              return (
                <li key={t.id} className="flex flex-wrap items-baseline gap-2 rounded-lg border border-white/[0.08] px-3 py-1.5">
                  <span className="tabular-nums text-slate-400">{i + 1}.</span>
                  <span className="min-w-0 flex-1 text-slate-100">{t.topic?.trim() || <span className="text-slate-400">Chưa ghi tên đề tài</span>}</span>
                  {ps != null && <Badge tone="blue">Buổi {ps}</Badge>}
                </li>
              );
            })}
          </ol>
        </Card>
      )}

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
    </div>
  );
}
