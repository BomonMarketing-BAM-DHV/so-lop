"use client";
// Lịch làm việc bộ môn: lịch họp / sự kiện / hạn nộp + hạn chót công việc, có thể bật kèm lịch dạy của tôi.
// Kính tối đặc, không hiệu ứng theo từng ô (CLAUDE.md §7.3). Mỗi lần chỉ tải 1 tháng.
import { ChevronLeft, ChevronRight, ListTodo, MapPin, Plus, Trash2, Users } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { fetchAgenda, type AgendaItem } from "@/lib/agenda";
import { fromVNInput, toVNInput, vnDateTime } from "@/lib/datetime";
import { displayName, EVENT_KIND, type DeptEvent, type EventKind, type Task } from "@/lib/dept";
import { addDays, mondayOf, slotText, todayVN } from "@/lib/schedule";
import { sb, viError } from "@/lib/supabase/client";
import { Button, Card, cx, Dialog, ErrorText, Field, Input, Select, Textarea } from "../ui";
import { MemberPicker, useDept } from "./shared";
import { CopyZaloButton } from "../copy-zalo";
import { eventZaloText } from "@/lib/zalo";

const DOW = ["Thứ 2", "Thứ 3", "Thứ 4", "Thứ 5", "Thứ 6", "Thứ 7", "Chủ nhật"];
const dm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
const vnDate = (ts: string) => toVNInput(ts).slice(0, 10);
const vnHM = (ts: string) => toVNInput(ts).slice(11, 16);

type Item =
  | { type: "event"; date: string; e: DeptEvent }
  | { type: "task"; date: string; t: Task }
  | { type: "teach"; date: string; a: AgendaItem };

export async function fetchEvents(deptId: string, from: string, to: string): Promise<DeptEvent[]> {
  // Lấy cả sự kiện bắt đầu trước khoảng nhưng còn kéo dài vào khoảng
  const lo = fromVNInput(`${from}T00:00`)!;
  const hi = fromVNInput(`${addDays(to, 1)}T00:00`)!;
  const { data, error } = await sb()
    .from("dept_events")
    .select("*")
    .eq("department_id", deptId)
    .lt("starts_at", hi)
    .or(`starts_at.gte.${lo},ends_at.gte.${lo}`)
    .order("starts_at");
  if (error) throw error;
  return data as DeptEvent[];
}

function eventDays(e: DeptEvent, from: string, to: string) {
  const start = vnDate(e.starts_at);
  const end = e.ends_at ? vnDate(e.ends_at) : start;
  const out: string[] = [];
  for (let d = start < from ? from : start; d <= end && d <= to && out.length < 42; d = addDays(d, 1)) out.push(d);
  return out;
}

export function DeptCalendar() {
  const { dept } = useDept();
  const today = todayVN();
  const [anchor, setAnchor] = useState(today);
  const first = anchor.slice(0, 8) + "01";
  const from = mondayOf(first);
  const to = addDays(from, 41);
  const [events, setEvents] = useState<DeptEvent[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [teach, setTeach] = useState<AgendaItem[]>([]);
  const [showTeach, setShowTeach] = useState(false);
  const [showTasks, setShowTasks] = useState(true);
  const [loadedKey, setLoadedKey] = useState("");
  const [err, setErr] = useState("");
  const [edit, setEdit] = useState<DeptEvent | { date: string } | null>(null);
  const key = `${dept.id}|${from}|${showTeach}`;

  const load = useCallback(async () => {
    try {
      const [ev, ts, ag] = await Promise.all([
        fetchEvents(dept.id, from, to),
        sb().from("dept_tasks").select("*, dept_task_assignees(user_id)").eq("department_id", dept.id)
          .gte("due_at", fromVNInput(`${from}T00:00`)!).lt("due_at", fromVNInput(`${addDays(to, 1)}T00:00`)!)
          .then(({ data, error }) => {
            if (error) throw error;
            return (data ?? []).map((r) => ({ ...r, assignees: (r.dept_task_assignees as { user_id: string }[]).map((a) => a.user_id) })) as Task[];
          }),
        showTeach ? fetchAgenda(from, to) : Promise.resolve([] as AgendaItem[]),
      ]);
      setEvents(ev);
      setTasks(ts);
      setTeach(ag.filter((a) => a.kind === "session"));
      setLoadedKey(key);
    } catch (e) {
      setErr(viError(e));
    }
  }, [dept.id, from, to, showTeach, key]);
  useEffect(() => {
    Promise.resolve().then(load);
  }, [load]);

  const byDay = useMemo(() => {
    const m = new Map<string, Item[]>();
    const push = (d: string, it: Item) => m.set(d, [...(m.get(d) ?? []), it]);
    for (const e of events) for (const d of eventDays(e, from, to)) push(d, { type: "event", date: d, e });
    if (showTasks) for (const t of tasks) if (t.due_at) push(vnDate(t.due_at), { type: "task", date: vnDate(t.due_at), t });
    for (const a of teach) push(a.at_date, { type: "teach", date: a.at_date, a });
    return m;
  }, [events, tasks, teach, showTasks, from, to]);

  const upcoming = useMemo(
    () => events.filter((e) => vnDate(e.ends_at ?? e.starts_at) >= today).slice(0, 8),
    [events, today],
  );

  function shift(dir: number) {
    const [y, m] = anchor.split("-").map(Number);
    setAnchor(new Date(Date.UTC(y, m - 1 + dir, 1)).toISOString().slice(0, 10));
  }
  const month = anchor.slice(0, 7);
  const days = Array.from({ length: 42 }, (_, i) => addDays(from, i));

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1">
          <Button variant="secondary" className="px-2" onClick={() => shift(-1)} aria-label="Tháng trước"><ChevronLeft size={16} /></Button>
          <Button variant="secondary" onClick={() => setAnchor(today)}>Hôm nay</Button>
          <Button variant="secondary" className="px-2" onClick={() => shift(1)} aria-label="Tháng sau"><ChevronRight size={16} /></Button>
        </div>
        <h2 className="text-lg font-semibold tabular-nums">Tháng {Number(month.slice(5))}/{month.slice(0, 4)}</h2>
        {loadedKey !== key && !err && <span className="text-xs text-slate-400">Đang tải…</span>}
        <label className="flex items-center gap-1.5 text-sm text-slate-300">
          <input type="checkbox" checked={showTasks} onChange={(e) => setShowTasks(e.target.checked)} className="h-4 w-4 accent-amber-400" /> Hạn công việc
        </label>
        <label className="flex items-center gap-1.5 text-sm text-slate-300">
          <input type="checkbox" checked={showTeach} onChange={(e) => setShowTeach(e.target.checked)} className="h-4 w-4 accent-cyan-400" /> Lịch dạy của tôi
        </label>
        <Button className="ml-auto" onClick={() => setEdit({ date: today })}><Plus size={16} /> Thêm lịch</Button>
      </div>
      <ErrorText>{err}</ErrorText>

      <div className="grid gap-3 xl:grid-cols-[1fr_18rem]">
        <Card dense className="overflow-hidden">
          <div className="hidden grid-cols-7 border-b border-white/10 text-center text-xs text-slate-300 md:grid">
            {DOW.map((d) => <div key={d} className="py-2">{d}</div>)}
          </div>
          <div className="grid grid-cols-1 md:grid-cols-7 md:auto-rows-[minmax(6.5rem,1fr)]">
            {days.map((d, i) => {
              const items = byDay.get(d) ?? [];
              const out = d.slice(0, 7) !== month;
              const isToday = d === today;
              return (
                <div key={d} className={cx("group relative border-b border-white/[0.06] p-1.5 md:border-r", items.length === 0 && "hidden md:block", out && "opacity-50", isToday && "bg-violet-500/[0.10]")}>
                  <div className={cx("mb-1 flex items-center gap-1 text-xs tabular-nums", isToday ? "text-violet-200" : "text-slate-400")}>
                    <span className="md:hidden">{DOW[i % 7]}</span>
                    <span className={cx(isToday && "rounded-full bg-violet-500/40 px-1.5 font-semibold text-white")}>{dm(d)}</span>
                    <button onClick={() => setEdit({ date: d })} className="ml-auto rounded p-0.5 text-slate-500 opacity-100 hover:bg-white/10 hover:text-white md:opacity-0 md:group-hover:opacity-100 md:focus:opacity-100" aria-label={`Thêm lịch ngày ${dm(d)}`}>
                      <Plus size={13} />
                    </button>
                  </div>
                  <div className="space-y-1">
                    {items.slice(0, 4).map((it) => <Chip key={`${it.type}-${it.type === "event" ? it.e.id : it.type === "task" ? it.t.id : `${it.a.class_id}${it.a.session_no}`}-${d}`} it={it} onOpen={(e) => setEdit(e)} />)}
                    {items.length > 4 && <p className="text-xs text-slate-400">+{items.length - 4} mục khác</p>}
                  </div>
                </div>
              );
            })}
          </div>
          {loadedKey === key && byDay.size === 0 && <p className="p-4 text-center text-sm text-slate-400">Tháng này chưa có lịch nào. Bấm “Thêm lịch” để tạo lịch họp.</p>}
        </Card>

        <Card className="h-fit space-y-2 p-3">
          <h3 className="text-sm font-semibold">Sắp diễn ra</h3>
          {upcoming.length === 0 && <p className="text-sm text-slate-400">Không có lịch sắp tới trong tháng này.</p>}
          {upcoming.map((e) => (
            <button key={e.id} onClick={() => setEdit(e)} className={cx("block w-full rounded-xl border px-3 py-2 text-left text-sm hover:brightness-125", EVENT_KIND[e.kind].cls)}>
              <div className="font-medium">{e.title}</div>
              <div className="text-xs tabular-nums opacity-90">{EVENT_KIND[e.kind].label} · {e.all_day ? `Cả ngày ${dm(vnDate(e.starts_at))}` : vnDateTime(e.starts_at)}</div>
              {e.location && <div className="flex items-center gap-1 text-xs opacity-80"><MapPin size={11} aria-hidden /> {e.location}</div>}
            </button>
          ))}
        </Card>
      </div>

      {edit && (
        <EventDialog
          event={"id" in edit ? edit : null}
          date={"date" in edit ? edit.date : today}
          onClose={() => setEdit(null)}
          onSaved={() => { setEdit(null); load(); }}
        />
      )}
    </div>
  );
}

function Chip({ it, onOpen }: { it: Item; onOpen: (e: DeptEvent) => void }) {
  if (it.type === "event") {
    const e = it.e;
    const first = vnDate(e.starts_at) === it.date;
    return (
      <button onClick={() => onOpen(e)} title={`${EVENT_KIND[e.kind].label}: ${e.title}${e.location ? ` · ${e.location}` : ""}`}
        className={cx("block w-full truncate rounded-lg border px-2 py-1 text-left text-xs", EVENT_KIND[e.kind].cls)}>
        {!e.all_day && first && <span className="mr-1 tabular-nums opacity-80">{vnHM(e.starts_at)}</span>}
        {e.title}
      </button>
    );
  }
  if (it.type === "task") {
    const t = it.t;
    return (
      <div title={`Hạn công việc: ${t.title} · ${vnHM(t.due_at!)}`} className={cx("flex items-center gap-1 truncate rounded-lg border border-amber-300/25 bg-amber-400/[0.06] px-2 py-1 text-xs text-amber-100", t.status === "done" && "line-through opacity-60")}>
        <ListTodo size={11} aria-hidden className="shrink-0" /> <span className="truncate">{t.title}</span>
      </div>
    );
  }
  const a = it.a;
  const slot = slotText({ ...a, room: null });
  return (
    <a href={`/lop/${a.class_id}`} title={`Dạy ${a.section_code}${slot ? ` · ${slot}` : ""}${a.room ? ` · ${a.room}` : ""}`}
      className="block truncate rounded-lg border border-cyan-300/25 bg-cyan-400/[0.08] px-2 py-1 text-xs text-cyan-100">
      <span className="font-mono">{a.section_code}</span> {slot}
    </a>
  );
}

function EventDialog({ event, date, onClose, onSaved }: { event: DeptEvent | null; date: string; onClose: () => void; onSaved: () => void }) {
  const { dept, meId, isHead, byId } = useDept();
  const canEdit = !event || event.created_by === meId || isHead;
  const [title, setTitle] = useState(event?.title ?? "");
  const [kind, setKind] = useState<EventKind>(event?.kind ?? "meeting");
  const [allDay, setAllDay] = useState(event?.all_day ?? false);
  const [start, setStart] = useState(event ? toVNInput(event.starts_at) : `${date}T08:00`);
  const [end, setEnd] = useState(event?.ends_at ? toVNInput(event.ends_at) : event ? "" : `${date}T10:00`);
  const [location, setLocation] = useState(event?.location ?? "");
  const [description, setDescription] = useState(event?.description ?? "");
  const [participants, setParticipants] = useState<string[]>(event?.participants ?? []);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) return setErr("Nhập tiêu đề.");
    const s = allDay ? fromVNInput(`${start.slice(0, 10)}T00:00`) : fromVNInput(start);
    const en = end ? (allDay ? fromVNInput(`${end.slice(0, 10)}T23:59`) : fromVNInput(end)) : null;
    if (!s) return setErr("Chọn thời gian bắt đầu.");
    if (en && en < s) return setErr("Thời gian kết thúc phải sau lúc bắt đầu.");
    setBusy(true);
    setErr("");
    const fields = {
      title: title.trim(), kind, all_day: allDay, starts_at: s, ends_at: en,
      location: location.trim() || null, description: description.trim() || null,
      participants: participants.length ? participants : null,
    };
    const { error } = event
      ? await sb().from("dept_events").update(fields).eq("id", event.id)
      : await sb().from("dept_events").insert({ ...fields, department_id: dept.id, created_by: meId });
    setBusy(false);
    if (error) return setErr(viError(error));
    onSaved();
  }

  async function remove() {
    if (!event || !confirm(`Xoá lịch “${event.title}”?`)) return;
    setBusy(true);
    const { error } = await sb().from("dept_events").delete().eq("id", event.id);
    setBusy(false);
    if (error) return setErr(viError(error));
    onSaved();
  }

  return (
    <Dialog open onClose={onClose} title={event ? (canEdit ? "Sửa lịch" : "Chi tiết lịch") : "Thêm lịch"}>
      <form onSubmit={save} className="space-y-3">
        <fieldset disabled={!canEdit} className="space-y-3">
          <Field label="Tiêu đề"><Input value={title} onChange={(e) => setTitle(e.target.value)} required autoFocus={!event} placeholder="VD: Họp bộ môn tháng 12" /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Loại">
              <Select value={kind} onChange={(e) => setKind(e.target.value as EventKind)}>
                {(Object.keys(EVENT_KIND) as EventKind[]).map((k) => <option key={k} value={k}>{EVENT_KIND[k].label}</option>)}
              </Select>
            </Field>
            <label className="flex items-end gap-2 pb-2 text-sm text-slate-200">
              <input type="checkbox" checked={allDay} onChange={(e) => setAllDay(e.target.checked)} className="h-4 w-4 accent-violet-400" /> Cả ngày
            </label>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Bắt đầu">
              {allDay
                ? <Input type="date" value={start.slice(0, 10)} onChange={(e) => setStart(`${e.target.value}T00:00`)} required />
                : <Input type="datetime-local" value={start} onChange={(e) => setStart(e.target.value)} required />}
            </Field>
            <Field label="Kết thúc (tuỳ chọn)">
              {allDay
                ? <Input type="date" value={end.slice(0, 10)} onChange={(e) => setEnd(e.target.value ? `${e.target.value}T23:59` : "")} />
                : <Input type="datetime-local" value={end} onChange={(e) => setEnd(e.target.value)} />}
            </Field>
          </div>
          <Field label="Địa điểm / link họp"><Input value={location} onChange={(e) => setLocation(e.target.value)} placeholder="VD: P.301 hoặc link Google Meet" /></Field>
          <MemberPicker label="Thành phần (để trống = cả bộ môn)" value={participants} onChange={setParticipants} />
          <Field label="Nội dung"><Textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={3} placeholder="Chương trình họp, chuẩn bị gì…" /></Field>
        </fieldset>
        {event && (
          <p className="flex items-center gap-1 text-xs text-slate-400">
            <Users size={12} aria-hidden /> {event.participants?.length ? `${event.participants.length} người` : "Cả bộ môn"} · Tạo bởi {displayName(byId.get(event.created_by ?? ""))}
          </p>
        )}
        <ErrorText>{err}</ErrorText>
        <div className="flex flex-wrap items-center gap-2">
          {event && canEdit && <Button type="button" variant="danger" onClick={remove} disabled={busy}><Trash2 size={16} /> Xoá</Button>}
          {event && <CopyZaloButton text={() => eventZaloText(event, dept.name, (id) => displayName(byId.get(id)))} />}
          <Button type="button" variant="ghost" className="ml-auto" onClick={onClose}>{canEdit ? "Huỷ" : "Đóng"}</Button>
          {canEdit && <Button type="submit" disabled={busy}>{busy ? "Đang lưu…" : "Lưu"}</Button>}
        </div>
      </form>
    </Dialog>
  );
}
