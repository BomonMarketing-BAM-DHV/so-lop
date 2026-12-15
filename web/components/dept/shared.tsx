"use client";
// Phần dùng chung của không gian Bộ môn: ngữ cảnh (bộ môn đang mở, thành viên), avatar, chọn người.
import { createContext, use } from "react";
import { Check, Plus } from "lucide-react";
import { displayName, initials, type Department, type Member } from "@/lib/dept";
import { cx } from "../ui";

export type DeptCtx = {
  dept: Department;
  members: Member[];
  byId: Map<string, Member>;
  meId: string;
  isHead: boolean;
  canManage: boolean; // trưởng bộ môn hoặc quản trị
  reloadMembers: () => void;
};
const Ctx = createContext<DeptCtx | null>(null);
export const DeptProvider = Ctx.Provider;
export function useDept(): DeptCtx {
  const v = use(Ctx);
  if (!v) throw new Error("useDept phải nằm trong DeptProvider");
  return v;
}

const COLORS = ["from-cyan-400 to-blue-600", "from-violet-400 to-fuchsia-600", "from-emerald-400 to-teal-600", "from-amber-400 to-orange-600", "from-pink-400 to-rose-600", "from-sky-400 to-indigo-600"];
function colorOf(id: string) {
  let h = 0;
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) | 0;
  return COLORS[Math.abs(h) % COLORS.length];
}

export function Avatar({ id, size = 24 }: { id: string; size?: number }) {
  const { byId } = useDept();
  const name = displayName(byId.get(id));
  return (
    <span
      title={name}
      aria-label={name}
      style={{ width: size, height: size, fontSize: size * 0.4 }}
      className={cx("inline-grid shrink-0 place-items-center rounded-full bg-gradient-to-br font-semibold text-[#fff] ring-2 ring-galaxy-panel", colorOf(id))}
    >
      {initials(name)}
    </span>
  );
}

export function AvatarStack({ ids, max = 4 }: { ids: string[]; max?: number }) {
  if (!ids.length) return <span className="text-xs text-slate-400">Chưa giao</span>;
  return (
    <span className="flex -space-x-1.5">
      {ids.slice(0, max).map((id) => (
        <Avatar key={id} id={id} />
      ))}
      {ids.length > max && <span className="grid h-6 min-w-6 place-items-center rounded-full bg-white/10 px-1 text-[10px] text-slate-200 ring-2 ring-galaxy-panel">+{ids.length - max}</span>}
    </span>
  );
}

/** Chọn nhiều thành viên bằng nút bật/tắt (dễ bấm trên điện thoại). */
export function MemberPicker({ value, onChange, label }: { value: string[]; onChange: (v: string[]) => void; label: string }) {
  const { members, meId } = useDept();
  const toggle = (id: string) => onChange(value.includes(id) ? value.filter((x) => x !== id) : [...value, id]);
  const picked = members.filter((m) => value.includes(m.user_id)).length;
  return (
    <fieldset className="space-y-1.5">
      <legend className="text-sm font-medium text-slate-200">{label}</legend>
      <p className="text-xs text-slate-400" aria-live="polite">
        {picked === 0 ? "Chưa chọn ai. Bấm vào tên để chọn, chọn được nhiều người." : `Đã chọn ${picked} người. Bấm lại tên để bỏ chọn.`}
      </p>
      <div className="flex flex-wrap gap-2">
        {members.map((m) => {
          const on = value.includes(m.user_id);
          return (
            <button
              type="button"
              key={m.user_id}
              aria-pressed={on}
              onClick={() => toggle(m.user_id)}
              className={cx(
                "flex min-h-9 items-center gap-1.5 rounded-full py-1 pl-1 pr-3 text-sm ring-1 ring-inset transition-colors",
                on
                  ? "bg-cyan-500/15 font-semibold text-cyan-50 ring-2 ring-cyan-400"
                  : "bg-white/[0.03] text-slate-200 ring-white/30 hover:bg-white/[0.07] hover:ring-white/50",
              )}
            >
              <Avatar id={m.user_id} size={24} />
              {displayName(m)}
              {m.user_id === meId && " (tôi)"}
              {on ? (
                <Check className="size-4 text-cyan-300" strokeWidth={3} aria-hidden />
              ) : (
                <Plus className="size-4 text-slate-400" aria-hidden />
              )}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}
