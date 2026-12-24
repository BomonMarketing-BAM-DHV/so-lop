"use client";
// Tab "Thuyết trình" của lớp (24/12/2026, thầy Kiên yêu cầu): mỗi nhóm một thẻ gồm buổi thuyết trình,
// đề tài, hướng dẫn chi tiết, thành viên, điểm nhóm và nhận xét. Dữ liệu là `class_groups` sẵn có
// (present_session, topic, score, comment, detail.guide), không cần SQL mới. Điểm nhóm vẫn tự áp cho
// mọi thành viên như ở "Quản lý nhóm" của Bảng điểm.
import { Plus, Presentation } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { shortDate } from "@/lib/schedule";
import { sb, viError } from "@/lib/supabase/client";
import type { ClassRow, Enrollment, GroupKind } from "@/lib/types";
import { groupNo, parseNum } from "./grade-cells";
import { Badge, Button, Card, cx, ErrorText, Input, Notice, Select, Spinner, Textarea } from "./ui";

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
    () =>
      (groups ?? [])
        .filter((g) => g.kind === kind)
        .sort((a, b) => (a.present_session ?? 999) - (b.present_session ?? 999) || groupNo(a.name) - groupNo(b.name)),
    [groups, kind],
  );
  const dateOf = (no: number | null) => (no == null ? null : sessions.find((s) => s.no === no)?.date ?? null);
  const total = Math.max(cls.session_total ?? 0, sessions.length);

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

  async function add() {
    const max = Math.max(0, ...list.map((x) => groupNo(x.name)).filter((x) => x < 1e9));
    const { data, error } = await sb()
      .from("class_groups")
      .insert({ class_id: cls.id, kind, name: `Nhóm ${max + 1}` })
      .select(COLS)
      .single();
    if (error) return setErr(viError(error));
    setGroups((xs) => [...(xs ?? []), data as PGroup]);
    onChanged();
  }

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
          <Plus size={16} aria-hidden /> Thêm nhóm / đề tài
        </Button>
      </div>
      <ErrorText>{err}</ErrorText>

      {list.length === 0 && (
        <Card className="flex flex-col items-center gap-2 px-4 py-8 text-center">
          <Presentation size={22} className="text-cyan-200" aria-hidden />
          <p className="text-sm text-slate-300">Chưa có đề tài nào. Bấm <b>Thêm nhóm / đề tài</b> để tạo.</p>
        </Card>
      )}

      {list.map((g) => {
        const key = g.kind === "TT" ? "tt_group_id" : "ck_group_id";
        const members = enrollments.filter((e) => e[key] === g.id);
        const d = dateOf(g.present_session);
        return (
          <Card key={g.id} className="space-y-3 p-4">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone={g.kind === "TT" ? "violet" : "cyan"}>{g.name}</Badge>
              <label className="flex items-center gap-1.5 text-sm text-slate-300">
                Buổi
                <Select
                  aria-label={`Buổi thuyết trình ${g.name}`}
                  className="w-auto py-1"
                  value={g.present_session ?? ""}
                  onChange={(e) => save(g, { present_session: e.target.value ? Number(e.target.value) : null })}
                >
                  <option value="">Chưa xếp</option>
                  {Array.from({ length: total }, (_, i) => i + 1).map((no) => (
                    <option key={no} value={no}>
                      {no}
                    </option>
                  ))}
                </Select>
              </label>
              {d && <span className="text-sm text-slate-300">{shortDate(d)}</span>}
              <label className="ml-auto flex items-center gap-1.5 text-sm text-slate-300">
                Điểm nhóm
                <ScoreInput g={g} onSave={save} />
              </label>
            </div>

            <AutoText
              label={`Đề tài ${g.name}`}
              title="Đề tài"
              value={g.topic ?? ""}
              rows={1}
              placeholder="Tên đề tài / thương hiệu…"
              onSave={(v) => save(g, { topic: v || null })}
            />
            <AutoText
              label={`Hướng dẫn chi tiết ${g.name}`}
              title="Hướng dẫn chi tiết"
              value={typeof g.detail?.guide === "string" ? g.detail.guide : ""}
              rows={5}
              placeholder="Yêu cầu nội dung, gợi ý cấu trúc, thời lượng, tiêu chí chấm…"
              onSave={(v) => save(g, { detail: { ...(g.detail ?? {}), guide: v || undefined } })}
            />

            <div className="text-sm">
              <span className="font-medium text-slate-200">Thành viên ({members.length}): </span>
              {members.length === 0 ? (
                <span className="text-slate-400">chưa xếp. Xếp ở cột Nhóm {g.kind} trong Bảng điểm, hoặc Bảng điểm → Quản lý nhóm → Chia nhóm tự động.</span>
              ) : (
                <span className="text-slate-300">
                  {members.map((m, i) => (
                    <span key={m.id}>
                      {i > 0 && ", "}
                      {m.students.full_name}
                      {g.leader_id === m.id && <b> (nhóm trưởng)</b>}
                    </span>
                  ))}
                </span>
              )}
            </div>

            <AutoText
              label={`Nhận xét ${g.name}`}
              title="Nhận xét của giảng viên"
              value={g.comment ?? ""}
              rows={3}
              placeholder="Nhận xét sau buổi thuyết trình…"
              onSave={(v) => save(g, { comment: v || null })}
            />
          </Card>
        );
      })}

      {list.length > 0 && (
        <Notice>
          Mọi ô tự lưu khi bấm ra ngoài. Điểm nhóm tự áp cho các thành viên (điểm {kind} = điểm nhóm × % đóng góp), giống ô điểm trong Bảng điểm → Quản lý nhóm.
        </Notice>
      )}
    </div>
  );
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
  title: string;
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
      <span className="flex items-center gap-2 text-sm font-medium text-slate-200">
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
