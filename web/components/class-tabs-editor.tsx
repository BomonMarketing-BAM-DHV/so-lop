"use client";
// Hộp thoại đổi tên, thứ tự và ẩn các thẻ trong trang lớp (áp cho mọi lớp của thầy/cô).
import { ArrowDown, ArrowUp, Eye, EyeOff, Lock, RotateCcw } from "lucide-react";
import { useState } from "react";
import { applyTabs, isLockedTab, LABEL_MAX, saveTabs, type TabDef, type TabPrefs } from "@/lib/class-layout";
import { CLASS_GROUPS, groupOf } from "@/lib/class-nav";
import { viError } from "@/lib/supabase/client";
import { Button, cx, Dialog, ErrorText, Input, Notice } from "./ui";
import { Xh } from "./xh";

const iconBtn =
  "grid h-9 w-9 shrink-0 place-items-center rounded-lg text-slate-400 hover:bg-white/10 hover:text-white disabled:opacity-30 disabled:hover:bg-transparent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/60";

export function ClassTabsEditor({ tabs, prefs, onClose }: { tabs: readonly TabDef[]; prefs: TabPrefs; onClose: () => void }) {
  const [err, setErr] = useState("");
  const [local, setLocal] = useState(false);
  const list = applyTabs(tabs, prefs, { includeHidden: true });

  async function save(p: TabPrefs) {
    setErr("");
    try {
      setLocal(!(await saveTabs(p)));
    } catch (e) {
      setErr(viError(e));
    }
  }
  const order = list.map((t) => t.key);
  function move(i: number, d: number) {
    const o = [...order];
    [o[i], o[i + d]] = [o[i + d], o[i]];
    save({ ...prefs, order: o });
  }
  function toggle(key: string) {
    const h = new Set(prefs.hidden ?? []);
    if (h.has(key)) h.delete(key);
    else h.add(key);
    save({ ...prefs, hidden: [...h] });
  }
  function rename(key: string, base: string, v: string) {
    const labels = { ...(prefs.labels ?? {}) };
    const t = v.trim().slice(0, LABEL_MAX);
    if (!t || t === base) delete labels[key];
    else labels[key] = t;
    save({ ...prefs, labels });
  }

  return (
    <Dialog open onClose={onClose} title="Tuỳ chỉnh các thẻ của lớp">
      <div className="space-y-3 text-sm">
        <p className="text-slate-300">Đổi tên, thứ tự hoặc ẩn mục ít dùng. Áp cho mọi lớp của <Xh />, sinh viên không bị ảnh hưởng. Mục Hôm nay và Bảng điểm luôn hiện. Thứ tự đổi trong từng nhóm.</p>
        {CLASS_GROUPS.map((g) => {
          const inGroup = list.filter((t) => groupOf(t.key) === g.key);
          if (!inGroup.length) return null;
          return (
          <section key={g.key} className="space-y-1">
          <h3 className="px-1 pt-1 text-xs font-semibold uppercase tracking-wide text-slate-400">{g.label}</h3>
        <ul className="space-y-1" aria-label={`Các mục trong ${g.label}`}>
          {inGroup.map((t) => { const i = list.indexOf(t); const j = inGroup.indexOf(t); return (
            <li key={t.key} className={cx("flex items-center gap-1 rounded-xl border border-white/[0.08] bg-white/[0.02] p-1.5", t.hidden && "opacity-60")}>
              <Input key={`${t.key}:${t.label}`} defaultValue={t.label} maxLength={LABEL_MAX} aria-label={`Tên thẻ ${t.base}`} className="min-w-0 flex-1 py-1.5!"
                onBlur={(e) => e.target.value.trim() !== t.label && rename(t.key, t.base, e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()} />
              {t.label !== t.base && <span className="hidden shrink-0 text-xs text-slate-500 sm:inline">({t.base})</span>}
              <button type="button" className={iconBtn} disabled={j === 0} aria-label={`Đưa thẻ ${t.label} lên`} title="Lên" onClick={() => move(i, list.indexOf(inGroup[j - 1]) - i)}><ArrowUp size={15} aria-hidden /></button>
              <button type="button" className={iconBtn} disabled={j === inGroup.length - 1} aria-label={`Đưa thẻ ${t.label} xuống`} title="Xuống" onClick={() => move(i, list.indexOf(inGroup[j + 1]) - i)}><ArrowDown size={15} aria-hidden /></button>
              {isLockedTab(t.key) ? (
                <span className={cx(iconBtn, "hover:bg-transparent hover:text-slate-400")} title="Luôn hiện" aria-label="Thẻ luôn hiện"><Lock size={14} aria-hidden /></span>
              ) : (
                <button type="button" className={iconBtn} aria-pressed={t.hidden} aria-label={t.hidden ? `Hiện lại thẻ ${t.label}` : `Ẩn thẻ ${t.label}`} title={t.hidden ? "Đang ẩn, bấm để hiện" : "Ẩn thẻ"}
                  onClick={() => toggle(t.key)}>{t.hidden ? <EyeOff size={15} aria-hidden /> : <Eye size={15} aria-hidden />}</button>
              )}
            </li>
          ); })}
        </ul>
          </section>
          );
        })}
        {local && <Notice>Đã lưu trên máy này. Database chưa có bản 26 nên chưa đồng bộ sang máy khác.</Notice>}
        <ErrorText>{err}</ErrorText>
        <div className="flex flex-wrap justify-between gap-2">
          <Button variant="ghost" onClick={() => save({})}><RotateCcw size={15} aria-hidden /> Về mặc định</Button>
          <Button variant="secondary" onClick={onClose}>Xong</Button>
        </div>
      </div>
    </Dialog>
  );
}
