"use client";
// Cổng sinh viên (28/12/2026): thẻ "Việc cần làm" ngay đầu lớp, để sinh viên mở Cổng là thấy bài sắp hết hạn
// và việc chọn nhóm, khỏi phải dò từng mục (trước đây mở ra là Bảng tin, thường trống).
// Chỉ đọc: bài đã công bố còn nộp được mà mình chưa nộp, nhóm của mình khi lớp đang mở tự chọn nhóm.
import { ChevronRight, ClipboardList, Users } from "lucide-react";
import { useEffect, useState } from "react";
import { dueIn, vnDateTime } from "@/lib/datetime";
import { sb } from "@/lib/supabase/client";
import { cx } from "../ui";
import type { MyClass } from "./portal";

type Asg = { id: string; no: number; title: string; kind: string; due_at: string | null; mode: string; allow_late: boolean };
export type TodoItem = { key: string; tab: "bt" | "nhom"; title: string; sub: string; urgent: boolean };

/** Bài còn phải nộp: đã công bố, nộp trực tuyến, chưa nộp, chưa khoá. Gần hạn trước, bài không hạn sau cùng. */
export function pendingAssignments(list: Asg[], submitted: Set<string>, now = Date.now()): Asg[] {
  return list
    .filter((a) => a.mode !== "offline" && !submitted.has(a.id))
    .filter((a) => a.allow_late || !a.due_at || new Date(a.due_at).getTime() >= now)
    .sort((x, y) => (x.due_at ?? "9999").localeCompare(y.due_at ?? "9999"));
}

/** Gom việc cần làm của sinh viên trong một lớp (hàm thuần để kiểm thử). */
export function todoItems(p: { asgs: Asg[]; submitted: Set<string>; needGroup: boolean; groupLabel: string; now?: number }): TodoItem[] {
  const now = p.now ?? Date.now();
  const out: TodoItem[] = [];
  if (p.needGroup) out.push({ key: "nhom", tab: "nhom", title: `Chọn ${p.groupLabel}`, sub: "Bạn chưa vào nhóm nào. Bài nhóm cần có nhóm mới nộp được.", urgent: true });
  for (const a of pendingAssignments(p.asgs, p.submitted, now)) {
    const d = dueIn(a.due_at, now);
    const soon = !!a.due_at && (d?.late || new Date(a.due_at).getTime() - now < 2 * 86_400_000);
    out.push({
      key: a.id,
      tab: "bt",
      title: a.title,
      sub: a.due_at ? `${d?.late ? "Đã quá hạn, vẫn nộp được (tính trễ)" : `Hạn ${vnDateTime(a.due_at)}`} · ${d?.text}` : "Không có hạn chót",
      urgent: soon,
    });
  }
  return out;
}

export function StudentTodo({ cls, onOpen: openTab }: { cls: MyClass; onOpen: (tab: "bt" | "nhom") => void }) {
  // Mở mục rồi cuộn tới thanh mục của lớp (điện thoại: thẻ này đẩy thanh mục xuống dưới).
  const onOpen = (tab: "bt" | "nhom") => {
    openTab(tab);
    requestAnimationFrame(() => document.querySelector('nav[aria-label="Mục của lớp"]')?.scrollIntoView({ behavior: "smooth", block: "start" }));
  };
  const [items, setItems] = useState<TodoItem[] | null>(null);
  const picking = cls.portal?.self_register === true;
  const pickCK = cls.portal?.pick_kind === "CK";

  useEffect(() => {
    let alive = true;
    Promise.resolve().then(async () => {
      const c = sb();
      const [a, s, g] = await Promise.all([
        c.from("assignments").select("id, no, title, kind, due_at, mode, allow_late").eq("class_id", cls.class_id).eq("published", true),
        c.from("submissions").select("assignment_id").eq("enrollment_id", cls.enrollment_id).eq("submitted", true),
        picking ? c.from("enrollments").select("tt_group_id, ck_group_id").eq("id", cls.enrollment_id).maybeSingle() : Promise.resolve({ data: null, error: null }),
      ]);
      if (!alive) return;
      // Lỗi đọc thì im lặng: thẻ này chỉ là lối tắt, các mục bên dưới vẫn báo lỗi riêng.
      if (a.error || s.error) return setItems([]);
      const mine = g.data as { tt_group_id: string | null; ck_group_id: string | null } | null;
      setItems(todoItems({
        asgs: a.data as Asg[],
        submitted: new Set((s.data as { assignment_id: string }[]).map((x) => x.assignment_id)),
        needGroup: picking && !!mine && !(pickCK ? mine.ck_group_id : mine.tt_group_id),
        groupLabel: pickCK ? "nhóm cuối kỳ" : "nhóm giữa kỳ",
      }));
    });
    return () => {
      alive = false;
    };
  }, [cls.class_id, cls.enrollment_id, picking, pickCK]);

  if (!items?.length) return null;
  const shown = items.slice(0, 4);
  return (
    <section className="mirror rounded-2xl p-3" aria-label="Việc cần làm">
      <h2 className="mb-2 flex items-center gap-2 px-1 text-sm font-semibold text-slate-50">
        Việc cần làm <span className="rounded-full bg-[#0f766e] px-2 py-0.5 text-xs font-medium text-[#fff] tabular-nums">{items.length}</span>
      </h2>
      <ul className="space-y-1.5">
        {shown.map((t) => {
          const Icon = t.tab === "nhom" ? Users : ClipboardList;
          return (
            <li key={t.key}>
              <button type="button" onClick={() => onOpen(t.tab)}
                className={cx("tap flex w-full items-center gap-3 rounded-xl border px-3 py-2.5 text-left",
                  t.urgent ? "border-amber-400/40 bg-amber-500/[0.07]" : "border-white/10 bg-white/[0.02] hover:border-[#0f766e]/50")}>
                <Icon size={18} className={cx("shrink-0", t.urgent ? "text-amber-300" : "text-cyan-300")} aria-hidden />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium text-slate-50">{t.title}</span>
                  <span className={cx("block text-xs", t.urgent ? "text-amber-200" : "text-slate-400")}>{t.sub}</span>
                </span>
                <ChevronRight size={16} className="shrink-0 text-slate-400" aria-hidden />
              </button>
            </li>
          );
        })}
      </ul>
      {items.length > shown.length && (
        <button type="button" onClick={() => onOpen("bt")} className="mt-2 px-1 text-xs text-cyan-300 hover:underline">
          Xem thêm {items.length - shown.length} việc ở mục Bài tập
        </button>
      )}
    </section>
  );
}
