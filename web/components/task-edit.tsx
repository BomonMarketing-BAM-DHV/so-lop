"use client";
// Hộp sửa một việc trong "Việc của tôi": tên, hạn, cả ngày, mức độ, địa điểm / link, ghi chú, danh mục,
// đưa vào báo cáo tháng, lặp lại (0048). Sự kiện / lịch họp dùng EventDialog sẵn có.
import { Check, Repeat as RepeatIcon } from "lucide-react";
import { useState } from "react";
import { fromVNInput, toVNInput, vnDateTime } from "@/lib/datetime";
import { hasRepeat, hasReportColumns, updateItem, type ItemType, type MyItem } from "@/lib/my-items";
import { nextDue, presetKey, REPEAT_PRESETS, repeatLabel, type Repeat, type RepeatFreq } from "@/lib/repeat";
import { viError } from "@/lib/supabase/client";
import { treeOptions } from "@/lib/tree";
import { Button, Dialog, ErrorText, Field, Input, Select, Textarea } from "./ui";

type Form = {
  title: string;
  due: string; // datetime-local giờ VN
  allDay: boolean;
  priority: MyItem["priority"];
  location: string;
  notes: string;
  typeId: string;
  inReport: boolean;
  repeat: Repeat | null;
};

const toForm = (it: MyItem): Form => ({
  title: it.title,
  due: toVNInput(it.starts_at),
  allDay: it.all_day,
  priority: it.priority,
  location: it.location ?? "",
  notes: it.notes ?? "",
  typeId: it.type_id ?? "",
  inReport: it.in_report,
  repeat: it.repeat ?? null,
});

export function TaskEditDialog({ item, types, onClose, onSaved }: { item: MyItem; types: ItemType[]; onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState<Form>(() => toForm(item));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const set = (p: Partial<Form>) => setF((x) => ({ ...x, ...p }));
  const v23 = hasReportColumns();
  const v48 = hasRepeat();
  const due = fromVNInput(f.due);
  const pk = presetKey(f.repeat);
  const preview = f.repeat && due ? nextDue(due, f.repeat) : null;

  async function save() {
    if (!f.title.trim()) return setErr("Nhập tên việc.");
    if (f.repeat && !due) return setErr("Việc lặp lại cần có hạn.");
    setBusy(true);
    setErr("");
    try {
      await updateItem(item.id, {
        title: f.title.trim().slice(0, 300),
        starts_at: due,
        all_day: f.allDay,
        priority: f.priority,
        location: f.location.trim() || null,
        notes: f.notes.trim() || null,
        ...(v23 ? { type_id: f.typeId || null, in_report: f.inReport } : {}),
        ...(v48 ? { repeat: f.repeat } : {}),
      });
      onSaved();
    } catch (e) {
      setErr(viError(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open onClose={onClose} title="Sửa việc">
      <div className="space-y-3">
        <Field label="Tên việc">
          <Input value={f.title} onChange={(e) => set({ title: e.target.value })} autoFocus />
        </Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Hạn chót">
            <div className="flex gap-2">
              <Input type="datetime-local" value={f.due} onChange={(e) => set({ due: e.target.value })} className="min-w-0 flex-1" />
              {f.due && (
                <button type="button" className="shrink-0 rounded-lg px-2 text-xs text-slate-400 hover:bg-white/10" onClick={() => set({ due: "", repeat: null })}>
                  Bỏ hạn
                </button>
              )}
            </div>
          </Field>
          <Field label="Mức độ">
            <Select value={f.priority} onChange={(e) => set({ priority: e.target.value as MyItem["priority"] })}>
              <option value="normal">Bình thường</option>
              <option value="high">Quan trọng</option>
              <option value="urgent">Gấp</option>
            </Select>
          </Field>
        </div>
        {f.due && (
          <label className="flex items-center gap-2 text-sm text-slate-300">
            <input type="checkbox" className="h-4 w-4 accent-cyan-400" checked={f.allDay} onChange={(e) => set({ allDay: e.target.checked })} />
            Hạn cả ngày (không tính giờ)
          </label>
        )}

        {v48 ? (
          <fieldset className="space-y-2 rounded-xl border border-white/10 p-3">
            <legend className="flex items-center gap-1 px-1 text-sm font-medium text-slate-200"><RepeatIcon size={14} aria-hidden /> Lặp lại</legend>
            <div className="grid gap-2 sm:grid-cols-[1fr_auto]">
              <Select
                value={pk}
                disabled={!f.due}
                onChange={(e) => {
                  if (e.target.value === "custom") set({ repeat: { freq: "day", every: 3, until: f.repeat?.until ?? null } });
                  else {
                    const p = REPEAT_PRESETS.find((x) => x.key === e.target.value);
                    set({ repeat: p?.value ? { ...p.value, until: f.repeat?.until ?? null } : null });
                  }
                }}
                aria-label="Cách lặp"
              >
                {REPEAT_PRESETS.map((p) => <option key={p.key} value={p.key}>{p.label}</option>)}
                <option value="custom">Tuỳ chỉnh…</option>
              </Select>
              {f.repeat && (
                <label className="flex items-center gap-2 text-xs text-slate-300">
                  Đến ngày
                  <Input type="date" value={f.repeat.until ?? ""} onChange={(e) => set({ repeat: { ...f.repeat!, until: e.target.value || null } })} className="w-auto" />
                </label>
              )}
            </div>
            {pk === "custom" && f.repeat && (
              <div className="flex flex-wrap items-center gap-2 text-sm text-slate-300">
                Mỗi
                <Input type="number" min={1} max={99} value={f.repeat.every ?? 1} className="w-20" aria-label="Số"
                  onChange={(e) => set({ repeat: { ...f.repeat!, every: Math.max(1, Math.min(99, Number(e.target.value) || 1)) } })} />
                <Select value={f.repeat.freq} className="w-auto" aria-label="Đơn vị" onChange={(e) => set({ repeat: { ...f.repeat!, freq: e.target.value as RepeatFreq } })}>
                  <option value="day">ngày</option>
                  <option value="week">tuần</option>
                  <option value="month">tháng</option>
                </Select>
              </div>
            )}
            <p className="text-xs text-slate-400">
              {!f.due
                ? "Đặt hạn chót trước rồi mới chọn lặp lại."
                : f.repeat
                  ? preview
                    ? `${repeatLabel(f.repeat)}. Tick xong thì sổ lớp tự tạo việc kỳ sau, hạn ${vnDateTime(preview)}.`
                    : `${repeatLabel(f.repeat)}. Kỳ sau đã qua ngày kết thúc, tick xong sẽ không tạo thêm.`
                  : "Tick xong là xong, không tạo việc mới."}
            </p>
          </fieldset>
        ) : (
          <p className="text-xs text-slate-400">Lặp lại việc cần chạy file SQL 2026-12-27-viec-lap-lai.sql trên Supabase.</p>
        )}

        <Field label="Địa điểm / link">
          <Input value={f.location} onChange={(e) => set({ location: e.target.value })} placeholder="Phòng họp, link Google Sheets…" />
        </Field>
        <Field label="Ghi chú">
          <Textarea rows={3} value={f.notes} onChange={(e) => set({ notes: e.target.value })} />
        </Field>
        {v23 && (
          <div className="flex flex-wrap items-center gap-3">
            <Select value={f.typeId} aria-label="Danh mục việc" className="w-auto! max-w-full"
              onChange={(e) => {
                const t = types.find((x) => x.id === e.target.value);
                set({ typeId: e.target.value, inReport: t?.in_report ? true : f.inReport });
              }}>
              <option value="">Chưa phân loại</option>
              {treeOptions(types, f.typeId || null).map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
            </Select>
            <label className="flex items-center gap-2 text-sm text-slate-300">
              <input type="checkbox" className="h-5 w-5 accent-cyan-400" checked={f.inReport} onChange={(e) => set({ inReport: e.target.checked })} />
              Đưa vào báo cáo tháng
            </label>
          </div>
        )}
        <ErrorText>{err}</ErrorText>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>Huỷ</Button>
          <Button onClick={save} disabled={busy}><Check size={16} aria-hidden /> {busy ? "Đang lưu…" : "Lưu"}</Button>
        </div>
      </div>
    </Dialog>
  );
}
