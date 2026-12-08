"use client";
// Tạo NĂM HỌC trước, rồi HỌC KỲ trong năm học đó. Chỉ render khi đang mở.
import { useState } from "react";
import { guessYearName } from "@/lib/semesters";
import { sb, viError } from "@/lib/supabase/client";
import type { AcademicYear } from "@/lib/types";
import { Button, cx, Dialog, ErrorText, Field, Input, Select } from "./ui";

const TERMS = ["HK1", "HK2", "HK3", "HK hè"];
const NEW = "__new__";

export function SemesterDialog({ years, defaultYearId, onClose, onCreated }: {
  years: AcademicYear[];
  defaultYearId?: string | null;
  onClose: () => void;
  onCreated: (semesterId: string) => void;
}) {
  const [yearId, setYearId] = useState(defaultYearId ?? years[0]?.id ?? NEW);
  const [yearName, setYearName] = useState(guessYearName());
  const [yStart, setYStart] = useState("");
  const [yEnd, setYEnd] = useState("");
  const [term, setTerm] = useState("HK1");
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [current, setCurrent] = useState(true);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const isNew = yearId === NEW;

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr("");
    try {
      const c = sb();
      if (start && end && end < start) throw new Error("Ngày kết thúc học kỳ phải sau ngày bắt đầu.");
      let y = yearId;
      if (isNew) {
        const { data, error } = await c.rpc("ensure_academic_year", { p_name: yearName, p_start: yStart || null, p_end: yEnd || null });
        if (error) throw error;
        y = data as string;
      }
      const { data: id, error } = await c.rpc("ensure_term", { p_year: y, p_term: term });
      if (error) throw error;
      if (current) {
        const { error: e0 } = await c.from("semesters").update({ is_current: false }).neq("id", id);
        if (e0) throw e0;
      }
      const patch: Record<string, unknown> = { is_current: current };
      if (start) patch.start_date = start;
      if (end) patch.end_date = end;
      const { error: e1 } = await c.from("semesters").update(patch).eq("id", id);
      if (e1) throw e1;
      onCreated(id as string);
      onClose();
    } catch (e) {
      setErr(viError(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open onClose={onClose} title="Năm học & học kỳ mới">
      <form onSubmit={save} className="space-y-5">
        <section className="space-y-3">
          <h3 className="text-sm font-semibold text-cyan-200">1. Năm học</h3>
          <Field label="Năm học">
            <Select value={yearId} onChange={(e) => setYearId(e.target.value)}>
              {years.map((y) => (
                <option key={y.id} value={y.id}>{y.name}</option>
              ))}
              <option value={NEW}>+ Tạo năm học mới…</option>
            </Select>
          </Field>
          {isNew && (
            <div className="space-y-3 rounded-xl border border-white/10 bg-white/[0.03] p-3">
              <Field label="Tên năm học" hint="Dạng 2026-2027.">
                <Input value={yearName} onChange={(e) => setYearName(e.target.value)} required placeholder="2026-2027" />
              </Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Bắt đầu (tuỳ chọn)">
                  <Input type="date" value={yStart} onChange={(e) => setYStart(e.target.value)} />
                </Field>
                <Field label="Kết thúc (tuỳ chọn)">
                  <Input type="date" value={yEnd} min={yStart || undefined} onChange={(e) => setYEnd(e.target.value)} />
                </Field>
              </div>
            </div>
          )}
        </section>

        <section className="space-y-3">
          <h3 className="text-sm font-semibold text-cyan-200">2. Học kỳ</h3>
          <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Học kỳ">
            {TERMS.map((t) => (
              <button
                key={t}
                type="button"
                role="radio"
                aria-checked={term === t}
                onClick={() => setTerm(t)}
                className={cx(
                  "rounded-xl px-3 py-1.5 text-sm ring-1 ring-inset",
                  term === t ? "bg-violet-500/30 text-violet-50 ring-violet-300/50" : "bg-white/[0.05] text-slate-200 ring-white/15 hover:bg-white/10",
                )}
              >
                {t}
              </button>
            ))}
          </div>
          <Field label="Hoặc gõ tên học kỳ khác">
            <Input value={term} onChange={(e) => setTerm(e.target.value)} required />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Bắt đầu học kỳ (tuỳ chọn)">
              <Input type="date" value={start} onChange={(e) => setStart(e.target.value)} />
            </Field>
            <Field label="Kết thúc học kỳ (tuỳ chọn)">
              <Input type="date" value={end} min={start || undefined} onChange={(e) => setEnd(e.target.value)} />
            </Field>
          </div>
          <label className="flex items-center gap-2 text-sm text-slate-200">
            <input type="checkbox" checked={current} onChange={(e) => setCurrent(e.target.checked)} className="h-4 w-4 accent-cyan-400" />
            Đặt làm học kỳ hiện tại (mở sẵn khi vào app)
          </label>
        </section>

        <ErrorText>{err}</ErrorText>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>Huỷ</Button>
          <Button type="submit" disabled={busy}>{busy ? "Đang lưu…" : "Tạo học kỳ"}</Button>
        </div>
      </form>
    </Dialog>
  );
}
