"use client";
// Trang Bộ môn: chọn bộ môn, các tab Tổng quan · Công việc · Học kỳ & phân công · Chương trình đào tạo · Lịch làm việc · Tài liệu · Minh chứng & kê khai (trưởng bộ môn) · Thành viên.
import { AnimatePresence, m as motion } from "framer-motion";
import { BookOpen, Building2, CalendarDays, FolderOpen, LayoutDashboard, ListTodo, Pencil, Plus, ShieldCheck, Users, UsersRound } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Department, Member } from "@/lib/dept";
import { sb, viError } from "@/lib/supabase/client";
import { useAuth } from "../auth";
import { Button, Card, Dialog, ErrorText, Field, Input, LoadError, SectionNav, Select, Spinner, Textarea } from "../ui";
import { DeptCalendar } from "./calendar";
import { DocsLibrary } from "./docs";
import { EvidenceSummary } from "./evidence-summary";
import { MembersPanel } from "./members";
import { DeptOverview, type DeptTab } from "./overview";
import { DeptProvider, type DeptCtx } from "./shared";
import { TasksBoard } from "./tasks";
import { ProgramsPanel } from "./programs";
import { TermsPanel } from "./terms";
import { Xh } from "../xh";

const TABS: { k: DeptTab; label: string }[] = [
  { k: "tong-quan", label: "Tổng quan" },
  { k: "cong-viec", label: "Công việc" },
  { k: "hoc-ky", label: "Học kỳ & phân công" },
  { k: "ctdt", label: "Chương trình đào tạo" },
  { k: "lich", label: "Lịch làm việc" },
  { k: "tai-lieu", label: "Tài liệu" },
  { k: "minh-chung", label: "Minh chứng & kê khai" },
  { k: "thanh-vien", label: "Thành viên" },
];
const DEPT_ICONS: Record<DeptTab, typeof Users> = {
  "tong-quan": LayoutDashboard, "cong-viec": ListTodo, "hoc-ky": UsersRound, ctdt: BookOpen,
  lich: CalendarDays, "tai-lieu": FolderOpen, "minh-chung": ShieldCheck, "thanh-vien": Users,
};
const LAST = "solop.dept";

export function DepartmentHub() {
  const { session, profile } = useAuth();
  const isAdmin = profile?.role === "admin";
  const [depts, setDepts] = useState<Department[] | null>(null);
  const [sel, setSel] = useState("");
  const [members, setMembers] = useState<Member[] | null>(null);
  const [tab, setTab] = useState<DeptTab>("tong-quan");
  const [err, setErr] = useState("");
  const [dialog, setDialog] = useState<"create" | "edit" | null>(null);
  const [focusTask, setFocusTask] = useState<string | null>(null);
  const selRef = useRef("");
  useEffect(() => {
    selRef.current = sel;
  }, [sel]);

  // Mở từ thông báo: /bo-mon?task=<id> (mở đúng công việc) hoặc /bo-mon?tab=lich
  const params = useSearchParams();
  const router = useRouter();
  const deepTask = params.get("task");
  const deepTab = params.get("tab");
  useEffect(() => {
    if (!deepTask && !deepTab) return;
    let alive = true;
    (async () => {
      if (deepTask) {
        const { data } = await sb().from("dept_tasks").select("department_id").eq("id", deepTask).maybeSingle();
        if (!alive) return;
        if (data) {
          localStorage.setItem(LAST, data.department_id);
          if (data.department_id !== selRef.current) {
            setMembers(null);
            setSel(data.department_id);
          }
          setTab("cong-viec");
          setFocusTask(deepTask);
        }
      } else if (TABS.some((t) => t.k === deepTab)) {
        setTab(deepTab as DeptTab);
      }
      router.replace("/bo-mon", { scroll: false });
    })();
    return () => {
      alive = false;
    };
  }, [deepTask, deepTab, router]);

  const loadDepts = useCallback(async (prefer?: string) => {
    const { data, error } = await sb().rpc("my_departments");
    if (error) return setErr(viError(error));
    const list = (data ?? []) as Department[];
    setDepts(list);
    const want = prefer ?? (typeof localStorage !== "undefined" ? localStorage.getItem(LAST) : null);
    setSel(list.find((d) => d.id === want)?.id ?? list[0]?.id ?? "");
  }, []);
  useEffect(() => {
    Promise.resolve().then(() => loadDepts());
  }, [loadDepts]);

  const loadMembers = useCallback(async () => {
    if (!sel) return;
    const { data, error } = await sb().rpc("dept_members", { p_dept: sel });
    if (error) return setErr(viError(error));
    setMembers((data ?? []) as Member[]);
  }, [sel]);
  useEffect(() => {
    if (sel) localStorage.setItem(LAST, sel);
    Promise.resolve().then(loadMembers);
  }, [sel, loadMembers]);

  const dept = depts?.find((d) => d.id === sel);
  const ctx = useMemo<DeptCtx | null>(() => {
    if (!dept || !members || !session) return null;
    // Quản trị là thành viên bộ môn (dù chỉ là "Giảng viên") vẫn có quyền như người quản lý (0015)
    const isHead = dept.my_role === "head" || (isAdmin && dept.my_role != null);
    return {
      dept, members, byId: new Map(members.map((m) => [m.user_id, m])), meId: session.user.id,
      isHead, canManage: isHead || isAdmin, reloadMembers: () => { loadMembers(); loadDepts(dept.id); },
    };
  }, [dept, members, session, isAdmin, loadMembers, loadDepts]);

  if (!depts) return err ? <LoadError>{err}</LoadError> : <Spinner />;

  if (depts.length === 0) {
    return (
      <Card className="mx-auto max-w-lg space-y-3 p-6 text-center">
        <Building2 className="mx-auto text-violet-300" size={36} aria-hidden />
        <h1 className="text-xl font-semibold">Bộ môn</h1>
        {isAdmin ? (
          <>
            <p className="text-sm text-slate-300">Tạo không gian bộ môn để giao việc, lên lịch họp và lưu tài liệu chung với các giảng viên khác.</p>
            <Button onClick={() => setDialog("create")}><Plus size={16} /> Tạo bộ môn</Button>
          </>
        ) : (
          <p className="text-sm text-slate-300"><Xh cap /> chưa thuộc bộ môn nào. Nhờ trưởng bộ môn hoặc quản trị thêm vào.</p>
        )}
        {dialog === "create" && <DeptDialog onClose={() => setDialog(null)} onSaved={(id) => { setDialog(null); setTab("thanh-vien"); loadDepts(id); }} />}
      </Card>
    );
  }

  const member = dept?.my_role != null;
  const tabs = member ? TABS.filter((t) => t.k !== "minh-chung" || ctx?.canManage) : TABS.filter((t) => t.k === "thanh-vien");
  const activeTab = member ? tab : "thanh-vien";

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <span className="grid h-10 w-10 place-items-center rounded-xl bg-gradient-to-br from-violet-500 to-fuchsia-600 text-white shadow-glow-cyan"><Building2 size={20} aria-hidden /></span>
        <div className="min-w-0">
          {depts.length > 1 ? (
            <label>
              <span className="sr-only">Chọn bộ môn</span>
              <Select value={sel} onChange={(e) => { setMembers(null); setSel(e.target.value); }} className="w-auto! py-1 text-lg font-semibold">
                {depts.map((d) => <option key={d.id} value={d.id}>{d.name}{d.my_role ? "" : " (chưa tham gia)"}</option>)}
              </Select>
            </label>
          ) : (
            <h1 className="text-xl font-semibold">{dept?.name}</h1>
          )}
          <p className="text-sm text-slate-400">
            {[dept?.school, `${dept?.members ?? 0} thành viên`, dept?.my_title].filter(Boolean).join(" · ")}
          </p>
        </div>
        <div className="ml-auto flex gap-2">
          {ctx?.canManage && <Button variant="ghost" onClick={() => setDialog("edit")} aria-label="Sửa thông tin bộ môn"><Pencil size={16} /><span className="hidden sm:inline">Sửa thông tin</span></Button>}
          {isAdmin && <Button variant="secondary" onClick={() => setDialog("create")} aria-label="Bộ môn mới"><Plus size={16} /><span className="hidden sm:inline">Bộ môn mới</span></Button>}
        </div>
      </div>
      {dept?.description && <p className="max-w-3xl whitespace-pre-wrap text-sm text-slate-300">{dept.description}</p>}

      <SectionNav label="Mục bộ môn" active={activeTab} tablist onSelect={(k) => setTab(k as DeptTab)} className="w-full sm:w-fit sm:max-w-full"
        items={tabs.map((t) => ({ key: t.k, label: t.label, icon: DEPT_ICONS[t.k] }))} />
      <ErrorText>{err}</ErrorText>

      {!ctx ? (
        <Spinner />
      ) : (
        <DeptProvider value={ctx}>
          <AnimatePresence mode="wait" initial={false}>
            <motion.div key={`${sel}-${activeTab}`} initial={{ scale: 0.96, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }}>
              {activeTab === "tong-quan" && <DeptOverview go={setTab} />}
              {activeTab === "cong-viec" && <TasksBoard focusTask={focusTask} onFocused={() => setFocusTask(null)} />}
              {activeTab === "hoc-ky" && <TermsPanel />}
              {activeTab === "ctdt" && <ProgramsPanel />}
              {activeTab === "lich" && <DeptCalendar />}
              {activeTab === "tai-lieu" && <DocsLibrary />}
              {activeTab === "minh-chung" && ctx.canManage && <EvidenceSummary />}
              {activeTab === "thanh-vien" && <MembersPanel onLeft={() => { setMembers(null); loadDepts(); }} />}
            </motion.div>
          </AnimatePresence>
        </DeptProvider>
      )}

      {dialog === "create" && <DeptDialog onClose={() => setDialog(null)} onSaved={(id) => { setDialog(null); setMembers(null); setTab("thanh-vien"); loadDepts(id); }} />}
      {dialog === "edit" && dept && <DeptDialog dept={dept} onClose={() => setDialog(null)} onSaved={(id) => { setDialog(null); loadDepts(id); }} />}
    </div>
  );
}

function DeptDialog({ dept, onClose, onSaved }: { dept?: Department; onClose: () => void; onSaved: (id: string) => void }) {
  const [name, setName] = useState(dept?.name ?? "Bộ môn Marketing");
  const [school, setSchool] = useState(dept?.school ?? "");
  const [description, setDescription] = useState(dept?.description ?? "");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return setErr("Nhập tên bộ môn.");
    setBusy(true);
    if (dept) {
      const { error } = await sb().from("departments").update({ name: name.trim(), school: school.trim() || null, description: description.trim() || null }).eq("id", dept.id);
      setBusy(false);
      if (error) return setErr(viError(error));
      return onSaved(dept.id);
    }
    const { data, error } = await sb().rpc("create_department", { p_name: name, p_school: school, p_description: description });
    setBusy(false);
    if (error) return setErr(viError(error));
    onSaved(data as string);
  }
  return (
    <Dialog open onClose={onClose} title={dept ? "Thông tin bộ môn" : "Tạo bộ môn"}>
      <form onSubmit={save} className="space-y-3 text-left">
        <Field label="Tên bộ môn"><Input value={name} onChange={(e) => setName(e.target.value)} required autoFocus /></Field>
        <Field label="Trường / Khoa"><Input value={school} onChange={(e) => setSchool(e.target.value)} placeholder="VD: Khoa Kinh tế · ĐH Văn Hiến" /></Field>
        <Field label="Giới thiệu ngắn"><Textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={2} /></Field>
        {!dept && <p className="text-xs text-slate-400"><Xh cap /> sẽ là trưởng bộ môn. Sau khi tạo, vào tab Thành viên để thêm các giảng viên.</p>}
        <ErrorText>{err}</ErrorText>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onClose}>Huỷ</Button>
          <Button type="submit" disabled={busy}>{busy ? "Đang lưu…" : dept ? "Lưu" : "Tạo bộ môn"}</Button>
        </div>
      </form>
    </Dialog>
  );
}
