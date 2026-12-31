"use client";
// Gắn thẻ người cùng làm (0028): người tải lên gắn thẻ đồng nghiệp cùng bộ môn hoặc ghi tên người ngoài;
// người được gắn thẻ xác nhận "Đúng là tôi" / "Không phải tôi" trong Kho minh chứng.
import { Check, Plus, Trash2, UserCheck, UserPlus, Users, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  addTags, categoryLabel, colleagueName, fetchColleagues, fetchPending, fetchTagNames, fetchTaskAssignees, removeTag, ROLES, TAG_STATUS,
  updateEvidence, updateTag, type Colleague, type Evidence, type NewTag, type Pending, type Role, type TagName,
} from "@/lib/evidence";
import { viError } from "@/lib/supabase/client";
import { Badge, Button, Dialog, ErrorText, Input, Select, Spinner } from "./ui";
import { Xh } from "./xh";
import { xhWord } from "@/lib/xung-ho";

const vnDay = (d: string | null) => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}` : "");
const pct = (v: string) => (v.trim() === "" ? null : Math.max(0, Math.min(100, Number(v.replace(",", ".")) || 0)));

function RoleSelect({ value, onChange, label }: { value: Role; onChange: (r: Role) => void; label: string }) {
  return (
    <Select value={value} onChange={(e) => onChange(e.target.value as Role)} aria-label={label} className="py-1.5">
      {ROLES.map((r) => <option key={r.v} value={r.v}>{r.label}</option>)}
    </Select>
  );
}

/** Gắn thẻ cho một minh chứng (xem, sửa danh sách) hoặc nhiều minh chứng cùng lúc (chỉ thêm). */
export function TagDialog({ items, onClose, onSaved }: { items: Evidence[] | null; onClose: () => void; onSaved: () => void }) {
  const one = items?.length === 1 ? items[0] : null;
  const taskId = items && items.length > 0 && items.every((e) => e.task_id && e.task_id === items[0].task_id) ? items[0].task_id : null;
  const [colleagues, setColleagues] = useState<Colleague[] | null>(null);
  const [tags, setTags] = useState<TagName[] | null>(null);
  const [who, setWho] = useState("");
  const [outsider, setOutsider] = useState("");
  const [role, setRole] = useState<Role>("thanh_vien");
  const [share, setShare] = useState("");
  const [myRole, setMyRole] = useState<Role | "">("");
  const [myShare, setMyShare] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState("");
  const [seen, setSeen] = useState<Evidence[] | null>(null);
  if (seen !== items) {
    setSeen(items);
    setTags(null);
    setWho("");
    setOutsider("");
    setRole("thanh_vien");
    setShare("");
    setMyRole((one?.owner_role as Role) ?? "");
    setMyShare(one?.owner_share != null ? String(one.owner_share) : "");
    setErr("");
    setMsg("");
  }

  const loadTags = useCallback(async () => {
    if (!one) return;
    try {
      setTags(await fetchTagNames(one.id));
    } catch (e) {
      setErr(viError(e));
      setTags([]);
    }
  }, [one]);
  useEffect(() => {
    if (!items) return;
    fetchColleagues().then(setColleagues, (e) => { setErr(viError(e)); setColleagues([]); });
    Promise.resolve().then(loadTags);
  }, [items, loadTags]);

  const tagged = useMemo(() => new Set((tags ?? []).map((t) => t.user_id).filter(Boolean)), [tags]);

  async function add(people: NewTag[]) {
    if (!items || people.length === 0) return;
    setBusy(true);
    setErr("");
    try {
      const n = await addTags(items.map((e) => e.id), people);
      setMsg(n ? `Đã gắn thẻ ${n} lượt. Người được gắn thẻ nhận thông báo trong app.` : "Những người này đã có thẻ.");
      setWho("");
      setOutsider("");
      setShare("");
      await loadTags();
      onSaved();
    } catch (e) {
      setErr(viError(e));
    }
    setBusy(false);
  }
  async function addAssignees() {
    if (!taskId) return;
    try {
      const ids = (await fetchTaskAssignees(taskId)).filter((id) => (colleagues ?? []).some((c) => c.user_id === id));
      if (ids.length === 0) return setMsg("Việc này chưa giao cho đồng nghiệp nào khác.");
      await add(ids.map((user_id) => ({ user_id, role: "thanh_vien" as Role })));
    } catch (e) {
      setErr(viError(e));
    }
  }
  async function saveMine() {
    if (!one) return;
    try {
      await updateEvidence(one.id, { owner_role: myRole || null, owner_share: pct(myShare) });
      setMsg(`Đã lưu vai trò của ${xhWord()}.`);
      onSaved();
    } catch (e) {
      setErr(viError(e));
    }
  }

  return (
    <Dialog open={items != null} onClose={onClose} title={one ? `Người cùng làm: ${one.title}` : `Gắn thẻ ${items?.length ?? 0} minh chứng`}>
      <div className="space-y-4">
        <p className="text-xs text-slate-400">
          Đồng nghiệp được gắn thẻ nhận thông báo trong app. Khi họ bấm “Đúng là tôi”, minh chứng vào kho của họ (chỉ xem, không sửa, không xoá).
          Người ngoài (sinh viên, đồng tác giả trường khác) chỉ ghi tên để kê khai.
        </p>

        {one && (
          <section className="space-y-2">
            <h3 className="text-sm font-medium text-slate-200">Đã gắn thẻ</h3>
            {tags === null ? <Spinner lines={1} /> : tags.length === 0 ? <p className="text-xs text-slate-400">Chưa gắn thẻ ai.</p> : (
              <ul className="divide-y divide-white/10">
                {tags.map((t) => (
                  <li key={t.tag_id} className="flex flex-wrap items-center gap-2 py-2">
                    <span className="min-w-0 flex-1 text-sm break-words text-slate-100">{t.name}{!t.user_id && <span className="text-xs text-slate-400"> (người ngoài)</span>}</span>
                    {t.status && <Badge tone={TAG_STATUS[t.status].tone}>{TAG_STATUS[t.status].label}</Badge>}
                    <div className="w-36"><RoleSelect value={t.role} label={`Vai trò của ${t.name}`} onChange={(r) => updateTag(t.tag_id, { role: r }).then(loadTags, (e) => setErr(viError(e)))} /></div>
                    <button type="button" aria-label={`Bỏ thẻ ${t.name}`} className="grid h-8 w-8 place-items-center rounded-lg text-slate-400 hover:bg-white/10 hover:text-rose-300"
                      onClick={() => removeTag(t.tag_id).then(() => { loadTags(); onSaved(); }, (e) => setErr(viError(e)))}>
                      <Trash2 size={14} aria-hidden />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}

        <section className="space-y-2">
          <h3 className="text-sm font-medium text-slate-200">Thêm người cùng làm</h3>
          <div className="grid gap-2 sm:grid-cols-[1fr_9rem_5rem]">
            <Select value={who} onChange={(e) => setWho(e.target.value)} aria-label="Đồng nghiệp cùng bộ môn" disabled={!colleagues}>
              <option value="">{colleagues === null ? "Đang tải…" : colleagues.length ? "Chọn đồng nghiệp cùng bộ môn" : "Chưa có đồng nghiệp cùng bộ môn"}</option>
              {(colleagues ?? []).filter((c) => !tagged.has(c.user_id)).map((c) => <option key={c.user_id} value={c.user_id}>{colleagueName(c)}</option>)}
            </Select>
            <RoleSelect value={role} onChange={setRole} label="Vai trò" />
            <Input value={share} onChange={(e) => setShare(e.target.value)} inputMode="decimal" placeholder="% (nếu có)" aria-label="Tỷ lệ phần trăm" className="py-1.5" />
          </div>
          <div className="flex flex-wrap gap-2">
            <Button type="button" disabled={!who || busy} onClick={() => add([{ user_id: who, role, share: pct(share) }])}><UserPlus size={14} aria-hidden /> Gắn thẻ</Button>
            {taskId && <Button type="button" variant="secondary" disabled={busy || !colleagues} onClick={addAssignees}><Users size={14} aria-hidden /> Gắn thẻ người được giao việc</Button>}
          </div>
          <div className="flex gap-2">
            <Input value={outsider} onChange={(e) => setOutsider(e.target.value)} placeholder="Người ngoài: họ tên" aria-label="Họ tên người ngoài" className="min-w-0 flex-1 py-1.5" maxLength={120} />
            <Button type="button" variant="secondary" disabled={!outsider.trim() || busy} onClick={() => add([{ name: outsider, role, share: pct(share) }])}><Plus size={14} aria-hidden /> Ghi tên</Button>
          </div>
        </section>

        {one && (
          <section className="space-y-2">
            <h3 className="text-sm font-medium text-slate-200">Vai trò của <Xh /></h3>
            <div className="grid gap-2 sm:grid-cols-[1fr_5rem_auto]">
              <Select value={myRole} onChange={(e) => setMyRole(e.target.value as Role | "")} aria-label="Vai trò của tôi" className="py-1.5">
                <option value="">Chưa ghi</option>
                {ROLES.map((r) => <option key={r.v} value={r.v}>{r.label}</option>)}
              </Select>
              <Input value={myShare} onChange={(e) => setMyShare(e.target.value)} inputMode="decimal" placeholder="%" aria-label="Tỷ lệ của tôi" className="py-1.5" />
              <Button type="button" variant="secondary" onClick={saveMine}><Check size={14} aria-hidden /> Lưu</Button>
            </div>
          </section>
        )}

        {msg && <p className="text-xs text-emerald-200" role="status">{msg}</p>}
        <ErrorText>{err}</ErrorText>
        <div className="flex justify-end"><Button variant="ghost" onClick={onClose}>Xong</Button></div>
      </div>
    </Dialog>
  );
}

/** Mục "Chờ xác nhận" ở đầu Kho minh chứng. Ẩn khi không có gì chờ hoặc chưa chạy 0028. */
export function PendingTags({ onChanged }: { onChanged: () => void }) {
  const [list, setList] = useState<Pending[] | null>(null);
  const [roles, setRoles] = useState<Record<string, Role>>({});
  const [err, setErr] = useState("");
  const load = useCallback(async () => {
    try {
      setList(await fetchPending());
    } catch (e) {
      setErr(viError(e));
    }
  }, []);
  useEffect(() => {
    Promise.resolve().then(load);
  }, [load]);

  async function answer(p: Pending, ok: boolean) {
    try {
      await updateTag(p.tag_id, ok ? { status: "xac_nhan", role: roles[p.tag_id] ?? p.role } : { status: "tu_choi" });
      await load();
      window.dispatchEvent(new Event("evidence-changed"));
      if (ok) onChanged();
    } catch (e) {
      setErr(viError(e));
    }
  }

  if (!list || list.length === 0) return err ? <ErrorText>{err}</ErrorText> : null;
  return (
    <section className="space-y-2 rounded-xl bg-amber-400/10 p-3 ring-1 ring-amber-300/30" aria-label="Minh chứng chờ xác nhận">
      <h2 className="flex items-center gap-1.5 text-sm font-medium text-amber-100"><UserCheck size={15} aria-hidden /> Chờ <Xh /> xác nhận <Badge tone="amber">{list.length}</Badge></h2>
      <p className="text-xs text-amber-100/80">Đồng nghiệp gắn thẻ <Xh /> vào các minh chứng này. Bấm “Đúng là tôi” để đưa vào kho của mình và mở được file.</p>
      <ul className="divide-y divide-white/10">
        {list.map((p) => (
          <li key={p.tag_id} className="flex flex-wrap items-center gap-2 py-2">
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium break-words text-slate-50">{p.title}</p>
              <p className="text-xs text-slate-300">
                {categoryLabel(p.category)}{p.happened_on && ` · ${vnDay(p.happened_on)}`} · Người tải lên: {p.owner_name}{p.task_title && ` · Việc: ${p.task_title}`}
              </p>
            </div>
            <div className="w-36"><RoleSelect value={roles[p.tag_id] ?? p.role} label={`Vai trò của tôi trong ${p.title}`} onChange={(r) => setRoles((m) => ({ ...m, [p.tag_id]: r }))} /></div>
            <Button type="button" onClick={() => answer(p, true)}><Check size={14} aria-hidden /> Đúng là tôi</Button>
            <Button type="button" variant="ghost" onClick={() => answer(p, false)}><X size={14} aria-hidden /> Không phải tôi</Button>
          </li>
        ))}
      </ul>
      <ErrorText>{err}</ErrorText>
    </section>
  );
}
