"use client";
// Form trong app (thay Google Forms): giảng viên tạo câu hỏi, sinh viên điền.
// Cấu trúc lưu ở assignments.form_schema: [{id, type, label, required, options}]
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { Button, cx, Input, Select, Textarea } from "./ui";

export type QType = "text" | "textarea" | "choice" | "multi" | "number" | "date";
export type Question = { id: string; type: QType; label: string; required?: boolean; options?: string[] };
export type Answers = Record<string, string | string[] | number | null>;

export const Q_TYPES: { v: QType; label: string }[] = [
  { v: "text", label: "Trả lời ngắn" },
  { v: "textarea", label: "Đoạn văn" },
  { v: "choice", label: "Chọn một" },
  { v: "multi", label: "Chọn nhiều" },
  { v: "number", label: "Số" },
  { v: "date", label: "Ngày" },
];
const hasOptions = (t: QType) => t === "choice" || t === "multi";

function newId(list: Question[]) {
  let i = list.length + 1;
  while (list.some((q) => q.id === `q${i}`)) i++;
  return `q${i}`;
}

/** Kiểm tra câu trả lời theo form: trả về danh sách câu bắt buộc còn thiếu. */
export function missingAnswers(schema: Question[], a: Answers): string[] {
  return schema
    .filter((q) => q.required)
    .filter((q) => {
      const v = a[q.id];
      return v == null || v === "" || (Array.isArray(v) && v.length === 0);
    })
    .map((q) => q.label || q.id);
}

/** Trình tạo câu hỏi cho giảng viên. */
export function FormBuilder({ value, onChange }: { value: Question[]; onChange: (v: Question[]) => void }) {
  const set = (i: number, patch: Partial<Question>) => onChange(value.map((q, j) => (j === i ? { ...q, ...patch } : q)));
  const swap = (i: number, j: number) => {
    if (j < 0 || j >= value.length) return;
    const l = [...value];
    [l[i], l[j]] = [l[j], l[i]];
    onChange(l);
  };
  return (
    <div className="space-y-2">
      {value.map((q, i) => (
        <div key={q.id} className="space-y-2 rounded-xl border border-white/10 bg-white/[0.03] p-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold text-slate-400 tabular-nums">Câu {i + 1}</span>
            <Input value={q.label} onChange={(e) => set(i, { label: e.target.value })} placeholder="Nội dung câu hỏi" className="min-w-48 flex-1" aria-label={`Câu ${i + 1}`} />
            <Select value={q.type} onChange={(e) => set(i, { type: e.target.value as QType, options: hasOptions(e.target.value as QType) ? q.options ?? ["Lựa chọn 1"] : undefined })} className="w-36" aria-label="Loại câu hỏi">
              {Q_TYPES.map((t) => (
                <option key={t.v} value={t.v}>{t.label}</option>
              ))}
            </Select>
          </div>
          {hasOptions(q.type) && (
            <Textarea
              value={(q.options ?? []).join("\n")}
              onChange={(e) => set(i, { options: e.target.value.split("\n") })}
              onBlur={(e) => set(i, { options: e.target.value.split("\n").map((s) => s.trim()).filter(Boolean) })}
              placeholder="Mỗi dòng một lựa chọn"
              className="min-h-16 text-xs"
              aria-label="Các lựa chọn, mỗi dòng một lựa chọn"
            />
          )}
          <div className="flex items-center gap-1">
            <label className="mr-auto flex items-center gap-2 text-xs text-slate-300">
              <input type="checkbox" checked={!!q.required} onChange={(e) => set(i, { required: e.target.checked })} className="accent-cyan-400" /> Bắt buộc
            </label>
            <Button type="button" variant="ghost" className="px-2 py-1" aria-label="Đưa lên" onClick={() => swap(i, i - 1)}><ArrowUp size={14} /></Button>
            <Button type="button" variant="ghost" className="px-2 py-1" aria-label="Đưa xuống" onClick={() => swap(i, i + 1)}><ArrowDown size={14} /></Button>
            <Button type="button" variant="ghost" className="px-2 py-1" aria-label={`Xoá câu ${i + 1}`} onClick={() => onChange(value.filter((_, j) => j !== i))}><Trash2 size={14} /></Button>
          </div>
        </div>
      ))}
      <Button type="button" variant="secondary" onClick={() => onChange([...value, { id: newId(value), type: "text", label: "", required: true }])}>
        <Plus size={16} /> Thêm câu hỏi
      </Button>
    </div>
  );
}

/** Sinh viên điền form. */
export function FormFill({ schema, value, onChange, disabled }: { schema: Question[]; value: Answers; onChange: (a: Answers) => void; disabled?: boolean }) {
  const set = (id: string, v: Answers[string]) => onChange({ ...value, [id]: v });
  return (
    <div className="space-y-4">
      {schema.map((q, i) => {
        const v = value[q.id];
        const label = (
          <span className="text-sm font-medium text-slate-100">
            {i + 1}. {q.label}
            {q.required && <span className="text-rose-300" aria-label="bắt buộc"> *</span>}
          </span>
        );
        if (q.type === "choice" || q.type === "multi") {
          const arr = Array.isArray(v) ? v : v ? [String(v)] : [];
          return (
            <fieldset key={q.id} className="space-y-1.5" disabled={disabled}>
              <legend className="mb-1">{label}</legend>
              {(q.options ?? []).map((o) => (
                <label key={o} className={cx("flex items-center gap-2 rounded-xl px-3 py-2 text-sm ring-1 ring-inset", arr.includes(o) ? "bg-cyan-400/10 ring-cyan-300/40" : "ring-white/10")}>
                  <input
                    type={q.type === "choice" ? "radio" : "checkbox"}
                    name={q.id}
                    checked={arr.includes(o)}
                    onChange={(e) =>
                      q.type === "choice" ? set(q.id, o) : set(q.id, e.target.checked ? [...arr, o] : arr.filter((x) => x !== o))
                    }
                    className="h-4 w-4 accent-cyan-400"
                  />
                  {o}
                </label>
              ))}
            </fieldset>
          );
        }
        return (
          <label key={q.id} className="block space-y-1.5">
            {label}
            {q.type === "textarea" ? (
              <Textarea value={String(v ?? "")} onChange={(e) => set(q.id, e.target.value)} disabled={disabled} required={q.required} />
            ) : (
              <Input
                type={q.type === "number" ? "number" : q.type === "date" ? "date" : "text"}
                inputMode={q.type === "number" ? "decimal" : undefined}
                value={v == null ? "" : String(v)}
                onChange={(e) => set(q.id, q.type === "number" ? (e.target.value === "" ? null : Number(e.target.value)) : e.target.value)}
                disabled={disabled}
                required={q.required}
              />
            )}
          </label>
        );
      })}
    </div>
  );
}

/** Xem câu trả lời (giảng viên / sinh viên xem lại). */
export function FormAnswers({ schema, answers }: { schema: Question[]; answers: Answers | null }) {
  if (!answers) return <p className="text-sm text-slate-400">Chưa có câu trả lời.</p>;
  return (
    <dl className="space-y-3 text-sm">
      {schema.map((q, i) => {
        const v = answers[q.id];
        return (
          <div key={q.id}>
            <dt className="text-slate-400">{i + 1}. {q.label}</dt>
            <dd className="mt-0.5 whitespace-pre-wrap text-slate-50">{v == null || v === "" ? "—" : Array.isArray(v) ? v.join(", ") : String(v)}</dd>
          </div>
        );
      })}
    </dl>
  );
}
