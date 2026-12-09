"use client";
// Thành viên bộ môn. Trưởng bộ môn / quản trị: thêm giảng viên (đã có tài khoản), đổi vai trò, chức danh, gỡ.
import { Crown, LogOut, Pencil, UserMinus, UserPlus } from "lucide-react";
import { useEffect, useState } from "react";
import { displayName, type DeptRole, type Member } from "@/lib/dept";
import { dmy } from "@/lib/schedule";
import { sb, viError } from "@/lib/supabase/client";
import { Badge, Button, Card, Dialog, ErrorText, Field, Input, Notice, Select } from "../ui";
import { Avatar, useDept } from "./shared";

type Candidate = { user_id: string; full_name: string | null; email: string | null };

export function MembersPanel({ onLeft }: { onLeft: () => void }) {
  const { dept, members, meId, canManage, reloadMembers } = useDept();
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<Member | null>(null);
  const [err, setErr] = useState("");
  const [info, setInfo] = useState("");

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
        </ul>
      </Card>
      {canManage && (
        <p className="text-xs text-slate-400">
          Chỉ thêm được giảng viên đã có tài khoản. Muốn mời người mới: vào trang <a href="/admin" className="text-cyan-300 hover:underline">Quản trị</a> → mời bằng email → người đó đăng ký xong thì quay lại đây thêm vào bộ môn.
        </p>
      )}
      {adding && <AddDialog onClose={() => setAdding(false)} onDone={(n) => { setAdding(false); setInfo(`Đã thêm ${n}.`); reloadMembers(); }} />}
      {editing && <RoleDialog m={editing} onClose={() => setEditing(null)} onDone={() => { setEditing(null); reloadMembers(); }} />}
    </div>
  );
}

function AddDialog({ onClose, onDone }: { onClose: () => void; onDone: (name: string) => void }) {
  const { dept } = useDept();
  const [list, setList] = useState<Candidate[] | null>(null);
  const [user, setUser] = useState("");
  const [role, setRole] = useState<DeptRole>("member");
  const [title, setTitle] = useState("Giảng viên");
  const [err, setErr] = useState("");
  useEffect(() => {
    sb().rpc("dept_candidates", { p_dept: dept.id }).then(({ data, error }) => {
      if (error) return setErr(viError(error));
      setList((data ?? []) as Candidate[]);
    });
  }, [dept.id]);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!user) return setErr("Chọn giảng viên.");
    const { error } = await sb().rpc("dept_set_member", { p_dept: dept.id, p_user: user, p_role: role, p_title: title });
    if (error) return setErr(viError(error));
    onDone(displayName(list?.find((c) => c.user_id === user)));
  }

  return (
    <Dialog open onClose={onClose} title="Thêm thành viên">
      <form onSubmit={save} className="space-y-3">
        {list && list.length === 0 ? (
          <p className="text-sm text-slate-300">Mọi giảng viên có tài khoản đều đã ở trong bộ môn. Mời thêm giảng viên ở trang Quản trị.</p>
        ) : (
          <Field label="Giảng viên">
            <Select value={user} onChange={(e) => setUser(e.target.value)} required>
              <option value="">— Chọn —</option>
              {list?.map((c) => <option key={c.user_id} value={c.user_id}>{displayName(c)}{c.email ? ` (${c.email})` : ""}</option>)}
            </Select>
          </Field>
        )}
        <RoleFields role={role} setRole={setRole} title={title} setTitle={setTitle} />
        <ErrorText>{err}</ErrorText>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onClose}>Huỷ</Button>
          <Button type="submit" disabled={!list?.length}>Thêm</Button>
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
      <Field label="Quyền trong bộ môn" hint="Quản lý (trưởng / phó bộ môn): thêm / gỡ thành viên, phân công giảng dạy, sửa / xoá mọi công việc, lịch, tài liệu.">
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
