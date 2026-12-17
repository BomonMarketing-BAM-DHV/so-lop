"use client";
// Ô nhập kiểu Excel + ô chọn nhóm dạng badge, dùng chung cho Bảng điểm và Quản lý nhóm.
import { useRef, useState } from "react";
import type { Group, GroupKind } from "@/lib/types";
import { cx } from "./ui";

export function parseNum(s: string): number | null | "bad" {
  const t = s.trim().replace("%", "").replace(",", ".").trim();
  if (t === "") return null;
  const v = Number(t);
  return Number.isFinite(v) ? v : "bad";
}

/** Sang ô khác: dRow = ±1 (cùng cột, dòng trên/dưới), dCol = ±1 (ô kế bên trong cùng bảng). */
function move(el: HTMLElement, id: string, dRow: number, dCol: number) {
  let next: HTMLElement | null | undefined;
  if (dRow) {
    const [r, c] = id.split(":");
    next = el.closest("table")?.querySelector<HTMLElement>(`[data-cell="${Number(r) + dRow}:${c}"]`);
  } else {
    const all = Array.from(el.closest("table")?.querySelectorAll<HTMLElement>("[data-cell]") ?? []);
    next = all[all.indexOf(el) + dCol];
  }
  if (next) next.focus();
  else el.blur();
}

function useFlash() {
  const [flash, setFlash] = useState<"ok" | "err" | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  return [
    flash,
    (ok: boolean) => {
      clearTimeout(timer.current);
      setFlash(ok ? "ok" : "err");
      timer.current = setTimeout(() => setFlash(null), ok ? 900 : 1800);
    },
  ] as const;
}

/**
 * Ô nhập kiểu Excel: Enter/↓ xuống dòng, ↑ lên dòng, Tab/Shift+Tab sang ô bên, Esc huỷ.
 * Tự lưu khi rời ô; lưu xong loé viền xanh ngọc, lỗi thì viền đỏ hồng và trả giá trị cũ.
 */
export function CellInput({ id, value, onCommit, className = "", placeholder, align = "right", label, bright }: {
  id: string;
  value: string;
  onCommit: (v: string) => Promise<boolean>;
  className?: string;
  placeholder?: string;
  align?: "left" | "right" | "center";
  label: string;
  /** Chữ và gợi ý (placeholder) sáng, dùng cho cột %TT/%CK. */
  bright?: boolean;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const [flash, setFlash] = useFlash();
  const shown = draft ?? value;
  const cancelled = useRef(false);
  async function commit() {
    if (cancelled.current) {
      cancelled.current = false; // Esc: bỏ chữ vừa gõ, không lưu
      return setDraft(null);
    }
    if (draft === null) return;
    const v = draft;
    if (v.trim() === value.trim()) return setDraft(null);
    const ok = await onCommit(v); // giữ chữ vừa gõ cho tới khi lưu xong (không nháy giá trị cũ)
    setDraft(null);
    setFlash(ok);
  }
  return (
    <input
      data-cell={id}
      aria-label={label}
      value={shown}
      placeholder={placeholder}
      onFocus={(e) => {
        setDraft(value);
        e.currentTarget.select();
      }}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          cancelled.current = true;
          setDraft(null);
          e.currentTarget.blur();
        } else if (e.key === "Enter" || e.key === "ArrowDown" || e.key === "ArrowUp") {
          e.preventDefault();
          move(e.currentTarget, id, e.key === "ArrowUp" ? -1 : 1, 0);
        } else if (e.key === "Tab") {
          e.preventDefault();
          move(e.currentTarget, id, 0, e.shiftKey ? -1 : 1);
        }
      }}
      inputMode={align === "left" ? "text" : "decimal"}
      className={cx(
        "w-full rounded-md border border-transparent bg-transparent px-1.5 py-1 outline-none hover:border-white/20 focus:border-cyan-400/70 focus:bg-cyan-400/10",
        bright ? "text-slate-200 placeholder:text-slate-200" : "text-slate-50 placeholder:text-slate-500",
        align === "right" && "text-right tabular-nums",
        align === "center" && "text-center tabular-nums",
        flash === "ok" && "cell-saved",
        flash === "err" && "ring-2 ring-rose-400/70",
        className,
      )}
    />
  );
}

export const groupNo = (name: string) => Number(name.match(/\d+/)?.[0] ?? 1e9);
export const byGroupName = (a: Group, b: Group) => groupNo(a.name) - groupNo(b.name) || a.name.localeCompare(b.name, "vi");
const NEW = "__new__";

/** Ô nhóm dạng badge kính: bấm vào hiện danh sách tất cả nhóm để chọn nhanh. */
export function GroupSelect({ id, kind, value, groups, onPick, label }: {
  id: string;
  kind: GroupKind;
  value: string | null;
  groups: Group[]; // đã lọc theo kind, đã sắp xếp
  onPick: (groupId: string | null | "new") => Promise<boolean>;
  label: string;
}) {
  const [flash, setFlash] = useFlash();
  const tone = kind === "TT" ? "bg-violet-500/15 text-violet-100 ring-violet-300/35" : "bg-cyan-400/10 text-cyan-100 ring-cyan-300/35";
  return (
    <select
      data-cell={id}
      aria-label={label}
      value={value ?? ""}
      onChange={async (e) => {
        const v = e.target.value;
        setFlash(await onPick(v === NEW ? "new" : v || null));
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === "ArrowDown" || e.key === "ArrowUp") {
          e.preventDefault();
          move(e.currentTarget, id, e.key === "ArrowUp" ? -1 : 1, 0);
        } else if (e.key === "Tab") {
          e.preventDefault();
          move(e.currentTarget, id, 0, e.shiftKey ? -1 : 1);
        }
      }}
      className={cx(
        "mx-auto block w-[5.5rem] cursor-pointer appearance-none rounded-full px-2 py-0.5 text-center text-xs font-medium ring-1 ring-inset outline-none focus:ring-2 focus:ring-cyan-300/70 [&>option]:bg-galaxy-panel [&>option]:text-slate-50",
        value ? tone : "bg-transparent text-slate-500 ring-white/10 hover:ring-white/25",
        flash === "ok" && "cell-saved",
        flash === "err" && "ring-2 ring-rose-400/70",
      )}
    >
      <option value="">—</option>
      {groups.map((g) => (
        <option key={g.id} value={g.id}>{g.name}</option>
      ))}
      <option value={NEW}>+ Nhóm mới</option>
    </select>
  );
}
