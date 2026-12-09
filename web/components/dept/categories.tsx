"use client";
// Danh mục công việc có màu (Holo Badge). Trưởng bộ môn / quản trị thêm, đổi tên, đổi màu, xoá.
import { Trash2 } from "lucide-react";
import { useState } from "react";
import { CAT_COLORS, type CatColor, type Category } from "@/lib/dept";
import { sb, viError } from "@/lib/supabase/client";
import { Button, cx, Dialog, ErrorText, Input, Select } from "../ui";
import { useDept } from "./shared";

export function CategoryBadge({ c }: { c: Pick<Category, "name" | "color"> }) {
  return (
    <span className={cx("inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset", CAT_COLORS[c.color].cls)}>
      <span className={cx("h-1.5 w-1.5 rounded-full", CAT_COLORS[c.color].dot)} aria-hidden />
      {c.name}
    </span>
  );
}

const COLOR_KEYS = Object.keys(CAT_COLORS) as CatColor[];

export function CategoryManager({ cats, onClose, onChanged }: { cats: Category[]; onClose: () => void; onChanged: () => void }) {
  const { dept } = useDept();
  const [name, setName] = useState("");
  const [color, setColor] = useState<CatColor>("sky");
  const [err, setErr] = useState("");

  async function run(p: PromiseLike<{ error: { message: string } | null }>) {
    setErr("");
    const { error } = await p;
    if (error) return setErr(/duplicate|unique/i.test(error.message) ? "Đã có danh mục trùng tên." : viError(error)), false;
    onChanged();
    return true;
  }
  async function add(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    const max = Math.max(0, ...cats.map((c) => c.sort_order));
    if (await run(sb().from("task_categories").insert({ department_id: dept.id, name: name.trim(), color, sort_order: max + 1 }))) setName("");
  }

  return (
    <Dialog open onClose={onClose} title="Danh mục công việc">
      <div className="space-y-3">
        <ul className="space-y-2">
          {cats.map((c) => (
            <li key={c.id} className="flex items-center gap-2">
              <Input defaultValue={c.name} aria-label={`Tên danh mục ${c.name}`} className="py-1.5"
                onBlur={(e) => { const v = e.target.value.trim(); if (v && v !== c.name) run(sb().from("task_categories").update({ name: v }).eq("id", c.id)); }} />
              <Select value={c.color} aria-label={`Màu của ${c.name}`} className="w-32! py-1.5"
                onChange={(e) => run(sb().from("task_categories").update({ color: e.target.value }).eq("id", c.id))}>
                {COLOR_KEYS.map((k) => <option key={k} value={k}>{CAT_COLORS[k].label}</option>)}
              </Select>
              <CategoryBadge c={c} />
              <button className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-rose-300" aria-label={`Xoá danh mục ${c.name}`}
                onClick={() => confirm(`Xoá danh mục “${c.name}”? Các việc thuộc danh mục này vẫn giữ, chỉ bỏ nhãn.`) && run(sb().from("task_categories").delete().eq("id", c.id))}>
                <Trash2 size={15} />
              </button>
            </li>
          ))}
        </ul>
        <form onSubmit={add} className="flex flex-wrap items-center gap-2 border-t border-white/10 pt-3">
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Danh mục mới, VD: Tuyển sinh" className="min-w-0 flex-1 py-1.5" aria-label="Tên danh mục mới" />
          <Select value={color} onChange={(e) => setColor(e.target.value as CatColor)} className="w-32! py-1.5" aria-label="Màu danh mục mới">
            {COLOR_KEYS.map((k) => <option key={k} value={k}>{CAT_COLORS[k].label}</option>)}
          </Select>
          <Button type="submit">Thêm</Button>
        </form>
        <ErrorText>{err}</ErrorText>
        <div className="flex justify-end"><Button variant="ghost" onClick={onClose}>Đóng</Button></div>
      </div>
    </Dialog>
  );
}
