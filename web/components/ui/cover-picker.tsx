"use client";
// Hộp chọn ảnh bìa (tông màu + hoa văn) cho lớp / thư mục môn. Tải riêng khi bấm nút bảng màu (components/ui/cover.tsx).
import { useState } from "react";
import { coverFor, coverStyle, hash, PALETTES, PATTERNS, plain, saveCover, useCoverPicks, type PatternKey } from "@/lib/covers";
import { CoverArt } from "./cover";
import { cx } from "./cx";
import { MirrorDialog } from "./mirror-dialog";

export default function CoverPicker({ id, seed, name, label, onClose }: { id: string; seed: string; name: string; label: string; onClose: () => void }) {
  const picks = useCoverPicks();
  const cur = coverFor(seed, name, picks[id]);
  const [err, setErr] = useState("");
  const h = hash(plain(seed || name));
  const set = (pick: string | null) => saveCover(id, pick).catch(() => setErr("Đã đổi trên máy này, chưa lưu lên tài khoản được (mạng?)."));
  const pal = (key: string) => set(`${key}.${cur.pattern}`);
  const pat = (key: PatternKey) => set(`${cur.palette.key}.${key}`);
  return (
    <MirrorDialog open onClose={onClose} title={`Ảnh bìa · ${label}`}>
      <div className="space-y-4">
        <CoverArt id={id} seed={seed} name={name} pick={picks[id] ?? null} morph={false} className="h-24 rounded-xl" />
        <fieldset>
          <legend className="mb-2 text-sm font-medium text-slate-200">Tông màu</legend>
          <div className="grid grid-cols-4 gap-2 sm:grid-cols-6">
            {PALETTES.map((p) => (
              <button
                key={p.key}
                type="button"
                onClick={() => pal(p.key)}
                aria-pressed={cur.palette.key === p.key}
                className={cx("group/sw flex flex-col items-center gap-1 rounded-xl p-1 text-[11px] text-slate-300", cur.palette.key === p.key && "bg-[var(--accent-soft)] font-medium text-[var(--accent)]")}
              >
                <span className={cx("h-10 w-full rounded-lg ring-offset-2 transition-transform group-hover/sw:scale-105", cur.palette.key === p.key && "ring-2 ring-[var(--accent)]")} style={coverStyle(p, cur.pattern, h)} />
                {p.name}
              </button>
            ))}
          </div>
        </fieldset>
        <fieldset>
          <legend className="mb-2 text-sm font-medium text-slate-200">Hoa văn</legend>
          <div className="grid grid-cols-4 gap-2">
            {PATTERNS.map((p) => (
              <button
                key={p.key}
                type="button"
                onClick={() => pat(p.key)}
                aria-pressed={cur.pattern === p.key}
                className={cx("flex flex-col items-center gap-1 rounded-xl p-1 text-xs text-slate-300", cur.pattern === p.key && "bg-[var(--accent-soft)] font-medium text-[var(--accent)]")}
              >
                <span className={cx("h-10 w-full rounded-lg ring-offset-2", cur.pattern === p.key && "ring-2 ring-[var(--accent)]")} style={coverStyle(cur.palette, p.key, h)} />
                {p.name}
              </button>
            ))}
          </div>
        </fieldset>
        {err && <p className="text-sm text-amber-300">{err}</p>}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button type="button" onClick={() => set(null)} disabled={!picks[id]} className="min-h-10 rounded-lg px-2 text-sm text-cyan-300 hover:underline disabled:text-slate-500 disabled:no-underline">
            Về mặc định theo môn
          </button>
          <button type="button" onClick={onClose} className="min-h-10 rounded-xl bg-[var(--accent)] px-4 text-sm font-medium text-[#fff] hover:bg-[var(--accent-hover)]">Xong</button>
        </div>
      </div>
    </MirrorDialog>
  );
}
