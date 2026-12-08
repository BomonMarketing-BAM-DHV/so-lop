"use client";
import { useState } from "react";
import { sb, viError } from "@/lib/supabase/client";
import { Button, Dialog, ErrorText, Field, Input } from "./ui";

/** Tạo học kỳ mới. Chỉ render khi đang mở. */
export function SemesterDialog({ onClose, onCreated }: { onClose: () => void; onCreated: (id: string) => void }) {
  const y = new Date().getFullYear();
  const [code, setCode] = useState(`${y}-${y + 1} HK1`);
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [current, setCurrent] = useState(true);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr("");
    try {
      const c = sb();
      if (!code.trim()) throw new Error("Chưa nhập tên học kỳ.");
      if (start && end && end < start) throw new Error("Ngày kết thúc phải sau ngày bắt đầu.");
      const { data: id, error } = await c.rpc("ensure_semester", { p_code: code.trim() });
      if (error) throw error;
      if (current) {
        const { error: e0 } = await c.from("semesters").update({ is_current: false }).neq("id", id);
        if (e0) throw e0;
      }
      const { error: e1 } = await c
        .from("semesters")
        .update({ start_date: start || null, end_date: end || null, is_current: current })
        .eq("id", id);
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
    <Dialog open onClose={onClose} title="Tạo học kỳ mới">
      <form onSubmit={save} className="space-y-4">
        <Field label="Tên học kỳ" hint="Ví dụ: 2026-2027 HK2. Nếu đã có học kỳ trùng tên thì chỉ cập nhật ngày.">
          <Input value={code} onChange={(e) => setCode(e.target.value)} required />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Ngày bắt đầu (tuỳ chọn)">
            <Input type="date" value={start} onChange={(e) => setStart(e.target.value)} />
          </Field>
          <Field label="Ngày kết thúc (tuỳ chọn)">
            <Input type="date" value={end} min={start || undefined} onChange={(e) => setEnd(e.target.value)} />
          </Field>
        </div>
        <label className="flex items-center gap-2 text-sm text-slate-200">
          <input type="checkbox" checked={current} onChange={(e) => setCurrent(e.target.checked)} className="h-4 w-4 accent-cyan-400" />
          Đặt làm học kỳ hiện tại (mở sẵn khi vào app)
        </label>
        <ErrorText>{err}</ErrorText>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>Huỷ</Button>
          <Button type="submit" disabled={busy}>{busy ? "Đang lưu…" : "Tạo học kỳ"}</Button>
        </div>
      </form>
    </Dialog>
  );
}
