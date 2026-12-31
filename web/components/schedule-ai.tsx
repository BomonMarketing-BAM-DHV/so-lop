"use client";
// "Cập nhật lịch bằng AI": dán thông báo nghỉ / dạy bù / đổi phòng (chữ hoặc ảnh) → AI đọc → xem trước → lưu vào buổi học.
// Lịch trên app, Dashboard và link lịch xuất (.ics) đọc thẳng bảng sessions nên tự cập nhật.
import { Check, Megaphone, Sparkles } from "lucide-react";
import { useEffect, useState } from "react";
import { aiEnabled, postAi } from "@/lib/ai-client";
import Link from "next/link";
import { ACTION_LABEL, describe, moveKindOf, planChanges, type Change, type Cls, type PlanItem } from "@/lib/schedule-ai";
import { shortDate, todayVN } from "@/lib/schedule";
import { applyMove } from "@/lib/session-moves";
import { sb, viError } from "@/lib/supabase/client";
import { AiCapture } from "./ai-capture";
import { NoticeAiDialog } from "./notice-ai";
import { Badge, Button, Dialog, ErrorText, Notice } from "./ui";

export function ScheduleAiButton({ onDone }: { onDone: () => void }) {
  const [on, setOn] = useState(false);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    aiEnabled().then(setOn);
  }, []);
  if (!on) return null;
  return (
    <>
      <Button variant="secondary" onClick={() => setOpen(true)}><Sparkles size={15} aria-hidden />Báo nghỉ / bù (AI)</Button>
      {open && <ScheduleAiDialog onClose={() => setOpen(false)} onDone={onDone} />}
    </>
  );
}

export async function fetchMyClasses(): Promise<Cls[]> {
  const uid = (await sb().auth.getUser()).data.user?.id ?? "";
  const { data, error } = await sb().from("classes")
    .select("id, section_code, courses(name), sessions(id, no, date, room, start_time, end_time, period_from, period_to, note, attendance(count)), semesters!inner(teacher_id)")
    .eq("semesters.teacher_id", uid);
  if (error) throw error;
  type Row = { id: string; section_code: string; courses: { name: string } | null; sessions: (Cls["sessions"][number] & { attendance?: { count: number }[] })[] };
  return ((data ?? []) as unknown as Row[]).map((r) => ({
    id: r.id, section_code: r.section_code, course_name: r.courses?.name ?? "",
    sessions: r.sessions.map(({ attendance, ...x }) => ({ ...x, marked: attendance?.[0]?.count ?? 0 })),
  }));
}

export function ScheduleAiDialog({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [plan, setPlan] = useState<PlanItem[] | null>(null);
  const [pick, setPick] = useState<Set<number>>(new Set());
  const [saving, setSaving] = useState(false);
  // Sau khi lưu: mỗi lớp có thay đổi → nút "Soạn thông báo cho lớp" (điền sẵn nội dung thay đổi)
  const [saved, setSaved] = useState<{ id: string; code: string; text: string }[] | null>(null);
  const [notice, setNotice] = useState<{ id: string; text: string } | null>(null);

  async function read(input: { text: string; file: { mime: string; base64: string } | null }) {
    setBusy(true);
    setErr("");
    setPlan(null);
    try {
      const [{ changes }, classes] = await Promise.all([
        postAi<{ changes: Change[] }>("/api/ai/schedule", { text: input.text, file: input.file && { mime: input.file.mime, base64: input.file.base64 } }),
        fetchMyClasses(),
      ]);
      const p = planChanges(classes, changes, todayVN());
      setPlan(p);
      // Dòng có cảnh báo (buổi đã điểm danh / đã qua) để thầy cô tự tick, tránh báo nghỉ nhầm buổi đã dạy.
      setPick(new Set(p.filter((x) => x.patch && !x.warn).map((x) => x.i)));
      if (!changes.length) setErr("AI không thấy thay đổi lịch nào trong nội dung này.");
    } catch (e) {
      setErr(viError(e));
    } finally {
      setBusy(false);
    }
  }

  async function save() {
    if (!plan) return;
    setSaving(true);
    setErr("");
    for (const it of plan) {
      if (!pick.has(it.i) || !it.patch || !it.session) continue;
      // Ghi kèm trạng thái gốc để Thời khoá biểu vẽ buổi nghỉ và trang Lịch nghỉ / bù sửa, huỷ được (0043).
      try {
        await applyMove(it.session.id, moveKindOf(it.change.action), it.patch, it.change.note, "ai");
      } catch (error) {
        setSaving(false);
        return setErr(`${it.cls?.section_code} buổi ${it.session.no}: ${viError(error as Error)}`);
      }
    }
    setSaving(false);
    const by = new Map<string, { id: string; code: string; text: string }>();
    for (const it of plan) {
      if (!pick.has(it.i) || !it.patch || !it.cls) continue;
      const g = by.get(it.cls.id) ?? { id: it.cls.id, code: it.cls.section_code, text: "" };
      g.text += `${g.text ? "; " : ""}${ACTION_LABEL[it.change.action]}: ${describe(it)}`;
      by.set(it.cls.id, g);
    }
    setSaved([...by.values()]);
    setPlan(null);
    onDone();
  }

  const n = plan?.filter((x) => pick.has(x.i) && x.patch).length ?? 0;
  return (
    <Dialog open wide onClose={onClose} title="Báo nghỉ / dạy bù / đổi phòng bằng AI">
      <div className="space-y-3">
        <AiCapture busy={busy} onSubmit={read} submitLabel="Đọc thông báo"
          placeholder={"Dán tin nhắn / email thông báo, hoặc dán ảnh chụp màn hình (Ctrl/⌘+V).\nVD: “Lớp MAR42106 nghỉ thứ 5 ngày 17/12, học bù sáng thứ 7 26/12 tiết 1–4 phòng P.301”"} />
        {plan && plan.length > 0 && (
          <div className="space-y-1.5">
            <p className="text-sm font-medium">AI đọc được {plan.length} thay đổi. Bỏ tick dòng sai, rồi bấm Lưu:</p>
            <ul className="space-y-1.5">
              {plan.map((it) => (
                <li key={it.i} className="flex items-start gap-2 rounded-xl bg-white/[0.04] px-3 py-2 text-sm ring-1 ring-white/10">
                  <input type="checkbox" className="mt-1 h-4 w-4 accent-cyan-400" disabled={!it.patch} checked={pick.has(it.i)} aria-label={`Áp dụng thay đổi ${it.i + 1}`}
                    onChange={(e) => setPick((s) => { const t = new Set(s); if (e.target.checked) t.add(it.i); else t.delete(it.i); return t; })} />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <b className="font-mono text-cyan-100">{it.cls?.section_code ?? it.change.section_code}</b>
                      <Badge tone={it.change.action === "nghi" ? "amber" : it.change.action === "doi_phong" ? "slate" : "cyan"}>{ACTION_LABEL[it.change.action]}</Badge>
                      {it.cls && <span className="truncate text-xs text-slate-400">{it.cls.course_name}</span>}
                    </div>
                    {it.patch && <p className="tabular-nums">{describe(it)}{it.session?.date ? ` (${shortDate(it.session.date)})` : ""}</p>}
                    {it.problem && <p className="text-xs text-amber-200">{it.problem}</p>}
                    {it.warn && <p className="text-xs font-medium text-rose-200">{it.warn}</p>}
                    {it.change.note && <p className="text-xs text-slate-400">“{it.change.note}”</p>}
                  </div>
                </li>
              ))}
            </ul>
          </div>
        )}
        {saved && (
          <div className="space-y-2">
            <Notice>
              Đã lưu. Thời khoá biểu, Dashboard và lịch đã xuất sang Google / iPhone / Outlook tự cập nhật (app lịch ngoài có thể chậm vài giờ).
              Buổi nghỉ đã tự đăng lên Bảng tin của lớp; nút dưới đây chỉ để soạn tin gửi nhóm Zalo.{" "}
              <Link href="/lich/nghi-bu" className="underline">Xem, sửa ở Lịch nghỉ / bù</Link>
            </Notice>
            <div className="flex flex-wrap gap-2">
              {saved.map((g) => (
                <Button key={g.id} variant="secondary" onClick={() => setNotice({ id: g.id, text: `Báo lớp: ${g.text}` })}>
                  <Megaphone size={15} aria-hidden /> Soạn thông báo cho lớp {g.code}
                </Button>
              ))}
            </div>
          </div>
        )}
        {notice && <NoticeAiDialog classId={notice.id} initialText={notice.text} onClose={() => setNotice(null)} />}
        <ErrorText>{err}</ErrorText>
        {plan && n > 0 && <Notice>Sau khi lưu: Thời khoá biểu, Dashboard và lịch đã xuất sang Google / iPhone / Outlook tự cập nhật (app lịch ngoài có thể chậm vài giờ).</Notice>}
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>Đóng</Button>
          {plan && <Button onClick={save} disabled={saving || n === 0}><Check size={15} /> {saving ? "Đang lưu…" : `Lưu ${n} thay đổi`}</Button>}
        </div>
      </div>
    </Dialog>
  );
}
