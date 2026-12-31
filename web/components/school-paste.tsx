"use client";
// "Đưa điểm sang cổng trường": dán cột MSSV từ LMS / trang đào tạo / file mẫu của trường,
// nhận lại cột điểm đúng thứ tự đó để dán ngược. Chỉ chạy trên trình duyệt, không gửi gì đi.
import { Check, ClipboardCopy, FileSpreadsheet, Upload } from "lucide-react";
import { useMemo, useState } from "react";
import { copyText } from "@/lib/zalo";
import {
  cellValue,
  exportMatched,
  fileToText,
  matchPasted,
  outputText,
  SCORE_LABEL,
  SCORE_SHORT,
  summary,
  type ClassScore,
  type OutOpts,
  type ScoreKey,
} from "@/lib/school-paste";
import { Badge, Button, cx, Dialog, ErrorText, Field, Select, Textarea } from "./ui";
import { Xh } from "./xh";

const KEYS: ScoreKey[] = ["gk", "ck", "tx", "tt", "bt"];
const PREF = "so-lop:school-paste";

function loadOpts(): OutOpts {
  const base: OutOpts = { cols: ["gk"], digits: 1, sep: ",", banned: "keep" };
  try {
    const raw = typeof window !== "undefined" ? localStorage.getItem(PREF) : null;
    return raw ? { ...base, ...JSON.parse(raw) } : base;
  } catch {
    return base;
  }
}

export function SchoolPasteDialog({ open, onClose, list, sectionCode }: { open: boolean; onClose: () => void; list: ClassScore[]; sectionCode: string }) {
  const [text, setText] = useState("");
  const [opts, setOptsRaw] = useState<OutOpts>(loadOpts);
  const [copied, setCopied] = useState<"" | "col" | "pair">("");
  const [manual, setManual] = useState<string | null>(null);
  const [err, setErr] = useState("");
  const setOpts = (p: Partial<OutOpts>) =>
    setOptsRaw((o) => {
      const next = { ...o, ...p };
      try {
        localStorage.setItem(PREF, JSON.stringify(next));
      } catch {}
      return next;
    });
  const m = useMemo(() => (text.trim() ? matchPasted(text, list) : null), [text, list]);
  const sum = m ? summary(m) : null;

  async function copy(kind: "col" | "pair") {
    if (!m) return;
    const t = outputText(m, opts, kind === "pair");
    if (await copyText(t)) {
      setManual(null);
      setCopied(kind);
      setTimeout(() => setCopied(""), 2500);
    } else setManual(t);
  }

  async function readFile(f: File | undefined) {
    if (!f) return;
    setErr("");
    try {
      setText(await fileToText(f));
    } catch {
      setErr("Không đọc được file này. Hãy mở file, chép cột MSSV rồi dán vào ô bên dưới.");
    }
  }

  const toggleCol = (k: ScoreKey) => {
    const has = opts.cols.includes(k);
    const cols = has ? opts.cols.filter((x) => x !== k) : KEYS.filter((x) => x === k || opts.cols.includes(x));
    if (cols.length) setOpts({ cols });
  };

  return (
    <Dialog open={open} onClose={onClose} title="Đưa điểm sang cổng trường" wide>
      <div className="space-y-4">
        <p className="text-sm text-slate-300">
          Chép cột MSSV (hoặc cả bảng) từ LMS, trang đào tạo hay file mẫu Excel của trường rồi dán vào đây. Sổ lớp trả lại cột điểm{" "}
          <b>đúng thứ tự danh sách bên trường</b> để <Xh /> dán ngược vào, không phải dò từng dòng.
        </p>

        <div className="space-y-2">
          <Textarea
            rows={5}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={"Dán ở đây, ví dụ:\n2205MK0001\n2205MK0002\n…"}
            aria-label="Danh sách MSSV theo thứ tự của trường"
            className="font-mono text-xs"
          />
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
            <label className="inline-flex cursor-pointer items-center gap-1 rounded-lg px-2 py-1 text-cyan-300 ring-1 ring-white/15 hover:bg-white/[0.06]">
              <Upload size={13} aria-hidden /> Hoặc chọn file Excel / CSV của trường
              <input type="file" accept=".xlsx,.xls,.csv" className="sr-only" onChange={(e) => readFile(e.target.files?.[0])} />
            </label>
            {text && (
              <button className="rounded-lg px-2 py-1 hover:bg-white/[0.06]" onClick={() => setText("")}>
                Xoá ô dán
              </button>
            )}
          </div>
          <ErrorText>{err}</ErrorText>
        </div>

        <fieldset className="grid gap-3 rounded-xl border border-white/10 p-3 sm:grid-cols-[1fr_auto_auto_auto]">
          <legend className="px-1 text-sm font-medium text-slate-200">Cột điểm cần đưa sang</legend>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Chọn cột điểm">
            {KEYS.map((k) => {
              const on = opts.cols.includes(k);
              return (
                <button
                  key={k}
                  type="button"
                  aria-pressed={on}
                  onClick={() => toggleCol(k)}
                  className={cx(
                    "min-h-9 rounded-full px-3 text-xs ring-1 ring-inset",
                    on ? "bg-cyan-500/15 font-semibold text-cyan-50 ring-cyan-400" : "text-slate-300 ring-white/20 hover:bg-white/[0.06]",
                  )}
                >
                  {SCORE_LABEL[k]}
                </button>
              );
            })}
          </div>
          <Field label="Làm tròn">
            <Select value={opts.digits ?? ""} onChange={(e) => setOpts({ digits: e.target.value ? (Number(e.target.value) as 1 | 2) : null })}>
              <option value="1">1 chữ số</option>
              <option value="2">2 chữ số</option>
              <option value="">Như Bảng điểm</option>
            </Select>
          </Field>
          <Field label="Dấu thập phân">
            <Select value={opts.sep} onChange={(e) => setOpts({ sep: e.target.value as "," | "." })}>
              <option value=",">Phẩy (8,5)</option>
              <option value=".">Chấm (8.5)</option>
            </Select>
          </Field>
          <Field label="CK của bạn cấm thi">
            <Select value={opts.banned} onChange={(e) => setOpts({ banned: e.target.value as OutOpts["banned"] })} disabled={!opts.cols.includes("ck")}>
              <option value="keep">Giữ điểm</option>
              <option value="empty">Để trống</option>
              <option value="zero">Ghi 0</option>
            </Select>
          </Field>
        </fieldset>

        {m && sum && (
          <>
            <div className="flex flex-wrap gap-2 text-sm" aria-live="polite">
              <Badge tone="green">{sum.ok} dòng khớp</Badge>
              {sum.unknown > 0 && <Badge tone="amber">{sum.unknown} MSSV không có trong lớp</Badge>}
              {sum.dup > 0 && <Badge tone="amber">{sum.dup} MSSV lặp lại</Badge>}
              {sum.blank > 0 && <Badge>{sum.blank} dòng không có MSSV (để trống)</Badge>}
              {sum.missing > 0 && <Badge tone="red">{sum.missing} bạn trong lớp chưa có trong danh sách trường</Badge>}
              {m.skippedHeader > 0 && <span className="self-center text-xs text-slate-400">Bỏ {m.skippedHeader} dòng tiêu đề ở đầu.</span>}
            </div>

            <div className="flex flex-wrap gap-2">
              <Button onClick={() => copy("col")} disabled={sum.ok === 0}>
                {copied === "col" ? <Check size={16} aria-hidden /> : <ClipboardCopy size={16} aria-hidden />}
                {copied === "col" ? "Đã chép, dán vào ô điểm đầu tiên" : `Chép cột ${opts.cols.map((k) => SCORE_SHORT[k]).join(" + ")}`}
              </Button>
              <Button variant="secondary" onClick={() => copy("pair")} disabled={sum.ok === 0} title="Có dòng tiêu đề MSSV, dùng cho chức năng dán / nhập từ bảng tính của LMS">
                {copied === "pair" ? <Check size={16} aria-hidden /> : <ClipboardCopy size={16} aria-hidden />}
                {copied === "pair" ? "Đã chép" : "Chép kèm MSSV"}
              </Button>
              <Button variant="ghost" onClick={() => exportMatched(m, opts, sectionCode)} disabled={sum.ok === 0}>
                <FileSpreadsheet size={16} aria-hidden /> Tải Excel đối chiếu
              </Button>
            </div>
            {manual != null && (
              <textarea readOnly value={manual} rows={6} onFocus={(e) => e.target.select()} aria-label="Cột điểm để tự chép" className="w-full rounded-xl border border-white/20 bg-white/[0.04] p-2 font-mono text-xs" />
            )}

            <div className="max-h-[40dvh] overflow-auto rounded-xl border border-white/10">
              <table className="w-full text-sm">
                <thead className="sticky top-0 bg-galaxy-panel text-left text-xs text-slate-300">
                  <tr>
                    <th className="w-10 px-2 py-1.5 text-right">#</th>
                    <th className="px-2 py-1.5">MSSV</th>
                    <th className="px-2 py-1.5">Họ tên</th>
                    {opts.cols.map((k) => (
                      <th key={k} className="px-2 py-1.5 text-right">{SCORE_SHORT[k]}</th>
                    ))}
                    <th className="px-2 py-1.5">Ghi chú</th>
                  </tr>
                </thead>
                <tbody>
                  {m.rows.map((r, i) => (
                    <tr key={i} className={cx("border-t border-white/[0.06]", r.kind !== "ok" && "bg-amber-400/[0.06]")}>
                      <td className="px-2 py-1 text-right text-xs text-slate-400 tabular-nums">{i + 1}</td>
                      <td className="px-2 py-1 font-mono text-xs">{r.kind === "blank" ? "" : r.code}</td>
                      <td className="px-2 py-1">{r.kind === "ok" ? r.s.name : ""}</td>
                      {opts.cols.map((k) => (
                        <td key={k} className="px-2 py-1 text-right tabular-nums">{r.kind === "ok" ? cellValue(r.s, k, opts) || "—" : ""}</td>
                      ))}
                      <td className="px-2 py-1 text-xs text-amber-200">
                        {r.kind === "unknown" ? "Không có trong lớp" : r.kind === "blank" ? "Dòng không có MSSV" : [r.dup && "Lặp lại", r.s.banned && "Cấm thi"].filter(Boolean).join(", ")}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {m.missing.length > 0 && (
              <details className="rounded-xl border border-rose-400/30 p-3 text-sm">
                <summary className="cursor-pointer text-rose-200">{m.missing.length} bạn có trong Sổ lớp nhưng không có trong danh sách trường</summary>
                <ul className="mt-2 grid gap-1 text-xs text-slate-300 sm:grid-cols-2">
                  {m.missing.map((s) => (
                    <li key={s.mssv}>
                      <span className="font-mono">{s.mssv}</span> · {s.name}
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </>
        )}
        <p className="text-xs text-slate-400">
          Dòng không khớp được để trống để cột điểm không lệch hàng. Mọi việc chạy ngay trên máy, không gửi danh sách đi đâu.
        </p>
      </div>
    </Dialog>
  );
}
