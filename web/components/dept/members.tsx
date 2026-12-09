"use client";
// Thành viên bộ môn. Trưởng / phó bộ môn, quản trị: thêm giảng viên (đã có tài khoản hoặc mời trước bằng email), đổi vai trò, chức danh, gỡ.
import { Crown, Hourglass, LogOut, Pencil, UserMinus, UserPlus, X } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { useAuth } from "../auth";
import { displayName, type DeptRole, type Member } from "@/lib/dept";
import { dmy } from "@/lib/schedule";
import { sb, viError } from "@/lib/supabase/client";
import { Badge, Button, Card, Dialog, ErrorText, Field, Input, Notice, Select } from "../ui";
import { Avatar, useDept } from "./shared";

type Candidate = { user_id: string; full_name: string | null; email: string | null };
type Invite = { email: string; role: DeptRole; title: string | null };

export function MembersPanel({ onLeft }: { onLeft: () => void }) {
  const { dept, members, meId, canManage, reloadMembers } = useDept();
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<Member | null>(null);
  const [err, setErr] = useState("");
  const [info, setInfo] = useState("");
  const [invites, setInvites] = useState<Invite[]>([]);
  const loadInvites = useCallback(async () => {
    if (!canManage) return;
    const { data } = await sb().from("dept_member_invites").select("email, role, title").eq("department_id", dept.id).order("created_at");
    setInvites((data ?? []) as Invite[]);
  }, [canManage, dept.id]);
  useEffect(() => { Promise.resolve().then(loadInvites); }, [loadInvites]);

  async function cancelInvite(i: Invite) {
    if (!confirm(`Huỷ lời mời ${i.email} vào bộ môn?`)) return;
    const { error } = await sb().rpc("dept_cancel_invite", { p_dept: dept.id, p_email: i.email });
    if (error) return setErr(viError(error));
    loadInvites();
  }

  async function remove(m: Member) {
    const self = m.user_id === meId;
    if (!confirm(self ? `Rời bộ môn “${dept.name}”?` : `Gỡ ${displayName(m)} khỏi bộ môn? Người này không còn xem được công việc, lịch, tài liệu của bộ môn.`)) return;
    const { error } = await sb().rpc("dept_remove_member", { p_dept: dept.id, p_user: m.user_id });
    if (error) return setErr(viError(error));
    if (self) return onLeft();
    setInfo(`Đã gỡ ${displayName(m)}.`);
    reloadMembers();
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-sm text-slate-300">{members.length} thành viên. Chỉ thành viên mới xem được công việc, lịch và tài liệu của bộ môn.</p>
        {canManage && <Button className="ml-auto" onClick={() => setAdding(true)}><UserPlus size={16} /> Thêm thành viên</Button>}
      </div>
      <ErrorText>{err}</ErrorText>
      <Notice>{info}</Notice>
      <Card dense className="overflow-hidden">
        <ul className="divide-y divide-white/[0.06]">
          {members.map((m) => (
            <li key={m.user_id} className="flex flex-wrap items-center gap-3 px-3 py-2.5">
              <Avatar id={m.user_id} size={34} />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2 font-medium">
                  {displayName(m)}
                  {m.user_id === meId && <span className="text-xs text-slate-400">(tôi)</span>}
                  {m.role === "head" && <Badge tone="violet"><Crown size={11} aria-hidden /> Quản lý</Badge>}
                  {!m.active && <Badge tone="rose">Tài khoản đã khoá</Badge>}
                </div>
                <div className="truncate text-xs text-slate-400">
                  {[m.title, m.email, `tham gia ${dmy(m.joined_at.slice(0, 10))}`].filter(Boolean).join(" · ")}
                </div>
              </div>
              {canManage && (
                <button onClick={() => setEditing(m)} className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white" aria-label={`Sửa vai trò của ${displayName(m)}`}><Pencil size={15} /></button>
              )}
              {(canManage || m.user_id === meId) && (
                <button onClick={() => remove(m)} className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-rose-300"
                  aria-label={m.user_id === meId ? "Rời bộ môn" : `Gỡ ${displayName(m)}`}>
                  {m.user_id === meId ? <LogOut size={15} /> : <UserMinus size={15} />}
                </button>
              )}
            </li>
          ))}
          {invites.map((i) => (
            <li key={i.email} className="flex flex-wrap items-center gap-3 px-3 py-2.5 opacity-80">
              <span className="grid h-[34px] w-[34px] place-items-center rounded-full border border-dashed border-white/25 text-slate-400"><Hourglass size={14} aria-hidden /></span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2 font-medium">
                  {i.email}
                  <Badge tone="amber">Chờ đăng ký</Badge>
                  {i.role === "head" && <Badge tone="violet"><Crown size={11} aria-hidden /> Quản lý</Badge>}
                </div>
                <div className="text-xs text-slate-400">{[i.title, "đăng ký tài khoản xong sẽ tự vào bộ môn"].filter(Boolean).join(" · ")}</div>
              </div>
              <button onClick={() => cancelInvite(i)} className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-rose-300" aria-label={`Huỷ lời mời ${i.email}`}><X size={15} /></button>
            </li>
          ))}
        </ul>
      </Card>
      {canManage && (
        <p className="text-xs text-slate-400">
          Mời người chưa có tài khoản: vào trang <a href="/admin" className="text-cyan-300 hover:underline">Quản trị</a> mời bằng email, rồi bấm “Thêm thành viên” → nhập email đó. Người đó đăng ký xong là tự vào bộ môn với đúng vai trò, chức danh.
        </p>
      )}
      {adding && <AddDialog onClose={() => setAdding(false)} onDone={(n) => { setAdding(false); setInfo(n); reloadMembers(); loadInvites(); }} />}
      {editing && <RoleDialog m={editing} onClose={() => setEditing(null)} onDone={() => { setEditing(null); reloadMembers(); }} />}
    </div>
  );
}

function AddDialog({ onClose, onDone }: { onClose: () => void; onDone: (msg: string) => void }) {
  const { dept } = useDept();
  const { profile } = useAuth();
  const [list, setList] = useState<Candidate[] | null>(null);
  const [pending, setPending] = useState<string[]>([]);
  const [mode, setMode] = useState<"account" | "email">("account");
  const [user, setUser] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<DeptRole>("member");
  const [title, setTitle] = useState("Giảng viên");
  const [err, setErr] = useState("");
  useEffect(() => {
    sb().rpc("dept_candidates", { p_dept: dept.id }).then(({ data, error }) => {
      if (error) return setErr(viError(error));
      const l = (data ?? []) as Candidate[];
      setList(l);
      if (!l.length) setMode("email");
    });
    if (profile?.role === "admin") {
      sb().rpc("admin_pending_invites").then(({ data }) => setPending(((data ?? []) as { email: string }[]).map((x) => x.email)));
    }
  }, [dept.id, profile?.role]);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (mode === "account") {
      if (!user) return setErr("Chọn giảng viên.");
      const { error } = await sb().rpc("dept_set_member", { p_dept: dept.id, p_user: user, p_role: role, p_title: title });
      if (error) return setErr(viError(error));
      return onDone(`Đã thêm ${displayName(list?.find((c) => c.user_id === user))}.`);
    }
    const v = email.trim().toLowerCase();
    if (!v.includes("@")) return setErr("Nhập email.");
    const { data, error } = await sb().rpc("dept_invite_member", { p_dept: dept.id, p_email: v, p_role: role, p_title: title });
    if (error) return setErr(viError(error));
    onDone(data === "added" ? `Đã thêm ${v}.` : `Đã mời trước ${v}. Người này đăng ký tài khoản xong sẽ tự vào bộ môn${title ? ` với chức danh ${title}` : ""}.`);
  }

  return (
    <Dialog open onClose={onClose} title="Thêm thành viên">
      <form onSubmit={save} className="space-y-3">
        <div className="mirror flex w-fit rounded-xl p-0.5 text-sm" role="tablist" aria-label="Cách thêm">
          {([["account", "Đã có tài khoản"], ["email", "Mời trước bằng email"]] as const).map(([k, l]) => (
            <button key={k} type="button" role="tab" aria-selected={mode === k} onClick={() => setMode(k)}
              className={mode === k ? "rounded-lg bg-violet-500/30 px-3 py-1 text-violet-50" : "rounded-lg px-3 py-1 text-slate-300 hover:text-white"}>{l}</button>
          ))}
        </div>
        {mode === "account" ? (
          list && list.length === 0 ? (
            <p className="text-sm text-slate-300">Mọi giảng viên có tài khoản đều đã ở trong bộ môn. Chọn “Mời trước bằng email”.</p>
          ) : (
            <Field label="Giảng viên">
              <Select value={user} onChange={(e) => setUser(e.target.value)} required>
                <option value="">— Chọn —</option>
                {list?.map((c) => <option key={c.user_id} value={c.user_id}>{displayName(c)}{c.email ? ` (${c.email})` : ""}</option>)}
              </Select>
            </Field>
          )
        ) : (
          <Field label="Email" hint="Email phải được mời làm giảng viên ở trang Quản trị trước. Người đó đăng ký xong là tự vào bộ môn.">
            <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} list="pending-lecturers" placeholder="ten@gmail.com" required />
            <datalist id="pending-lecturers">{pending.map((x) => <option key={x} value={x} />)}</datalist>
          </Field>
        )}
        <RoleFields role={role} setRole={setRole} title={title} setTitle={setTitle} />
        <ErrorText>{err}</ErrorText>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onClose}>Huỷ</Button>
          <Button type="submit" disabled={mode === "account" && !list?.length}>{mode === "email" ? "Mời" : "Thêm"}</Button>
        </div>
      </form>
    </Dialog>
  );
}

function RoleDialog({ m, onClose, onDone }: { m: Member; onClose: () => void; onDone: () => void }) {
  const { dept } = useDept();
  const [role, setRole] = useState<DeptRole>(m.role);
  const [title, setTitle] = useState(m.title ?? "");
  const [err, setErr] = useState("");
  async function save(e: React.FormEvent) {
    e.preventDefault();
    const { error } = await sb().rpc("dept_set_member", { p_dept: dept.id, p_user: m.user_id, p_role: role, p_title: title });
    if (error) return setErr(viError(error));
    onDone();
  }
  return (
    <Dialog open onClose={onClose} title={`Vai trò của ${displayName(m)}`}>
      <form onSubmit={save} className="space-y-3">
        <RoleFields role={role} setRole={setRole} title={title} setTitle={setTitle} />
        <ErrorText>{err}</ErrorText>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onClose}>Huỷ</Button>
          <Button type="submit">Lưu</Button>
        </div>
      </form>
    </Dialog>
  );
}

function RoleFields({ role, setRole, title, setTitle }: { role: DeptRole; setRole: (r: DeptRole) => void; title: string; setTitle: (t: string) => void }) {
  return (
    <>
      <Field label="Quyền trong bộ môn" hint="Quản lý (trưởng / phó bộ môn): thêm / gỡ thành viên, phân công giảng dạy, nhập CTĐT, sửa / xoá mọi công việc, lịch, tài liệu. Quản trị app luôn có quyền này, dù chức danh là Giảng viên.">
        <Select value={role} onChange={(e) => setRole(e.target.value as DeptRole)}>
          <option value="member">Thành viên</option>
          <option value="head">Quản lý bộ môn (trưởng / phó)</option>
        </Select>
      </Field>
      <Field label="Chức danh (hiển thị)">
        <Input value={title} onChange={(e) => setTitle(e.target.value)} list="dept-titles" placeholder="VD: Phó trưởng bộ môn, Thư ký" />
        <datalist id="dept-titles">
          {["Trưởng bộ môn", "Phó trưởng bộ môn", "Thư ký bộ môn", "Giảng viên", "Giảng viên thỉnh giảng"].map((t) => <option key={t} value={t} />)}
        </datalist>
      </Field>
    </>
  );
}
