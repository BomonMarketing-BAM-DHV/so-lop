"use client";
// Công việc bộ môn: 2 góc nhìn — Bảng kéo thả (Kanban kính) và Danh sách — + hộp thoại chi tiết
// (danh mục màu, ưu tiên, người phụ trách, hạn chót ngày + giờ, checklist, tài liệu đính kèm, trao đổi).
import { AnimatePresence, m as motion } from "framer-motion";
import { CalendarClock, CheckSquare, Columns3, List, MessageSquare, Paperclip, Plus, Search, Settings2, Trash2 } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { fromVNInput, toVNInput, vnDateTime } from "@/lib/datetime";
import {
  displayName, dueState, isOverdue, PRIORITY, sortTasks, STATUS,
  type Category, type CheckItem, type Comment, type Priority, type Task, type TaskStatus,
} from "@/lib/dept";
import { sb, viError } from "@/lib/supabase/client";
import { Badge, Button, Card, cx, Dialog, ErrorText, Field, Input, LoadError, Select, Spinner, Textarea } from "../ui";
import { CategoryBadge, CategoryManager, withPaths } from "./categories";
import { subtreeIds, treeOptions } from "@/lib/tree";
import { Attachments, removeTaskFiles } from "./attachments";
import { EvidencePanel } from "../evidence";
import { CopyZaloButton } from "../copy-zalo";
import { taskZaloText } from "@/lib/zalo";
import { Avatar, AvatarStack, MemberPicker, useDept } from "./shared";
import { TaskAiButton } from "./task-ai";

type Row = Omit<Task, "assignees" | "checklist"> & { checklist: CheckItem[] | null; dept_task_assignees: { user_id: string }[] };
const toTask = (r: Row): Task => ({ ...r, checklist: r.checklist ?? [], assignees: r.dept_task_assignees.map((a) => a.user_id) });

export async function fetchTasks(deptId: string): Promise<Task[]> {
  const { data, error } = await sb().from("dept_tasks").select("*, dept_task_assignees(user_id)").eq("department_id", deptId);
  if (error) throw error;
  return ((data ?? []) as Row[]).map(toTask);
}
export async function fetchCategories(deptId: string): Promise<Category[]> {
  const { data, error } = await sb().from("task_categories").select("*").eq("department_id", deptId).order("sort_order").order("name");
  if (error) throw error;
  return data as Category[];
}

type Filter = "all" | "mine" | "created";
type View = "kanban" | "list";
const VIEW_KEY = "solop.taskView";

export function TasksBoard({ focusTask, onFocused }: { focusTask?: string | null; onFocused?: () => void } = {}) {
  const { dept, meId, canManage } = useDept();
  const [tasks, setTasks] = useState<Task[] | null>(null);
  const [cats, setCats] = useState<Category[]>([]);
  const [err, setErr] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [view, setView] = useState<View>(() => (typeof localStorage !== "undefined" && localStorage.getItem(VIEW_KEY) === "list" ? "list" : "kanban"));
  const [q, setQ] = useState("");
  const [cat, setCat] = useState("");
  const [open, setOpen] = useState<Task | "new" | null>(null);
  const [draft, setDraft] = useState<TaskDraft | undefined>();
  const [manageCats, setManageCats] = useState(false);
  const [newStatus, setNewStatus] = useState<TaskStatus>("todo");
  const [dragId, setDragId] = useState<string | null>(null);
  const [overCol, setOverCol] = useState<TaskStatus | null>(null);

  const load = useCallback(async () => {
    try {
      const [t, c] = await Promise.all([fetchTasks(dept.id), fetchCategories(dept.id)]);
      setTasks(t);
      setCats(c);
    } catch (e) {
      setErr(viError(e));
    }
  }, [dept.id]);
  useEffect(() => {
    Promise.resolve().then(load);
  }, [load]);

  // Mở sẵn công việc được nhắc trong thông báo
  useEffect(() => {
    if (!focusTask || !tasks) return;
    const t = tasks.find((x) => x.id === focusTask);
    Promise.resolve().then(() => {
      if (t) setOpen(t);
      onFocused?.();
    });
  }, [focusTask, tasks, onFocused]);

  const catById = useMemo(() => withPaths(cats), [cats]);
  const catIds = useMemo(() => (cat ? subtreeIds(cat, cats) : null), [cat, cats]); // chọn nhóm cha thì gồm cả nhóm con
  const shown = useMemo(() => {
    const s = q.trim().toLowerCase();
    return (tasks ?? [])
      .filter((t) => (filter === "mine" ? t.assignees.includes(meId) : filter === "created" ? t.created_by === meId : true))
      .filter((t) => !catIds || catIds.has(t.category_id ?? ""))
      .filter((t) => !s || t.title.toLowerCase().includes(s) || (t.description ?? "").toLowerCase().includes(s))
      .sort(sortTasks);
  }, [tasks, filter, catIds, q, meId]);

  async function move(id: string, status: TaskStatus) {
    const old = tasks?.find((t) => t.id === id);
    if (!old || old.status === status) return;
    setTasks((ts) => ts!.map((t) => (t.id === id ? { ...t, status } : t)));
    const { error } = await sb().from("dept_tasks").update({ status }).eq("id", id);
    if (error) {
      setErr(viError(error));
      setTasks((ts) => ts!.map((t) => (t.id === id ? old : t)));
    }
  }
  function changeView(v: View) {
    setView(v);
    localStorage.setItem(VIEW_KEY, v);
  }

  if (!tasks) return err ? <LoadError>{err}</LoadError> : <Spinner />;
  const overdue = tasks.filter((t) => isOverdue(t)).length;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="mirror flex rounded-xl p-0.5" role="tablist" aria-label="Kiểu xem">
          {([["kanban", "Bảng kéo thả", Columns3], ["list", "Danh sách", List]] as const).map(([k, l, Icon]) => (
            <button key={k} role="tab" aria-selected={view === k} onClick={() => changeView(k)}
              className={cx("flex items-center gap-1.5 rounded-lg px-3 py-1 text-sm", view === k ? "bg-violet-500/30 text-violet-50" : "text-slate-300 hover:text-white")}>
              <Icon size={14} aria-hidden /> <span className="hidden sm:inline">{l}</span><span className="sr-only sm:hidden">{l}</span>
            </button>
          ))}
        </div>
        <Select value={filter} onChange={(e) => setFilter(e.target.value as Filter)} aria-label="Lọc theo người" className="w-auto! py-1.5">
          <option value="all">Tất cả công việc</option>
          <option value="mine">Việc của tôi</option>
          <option value="created">Việc tôi giao</option>
        </Select>
        <Select value={cat} onChange={(e) => setCat(e.target.value)} aria-label="Nhóm việc" className="w-auto! py-1.5">
          <option value="">Mọi nhóm việc</option>
          {treeOptions(cats, cat).map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
        </Select>
        <label className="relative">
          <span className="sr-only">Tìm công việc</span>
          <Search size={14} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tìm việc…" className="w-40 py-1.5 pl-8" />
        </label>
        {overdue > 0 && <Badge tone="rose">{overdue} việc quá hạn</Badge>}
        <div className="ml-auto flex gap-2">
          {canManage && <Button variant="ghost" onClick={() => setManageCats(true)}><Settings2 size={16} /><span className="hidden lg:inline">Nhóm việc</span></Button>}
          <TaskAiButton onDraft={(d) => { setNewStatus("todo"); setDraft(d); setOpen("new"); }} />
          <Button onClick={() => { setNewStatus("todo"); setDraft(undefined); setOpen("new"); }}><Plus size={16} /> Thêm việc</Button>
        </div>
      </div>
      <ErrorText>{err}</ErrorText>

      <AnimatePresence mode="wait" initial={false}>
        <motion.div key={view} initial={{ scale: 0.96, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }}>
          {view === "kanban" ? (
            <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
              {STATUS.map((col) => {
                const items = shown.filter((t) => t.status === col.v);
                return (
                  <Card
                    key={col.v}
                    dense
                    className={cx("flex min-h-40 flex-col p-2 transition-shadow", overCol === col.v && "ring-2 ring-cyan-400/50 shadow-glow-cyan")}
                    onDragOver={(e: React.DragEvent) => { e.preventDefault(); setOverCol(col.v); }}
                    onDragLeave={() => setOverCol((c) => (c === col.v ? null : c))}
                    onDrop={(e: React.DragEvent) => { e.preventDefault(); setOverCol(null); if (dragId) move(dragId, col.v); setDragId(null); }}
                    data-col={col.v}
                  >
                    <div className="mb-2 flex items-center justify-between px-1">
                      <h3 className="flex items-center gap-2 text-sm font-semibold">
                        <Badge tone={col.tone}>{col.label}</Badge>
                        <span className="tabular-nums text-slate-400">{items.length}</span>
                      </h3>
                      <button onClick={() => { setNewStatus(col.v); setOpen("new"); }} className="rounded-lg p-1 text-slate-400 hover:bg-white/10 hover:text-white" aria-label={`Thêm việc vào cột ${col.label}`}>
                        <Plus size={16} />
                      </button>
                    </div>
                    <div className="flex-1 space-y-2">
                      {items.map((t) => (
                        <TaskCard key={t.id} t={t} cat={catById.get(t.category_id ?? "")} onOpen={() => setOpen(t)} onMove={(s) => move(t.id, s)}
                          onDragStart={() => setDragId(t.id)} onDragEnd={() => { setDragId(null); setOverCol(null); }} dragging={dragId === t.id} />
                      ))}
                      {items.length === 0 && <p className="px-1 py-4 text-center text-xs text-slate-500">Trống</p>}
                    </div>
                  </Card>
                );
              })}
            </div>
          ) : (
            <TaskList tasks={shown} catById={catById} onOpen={setOpen} onMove={move} />
          )}
        </motion.div>
      </AnimatePresence>

      {open && (
        <TaskDialog
          task={open === "new" ? null : open}
          initialStatus={newStatus}
          categories={cats}
          draft={open === "new" ? draft : undefined}
          onClose={() => setOpen(null)}
          onSaved={() => { setOpen(null); load(); }}
        />
      )}
      {manageCats && <CategoryManager cats={cats} onClose={() => setManageCats(false)} onChanged={load} countOf={(id) => (tasks ?? []).filter((t) => t.category_id === id).length} />}
    </div>
  );
}

function DueText({ t }: { t: Task }) {
  const due = dueState(t.due_at, t.status === "done");
  if (!due) return <span className="text-xs text-slate-500">Không hạn</span>;
  return (
    <span className={cx("flex items-center gap-1 text-xs tabular-nums", due.tone === "rose" ? "text-rose-300" : due.tone === "amber" ? "text-amber-200" : "text-slate-400")}>
      <CalendarClock size={12} aria-hidden /> {due.text}
    </span>
  );
}

function TaskCard({ t, cat, onOpen, onMove, onDragStart, onDragEnd, dragging }: {
  t: Task; cat?: Category; onOpen: () => void; onMove: (s: TaskStatus) => void;
  onDragStart: () => void; onDragEnd: () => void; dragging: boolean;
}) {
  const pr = PRIORITY.find((p) => p.v === t.priority)!;
  const done = t.checklist.filter((c) => c.done).length;
  return (
    <div
      draggable
      onDragStart={(e) => { e.dataTransfer.effectAllowed = "move"; onDragStart(); }}
      onDragEnd={onDragEnd}
      className={cx(
        "group rounded-xl border border-white/10 border-t-white/20 bg-white/[0.05] p-2.5 text-sm transition-transform hover:-translate-y-0.5 hover:border-cyan-300/40 hover:bg-white/[0.08] hover:shadow-[0_12px_30px_rgba(8,112,184,0.2)] motion-reduce:hover:translate-y-0",
        dragging && "opacity-40",
      )}
    >
      <button onClick={onOpen} className="block w-full text-left">
        <div className="flex items-start justify-between gap-2">
          <span className={cx("font-medium", t.status === "done" ? "text-slate-400 line-through" : "text-slate-50")}>{t.title}</span>
          {t.priority !== "normal" && <Badge tone={pr.tone}>{pr.label}</Badge>}
        </div>
        {cat && <div className="mt-1"><CategoryBadge c={cat} /></div>}
        <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
          <DueText t={t} />
          {t.checklist.length > 0 && (
            <span className="flex items-center gap-1 tabular-nums text-slate-400"><CheckSquare size={12} aria-hidden /> {done}/{t.checklist.length}</span>
          )}
          <span className="ml-auto"><AvatarStack ids={t.assignees} /></span>
        </div>
      </button>
      <label className="mt-2 block md:hidden">
        <span className="sr-only">Chuyển trạng thái</span>
        <Select value={t.status} onChange={(e) => onMove(e.target.value as TaskStatus)} className="py-1 text-xs">
          {STATUS.map((s) => <option key={s.v} value={s.v}>{s.label}</option>)}
        </Select>
      </label>
    </div>
  );
}

function TaskList({ tasks, catById, onOpen, onMove }: { tasks: Task[]; catById: Map<string, Category>; onOpen: (t: Task) => void; onMove: (id: string, s: TaskStatus) => void }) {
  if (!tasks.length) return <Card dense className="p-6 text-center text-sm text-slate-400">Không có công việc nào.</Card>;
  return (
    <Card dense className="overflow-x-auto">
      <table className="w-full min-w-[46rem] text-sm">
        <thead className="border-b border-white/10 text-left text-xs text-slate-300">
          <tr>
            <th className="px-3 py-2 font-medium">Công việc</th>
            <th className="px-3 py-2 font-medium">Danh mục</th>
            <th className="px-3 py-2 font-medium">Ưu tiên</th>
            <th className="px-3 py-2 font-medium">Phụ trách</th>
            <th className="px-3 py-2 font-medium">Hạn chót</th>
            <th className="px-3 py-2 font-medium">Trạng thái</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-white/[0.06]">
          {tasks.map((t) => {
            const pr = PRIORITY.find((p) => p.v === t.priority)!;
            const cat = catById.get(t.category_id ?? "");
            return (
              <tr key={t.id} className="hover:bg-white/[0.04]">
                <td className="px-3 py-2">
                  <button onClick={() => onOpen(t)} className={cx("text-left font-medium hover:underline", t.status === "done" && "text-slate-400 line-through")}>{t.title}</button>
                </td>
                <td className="px-3 py-2">{cat ? <CategoryBadge c={cat} /> : <span className="text-xs text-slate-500">—</span>}</td>
                <td className="px-3 py-2"><Badge tone={pr.tone}>{pr.label}</Badge></td>
                <td className="px-3 py-2"><AvatarStack ids={t.assignees} /></td>
                <td className="px-3 py-2"><DueText t={t} /></td>
                <td className="px-3 py-2">
                  <Select value={t.status} onChange={(e) => onMove(t.id, e.target.value as TaskStatus)} aria-label={`Trạng thái: ${t.title}`} className="w-auto! py-1 text-xs">
                    {STATUS.map((s) => <option key={s.v} value={s.v}>{s.label}</option>)}
                  </Select>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </Card>
  );
}

/** Bản nháp việc mới (vd AI đọc từ ảnh chụp tin nhắn giao việc). */
export type TaskDraft = { title: string; description: string | null; due: string; priority: Priority; checklist: string[] };

export function TaskDialog({ task, initialStatus, categories, onClose, onSaved, draft }: {
  task: Task | null; initialStatus: TaskStatus; categories: Category[]; onClose: () => void; onSaved: () => void; draft?: TaskDraft;
}) {
  const { dept, meId, isHead, byId } = useDept();
  const [title, setTitle] = useState(task?.title ?? draft?.title ?? "");
  const [description, setDescription] = useState(task?.description ?? draft?.description ?? "");
  const [status, setStatus] = useState<TaskStatus>(task?.status ?? initialStatus);
  const [priority, setPriority] = useState<Priority>(task?.priority ?? draft?.priority ?? "normal");
  const [categoryId, setCategoryId] = useState(task?.category_id ?? "");
  const [due, setDue] = useState(task ? toVNInput(task.due_at) : (draft?.due ?? ""));
  const [assignees, setAssignees] = useState<string[]>(task?.assignees ?? (draft ? [meId] : []));
  const [checklist, setChecklist] = useState<CheckItem[]>(task?.checklist ?? (draft?.checklist ?? []).map((text, i) => ({ id: `ai${i}`, text, done: false })));
  const [newItem, setNewItem] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const canDelete = task && (task.created_by === meId || isHead);

  function addItem() {
    const text = newItem.trim();
    if (!text) return;
    setChecklist((c) => [...c, { id: crypto.randomUUID().slice(0, 8), text, done: false }]);
    setNewItem("");
  }

  // Việc mới đã tạo nhưng bước sau lỗi: bấm Lưu lại thì sửa việc đó, không tạo việc thứ hai.
  const createdId = useRef<string | null>(null);
  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) return setErr("Nhập tên công việc.");
    setBusy(true);
    setErr("");
    try {
      const fields = {
        title: title.trim(), description: description.trim() || null, status, priority,
        category_id: categoryId || null, due_at: fromVNInput(due), checklist,
      };
      let id = task?.id ?? createdId.current ?? undefined;
      if (id) {
        const { error } = await sb().from("dept_tasks").update(fields).eq("id", id);
        if (error) throw error;
      } else {
        const { data, error } = await sb().from("dept_tasks").insert({ ...fields, department_id: dept.id, created_by: meId }).select("id").single();
        if (error) throw error;
        id = (data as { id: string }).id;
        createdId.current = id;
      }
      const before = task?.assignees ?? [];
      const add = assignees.filter((a) => !before.includes(a));
      const del = before.filter((a) => !assignees.includes(a));
      if (del.length) {
        const { error } = await sb().from("dept_task_assignees").delete().eq("task_id", id).in("user_id", del);
        if (error) throw error;
      }
      if (add.length) {
        const { error } = await sb()
          .from("dept_task_assignees")
          .upsert(add.map((user_id) => ({ task_id: id, user_id })), { onConflict: "task_id,user_id", ignoreDuplicates: true });
        if (error) throw error;
      }
      onSaved();
    } catch (e) {
      setErr(viError(e));
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!task || !confirm(`Xoá công việc “${task.title}”? Bình luận và file đính kèm của việc này cũng bị xoá hẳn.`)) return;
    setBusy(true);
    try {
      await removeTaskFiles(task.id, async () => {
        const { error } = await sb().from("dept_tasks").delete().eq("id", task.id);
        if (error) throw error;
      });
      onSaved();
    } catch (e) {
      setErr(viError(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open onClose={onClose} title={task ? "Chi tiết công việc" : "Thêm công việc"} wide>
      <form onSubmit={save} className="grid grid-cols-1 gap-4 md:grid-cols-[minmax(0,1fr)_16rem]">
        <div className="space-y-3">
          <Field label="Tên công việc">
            <Input value={title} onChange={(e) => setTitle(e.target.value)} required autoFocus={!task} placeholder="VD: Soạn đề thi cuối kỳ IMC" />
          </Field>
          <Field label="Mô tả">
            <Textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={3} placeholder="Yêu cầu, ghi chú…" />
          </Field>
          <MemberPicker label="Người phụ trách" value={assignees} onChange={setAssignees} />
          <fieldset className="space-y-1">
            <legend className="text-sm font-medium text-slate-200">Danh sách kiểm tra</legend>
            {checklist.map((c) => (
              <div key={c.id} className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={c.done} aria-label={c.text} className="h-4 w-4 accent-emerald-400"
                  onChange={() => setChecklist((l) => l.map((x) => (x.id === c.id ? { ...x, done: !x.done } : x)))} />
                <span className={cx("flex-1", c.done && "text-slate-400 line-through")}>{c.text}</span>
                <button type="button" onClick={() => setChecklist((l) => l.filter((x) => x.id !== c.id))} className="rounded p-1 text-slate-400 hover:text-rose-300" aria-label={`Xoá mục ${c.text}`}>
                  <Trash2 size={14} />
                </button>
              </div>
            ))}
            <div className="flex gap-2">
              <Input value={newItem} onChange={(e) => setNewItem(e.target.value)} placeholder="Thêm bước…" className="py-1.5"
                onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addItem(); } }} />
              <Button type="button" variant="secondary" onClick={addItem}>Thêm</Button>
            </div>
          </fieldset>
          {task ? (
            <>
              <Attachments taskId={task.id} />
              <EvidencePanel uid={meId} target={{ taskId: task.id }} shared nameOf={(id) => (byId.get(id) ? displayName(byId.get(id)) : undefined)} />
            </>
          ) : (
            <p className="flex items-center gap-1.5 text-xs text-slate-400"><Paperclip size={12} aria-hidden /> Lưu công việc xong thì mở lại để đính kèm tài liệu và minh chứng.</p>
          )}
          {task && <Comments taskId={task.id} />}
        </div>
        <div className="space-y-3">
          <Field label="Trạng thái">
            <Select value={status} onChange={(e) => setStatus(e.target.value as TaskStatus)}>
              {STATUS.map((s) => <option key={s.v} value={s.v}>{s.label}</option>)}
            </Select>
          </Field>
          <Field label="Mức độ ưu tiên">
            <Select value={priority} onChange={(e) => setPriority(e.target.value as Priority)}>
              {PRIORITY.map((p) => <option key={p.v} value={p.v}>{p.label}</option>)}
            </Select>
          </Field>
          <Field label="Nhóm việc">
            <Select value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
              <option value="">— Không —</option>
              {treeOptions(categories, categoryId).map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
            </Select>
          </Field>
          <Field label="Hạn chót (giờ VN)" hint="Hạn chót hiện trên Thời khoá biểu của người phụ trách.">
            <Input type="datetime-local" value={due} onChange={(e) => setDue(e.target.value)} />
          </Field>
          {task && (
            <p className="text-xs text-slate-400">
              Tạo bởi {displayName(byId.get(task.created_by ?? ""))} lúc {vnDateTime(task.created_at)}
              {task.completed_at && <><br />Hoàn thành {vnDateTime(task.completed_at)}</>}
            </p>
          )}
        </div>
        <div className="md:col-span-2">
          <ErrorText>{err}</ErrorText>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            {canDelete && <Button type="button" variant="danger" onClick={remove} disabled={busy}><Trash2 size={16} /> Xoá</Button>}
            {task && (
              <CopyZaloButton
                text={() => taskZaloText({ ...task, title, description, status, priority, due_at: fromVNInput(due), assignees, checklist }, dept.name,
                  (id) => displayName(byId.get(id)), `${location.origin}/bo-mon?task=${task.id}`)}
              />
            )}
            <Button type="button" variant="ghost" className="ml-auto" onClick={onClose}>Huỷ</Button>
            <Button type="submit" disabled={busy}>{busy ? "Đang lưu…" : task ? "Lưu" : "Thêm việc"}</Button>
          </div>
        </div>
      </form>
    </Dialog>
  );
}

function Comments({ taskId }: { taskId: string }) {
  const { meId, isHead, byId } = useDept();
  const [list, setList] = useState<Comment[] | null>(null);
  const [body, setBody] = useState("");
  const [err, setErr] = useState("");
  const load = useCallback(async () => {
    const { data, error } = await sb().from("dept_task_comments").select("*").eq("task_id", taskId).order("created_at");
    if (error) return setErr(viError(error));
    setList(data as Comment[]);
  }, [taskId]);
  useEffect(() => {
    Promise.resolve().then(load);
  }, [load]);

  async function send() {
    const v = body.trim();
    if (!v) return;
    const { error } = await sb().from("dept_task_comments").insert({ task_id: taskId, body: v, user_id: meId });
    if (error) return setErr(viError(error));
    setBody("");
    load();
  }
  async function del(id: string) {
    const { error } = await sb().from("dept_task_comments").delete().eq("id", id);
    if (error) return setErr(viError(error));
    load();
  }

  return (
    <section className="space-y-2 border-t border-white/10 pt-3">
      <h3 className="flex items-center gap-1.5 text-sm font-medium text-slate-200"><MessageSquare size={14} aria-hidden /> Trao đổi</h3>
      {list?.map((c) => (
        <div key={c.id} className="flex gap-2 text-sm">
          {c.user_id ? <Avatar id={c.user_id} /> : <span className="h-6 w-6" />}
          <div className="min-w-0 flex-1 rounded-xl bg-white/[0.04] px-3 py-1.5">
            <div className="flex items-center gap-2 text-xs text-slate-400">
              <span className="font-medium text-slate-200">{displayName(byId.get(c.user_id ?? ""))}</span>
              <span className="tabular-nums">{vnDateTime(c.created_at)}</span>
              {(c.user_id === meId || isHead) && (
                <button type="button" onClick={() => del(c.id)} className="ml-auto text-slate-500 hover:text-rose-300" aria-label="Xoá bình luận"><Trash2 size={12} /></button>
              )}
            </div>
            <p className="whitespace-pre-wrap break-words text-slate-100">{c.body}</p>
          </div>
        </div>
      ))}
      <div className="flex gap-2">
        <Input value={body} onChange={(e) => setBody(e.target.value)} placeholder="Viết trao đổi…" className="py-1.5"
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } }} />
        <Button type="button" variant="secondary" onClick={send}>Gửi</Button>
      </div>
      <ErrorText>{err}</ErrorText>
    </section>
  );
}
