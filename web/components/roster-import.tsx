"use client";
import { FileSpreadsheet, Sparkles } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { aiEnabled, postAi, type AiFile } from "@/lib/ai-client";
import { detectColumns, extractRoster, type Cell, type ColumnMap, type RosterRow } from "@/lib/import/normalize";
import { readSheetRows } from "@/lib/import/parse-xlsx";
import { sb, viError } from "@/lib/supabase/client";
import { AiCapture } from "./ai-capture";
import { Badge, Button, cx, ErrorText, GlowDropzone, Notice } from "./ui";
import { Xh } from "./xh";

type Result = { added: number; existed: number; invalid: number };

/** Kéo thả file Excel/CSV → tự nhận cột → xem trước lỗi/trùng → gọi import_roster. */
export function RosterImport({ classId, existingCodes, onDone }: { classId: string; existingCodes: string[]; onDone?: (r: Result) => void }) {
  const [fileName, setFileName] = useState("");
  const [sheets, setSheets] = useState<{ sheet: string; rows: Cell[][] }[]>([]);
  const [sheetIdx, setSheetIdx] = useState(0);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const [mode, setMode] = useState<"file" | "ai">("file");
  const [ai, setAi] = useState(false);
  const [aiBusy, setAiBusy] = useState(false);
  useEffect(() => {
    aiEnabled().then(setAi);
  }, []);

  const current = sheets[sheetIdx];
  const map: ColumnMap | null = useMemo(() => (current ? detectColumns(current.rows) : null), [current]);
  const rows: RosterRow[] = useMemo(() => (current && map ? extractRoster(current.rows, map, existingCodes) : []), [current, map, existingCodes]);
  const ok = rows.filter((r) => !r.problem);
  const bad = rows.filter((r) => r.problem);

  async function load(file: File) {
    setErr("");
    setResult(null);
    setFileName(file.name);
    try {
      const all = await readSheetRows(file);
      setSheets(all);
      const first = all.findIndex((s) => detectColumns(s.rows));
      setSheetIdx(first < 0 ? 0 : first);
      if (first < 0) setErr("Không tìm thấy cột MSSV và Họ tên trong file. Dòng tiêu đề cần có chữ \"MSSV\" (hoặc \"Mã SV\") và \"Họ và tên\" (hoặc \"Họ lót\" + \"Tên\").");
    } catch (e) {
      setSheets([]);
      setErr("Không đọc được file: " + viError(e));
    }
  }

  // Ảnh chụp / PDF → AI chép MSSV + họ tên → đưa vào đúng bảng xem trước như file Excel
  async function readAi(input: { text: string; file: AiFile | null }) {
    setAiBusy(true);
    setErr("");
    setResult(null);
    try {
      const r = await postAi<{ students: { student_code: string; full_name: string; phone: string | null }[] }>("/api/ai/roster",
        { text: input.text, file: input.file && { mime: input.file.mime, base64: input.file.base64 } });
      if (!r.students.length) throw new Error("AI không thấy sinh viên nào trong ảnh / file. Thử ảnh rõ hơn, chụp thẳng, mỗi lần 1 trang.");
      setFileName(input.file?.name ?? "Ảnh / chữ dán vào");
      setSheets([{ sheet: "AI đọc", rows: [["MSSV", "Họ và tên", "SĐT"], ...r.students.map((x) => [x.student_code, x.full_name, x.phone ?? ""])] }]);
      setSheetIdx(0);
    } catch (e) {
      setErr(viError(e));
    } finally {
      setAiBusy(false);
    }
  }

  async function doImport() {
    setBusy(true);
    setErr("");
    try {
      // Không lưu email sinh viên (thầy chốt 08/12/2026): chỉ MSSV, họ tên, SĐT
      const payload = ok.map(({ mssv, ho_ten, sdt }) => ({ mssv, ho_ten, sdt }));
      const { data, error } = await sb().rpc("import_roster", { p_class: classId, p_rows: payload });
      if (error) throw error;
      const r = (Array.isArray(data) ? data[0] : data) as Result;
      setResult(r);
      onDone?.(r);
    } catch (e) {
      setErr(viError(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3">
      {ai && (
        <div className="mirror flex w-fit rounded-xl p-0.5 text-sm" role="tablist" aria-label="Nhập danh sách từ">
          <button role="tab" aria-selected={mode === "file"} onClick={() => setMode("file")}
            className={cx("flex min-h-9 items-center gap-1.5 rounded-lg px-3", mode === "file" ? "bg-violet-500/30 text-violet-50" : "text-slate-300")}><FileSpreadsheet size={14} aria-hidden /> File Excel / CSV</button>
          <button role="tab" aria-selected={mode === "ai"} onClick={() => setMode("ai")}
            className={cx("flex min-h-9 items-center gap-1.5 rounded-lg px-3", mode === "ai" ? "bg-violet-500/30 text-violet-50" : "text-slate-300")}><Sparkles size={14} aria-hidden /> Ảnh chụp / PDF (AI)</button>
        </div>
      )}
      {mode === "ai" && ai ? (
        <div className="space-y-2">
          <p className="rounded-xl border border-amber-300/30 bg-amber-400/[0.08] px-3 py-2 text-xs text-amber-100">
            Ảnh / file sẽ được gửi lên <b>Gemini (Google)</b> để đọc MSSV và họ tên sinh viên. Gói miễn phí của Google có thể dùng dữ liệu gửi lên để cải tiến dịch vụ.
            App không lưu ảnh; chỉ nhập những dòng <Xh /> xem lại và bấm nhập ở bước sau. Không lấy email, ngày sinh.
          </p>
          <AiCapture rows={2} busy={aiBusy} onSubmit={readAi} submitLabel="Đọc danh sách"
            placeholder="Chọn / dán ảnh chụp danh sách lớp hoặc file PDF (mỗi lần 1–2 trang cho chính xác). Có thể dán chữ chép từ trang đào tạo vào đây." />
        </div>
      ) : (
        <GlowDropzone
          accept=".xlsx,.xls,.csv"
          onFiles={(f) => load(f[0])}
          title={fileName || "Kéo thả file danh sách vào đây, hoặc bấm để chọn"}
          hint="Excel (.xlsx, .xls) hoặc .csv. Cần có cột MSSV và Họ tên."
        />
      )}

      {sheets.length > 1 && (
        <div className="flex flex-wrap gap-2 text-sm">
          <span className="text-slate-400">Trang tính:</span>
          {sheets.map((s, i) => (
            <button key={s.sheet} onClick={() => setSheetIdx(i)} className={cx("rounded-lg px-2 py-0.5", i === sheetIdx ? "bg-violet-500/30 text-violet-50 ring-1 ring-violet-300/40" : "bg-white/[0.06] text-slate-200")}>
              {s.sheet}
            </button>
          ))}
        </div>
      )}

      <ErrorText>{err}</ErrorText>

      {rows.length > 0 && !result && (
        <>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <Badge tone="green">{ok.length} bạn sẽ được thêm</Badge>
            {bad.length > 0 && <Badge tone="amber">{bad.length} dòng bỏ qua</Badge>}
          </div>
          <div className="max-h-72 overflow-auto rounded-xl border border-white/10 bg-galaxy-panel/80">
            <table className="w-full min-w-[26rem] text-sm">
              <thead className="sticky top-0 bg-galaxy-panel text-left text-xs text-slate-300">
                <tr>
                  <th className="px-2 py-1.5">Dòng</th>
                  <th className="px-2 py-1.5">MSSV</th>
                  <th className="px-2 py-1.5">Họ tên</th>
                  <th className="px-2 py-1.5">Ghi chú</th>
                </tr>
              </thead>
              <tbody>
                {[...bad, ...ok].slice(0, 300).map((r) => (
                  <tr key={r.line} className={cx("border-t border-white/[0.06]", r.problem && "bg-amber-400/[0.08]")}>
                    <td className="px-2 py-1 text-slate-400">{r.line}</td>
                    <td className="px-2 py-1 font-mono">{r.mssv}</td>
                    <td className="px-2 py-1">{r.ho_ten}</td>
                    <td className="px-2 py-1 text-amber-200">{r.problem}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Button onClick={doImport} disabled={busy || ok.length === 0}>
            {busy ? "Đang nhập…" : `Nhập ${ok.length} sinh viên`}
          </Button>
        </>
      )}

      {result && (
        <Notice>
          Đã thêm {result.added} sinh viên{result.existed ? `, ${result.existed} bạn đã có sẵn trong lớp` : ""}.
        </Notice>
      )}
    </div>
  );
}
