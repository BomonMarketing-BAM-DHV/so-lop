"use client";
// Các ca học cố định mỗi tuần (thứ, tiết, giờ, phòng): dùng khi tạo lớp và ở Cài đặt lớp.
import { Plus, Trash2 } from "lucide-react";
import { WEEKDAYS, type ScheduleSlot } from "@/lib/schedule";
import { Button, Input, Select } from "./ui";

export function SlotRows({ slots, setSlots }: { slots: ScheduleSlot[]; setSlots: (s: ScheduleSlot[]) => void }) {
  const set = (i: number, patch: Partial<ScheduleSlot>) => setSlots(slots.map((s, j) => (j === i ? { ...s, ...patch } : s)));
  return (
    <>
      {slots.map((s, i) => (
        <div key={i} className="grid grid-cols-12 items-end gap-2 rounded-xl border border-white/10 bg-white/[0.03] p-2">
          <label className="col-span-6 text-xs text-slate-400 sm:col-span-2">
            Thứ
            <Select value={s.weekday} onChange={(e) => set(i, { weekday: Number(e.target.value) })} aria-label={`Thứ, ca ${i + 1}`}>
              {WEEKDAYS.map((w) => (
                <option key={w.v} value={w.v}>{w.label === "CN" ? "Chủ nhật" : `Thứ ${w.label.slice(1)}`}</option>
              ))}
            </Select>
          </label>
          <label className="col-span-6 text-xs text-slate-400 sm:col-span-2">
            Tiết từ–đến
            <div className="flex items-center gap-1">
              <Input type="number" min={1} max={16} value={s.period_from ?? ""} aria-label={`Tiết bắt đầu, ca ${i + 1}`}
                onChange={(e) => set(i, { period_from: e.target.value ? Number(e.target.value) : null })} className="px-2" />
              <Input type="number" min={1} max={16} value={s.period_to ?? ""} aria-label={`Tiết kết thúc, ca ${i + 1}`}
                onChange={(e) => set(i, { period_to: e.target.value ? Number(e.target.value) : null })} className="px-2" />
            </div>
          </label>
          <label className="col-span-12 text-xs text-slate-400 sm:col-span-4">
            Giờ (tuỳ chọn)
            <div className="flex items-center gap-1">
              <Input type="time" value={s.start_time ?? ""} aria-label={`Giờ bắt đầu, ca ${i + 1}`} onChange={(e) => set(i, { start_time: e.target.value })} className="px-2" />
              <Input type="time" value={s.end_time ?? ""} aria-label={`Giờ kết thúc, ca ${i + 1}`} onChange={(e) => set(i, { end_time: e.target.value })} className="px-2" />
            </div>
          </label>
          <label className="col-span-10 text-xs text-slate-400 sm:col-span-3">
            Phòng
            <Input value={s.room} placeholder="A.201" aria-label={`Phòng, ca ${i + 1}`} onChange={(e) => set(i, { room: e.target.value })} />
          </label>
          <div className="col-span-2 flex justify-end sm:col-span-1">
            <Button variant="ghost" className="px-2" aria-label={`Xoá ca ${i + 1}`} onClick={() => setSlots(slots.filter((_, j) => j !== i))}>
              <Trash2 size={16} />
            </Button>
          </div>
        </div>
      ))}
      <Button variant="secondary" onClick={() => setSlots([...slots, { weekday: 4, period_from: 1, period_to: 4, start_time: "", end_time: "", room: slots.at(-1)?.room ?? "" }])}>
        <Plus size={16} /> Thêm ca học trong tuần
      </Button>
    </>
  );
}
