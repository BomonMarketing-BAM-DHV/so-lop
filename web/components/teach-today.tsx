"use client";
// "Lên lớp hôm nay" (mobile-first): buổi dạy hôm nay (hoặc buổi sắp tới), nội dung buổi, điểm danh (QR / 1 chạm),
// gọi tên ngẫu nhiên, soạn thông báo. Tên sinh viên chỉ hiện trên máy giảng viên, không gửi đi đâu.
import { Dices, ListChecks, QrCode, RotateCcw } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { fetchAgenda, type AgendaItem } from "@/lib/agenda";
import { addDays, cmpSlotStart, shortDate, slotText, todayVN } from "@/lib/schedule";
import { sb, viError } from "@/lib/supabase/client";
import type { ClassRow } from "@/lib/types";
import type { SessionRow } from "./attendance-tab";
import { NoticeAiButton } from "./notice-ai";
import { QrProjector } from "./qr-projector";
import { SubSessionPanel } from "./day-thay";
import { fetchSubstitutions, type Substitution } from "@/lib/substitutes";
import { Badge, Button, Card, cx, ErrorText, Input, Spinner } from "./ui";

type Stu = { id: string; code: string; name: string; present: boolean | null };

export function TeachToday() {
  const today = todayVN();
  const [items, setItems] = useState<AgendaItem[] | null>(null);
  const [err, setErr] = useState("");
  const [sel, setSel] = useState<number | null>(null);
  // /len-lop?lop=<id>: mở thẳng buổi của lớp đó (nút "Gọi tên ngẫu nhiên" ở trang Hôm nay của lớp)
  const [want] = useState(() => (typeof window === "undefined" ? null : new URLSearchParams(window.location.search).get("lop")));

  useEffect(() => {
    fetchAgenda(today, addDays(today, 14)).then(
      (a) => {
        const ss = a.filter((x) => x.kind === "session" && x.session_no).sort((x, y) => x.at_date.localeCompare(y.at_date) || cmpSlotStart(x, y));
        setItems(ss);
      },
      (e) => setErr(viError(e)),
    );
  }, [today]);

  if (err) return <ErrorText>{err}</ErrorText>;
  if (!items) return <Spinner />;
  const todays = items.filter((x) => x.at_date === today);
  let list = todays.length ? todays : items.slice(0, 1);
  if (want && !list.some((x) => x.class_id === want)) {
    const f = items.find((x) => x.class_id === want);
    if (f) list = [...list, f];
  }
  if (!list.length) {
    return (
      <Card className="p-5 text-sm text-slate-300">
        Không có buổi dạy nào trong 2 tuần tới. Lớp cần có lịch học cố định (Cài đặt lớp → Lịch học) để hiện ở đây.
      </Card>
    );
  }
  const wanted = want ? list.findIndex((x) => x.class_id === want) : -1;
  const at = sel ?? Math.max(0, wanted);
  const cur = list[Math.min(at, list.length - 1)];
  return (
    <div className="space-y-3">
      <p className="text-sm text-slate-300">{todays.length ? `Hôm nay có ${todays.length} buổi dạy.` : `Hôm nay không có buổi dạy. Buổi gần nhất: ${shortDate(cur.at_date)}.`}</p>
      {list.length > 1 && (
        <div className="flex gap-2 overflow-x-auto pb-1" role="tablist" aria-label="Buổi dạy hôm nay">
          {list.map((x, i) => (
            <button key={`${x.class_id}:${x.session_no}`} role="tab" aria-selected={i === at} onClick={() => setSel(i)}
              className={cx("min-h-12 shrink-0 rounded-xl px-3 py-1.5 text-left text-sm ring-1 ring-inset", i === at ? "bg-violet-500/25 text-violet-50 ring-violet-300/40" : "mirror text-slate-200 ring-transparent")}>
              <div className="font-medium">{x.section_code}{x.sub?.role === "in" ? " · dạy thay" : ""}</div>
              <div className="text-xs text-slate-400">{x.start_time?.slice(0, 5) ?? (x.period_from ? `Tiết ${x.period_from}` : "")} · {x.room ?? ""}</div>
            </button>
          ))}
        </div>
      )}
      {cur.sub?.role === "in" ? <SubPanel item={cur} /> : <SessionPanel key={`${cur.class_id}:${cur.session_no}`} item={cur} />}
    </div>
  );
}

/** Buổi tôi dạy thay: dùng bảng điểm danh của trang Dạy thay (không mở được lớp của người nhờ). */
function SubPanel({ item }: { item: AgendaItem }) {
  const [sub, setSub] = useState<Substitution | null>(null);
  const [err, setErr] = useState("");
  useEffect(() => {
    fetchSubstitutions(item.at_date, item.at_date).then(
      (xs) => setSub(xs.find((x) => x.role === "in" && x.session_id === item.sub?.session_id) ?? null),
      (e) => setErr(viError(e)),
    );
  }, [item]);
  if (err) return <ErrorText>{err}</ErrorText>;
  return sub ? <SubSessionPanel key={sub.session_id} sub={sub} /> : <Spinner />;
}

function SessionPanel({ item }: { item: AgendaItem }) {
  const [cls, setCls] = useState<ClassRow | null>(null);
  const [session, setSession] = useState<(SessionRow & { topic?: string | null; note?: string | null }) | null>(null);
  const [stus, setStus] = useState<Stu[]>([]);
  const [err, setErr] = useState("");
  const [qr, setQr] = useState(false);
  const [picked, setPicked] = useState<Stu | null>(null);
  const [called, setCalled] = useState<Set<string>>(new Set());
  const [onlyPresent, setOnlyPresent] = useState(true);
  const [topicSaved, setTopicSaved] = useState(false);

  const load = useCallback(async () => {
    const c = sb();
    const [k, s, e] = await Promise.all([
      c.from("classes").select("id, semester_id, section_code, label, school, session_total, grading, portal, courses(id, code, name)").eq("id", item.class_id).single(),
      c.from("sessions").select("*").eq("class_id", item.class_id).eq("no", item.session_no!).single(),
      c.from("enrollments").select("id, students(student_code, full_name)").eq("class_id", item.class_id),
    ]);
    const error = k.error ?? s.error ?? e.error;
    if (error) return setErr(viError(error));
    setCls(k.data as unknown as ClassRow);
    setSession(s.data as SessionRow & { topic?: string | null });
    const at = await c.from("attendance").select("enrollment_id, present").eq("session_id", (s.data as SessionRow).id);
    const m = new Map(((at.data ?? []) as { enrollment_id: string; present: boolean }[]).map((a) => [a.enrollment_id, a.present]));
    type E = { id: string; students: { student_code: string; full_name: string } };
    setStus(((e.data ?? []) as unknown as E[]).map((x) => ({ id: x.id, code: x.students.student_code, name: x.students.full_name, present: m.get(x.id) ?? null }))
      .sort((a, b) => a.code.localeCompare(b.code, "vi", { numeric: true })));
  }, [item.class_id, item.session_no]);
  useEffect(() => {
    Promise.resolve().then(load);
  }, [load]);

  const marked = stus.some((s) => s.present !== null);
  const pool = useMemo(() => stus.filter((s) => (!onlyPresent || !marked || s.present) && !called.has(s.id)), [stus, onlyPresent, marked, called]);

  function pick() {
    if (!pool.length) return;
    const s = pool[Math.floor(Math.random() * pool.length)];
    setPicked(s);
    setCalled((c) => new Set(c).add(s.id));
  }

  async function saveTopic(v: string) {
    if (!session || (v.trim() || null) === (session.topic ?? null)) return;
    const { error } = await sb().from("sessions").update({ topic: v.trim() || null }).eq("id", session.id);
    if (error) return setErr(viError(error));
    setSession({ ...session, topic: v.trim() || null });
    setTopicSaved(true);
    setTimeout(() => setTopicSaved(false), 1500);
  }

  async function savePortal(patch: Record<string, unknown>) {
    if (!cls) return false;
    const portal = { ...cls.portal, ...patch };
    const { error } = await sb().from("classes").update({ portal }).eq("id", cls.id);
    if (error) {
      setErr(viError(error));
      return false;
    }
    setCls({ ...cls, portal });
    return true;
  }

  const when = slotText(item);
  const present = stus.filter((s) => s.present).length;
  return (
    <div className="grid gap-3 lg:grid-cols-2">
      <Card className="space-y-3 p-4">
        <div>
          <div className="text-xs text-slate-400">{shortDate(item.at_date)}{when ? ` · ${when}` : ""}</div>
          <h2 className="text-xl font-bold leading-snug text-slate-50">{item.course_name || item.section_code}</h2>
          <div className="text-sm text-slate-300"><span className="font-mono font-semibold text-cyan-200">{item.section_code}</span> · Buổi {item.session_no}</div>
          {session?.note && <div className="mt-1 text-sm text-amber-200">{session.note}</div>}
        </div>
        {session && "topic" in session && (
          <label className="block">
            <span className="mb-1 flex items-center gap-2 text-sm text-slate-200">Nội dung buổi {topicSaved && <span className="text-xs text-emerald-300">✓ Đã lưu</span>}</span>
            <Input key={session.topic ?? ""} defaultValue={session.topic ?? ""} placeholder="Nội dung buổi học…" onBlur={(e) => saveTopic(e.target.value)} />
          </label>
        )}
        <div className="grid grid-cols-2 gap-2">
          <Button className="min-h-12" onClick={() => setQr(true)} disabled={!cls || !session}><QrCode size={18} /> Chiếu QR điểm danh</Button>
          <Link href={`/lop/${item.class_id}?tab=diem-danh`} className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-white/[0.06] px-3 text-sm font-medium text-slate-100 ring-1 ring-inset ring-white/15 hover:bg-white/10">
            <ListChecks size={18} aria-hidden /> Điểm danh tay
          </Link>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-sm text-slate-300">
          <Badge tone={marked ? "emerald" : "slate"}>{marked ? `${present}/${stus.length} có mặt` : "Chưa điểm danh"}</Badge>
          <div className="ml-auto"><NoticeAiButton classId={item.class_id} /></div>
        </div>
        <ErrorText>{err}</ErrorText>
      </Card>

      <Card className="space-y-3 p-4">
        <h3 className="flex items-center gap-2 font-semibold"><Dices size={18} className="text-cyan-300" aria-hidden /> Gọi tên ngẫu nhiên</h3>
        <div className="grid min-h-28 place-items-center rounded-2xl bg-white/[0.04] p-4 text-center ring-1 ring-inset ring-white/10" aria-live="polite">
          {picked ? (
            <div>
              <div className="text-2xl font-bold text-slate-50 sm:text-3xl">{picked.name}</div>
              <div className="font-mono text-sm text-slate-400">{picked.code}</div>
            </div>
          ) : <span className="text-sm text-slate-400">Bấm “Gọi tên” để chọn 1 bạn</span>}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button className="min-h-12 flex-1" onClick={pick} disabled={!pool.length}><Dices size={18} /> Gọi tên</Button>
          <Button variant="ghost" className="min-h-12" onClick={() => { setCalled(new Set()); setPicked(null); }} aria-label="Làm lại từ đầu"><RotateCcw size={16} /></Button>
        </div>
        <label className="flex min-h-10 items-center gap-2 text-sm text-slate-300">
          <input type="checkbox" checked={onlyPresent} onChange={(e) => setOnlyPresent(e.target.checked)} className="h-5 w-5 accent-cyan-400" />
          Chỉ gọi bạn có mặt {marked ? "" : "(khi đã điểm danh)"}
        </label>
        <p className="text-xs text-slate-400">Còn {pool.length} bạn chưa gọi · không gọi trùng cho tới khi bấm làm lại.</p>
      </Card>

      {qr && cls && session && (
        <QrProjector cls={cls} session={session} total={stus.length} onPortal={savePortal}
          onClose={() => { setQr(false); load(); }} />
      )}
    </div>
  );
}
