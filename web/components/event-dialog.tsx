"use client";
// Hộp thêm / sửa / xoá sự kiện riêng trên Thời khoá biểu (lưu vào Việc của tôi, loại "Lịch họp / sự kiện").
import { Check, Trash2 } from "lucide-react";
import { useState } from "react";
import { blankEvent, formFromItem, rowFromForm, type EventForm } from "@/lib/my-events";
import { addItems, deleteItem, updateItem, type MyItem } from "@/lib/my-items";
import { viError } from "@/lib/supabase/client";
import { Button, Dialog, ErrorText, Field, Input, Textarea } from "./ui";

/** target: { date } để thêm mới vào ngày đó, { item } để sửa, null để đóng. */
export type EventTarget = { date: string; item?: undefined } | { item: MyItem; date?: undefined } | null;

export function EventDialog({ target, onClose, onSaved }: { target: EventTarget; onClose: () => void; onSaved: () => void }) {
  const [form, setForm] = useState<EventForm>(blankEvent(""));
  const [seen, setSeen] = useState<EventTarget>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [confirmDel, setConfirmDel] = useState(false);
  if (seen !== target) {
    // mở hộp với mục mới → nạp lại (cập nhật trong lúc render, như ItemDialog)
    setSeen(target);
    if (target) setForm(target.item ? formFromItem(target.item) : blankEvent(target.date));
    setErr("");
    setConfirmDel(false);
  }
  const editing = !!target?.item;
  const set = (p: Partial<EventForm>) => setForm((f) => ({ ...f, ...p }));

  async function run(fn: () => Promise<void>) {
    setBusy(true);
    setErr("");
    try {
      await fn();
      onSaved();
    } catch (e) {
      setErr(viError(e));
    } finally {
      setBusy(false);
    }
  }

  function save() {
    const row = rowFromForm(form);
    if (typeof row === "string") return setErr(row);
    return run(async () => {
      if (target?.item) await updateItem(target.item.id, row);
      else await addItems([{ kind: "event", priority: "normal", ...row }]);
    });
  }

  return (
    <Dialog open={target != null} onClose={onClose} title={editing ? "Sửa sự kiện" : "Thêm sự kiện"}>
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); save(); }}>
        <Field label="Tên sự kiện">
          <Input value={form.title} onChange={(e) => set({ title: e.target.value })} placeholder="Họp bộ môn, hội thảo, coi thi…" autoFocus />
        </Field>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-[1.3fr_1fr_1fr]">
          <div className="col-span-2 sm:col-span-1">
            <Field label="Ngày">
              <Input type="date" value={form.date} onChange={(e) => set({ date: e.target.value })} />
            </Field>
          </div>
          {!form.allDay && (
            <>
              <Field label="Bắt đầu">
                <Input type="time" value={form.start} onChange={(e) => set({ start: e.target.value })} />
              </Field>
              <Field label="Kết thúc">
                <Input type="time" value={form.end} onChange={(e) => set({ end: e.target.value })} />
              </Field>
            </>
          )}
        </div>
        <label className="flex min-h-10 items-center gap-2 text-sm text-slate-300">
          <input type="checkbox" className="h-5 w-5 accent-violet-400" checked={form.allDay} onChange={(e) => set({ allDay: e.target.checked })} />
          Cả ngày
        </label>
        <Field label="Địa điểm / link họp">
          <Input value={form.location} onChange={(e) => set({ location: e.target.value })} />
        </Field>
        <Field label="Ghi chú">
          <Textarea rows={3} value={form.notes} onChange={(e) => set({ notes: e.target.value })} />
        </Field>
        <ErrorText>{err}</ErrorText>
        <div className="flex flex-wrap items-center gap-2">
          {editing &&
            (confirmDel ? (
              <>
                <span className="text-sm text-rose-200">Xoá sự kiện này?</span>
                <Button type="button" variant="danger" disabled={busy} onClick={() => run(() => deleteItem(target!.item!.id))}>Xoá</Button>
                <Button type="button" variant="ghost" onClick={() => setConfirmDel(false)}>Không</Button>
              </>
            ) : (
              <Button type="button" variant="ghost" onClick={() => setConfirmDel(true)}>
                <Trash2 size={15} aria-hidden /> Xoá
              </Button>
            ))}
          <span className="flex-1" />
          <Button type="button" variant="ghost" onClick={onClose}>Huỷ</Button>
          <Button type="submit" disabled={busy}>
            <Check size={16} aria-hidden /> {busy ? "Đang lưu…" : "Lưu"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
