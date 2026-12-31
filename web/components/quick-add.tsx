"use client";
// Ô to-do nhanh: gõ rồi Enter là thành việc. Hiểu "mai", "t6", "15/1", "9h", "3h chiều", "tuần sau", "!" (quan trọng), "!!" (gấp).
// Việc hiện ngay (tạo sẵn id ở máy), ghi lỗi thì gỡ ra và báo. Ô vẫn giữ con trỏ để gõ tiếp việc sau.
import { CornerDownLeft, Plus } from "lucide-react";
import { useRef, useState } from "react";
import { addQuickTask, localTask, type MyItem } from "@/lib/my-items";
import { parseHint, parseQuick, quickWhen } from "@/lib/quick-todo";
import { todayVN } from "@/lib/schedule";
import { viError } from "@/lib/supabase/client";
import { cx } from "./ui";

type Props = {
  /** Không gõ ngày thì dùng ngày này (null = chưa có hạn). */
  defaultDate: string | null;
  placeholder?: string;
  /** Việc vừa thêm (hiện ngay) */
  onAdd: (it: MyItem) => void;
  /** Ghi lỗi: gỡ việc đã hiện */
  onFail?: (id: string, message: string) => void;
  className?: string;
  autoFocus?: boolean;
  /** Phím tắt mở ô (components/hotkeys.tsx), vd "n" ở Việc của tôi */
  hotkey?: string;
};

export function QuickAdd({ defaultDate, placeholder, onAdd, onFail, className, autoFocus, hotkey }: Props) {
  const [text, setText] = useState("");
  const [err, setErr] = useState("");
  const ref = useRef<HTMLInputElement>(null);
  const today = todayVN();
  const p = text.trim() ? parseQuick(text, today) : null;

  function submit() {
    if (!p) return;
    const w = quickWhen(p, defaultDate, today);
    const d = { id: crypto.randomUUID(), title: p.title, starts_at: w.starts_at, all_day: w.all_day, priority: p.priority };
    onAdd(localTask(d));
    setText("");
    setErr("");
    addQuickTask(d).catch((e) => {
      const m = viError(e);
      setErr(`Chưa lưu được “${d.title}”: ${m}`);
      onFail?.(d.id, m);
    });
    ref.current?.focus();
  }

  return (
    <div className={cx("space-y-1", className)}>
      <form
        className="flex items-center gap-2 rounded-xl border border-white/15 bg-white/[0.04] px-2.5 focus-within:border-cyan-400/70 focus-within:ring-2 focus-within:ring-cyan-400/25"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <Plus size={17} className="shrink-0 text-slate-400" aria-hidden />
        <input
          ref={ref}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={placeholder ?? "Thêm việc… (vd: Nộp đề thi t6 9h)"}
          aria-label="Thêm việc nhanh"
          enterKeyHint="done"
          autoComplete="off"
          data-1p-ignore="true"
          data-lpignore="true"
          autoFocus={autoFocus}
          data-hotkey={hotkey}
          maxLength={300}
          className="min-h-11 min-w-0 flex-1 bg-transparent text-sm text-slate-50 outline-none placeholder:text-slate-500"
        />
        {p && (
          <span className="hidden max-w-[45%] truncate rounded-lg bg-cyan-400/10 px-2 py-0.5 text-xs text-cyan-100 sm:inline" aria-live="polite">
            {parseHint(p, defaultDate, today)}
          </span>
        )}
        <button
          type="submit"
          disabled={!p}
          aria-label="Thêm"
          className="grid h-9 w-9 shrink-0 place-items-center rounded-lg text-cyan-200 hover:bg-white/10 disabled:text-slate-600"
        >
          <CornerDownLeft size={16} aria-hidden />
        </button>
      </form>
      {p && (
        <p className="px-1 text-xs text-cyan-200 sm:hidden" aria-hidden>
          → {p.title} · {parseHint(p, defaultDate, today)}
        </p>
      )}
      {err && <p className="px-1 text-xs text-rose-300" role="alert">{err}</p>}
    </div>
  );
}
