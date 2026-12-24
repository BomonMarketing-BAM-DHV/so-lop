"use client";
// Mục "Nhóm" (nhóm Sinh viên & nhóm, 24/12/2026): xem nhanh mọi nhóm giữa kỳ / cuối kỳ: đề tài, buổi thuyết trình,
// nhóm trưởng, thành viên, điểm nhóm. Nút "Quản lý nhóm" mở đúng hộp thoại Quản lý nhóm như ở Bảng điểm (thêm nhóm,
// chia tự động, sinh viên tự chọn nhóm…). Không đổi dữ liệu hay công thức điểm.
import { Crown, UsersRound } from "lucide-react";
import { useMemo, useState } from "react";
import { sb, viError } from "@/lib/supabase/client";
import type { ClassRow, Enrollment, Group, GroupKind } from "@/lib/types";
import { byGroupName, groupNo, parseNum } from "./grade-cells";
import { GroupManager } from "./group-manager";
import { Badge, Button, Card, cx, ErrorText } from "./ui";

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
  const groupsOf = useMemo(
    () => ({ TT: groups.filter((x) => x.kind === "TT").sort(byGroupName), CK: groups.filter((x) => x.kind === "CK").sort(byGroupName) }),
    [groups],
  );
  const key = kind === "TT" ? "tt_group_id" : "ck_group_id";
  const list = groupsOf[kind];
  const unassigned = enrollments.filter((e) => !e[key]);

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
          <Button variant="secondary" onClick={() => go("thuyet-trinh")}>Xếp buổi thuyết trình</Button>
          <Button onClick={() => setManaging(true)}><UsersRound size={16} aria-hidden /> Quản lý nhóm</Button>
        </div>
      </div>
      <ErrorText>{err}</ErrorText>
      {unassigned.length > 0 && enrollments.length > 0 && (
        <p className="text-sm text-amber-200">{unassigned.length}/{enrollments.length} sinh viên chưa vào nhóm {kind === "TT" ? "giữa kỳ" : "cuối kỳ"}. Bấm “Quản lý nhóm” để chia tự động hoặc cho sinh viên tự chọn.</p>
      )}

      {list.length === 0 ? (
        <Card className="p-5 text-sm text-slate-300">Chưa có nhóm {kind === "TT" ? "giữa kỳ" : "cuối kỳ"}. Bấm “Quản lý nhóm” để tạo nhóm hoặc chia tự động.</Card>
      ) : (
        <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {list.map((g) => {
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
                  </div>
                  <div className="text-sm text-slate-200">{g.topic ? g.topic : <span className="text-slate-400">Chưa ghi đề tài</span>}</div>
                  {members.length > 0 && (
                    <ul className="space-y-0.5 text-sm">
                      {members.map((e) => (
                        <li key={e.id} className="flex min-w-0 items-center gap-1.5">
                          {e.id === g.leader_id ? <Crown size={13} className="shrink-0 text-amber-300" aria-label="Nhóm trưởng" /> : <span className="w-[13px] shrink-0" aria-hidden />}
                          <span className={cx("truncate", e.id === g.leader_id ? "font-semibold text-slate-50" : "text-slate-200")}>{e.students.full_name}</span>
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
