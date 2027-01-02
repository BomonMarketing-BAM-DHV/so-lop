"use client";
// Việc của tôi (0019): việc / lịch cá nhân, email tự thành việc + hạn chót, thiết lập tự động (lịch + email).
import { AlarmClock, CalendarClock, CalendarDays, Check, ChevronDown, Copy, CopyPlus, ExternalLink, Flame, FolderKanban, Inbox, ListTodo, Mail, MapPin, MoreHorizontal, Pencil, Plus, RefreshCw, Repeat as RepeatIcon, ShieldCheck, Sparkles, Tag, Timer, Trash2, Wand2, type LucideIcon } from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { aiEnabled, prepareFile } from "@/lib/ai-client";
import { publicOrigin } from "@/lib/brand";
import { dueIn, fromVNInput, toVNInput, vnDateTime } from "@/lib/datetime";
import { fetchItemCounts } from "@/lib/evidence";
import { DEFAULT_QUERY, gmailScript } from "@/lib/mail-script";
import {
  acceptMail, addItems, calendarCronOn, deleteItem, deleteMail, disableInbox, enableInbox, fetchInbox, fetchMails, fetchMyDeptTasks, fetchMyItems,
  duplicateItem, fetchTypes, hasReportColumns, matchType, processMail, readMailAi, setInboxAuto, setMailStatus, updateItem,
  type Inbox as InboxRow, type ItemDraft, type ItemStatus, type ItemType, type MailItem, type MyDeptTask, type MyItem,
} from "@/lib/my-items";
import { viError } from "@/lib/supabase/client";
import { swr } from "@/lib/swr";
import { vnDay, vnHm } from "@/lib/quick-todo";
import { todayVN } from "@/lib/schedule";
import { copyText } from "@/lib/zalo";
import { useAuth } from "./auth";
import { ZaloBotSetup } from "./zalo-bot-setup";
import { treeOptions } from "@/lib/tree";
import { EvidencePanel } from "./evidence";
import { linkOf, repeatLabel, shiftDue } from "@/lib/repeat";

// Hộp sửa việc / sự kiện chỉ tải khi bấm "Sửa".
const TaskEditDialog = dynamic(() => import("./task-edit").then((m) => m.TaskEditDialog), { ssr: false });
const ProjectBoard = dynamic(() => import("./project-board").then((m) => m.ProjectBoard), { ssr: false });
const VIEW_KEY = "so-lop:viec-view";
const EventDialog = dynamic(() => import("./event-dialog").then((m) => m.EventDialog), { ssr: false });
import { QuickAdd } from "./quick-add";
import { DeptTasksCard, ReportToggle, StatusSelect, TypeBadge, TypeFilter, TypeManager, TypePill } from "./my-work-extra";
import { Badge, Button, Card, cx, Dialog, ErrorText, Field, FoldCard, Input, Select, Spinner, Textarea } from "./ui";
import { Xh } from "./xh";

const PRIO: Record<string, string> = { high: "Quan trọng", urgent: "Gấp" };
// Email chưa đọc được: lịch nền tự đọc lại (0020) — giãn cách khi lỗi, thôi sau 8 lần hoặc khi email quá 7 ngày (xem StuckMails).
const vnDate = (iso: string) => new Date(iso).toLocaleDateString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", weekday: "short", day: "2-digit", month: "2-digit" });
const whenText = (i: Pick<MyItem, "starts_at" | "ends_at" | "all_day" | "kind">) => {
  if (!i.starts_at) return "Chưa có hạn";
  if (i.all_day) return `${vnDate(i.starts_at)} · cả ngày`;
  // vnHm luôn ra HH:MM (vnDateTime có thể ra "3:33 …" nên cắt 5 ký tự bị thừa dấu hai chấm)
  const end = i.kind === "event" && i.ends_at ? `–${vnHm(i.ends_at)}` : "";
  return `${vnDate(i.starts_at)} · ${vnHm(i.starts_at)}${end}`;
};

export function MyWork() {
  const { session } = useAuth();
  const uid = session?.user.id ?? null;
  const [items, setItems] = useState<MyItem[] | null>(null);
  const [types, setTypes] = useState<ItemType[]>([]);
  const [dept, setDept] = useState<MyDeptTask[]>([]);
  const [filter, setFilter] = useState("");
  const [when, setWhen] = useState<When | "">("");
  const [managing, setManaging] = useState(false);
  const [v23, setV23] = useState(true);
  const [mails, setMails] = useState<MailItem[]>([]);
  const [ai, setAi] = useState(false);
  const [err, setErr] = useState("");
  const [adding, setAdding] = useState<ItemDraft[] | null>(null);
  const [reading, setReading] = useState(false);
  const [evCounts, setEvCounts] = useState<Map<string, number> | null>(null); // null: chưa chạy SQL kho minh chứng
  const [evItem, setEvItem] = useState<MyItem | null>(null);
  const [showTypes, setShowTypes] = useState(false);
  const [mailOpen, setMailOpen] = useState(false);
  const [editing, setEditing] = useState<MyItem | null>(null);
  // Danh sách (theo hạn) hay Theo dự án (nhóm lớn › hạng mục), nhớ trên máy
  const [view, setViewRaw] = useState<"list" | "board">("list");
  useEffect(() => {
    Promise.resolve().then(() => { if (localStorage.getItem(VIEW_KEY) === "board") setViewRaw("board"); });
  }, []);
  const setView = (v: "list" | "board") => { setViewRaw(v); try { localStorage.setItem(VIEW_KEY, v); } catch {} };

  // Quay lại Việc của tôi: hiện ngay danh sách đã xem (lib/swr.ts), tải bản mới ở nền.
  // Sau mỗi thao tác ghi, bộ nhớ đã bị xoá nên lần tải này luôn lấy số mới.
  const load = useCallback(
    () =>
      new Promise<void>((done) => {
        swr(
          `viec:${uid ?? ""}`,
          () => Promise.all([fetchMyItems(), fetchMails(), fetchTypes(), uid ? fetchMyDeptTasks(uid) : Promise.resolve([] as MyDeptTask[])] as const),
          ([it, ms, ty, dt]) => {
            setItems(it);
            setMails(ms);
            setTypes(ty);
            setDept(dt);
            setV23(hasReportColumns());
            setErr("");
            done();
          },
          (e) => {
            setErr(viError(e));
            setItems((x) => x ?? []);
            done();
          },
        );
        fetchItemCounts().then(setEvCounts, () => setEvCounts(null));
      }),
    [uid],
  );
  useEffect(() => {
    Promise.resolve().then(load);
    aiEnabled().then(setAi);
  }, [load]);

  const typeOf = useMemo(() => new Map(types.map((t) => [t.id, t])), [types]);
  const shown = useMemo(() => (items ?? []).filter((i) => matchType(i.type_id, filter, types)), [items, filter, types]);
  const tasks = useMemo(() => shown.filter((i) => i.kind === "task" && !i.done_at).sort((a, b) => Number(b.status === "doing") - Number(a.status === "doing")), [shown]);
  const doneTasks = useMemo(() => shown.filter((i) => i.kind === "task" && i.done_at), [shown]);
  // Nhóm việc theo hạn (26/12/2026, thầy Kiên xem trên iPhone: "chưa okay"): quá hạn nổi lên đầu, rồi hôm nay, sắp tới, chưa có hạn
  const today = todayVN();
  const whenOf = useCallback((i: MyItem): When => (!i.starts_at ? "none" : new Date(i.starts_at).getTime() < Date.now() ? "late" : vnDay(i.starts_at) === today ? "today" : "soon"), [today]);
  const counts = useMemo(() => ({ late: tasks.filter((t) => whenOf(t) === "late").length, today: tasks.filter((t) => whenOf(t) === "today").length, doing: tasks.filter((t) => t.status === "doing").length }), [tasks, whenOf]);
  const groups = useMemo(() => {
    const pick = tasks.filter((t) => !when || (when === "doing" ? t.status === "doing" : whenOf(t) === when));
    const by = (a: MyItem, b: MyItem) => Number(b.status === "doing") - Number(a.status === "doing") || (a.starts_at ?? "9").localeCompare(b.starts_at ?? "9");
    return (["late", "today", "soon", "none"] as const).map((k) => ({ k, list: pick.filter((t) => whenOf(t) === k).sort(by) })).filter((g) => g.list.length);
  }, [tasks, when, whenOf]);
  const events = useMemo(() => shown.filter((i) => i.kind === "event"), [shown]);
  const pending = mails.filter((m) => m.status === "pending").length;

  async function act(fn: () => Promise<unknown>) {
    try {
      await fn();
    } catch (e) {
      setErr(viError(e));
    } finally {
      await load(); // lỗi thì màn hình về đúng dữ liệu đã lưu
    }
  }

  function toggleDone(it: MyItem, done: boolean) {
    setStatus(it, done ? "done" : "todo");
  }

  function setStatus(it: MyItem, status: ItemStatus) {
    const at = status === "done" ? new Date().toISOString() : null;
    setItems((x) => x?.map((i) => (i.id === it.id ? { ...i, status, done_at: at } : i)) ?? x); // hiện ngay, lỗi thì tải lại
    act(() => updateItem(it.id, v23 ? { status } : { done_at: at }));
  }

  function setType(it: MyItem, typeId: string | null) {
    const t = typeId ? typeOf.get(typeId) : undefined;
    const in_report = t?.in_report ? true : it.in_report; // danh mục tự tick báo cáo: tick luôn
    setItems((x) => x?.map((i) => (i.id === it.id ? { ...i, type_id: typeId, in_report } : i)) ?? x);
    act(() => updateItem(it.id, { type_id: typeId, in_report }));
  }

  function setReport(it: MyItem, on: boolean) {
    setItems((x) => x?.map((i) => (i.id === it.id ? { ...i, in_report: on } : i)) ?? x);
    act(() => updateItem(it.id, { in_report: on }));
  }

  const rowProps = { onChange: act, onDone: toggleDone, onStatus: setStatus, onReport: setReport, onType: setType, typeOf, types, v23, evCounts, onEvidence: setEvItem, onEdit: setEditing };

  const stuck = mails.filter(isStuck).length;
  const filterName = filter ? types.find((t) => t.id === filter)?.name : "";
  const side = events.length > 0 || dept.length > 0;
  const openMail = () => {
    setMailOpen(true);
    requestAnimationFrame(() => document.getElementById("email-tu-dong")?.scrollIntoView({ behavior: "smooth", block: "start" }));
  };

  if (!items) return <Spinner label="Đang tải việc của tôi…" />;
  // Bố cục 27/12/2026 (thầy Kiên: "quá nhiều thông tin không liên quan và rối rắm"): trên cùng chỉ có ô gõ nhanh + 3 ô số;
  // cột chính là việc cần làm theo hạn, cột phụ là lịch họp + việc bộ môn; email và thiết lập tự động gập ở cuối trang.
  return (
    <div className="space-y-4">
      <QuickAdd
        defaultDate={null}
        placeholder="Gõ nhanh một việc rồi Enter… (thêm “mai”, “t6 9h”, “15/1”, “!” nếu cần) · phím N"
        hotkey="n"
        onAdd={(it) => setItems((x) => [it, ...(x ?? [])])}
        onFail={(id) => setItems((x) => x?.filter((i) => i.id !== id) ?? x)}
      />
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => setAdding([blank("task")])} className="tap inline-flex min-h-9 items-center gap-1.5 rounded-full border border-[var(--line)] bg-[var(--surface)] px-3.5 text-sm font-medium text-[var(--ink)] hover:border-[#0f766e]/50">
          <Plus size={15} className="text-[var(--accent)]" aria-hidden /> Thêm có chi tiết
        </button>
        {ai && (
          <button type="button" onClick={() => setReading(true)} className="tap inline-flex min-h-9 items-center gap-1.5 rounded-full border border-[var(--line)] bg-[var(--surface)] px-3.5 text-sm font-medium text-[var(--ink)] hover:border-[#0f766e]/50">
            <Sparkles size={15} className="text-[var(--accent)]" aria-hidden /> Đọc email (AI)
          </button>
        )}
        {v23 && (
          <button type="button" onClick={() => setShowTypes((v) => !v)} aria-expanded={showTypes || !!filter}
            className={cx("tap inline-flex min-h-9 items-center gap-1.5 rounded-full border px-3.5 text-sm font-medium",
              filter ? "border-[#0f766e]/60 bg-[var(--accent-soft)] text-[var(--accent)]" : "border-[var(--line)] bg-[var(--surface)] text-[var(--ink)] hover:border-[#0f766e]/50")}>
            <Tag size={15} className="text-[var(--accent)]" aria-hidden /> {filterName ? `Danh mục: ${filterName}` : "Danh mục"}
          </button>
        )}
        {(pending > 0 || stuck > 0) && (
          <button type="button" onClick={openMail} className="tap inline-flex min-h-9 items-center gap-1.5 rounded-full bg-amber-400/15 px-3.5 text-sm font-medium text-amber-200 ring-1 ring-amber-300/40">
            <Mail size={15} aria-hidden /> {pending > 0 ? `${pending} email chờ duyệt` : `${stuck} email chưa đọc được`}
          </button>
        )}
        {v23 && (
          <div className="ml-auto inline-flex rounded-full bg-[var(--surface)] p-0.5 ring-1 ring-[var(--line)]" role="tablist" aria-label="Cách xem việc">
            {([["list", "Danh sách", ListTodo], ["board", "Theo dự án", FolderKanban]] as const).map(([k, label, Icon]) => (
              <button key={k} type="button" role="tab" aria-selected={view === k} onClick={() => setView(k)}
                className={cx("inline-flex min-h-8 items-center gap-1.5 rounded-full px-3 text-sm", view === k ? "bg-[var(--accent-soft)] font-semibold text-[var(--accent)]" : "text-[var(--ink-3)] hover:text-[var(--ink)]")}>
                <Icon size={14} aria-hidden /> {label}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Ba ô số: bấm để chỉ xem nhóm đó, bấm lại để bỏ lọc */}
      {view === "list" && <div className="grid grid-cols-3 gap-2 sm:max-w-xl" role="group" aria-label="Lọc theo hạn">
        <WhenChip icon={Flame} label="Quá hạn" n={counts.late} on={when === "late"} tone="text-rose-300" onClick={() => setWhen((w) => (w === "late" ? "" : "late"))} />
        <WhenChip icon={AlarmClock} label="Hôm nay" n={counts.today} on={when === "today"} tone="text-amber-300" onClick={() => setWhen((w) => (w === "today" ? "" : "today"))} />
        <WhenChip icon={Timer} label="Đang làm" n={counts.doing} on={when === "doing"} tone="text-[var(--accent)]" onClick={() => setWhen((w) => (w === "doing" ? "" : "doing"))} />
      </div>}
      <ErrorText>{err}</ErrorText>
      {v23 ? (
        (showTypes || filter) && <TypeFilter types={types} value={filter} onChange={setFilter} onManage={() => setManaging(true)} />
      ) : (
        <p className="rounded-xl bg-amber-400/10 p-3 text-xs text-amber-100 ring-1 ring-amber-300/30">
          Loại việc, trạng thái Đang làm và tick báo cáo tháng cần chạy file SQL <b>2026-12-14-viec-bao-cao.sql</b> (Quản trị → Tình trạng hệ thống).
        </p>
      )}

      {view === "board" ? (
        <ProjectBoard types={types} items={items} evCounts={evCounts} onEvidence={setEvItem} onEdit={setEditing} onChanged={load} />
      ) : (
      <div className={cx("grid items-start gap-4", side && "lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]")}>
        <Card className="rounded-3xl p-4 sm:p-5">
          <h2 className="mb-2 flex items-center gap-2 font-semibold">
            <span className="grid h-8 w-8 place-items-center rounded-xl bg-[#0f766e]/10 text-[var(--accent)]"><ListTodo size={16} aria-hidden /></span>
            Việc cần làm <Badge tone="cyan">{tasks.length}</Badge>
          </h2>
          {tasks.length === 0 ? (
            <p className="text-sm text-slate-400">Chưa có việc nào. Gõ vào ô ở trên để thêm.</p>
          ) : groups.length === 0 ? (
            <p className="text-sm text-slate-400">Không có việc nào trong nhóm này. <button type="button" className="text-[var(--accent)] underline" onClick={() => setWhen("")}>Xem tất cả</button></p>
          ) : (
            <div className="space-y-4">
              {groups.map((g) => (
                <section key={g.k} aria-label={WHEN_LABEL[g.k]}>
                  <h3 className={cx("mb-0.5 text-[11px] font-semibold tracking-[0.12em] uppercase", g.k === "late" ? "text-rose-300" : g.k === "today" ? "text-amber-300" : "text-[var(--ink-3)]")}>
                    {WHEN_LABEL[g.k]} · {g.list.length}
                  </h3>
                  <ul className="divide-y divide-white/10">{g.list.map((t) => <ItemRow key={t.id} it={t} late={g.k === "late"} {...rowProps} />)}</ul>
                </section>
              ))}
            </div>
          )}
          {doneTasks.length > 0 && (
            <details className="mt-3 text-sm">
              <summary className="cursor-pointer text-slate-400">Đã xong trong 7 ngày ({doneTasks.length})</summary>
              <ul className="divide-y divide-white/10">{doneTasks.map((t) => <ItemRow key={t.id} it={t} {...rowProps} />)}</ul>
            </details>
          )}
        </Card>
        {side && (
          <div className="space-y-4">
            {events.length > 0 && (
              <Card className="p-4">
                <h2 className="mb-1 flex items-center gap-2 font-semibold"><CalendarDays size={18} className="text-violet-300" aria-hidden /> Lịch họp sắp tới <Badge tone="violet">{events.length}</Badge></h2>
                <ul className="divide-y divide-white/10">{events.map((t) => <ItemRow key={t.id} it={t} {...rowProps} />)}</ul>
              </Card>
            )}
            {dept.length > 0 && <DeptTasksCard tasks={dept} canReport={v23} onChange={act} />}
          </div>
        )}
      </div>
      )}

      {/* Email + thiết lập tự động: ít dùng, gập lại ở cuối trang */}
      <details id="email-tu-dong" open={mailOpen} onToggle={(e) => setMailOpen(e.currentTarget.open)} className="group mirror scroll-mt-20 rounded-2xl">
        <summary className="flex min-h-12 cursor-pointer list-none items-center gap-2 rounded-2xl px-4 py-3 hover:bg-[#0f766e]/[0.04] [&::-webkit-details-marker]:hidden">
          <Inbox size={18} className="shrink-0 text-[var(--accent)]" aria-hidden />
          <span className="font-semibold">Email & tự động lấy lịch</span>
          {pending > 0 && <Badge tone="amber">{pending} chờ duyệt</Badge>}
          <span className="min-w-0 flex-1 truncate text-right text-xs text-slate-400 group-open:invisible">{mails.length ? `${mails.length} email đã đọc` : "Thiết lập một lần"}</span>
          <ChevronDown size={18} className="shrink-0 text-slate-400 transition-transform group-open:rotate-180" aria-hidden />
        </summary>
        {mailOpen && (
          <div className="space-y-4 px-4 pb-4">
            {mails.length > 0 && (
              <section>
                <h3 className="mb-1 text-sm font-semibold">Email đã đọc</h3>
                <MailList mails={mails} ai={ai} onChange={act} />
              </section>
            )}
            <AutoSetup />
          </div>
        )}
      </details>

      <ItemDialog drafts={adding} title="Thêm việc / lịch" types={v23 ? types : null} onClose={() => setAdding(null)} onSave={async (d) => { await addItems(d); setAdding(null); await load(); }} />
      <TypeManager open={managing} types={types} onClose={() => setManaging(false)} onChanged={load} countOf={(id) => (items ?? []).filter((i) => i.type_id === id).length} />
      <Dialog open={evItem != null} onClose={() => { setEvItem(null); fetchItemCounts().then(setEvCounts, () => {}); }} title={`Minh chứng: ${evItem?.title ?? ""}`}>
        {evItem && uid && <EvidencePanel uid={uid} target={{ itemId: evItem.id }} />}
      </Dialog>
      <ReadMailDialog open={reading} onClose={() => setReading(false)} onSaved={async () => { setReading(false); await load(); }} />
      {editing?.kind === "task" && (
        <TaskEditDialog key={editing.id} item={editing} types={types} onClose={() => setEditing(null)} onSaved={async () => { setEditing(null); await load(); }} />
      )}
      {editing?.kind === "event" && (
        <EventDialog target={{ item: editing }} onClose={() => setEditing(null)} onSaved={async () => { setEditing(null); await load(); }} />
      )}
    </div>
  );
}

type When = "late" | "today" | "soon" | "none" | "doing";
const WHEN_LABEL: Record<Exclude<When, "doing">, string> = { late: "Quá hạn", today: "Hôm nay", soon: "Sắp tới", none: "Chưa có hạn" };

/** Ô số nhỏ: Quá hạn / Hôm nay / Đang làm (bấm để lọc). */
function WhenChip({ icon: Icon, label, n, on, tone, onClick }: { icon: LucideIcon; label: string; n: number; on: boolean; tone: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} aria-pressed={on}
      className={cx("tap flex min-h-[4.25rem] flex-col justify-between rounded-2xl border px-3 py-2.5 text-left transition-colors",
        on ? "border-[#0f766e]/60 bg-[#0f766e]/[0.08]" : "border-[var(--line)] bg-[var(--surface)] hover:border-[#0f766e]/40")}>
      <span className="flex items-center gap-1 text-[11px] leading-tight text-[var(--ink-3)]"><Icon size={12} className={tone} aria-hidden /> {label}</span>
      <span className={cx("text-2xl leading-none font-semibold tracking-[-0.03em] tabular-nums", n ? tone : "text-[var(--ink-3)]")}>{n}</span>
    </button>
  );
}

/** Link dài → "docs.google.com/…" cho gọn. */
function linkLabel(s: string) {
  const u = linkOf(s);
  if (!u) return s;
  try {
    const x = new URL(u);
    return `${x.hostname.replace(/^www\./, "")}${x.pathname.length > 1 ? "/…" : ""}`;
  } catch {
    return u;
  }
}

const blank = (kind: "task" | "event"): ItemDraft => ({ kind, title: "", notes: null, starts_at: null, ends_at: null, all_day: false, location: null, priority: "normal" });

type RowProps = {
  it: MyItem;
  onChange: (fn: () => Promise<unknown>) => void;
  onDone: (it: MyItem, done: boolean) => void;
  onStatus: (it: MyItem, s: ItemStatus) => void;
  onReport: (it: MyItem, on: boolean) => void;
  onType: (it: MyItem, typeId: string | null) => void;
  typeOf: Map<string, ItemType>;
  types: ItemType[];
  v23: boolean;
  evCounts?: Map<string, number> | null;
  onEvidence?: (it: MyItem) => void;
  /** Việc quá hạn: vạch đỏ bên trái */
  late?: boolean;
  /** Mở hộp sửa (việc: TaskEditDialog, sự kiện: EventDialog). */
  onEdit?: (it: MyItem) => void;
};

export function ItemRow({ it, onChange, onDone, onStatus, onReport, onType, typeOf, types, v23, evCounts, onEvidence, late, onEdit }: RowProps) {
  const ev = evCounts?.get(it.id) ?? 0;
  const due = it.kind === "task" && !it.done_at ? dueIn(it.starts_at) : null;
  const [more, setMore] = useState(false);
  const type = it.type_id ? typeOf.get(it.type_id) : undefined;
  // Dòng việc (27/12/2026): chỉ tên + hạn + mức ưu tiên luôn hiện; trạng thái, danh mục, báo cáo, minh chứng, ghi chú, xoá nằm sau nút "⋯"
  return (
    <li className={cx("relative flex items-start gap-2.5 py-2.5", late && "before:absolute before:top-3 before:bottom-3 before:-left-2 before:w-[3px] before:rounded-full before:bg-rose-400 sm:before:-left-3")}>
      {it.kind === "task" ? (
        <label className="grid h-8 w-8 shrink-0 cursor-pointer place-items-center">
          <input type="checkbox" className="h-5 w-5 accent-emerald-400" checked={!!it.done_at} aria-label={`Xong: ${it.title}`}
            onChange={(e) => onDone(it, e.target.checked)} />
        </label>
      ) : (
        <span className="grid h-8 w-8 shrink-0 place-items-center"><CalendarClock size={18} className="text-violet-300" aria-hidden /></span>
      )}
      <div className="min-w-0 flex-1">
        <div className="flex items-start gap-1">
          <button type="button" onClick={() => setMore((v) => !v)} aria-expanded={more}
            className={cx("min-w-0 flex-1 pt-1.5 text-left text-[15px] leading-snug font-medium break-words", it.done_at ? "text-slate-400 line-through" : "text-slate-50")}>
            {it.title}
          </button>
          <button type="button" onClick={() => setMore((v) => !v)} aria-expanded={more} aria-label={`Chi tiết: ${it.title}`}
            className={cx("grid h-8 w-8 shrink-0 place-items-center rounded-lg text-slate-400 hover:bg-white/10", more && "bg-white/10")}>
            <MoreHorizontal size={17} aria-hidden />
          </button>
        </div>
        <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-slate-400">
          {due ? <span className={cx("tabular-nums", due.late ? "font-medium text-rose-300" : "text-slate-300")}>{due.text}</span> : null}
          <span className="tabular-nums">{whenText(it)}</span>
          {PRIO[it.priority] && <Badge tone={it.priority === "urgent" ? "rose" : "amber"}>{PRIO[it.priority]}</Badge>}
          {it.kind === "task" && it.status === "doing" && !it.done_at && <Badge tone="cyan">Đang làm</Badge>}
          {it.repeat && <span className="inline-flex items-center gap-1 text-xs text-cyan-300" title="Việc lặp lại"><RepeatIcon size={12} aria-hidden /> {repeatLabel(it.repeat)}</span>}
          {type && <span className="truncate text-xs">{type.name}</span>}
          {it.kind === "event" && it.location && <span className="inline-flex min-w-0 items-center gap-1"><MapPin size={12} className="shrink-0" aria-hidden /> <span className="break-words">{it.location}</span></span>}
        </div>
        {more && (
          <div className="mt-2 space-y-2 rounded-xl bg-white/[0.04] p-2.5 text-xs text-slate-400 ring-1 ring-white/10">
            <div className="flex flex-wrap items-center gap-2">
              {v23 && it.kind === "task" && <StatusSelect value={it.status} title={it.title} onChange={(s) => onStatus(it, s)} />}
              {v23 && types.length > 0 ? (
                <TypePill value={it.type_id} types={types} typeOf={typeOf} title={it.title} onChange={(v) => onType(it, v)} />
              ) : type && <TypeBadge type={type} typeOf={typeOf} />}
              {it.source !== "manual" && <Badge tone="slate"><Mail size={11} aria-hidden /> {it.source === "ics" ? "Lời mời" : "Từ email"}</Badge>}
              {it.kind === "task" && it.location && !linkOf(it.location) && <span className="inline-flex items-center gap-1 break-all"><MapPin size={11} aria-hidden /> {it.location}</span>}
            </div>
            {linkOf(it.location) && (
              <a href={linkOf(it.location)!} target="_blank" rel="noreferrer" className="inline-flex max-w-full items-center gap-1 text-cyan-300 hover:underline" title={it.location ?? ""}>
                <ExternalLink size={12} className="shrink-0" aria-hidden /> <span className="truncate">{linkLabel(it.location!)}</span>
              </a>
            )}
            {it.notes && <p className="whitespace-pre-wrap text-slate-300">{it.notes}</p>}
            {it.kind === "task" && !it.done_at && (
              <div className="flex flex-wrap items-center gap-1">
                <span className="mr-1 text-slate-400">Dời hạn:</span>
                {([["mai", "Mai"], ["+1d", "+1 ngày"], ["+7d", "+1 tuần"]] as const).map(([k, label]) => (
                  <button key={k} type="button" className="inline-flex h-8 items-center rounded-lg px-2 text-slate-300 ring-1 ring-white/10 hover:bg-white/10"
                    onClick={() => onChange(() => updateItem(it.id, { starts_at: shiftDue(it.starts_at, k) }))} aria-label={`Dời hạn ${it.title}: ${label}`}>
                    {label}
                  </button>
                ))}
                {it.starts_at && !it.repeat && (
                  <button type="button" className="inline-flex h-8 items-center rounded-lg px-2 text-slate-400 hover:bg-white/10" onClick={() => onChange(() => updateItem(it.id, { starts_at: null, all_day: false }))}>
                    Bỏ hạn
                  </button>
                )}
              </div>
            )}
            <div className="flex flex-wrap items-center gap-1">
              {onEdit && (
                <button type="button" onClick={() => onEdit(it)} aria-label={`Sửa ${it.title}`} className="inline-flex h-8 items-center gap-1 rounded-lg px-2 text-slate-200 hover:bg-white/10">
                  <Pencil size={15} aria-hidden /> Sửa{it.kind === "task" ? " / lặp lại" : ""}
                </button>
              )}
              <button type="button" onClick={() => onChange(() => duplicateItem(it))} aria-label={`Nhân bản ${it.title}`} className="inline-flex h-8 items-center gap-1 rounded-lg px-2 text-slate-300 hover:bg-white/10">
                <CopyPlus size={15} aria-hidden /> Nhân bản
              </button>
              {v23 && <ReportToggle text on={it.in_report} title={it.title} onChange={(on) => onReport(it, on)} />}
              {evCounts && onEvidence && (
                <button type="button" onClick={() => onEvidence(it)} aria-label={`Minh chứng của ${it.title}${ev ? `: ${ev}` : ""}`}
                  className={cx("inline-flex h-8 items-center gap-1 rounded-lg px-2 hover:bg-white/10", ev ? "text-emerald-300" : "text-slate-300")}>
                  <ShieldCheck size={15} aria-hidden /> Minh chứng{ev > 0 && <span className="tabular-nums">({ev})</span>}
                </button>
              )}
              <button className="ml-auto inline-flex h-8 items-center gap-1 rounded-lg px-2 text-slate-400 hover:bg-white/10 hover:text-rose-300" aria-label={`Xoá ${it.title}`}
                onClick={() => confirm(`Xoá “${it.title}”?`) && onChange(() => deleteItem(it.id))}>
                <Trash2 size={15} aria-hidden /> Xoá
              </button>
            </div>
          </div>
        )}
      </div>
    </li>
  );
}

const STATUS: Record<MailItem["status"], { t: string; tone: "slate" | "amber" | "emerald" | "rose" | "cyan" }> = {
  queued: { t: "Chờ đọc", tone: "cyan" },
  pending: { t: "Chờ duyệt", tone: "amber" },
  done: { t: "Đã xong", tone: "emerald" },
  ignored: { t: "Bỏ qua", tone: "slate" },
  error: { t: "Lỗi", tone: "rose" },
};

const isStuck = (m: MailItem) => m.status === "error" || m.status === "queued";
const SHOW = 6;

/** Danh sách "Email đã đọc": email chưa đọc được gom thành 1 khối thu gọn ở đầu, các email còn lại mỗi email 1 dòng. */
export function MailList({ mails, ai, onChange }: { mails: MailItem[]; ai: boolean; onChange: (fn: () => Promise<unknown>) => void }) {
  const [more, setMore] = useState(false);
  const stuck = mails.filter(isStuck);
  const rest = mails.filter((m) => !isStuck(m));
  const shown = more ? rest : rest.slice(0, SHOW);
  return (
    <div className="space-y-2">
      {stuck.length > 0 && <StuckMails mails={stuck} ai={ai} onChange={onChange} />}
      {shown.length > 0 && <ul className="divide-y divide-white/10">{shown.map((m) => <MailRow key={m.id} m={m} onChange={onChange} />)}</ul>}
      {rest.length > SHOW && (
        <button type="button" onClick={() => setMore((v) => !v)} className="min-h-11 w-full rounded-xl text-sm text-cyan-300 hover:bg-white/5">
          {more ? "Thu gọn" : `Xem thêm ${rest.length - SHOW} email`}
        </button>
      )}
    </div>
  );
}

function stuckNote(mails: MailItem[]) {
  const now = Date.now();
  if (mails.every((m) => (m.attempts ?? 0) >= 8 || now - Date.parse(m.created_at) > 7 * 86400e3)) return "Đã thôi tự đọc lại.";
  const next = mails.map((m) => m.next_try_at).filter((t): t is string => !!t && Date.parse(t) > now).sort()[0];
  return next ? `Tự đọc lại từ ${new Date(next).toLocaleTimeString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", hour: "2-digit", minute: "2-digit" })}.` : "Sẽ tự đọc lại trong ít phút.";
}

/** Email lỗi / chờ đọc: 1 khối, lỗi chung chỉ ghi 1 lần, bấm mở mới thấy từng email. */
function StuckMails({ mails, ai, onChange }: { mails: MailItem[]; ai: boolean; onChange: (fn: () => Promise<unknown>) => void }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  // Lỗi gặp nhiều nhất: ghi 1 lần ở đầu khối; email nào lỗi khác mới ghi riêng
  const count = new Map<string, number>();
  for (const m of mails) if (m.error) count.set(m.error, (count.get(m.error) ?? 0) + 1);
  const common = [...count.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
  const note = stuckNote(mails);
  // Đọc lại lần lượt từng email (không song song, đỡ chạm giới hạn lượt của Google); email lỗi thì bỏ qua, đọc tiếp
  const readAll = () => {
    setBusy(true);
    onChange(async () => {
      try {
        let failed: unknown = null;
        for (const m of mails) await processMail(m.id).catch((e) => { failed ??= e; });
        if (failed) throw failed;
      } finally {
        setBusy(false);
      }
    });
  };
  return (
    <div className="rounded-xl border border-rose-300/20 bg-rose-400/[0.06]">
      <div className="flex items-center gap-1 p-1">
        <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open}
          className="flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-lg px-2 text-left text-sm hover:bg-white/5">
          <ChevronDown size={16} className={cx("shrink-0 text-rose-200 transition-transform", open && "rotate-180")} aria-hidden />
          <span className="min-w-0">
            <span className="font-medium text-rose-100">{mails.length} email chưa đọc được</span>
            <span className="block text-xs text-slate-400">{ai ? note : "Chưa bật AI trên máy chủ."}</span>
          </span>
        </button>
        {ai && (
          <Button variant="secondary" className="min-h-11 shrink-0 px-3 text-xs md:min-h-0 md:py-1.5" disabled={busy} onClick={readAll}>
            <RefreshCw size={13} className={busy ? "animate-spin" : ""} aria-hidden /> Đọc lại hết
          </Button>
        )}
      </div>
      {common && <p className="px-3 pb-2 text-xs text-rose-200/90">{common}</p>}
      {open && (
        <ul className="divide-y divide-white/10 border-t border-white/10">
          {mails.map((m) => (
            <li key={m.id} className="flex items-start gap-1 py-1.5 pr-1 pl-3">
              <div className="min-w-0 flex-1 py-1">
                <p className="line-clamp-2 text-sm text-slate-100">{m.subject || "(Không tiêu đề)"}</p>
                <p className="truncate text-xs text-slate-400">
                  {m.status === "queued" ? "Chờ đọc · " : ""}{senderName(m.sender)}{m.received_at ? ` · ${vnDateTime(m.received_at)}` : ""}
                </p>
                {m.error && m.error !== common && <p className="text-xs text-rose-300">{m.error}</p>}
              </div>
              {ai && <MailRetry id={m.id} onChange={onChange} />}
              <MailDelete id={m.id} onChange={onChange} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** "Phòng Đào tạo <daotao@…>" → "Phòng Đào tạo" (địa chỉ đầy đủ vẫn ở title khi rê chuột). */
const senderName = (s: string | null) => (s ? s.replace(/\s*<[^>]*>\s*$/, "").replace(/^"|"$/g, "") || s : "");

function MailRetry({ id, onChange }: { id: string; onChange: (fn: () => Promise<unknown>) => void }) {
  const [busy, setBusy] = useState(false);
  return (
    <button type="button" disabled={busy} aria-label="Đọc lại email này" title="Đọc lại"
      className="grid h-9 w-9 shrink-0 place-items-center rounded-lg text-slate-300 hover:bg-white/10 hover:text-white disabled:opacity-50"
      onClick={() => { setBusy(true); onChange(async () => { try { await processMail(id); } finally { setBusy(false); } }); }}>
      <RefreshCw size={15} className={busy ? "animate-spin" : ""} aria-hidden />
    </button>
  );
}

function MailDelete({ id, onChange }: { id: string; onChange: (fn: () => Promise<unknown>) => void }) {
  return (
    <button type="button" aria-label="Xoá email khỏi danh sách" title="Xoá"
      className="grid h-9 w-9 shrink-0 place-items-center rounded-lg text-slate-400 hover:bg-white/10 hover:text-rose-300"
      onClick={() => onChange(() => deleteMail(id))}>
      <Trash2 size={15} aria-hidden />
    </button>
  );
}

function MailRow({ m, onChange }: { m: MailItem; onChange: (fn: () => Promise<unknown>) => void }) {
  const [review, setReview] = useState(false);
  const st = STATUS[m.status];
  return (
    <li className="flex items-start gap-1 py-2">
      <div className="min-w-0 flex-1 space-y-0.5 py-0.5">
        <p className="text-sm font-medium break-words text-slate-100">{m.subject || "(Không tiêu đề)"}</p>
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-400">
          <Badge tone={st.tone}>{st.t}</Badge>
          <span className="min-w-0 truncate" title={m.sender ?? undefined}>{senderName(m.sender)}{m.received_at ? ` · ${vnDateTime(m.received_at)}` : ""}</span>
          {m.status === "done" && <span>{m.created_count ? `đã thêm ${m.created_count} mục` : "không có việc cần làm"}</span>}
        </div>
        {m.summary && <p className="line-clamp-3 text-xs text-slate-300">{m.summary}</p>}
        {m.status === "pending" && (
          <div className="flex flex-wrap gap-1.5 pt-1">
            <Button className="min-h-9 px-3 py-1 text-xs" onClick={() => setReview(true)}>Xem {m.suggestions.length} mục</Button>
            <Button variant="ghost" className="min-h-9 px-3 py-1 text-xs" onClick={() => onChange(() => setMailStatus(m.id, "ignored"))}>Bỏ qua</Button>
          </div>
        )}
      </div>
      <MailDelete id={m.id} onChange={onChange} />
      <ItemDialog drafts={review ? m.suggestions : null} title={m.source === "zalo" ? (m.subject ?? "Từ Zalo") : `Từ email: ${m.subject ?? ""}`} onClose={() => setReview(false)}
        onSave={async (d) => { await acceptMail(m, d); setReview(false); onChange(async () => {}); }} />
    </li>
  );
}

/** Xem / sửa các mục trước khi lưu (thêm tay, AI đọc email, duyệt email chờ). */
function ItemDialog({ drafts, title, types, onClose, onSave }: {
  drafts: ItemDraft[] | null; title: string; types?: ItemType[] | null; onClose: () => void; onSave: (d: ItemDraft[]) => Promise<void>;
}) {
  const [rows, setRows] = useState<(ItemDraft & { on: boolean })[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [seen, setSeen] = useState<ItemDraft[] | null>(null);
  if (seen !== drafts) {
    // mở hộp thoại với danh sách mới → nạp lại các dòng (cách React khuyên: cập nhật trong lúc render)
    setSeen(drafts);
    setRows((drafts ?? []).map((d) => ({ ...d, on: true })));
    setErr("");
  }
  const set = (i: number, p: Partial<ItemDraft & { on: boolean }>) => setRows((r) => r.map((x, j) => (j === i ? { ...x, ...p } : x)));

  async function save() {
    const pick = rows.filter((r) => r.on).map(({ on: _on, ...d }) => d); // eslint-disable-line @typescript-eslint/no-unused-vars
    if (pick.some((d) => !d.title.trim())) return setErr("Nhập tên cho mọi mục đã chọn.");
    if (pick.some((d) => d.kind === "event" && !d.starts_at)) return setErr("Lịch họp / sự kiện cần ngày giờ bắt đầu.");
    setBusy(true);
    setErr("");
    try {
      await onSave(pick);
    } catch (e) {
      setErr(viError(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={drafts != null} onClose={onClose} title={title} wide>
      <div className="space-y-3">
        {rows.length === 0 && <p className="text-sm text-slate-400">Không có việc hay lịch nào trong email này.</p>}
        {rows.map((r, i) => (
          <div key={i} className={cx("space-y-2 rounded-xl border border-white/10 p-3", !r.on && "opacity-50")}>
            <div className="flex flex-wrap items-center gap-2">
              {rows.length > 1 && <input type="checkbox" className="h-5 w-5 accent-cyan-400" checked={r.on} onChange={(e) => set(i, { on: e.target.checked })} aria-label={`Chọn mục ${i + 1}`} />}
              <Select value={r.kind} onChange={(e) => set(i, { kind: e.target.value as ItemDraft["kind"] })} aria-label="Loại" className="w-auto!">
                <option value="task">Việc (có hạn)</option>
                <option value="event">Lịch họp / sự kiện</option>
              </Select>
              <Input value={r.title} onChange={(e) => set(i, { title: e.target.value })} placeholder="Tên việc / sự kiện" aria-label="Tên" className="min-w-0 flex-1" />
            </div>
            <div className="grid gap-2 sm:grid-cols-3">
              <Field label={r.kind === "event" ? "Bắt đầu" : "Hạn chót"}>
                <Input type="datetime-local" value={toVNInput(r.starts_at)} onChange={(e) => set(i, { starts_at: fromVNInput(e.target.value), all_day: false })} />
              </Field>
              {r.kind === "event" ? (
                <Field label="Kết thúc">
                  <Input type="datetime-local" value={r.all_day ? "" : toVNInput(r.ends_at)} onChange={(e) => set(i, { ends_at: fromVNInput(e.target.value), all_day: false })} />
                </Field>
              ) : (
                <Field label="Mức độ">
                  <Select value={r.priority} onChange={(e) => set(i, { priority: e.target.value as ItemDraft["priority"] })}>
                    <option value="normal">Bình thường</option>
                    <option value="high">Quan trọng</option>
                    <option value="urgent">Gấp</option>
                  </Select>
                </Field>
              )}
              <Field label="Địa điểm / link">
                <Input value={r.location ?? ""} onChange={(e) => set(i, { location: e.target.value || null })} />
              </Field>
            </div>
            <Textarea rows={2} value={r.notes ?? ""} onChange={(e) => set(i, { notes: e.target.value || null })} placeholder="Ghi chú" aria-label="Ghi chú" />
            {types && (
              <div className="flex flex-wrap items-center gap-3">
                <Select value={r.type_id ?? ""} aria-label="Danh mục việc" className="w-auto! max-w-full"
                  onChange={(e) => {
                    const t = types.find((x) => x.id === e.target.value);
                    set(i, { type_id: t?.id ?? null, in_report: t ? t.in_report || !!r.in_report : r.in_report });
                  }}>
                  <option value="">Chưa phân loại</option>
                  {treeOptions(types, r.type_id).map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
                </Select>
                <label className="flex items-center gap-2 text-sm text-slate-300">
                  <input type="checkbox" className="h-5 w-5 accent-cyan-400" checked={!!r.in_report} onChange={(e) => set(i, { in_report: e.target.checked })} />
                  Đưa vào báo cáo tháng
                </label>
              </div>
            )}
          </div>
        ))}
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="ghost" onClick={() => setRows((x) => [...x, { ...blank("task"), on: true }])}><Plus size={14} aria-hidden /> Thêm mục</Button>
          <span className="flex-1" />
          <ErrorText>{err}</ErrorText>
          <Button variant="ghost" onClick={onClose}>Huỷ</Button>
          <Button onClick={save} disabled={busy || !rows.some((r) => r.on)}><Check size={16} aria-hidden /> Lưu {rows.filter((r) => r.on).length} mục</Button>
        </div>
      </div>
    </Dialog>
  );
}

/** Dán email / chọn ảnh chụp, PDF, file .eml / .txt / .ics → AI đọc → xem trước. */
function ReadMailDialog({ open, onClose, onSaved }: { open: boolean; onClose: () => void; onSaved: () => void }) {
  const [text, setText] = useState("");
  const [file, setFile] = useState<{ mime: string; base64: string; name: string } | null>(null);
  const [ics, setIcs] = useState<{ name: string; body: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [drafts, setDrafts] = useState<ItemDraft[] | null>(null);

  async function take(f: File | undefined) {
    if (!f) return;
    setErr("");
    try {
      if (/\.ics$/i.test(f.name) || f.type === "text/calendar") {
        setFile(null);
        return setIcs({ name: f.name, body: await f.text() });
      }
      if (/\.(eml|txt)$/i.test(f.name) || f.type.startsWith("text/")) {
        setIcs(null);
        setFile(null);
        return setText((await f.text()).slice(0, 55_000));
      }
      setIcs(null);
      setFile(await prepareFile(f));
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    }
  }

  async function run() {
    setBusy(true);
    setErr("");
    try {
      const r = await readMailAi(ics ? { ics: ics.body } : { text, file });
      setDrafts(r.items.length ? r.items : []);
    } catch (e) {
      setErr(viError(e));
    } finally {
      setBusy(false);
    }
  }

  const reset = () => {
    setText("");
    setFile(null);
    setIcs(null);
    setDrafts(null);
    setErr("");
  };

  return (
    <>
      <Dialog open={open && drafts == null} title="Đọc email bằng AI"
        onClose={() => {
          if (drafts != null) return; // hộp thoại tự đóng để mở bảng xem trước: giữ kết quả
          reset();
          onClose();
        }}>
        <div className="space-y-3">
          <p className="text-sm text-slate-300">
            Dán nội dung email (hoặc chụp màn hình, chọn file .eml / PDF). AI tìm việc phải làm, hạn chót, lịch họp → <Xh /> xem lại rồi mới lưu.
            File lời mời họp <b>.ics</b> đọc thẳng, không gửi AI.
          </p>
          <Textarea rows={7} value={text} onChange={(e) => setText(e.target.value)} placeholder="Dán email vào đây…" aria-label="Nội dung email"
            onPaste={(e) => {
              const f = [...e.clipboardData.files].find((x) => x.type.startsWith("image/"));
              if (f) {
                e.preventDefault();
                take(f);
              }
            }} />
          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl px-3 py-2 text-sm text-slate-200 ring-1 ring-white/15 hover:bg-white/10">
              <Mail size={15} aria-hidden /> Chọn file (ảnh, PDF, .eml, .ics)
              <input type="file" className="sr-only" accept="image/*,application/pdf,.eml,.txt,.ics,text/calendar" onChange={(e) => take(e.target.files?.[0])} />
            </label>
            {(file || ics) && <Badge tone="cyan">{(file ?? ics)!.name}</Badge>}
          </div>
          <p className="text-xs text-amber-200/90">Nội dung được gửi lên Gemini (Google). Khoá Gemini miễn phí: Google có thể dùng dữ liệu để cải tiến. Chỉ dán email công việc, không dán thư có điểm / danh sách sinh viên.</p>
          <ErrorText>{err}</ErrorText>
          <div className="flex justify-end">
            <Button onClick={run} disabled={busy || (!text.trim() && !file && !ics)}>
              <Wand2 size={16} aria-hidden /> {busy ? "Đang đọc…" : "Tìm việc + lịch"}
            </Button>
          </div>
        </div>
      </Dialog>
      <ItemDialog drafts={drafts} title="Việc + lịch AI tìm được" onClose={() => setDrafts(null)}
        onSave={async (d) => { await addItems(d.map((x) => ({ ...x, source: x.source ?? "mail" }))); reset(); onSaved(); }} />
    </>
  );
}

/** Thiết lập tự động: lịch Outlook / Google / lịch trường + email → việc. */
function AutoSetup() {
  const [box, setBox] = useState<InboxRow | null | undefined>(undefined);
  const [cron, setCron] = useState<boolean | null>(null);
  const [query, setQuery] = useState(DEFAULT_QUERY);
  const [copied, setCopied] = useState(false);
  const [err, setErr] = useState("");
  const load = useCallback(() => fetchInbox().then(setBox, (e) => { setErr(viError(e)); setBox(null); }), []);
  useEffect(() => {
    Promise.resolve().then(load);
    calendarCronOn().then(setCron, () => setCron(false));
  }, [load]);
  const script = box ? gmailScript(publicOrigin(), box.token, query) : "";
  const run = (fn: () => Promise<unknown>) => fn().then(load, (e) => setErr(viError(e)));

  return (
    <div id="tu-dong" className="scroll-mt-20 space-y-4">
      <FoldCard icon={CalendarDays} title="Tự động lấy lịch (Outlook trường, Google, lịch sự kiện của trường)" defaultOpen
        summary={cron ? "Đồng bộ nền 30 phút / lần: đang chạy" : "Đồng bộ khi mở Thời khoá biểu"}>
        <div className="space-y-2 text-sm text-slate-300">
          <div className="flex flex-wrap gap-2">
            {cron ? <Badge tone="emerald">Đồng bộ nền 30 phút / lần, kể cả khi tắt app</Badge> : <Badge tone="amber">Chưa có lịch chạy nền (quản trị chạy file SQL mới + bật pg_cron)</Badge>}
          </div>
          <ol className="list-decimal space-y-1 pl-5">
            <li><b>Outlook của trường (Microsoft 365):</b> Outlook web → Cài đặt → Lịch → Lịch được chia sẻ → <i>Phát hành lịch</i> → chọn “Có thể xem mọi chi tiết” → chép link <b>ICS</b>. Lời mời họp của trường, khoa (đã chấp nhận) nằm sẵn trong lịch này.</li>
            <li><b>Google / Gmail cá nhân:</b> Google Calendar → Cài đặt của lịch → <i>Địa chỉ bí mật ở định dạng iCal</i>.</li>
            <li><b>Lịch sự kiện của trường / khoa:</b> nếu trang của trường có nút “Đăng ký lịch / iCal / .ics” thì chép link đó. Lịch nhóm Microsoft 365 của khoa: nhờ người quản lý nhóm phát hành link ICS. Sự kiện chỉ gửi qua email thì bật “Tự động lấy email” bên dưới: AI tự ghi thành lịch.</li>
            <li>Dán từng link vào <Link href="/cai-dat" className="text-cyan-300 hover:underline">Cài đặt → Lịch ngoài</Link> (tối đa 10 lịch). App tự cập nhật, nhắc trước 24 giờ qua chuông và thông báo trên điện thoại.</li>
          </ol>
          <p className="text-xs text-slate-400">Nếu trường tắt “Phát hành lịch”, Outlook báo không có mục này: cần IT cấp quyền Microsoft Graph (xem báo cáo trong PR).</p>
        </div>
      </FoldCard>

      <ZaloBotSetup />

      <FoldCard icon={Mail} title="Tự động lấy email → việc + hạn chót + lịch họp" defaultOpen={!box}
        summary={box ? `Đang bật · đã nhận ${box.received} email${box.last_received_at ? ` · lần cuối ${vnDateTime(box.last_received_at)}` : ""}` : "Chưa bật"}>
        <div className="space-y-3 text-sm text-slate-300">
          <ErrorText>{err}</ErrorText>
          <p className="rounded-xl bg-amber-400/10 p-3 text-xs text-amber-100 ring-1 ring-amber-300/30">
            Email được gửi lên Gemini (Google) để đọc. Khoá Gemini <b>miễn phí</b>: Google có thể dùng dữ liệu để cải tiến sản phẩm. Hãy lọc chỉ email công việc
            (ô “Email nào được gửi” bên dưới), không chuyển thư có điểm / danh sách sinh viên. Sổ lớp chỉ giữ người gửi, tiêu đề, tóm tắt; nội dung email xoá ngay sau khi đọc.
          </p>
          {box === undefined ? <Spinner label="Đang tải…" /> : !box ? (
            <Button onClick={() => run(enableInbox)}><Mail size={16} aria-hidden /> Bật: tạo mã nhận email</Button>
          ) : (
            <>
              <label className="flex items-start gap-2">
                <input type="checkbox" className="mt-0.5 h-5 w-5 accent-emerald-400" checked={box.auto_create} onChange={(e) => run(() => setInboxAuto(e.target.checked))} />
                <span><b>Tự tạo việc / lịch luôn</b> (bỏ chọn: AI chỉ đề xuất, <Xh /> bấm duyệt ở “Email đã đọc”)</span>
              </label>

              <div className="space-y-2 rounded-xl border border-white/10 p-3">
                <h3 className="font-semibold text-slate-100">Gmail (cá nhân hoặc Google Workspace), làm 1 lần, khoảng 3 phút</h3>
                <Field label="Email nào được gửi (cú pháp tìm kiếm của Gmail)" hint="Ví dụ chỉ email của trường: in:inbox newer_than:2d from:(vhu.edu.vn OR dhv.edu.vn)">
                  <Input value={query} onChange={(e) => setQuery(e.target.value)} />
                </Field>
                <ol className="list-decimal space-y-1 pl-5">
                  <li>Bấm <b>Chép script</b>.</li>
                  <li>Mở <a href="https://script.google.com/home/projects/create" target="_blank" rel="noreferrer" className="text-cyan-300 hover:underline">script.google.com → Dự án mới</a> (đăng nhập đúng Gmail nhận email công việc). Xoá hết chữ có sẵn, dán script, bấm 💾 Lưu.</li>
                  <li>Ở thanh trên chọn hàm <b>caiDat</b> → bấm <b>Chạy</b>. Google hỏi quyền: chọn tài khoản → <i>Nâng cao</i> → <i>Đi tới … (không an toàn)</i> → <i>Cho phép</i>. (Đây là script của chính <Xh /> nên Google báo “chưa xác minh”.)</li>
                  <li>Xong. Cứ 15 phút script gửi email mới sang đây; việc + lịch hiện ở trang này và Thời khoá biểu.</li>
                </ol>
                <div className="flex flex-wrap gap-2">
                  <Button onClick={async () => { if (await copyText(script)) { setCopied(true); setTimeout(() => setCopied(false), 2000); } }}>
                    <Copy size={15} aria-hidden /> {copied ? "Đã chép" : "Chép script"}
                  </Button>
                  <Button variant="ghost" onClick={() => confirm("Tạo mã mới? Script đang chạy sẽ ngừng nhận cho tới khi dán script mới.") && run(enableInbox)}>Tạo mã mới</Button>
                  <Button variant="ghost" onClick={() => confirm("Tắt nhận email? Script trong Gmail sẽ bị từ chối.") && run(disableInbox)}>Tắt</Button>
                </div>
                <details>
                  <summary className="cursor-pointer text-xs text-slate-400">Xem script</summary>
                  <pre className="mt-2 max-h-64 overflow-auto rounded-lg bg-black/40 p-2 text-[11px] leading-snug text-slate-300">{script}</pre>
                </details>
              </div>

              <div className="space-y-2 rounded-xl border border-white/10 p-3">
                <h3 className="font-semibold text-slate-100">Outlook của trường (Microsoft 365)</h3>
                <ol className="list-decimal space-y-1 pl-5">
                  <li>
                    Chuyển email công việc sang Gmail ở trên: <a href="https://outlook.office.com/mail/options/mail/rules" target="_blank" rel="noreferrer" className="text-cyan-300 hover:underline">Outlook → Cài đặt → Thư → Quy tắc</a> → <i>Thêm quy tắc mới</i> →
                    điều kiện (vd “Từ” chứa tên miền của trường) → hành động <b>Chuyển tiếp tới</b> Gmail của <Xh /> → Lưu.
                  </li>
                  <li>
                    Nếu Outlook gửi lại thư báo lỗi <b>5.7.520</b> (“does not allow external forwarding”): trường chặn tự chuyển tiếp ra ngoài. Khi đó:
                    bấm <b>Chuyển tiếp</b> tay những thư quan trọng sang Gmail (không bị chặn), hoặc dùng nút <b>Đọc email (AI)</b> ở đầu trang để dán nội dung,
                    hoặc nhờ IT của trường cho phép chuyển tiếp / cấp quyền Microsoft Graph.
                  </li>
                  <li>Lời mời họp gửi qua Outlook: bấm Chấp nhận → nằm trong lịch Outlook → tự về Sổ lớp qua link ICS ở mục trên.</li>
                </ol>
              </div>
            </>
          )}
        </div>
      </FoldCard>
    </div>
  );
}
