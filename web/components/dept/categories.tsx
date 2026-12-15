"use client";
// Nhóm việc bộ môn có màu (Holo Badge), nhiều cấp từ 0026. Trưởng bộ môn / quản trị thêm mục con,
// đổi tên, đổi màu, đổi thứ tự, chuyển vào / ra một cấp, ẩn, xoá.
import { useState } from "react";
import { type Category } from "@/lib/dept";
import { pathLabel } from "@/lib/tree";
import { sb, viError } from "@/lib/supabase/client";
import { Button, cx, Dialog, ErrorText } from "../ui";
import { CAT_COLORS } from "@/lib/dept";
import { TreeEditor } from "../tree-editor";
import { useDept } from "./shared";

export function CategoryBadge({ c }: { c: Pick<Category, "name" | "color"> }) {
  return (
    <span className={cx("inline-flex max-w-full items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset", CAT_COLORS[c.color].cls)}>
      <span className={cx("h-1.5 w-1.5 shrink-0 rounded-full", CAT_COLORS[c.color].dot)} aria-hidden />
      <span className="truncate">{c.name}</span>
    </span>
  );
}

/** Nhóm việc kèm tên đầy đủ theo cây ("Đào tạo › Tuyển sinh") để hiện trên thẻ việc. */
export function withPaths(cats: Category[]): Map<string, Category> {
  const byId = new Map(cats.map((c) => [c.id, c]));
  return new Map(cats.map((c) => [c.id, { ...c, name: pathLabel(c.id, byId) || c.name }]));
}

/** Database đã có cột parent_id (0026) chưa: dòng đọc về có khoá parent_id. Chưa có dòng nào thì coi như có. */
export const catsHaveTree = (cats: Category[]) => cats.length === 0 || cats.every((c) => "parent_id" in c);

async function must(p: PromiseLike<{ error: { message: string } | null }>) {
  const { error } = await p;
  if (error) throw error;
}

export function CategoryManager({ cats, onClose, onChanged, countOf }: {
  cats: Category[]; onClose: () => void; onChanged: () => void | Promise<void>; countOf?: (id: string) => number;
}) {
  const { dept } = useDept();
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const tree = catsHaveTree(cats);
  const nodes = cats.map((c) => ({ ...c, parent_id: c.parent_id ?? null }));
  const tbl = () => sb().from("task_categories");

  async function run(fn: () => Promise<unknown>) {
    setErr("");
    setBusy(true);
    try {
      await fn();
      await onChanged();
      return true;
    } catch (e) {
      const m = viError(e);
      setErr(/duplicate|unique/i.test(m) ? "Đã có nhóm việc trùng tên trong cùng mục." : m);
      return false;
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open onClose={onClose} title="Nhóm việc của bộ môn">
      <div className="space-y-3 text-sm">
        <p className="text-slate-300">
          {tree
            ? "Bấm + để thêm mục con (tối đa 5 cấp), sửa chữ để đổi tên, mũi tên để đổi thứ tự hoặc chuyển vào / ra một cấp, con mắt để ẩn nhóm ít dùng khỏi ô chọn. Cả bộ môn dùng chung."
            : "Database chưa cập nhật bản 26 nên chỉ có một cấp. Chạy file nâng cấp mới nhất để thêm mục con."}
        </p>
        <TreeEditor<Category>
          nodes={nodes}
          busy={busy}
          run={run}
          noun="nhóm việc"
          itemNoun="việc"
          rootPlaceholder="Nhóm việc mới, vd Tuyển sinh"
          countOf={countOf}
          ops={{
            add: (parent, name, sort) =>
              must(tbl().insert({
                department_id: dept.id, name, color: parent?.color ?? "sky", sort_order: sort,
                ...(parent ? { parent_id: parent.id } : {}),
              })),
            rename: (n, name) => must(tbl().update({ name }).eq("id", n.id)),
            setParent: (n, parent, sort) => must(tbl().update({ parent_id: parent, sort_order: sort }).eq("id", n.id)),
            reorder: (ids) =>
              tree
                ? must(sb().rpc("task_categories_reorder", { p_ids: ids }))
                : Promise.all(ids.map((id, i) => must(tbl().update({ sort_order: i }).eq("id", id)))),
            remove: (n) => must(tbl().delete().eq("id", n.id)),
            setColor: (n, color) => must(tbl().update({ color }).eq("id", n.id)),
            ...(tree ? { setHidden: (n: Category, hidden: boolean) => must(tbl().update({ hidden }).eq("id", n.id)) } : {}),
          }}
        />
        <p className="text-xs text-slate-400">Xoá một nhóm thì các việc trong đó vẫn giữ, chỉ bỏ nhãn.</p>
        <ErrorText>{err}</ErrorText>
        <div className="flex justify-end"><Button variant="ghost" onClick={onClose}>Đóng</Button></div>
      </div>
    </Dialog>
  );
}
