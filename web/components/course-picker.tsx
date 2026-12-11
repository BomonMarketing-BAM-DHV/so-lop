"use client";
// Chọn môn từ Chương trình đào tạo (0015): chọn CTĐT → chọn môn → tự điền mã, tên, tín chỉ.
// Không có CTĐT nào (chưa nhập, hoặc GV không thuộc bộ môn) thì không hiện gì.
import { BookOpen } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { sb } from "@/lib/supabase/client";
import { Select } from "./ui";

export type CatalogCourse = {
  program_id: string; program_name: string; program_code: string | null; cohort: string | null; department_id: string;
  course_code: string | null; course_name: string; credits: number | null; semester_no: number | null; kind: string | null;
};

const LAST = "solop.ctdt.pick";

let cache: Promise<CatalogCourse[]> | null = null;
/** Danh sách môn trong mọi CTĐT mình thấy được (nhớ trong phiên). */
export function loadCatalog(): Promise<CatalogCourse[]> {
  cache ??= Promise.resolve(sb().rpc("my_program_courses")).then(({ data }) => (data ?? []) as CatalogCourse[]);
  return cache;
}
const norm = (s: string | null | undefined) => (s ?? "").normalize("NFC").trim().toLowerCase().replace(/\s+/g, " ");

/** So mã + tên môn với CTĐT: trả câu cảnh báo, hoặc "" nếu khớp / chưa có CTĐT. */
export function catalogMismatch(all: CatalogCourse[], code: string, name: string): string {
  const c = code.trim().toUpperCase();
  if (!all.length || (!c && !name.trim())) return "";
  const byCode = all.filter((x) => (x.course_code ?? "").toUpperCase() === c && c);
  if (byCode.length) {
    if (name.trim() && !byCode.some((x) => norm(x.course_name) === norm(name))) return `Mã ${c} trong CTĐT là môn “${byCode[0].course_name}”, khác tên đang nhập.`;
    return "";
  }
  const byName = all.find((x) => norm(x.course_name) === norm(name));
  if (byName?.course_code) return `Môn “${byName.course_name}” trong CTĐT có mã ${byName.course_code}${c ? `, không phải ${c}` : ""}.`;
  if (c) return `Mã ${c} không có trong chương trình đào tạo nào của bộ môn. Kiểm tra lại nếu gõ nhầm.`;
  return "";
}

/** Dòng cảnh báo vàng khi mã / tên môn lệch CTĐT. */
export function CatalogWarning({ code, name }: { code: string; name: string }) {
  const [all, setAll] = useState<CatalogCourse[]>([]);
  useEffect(() => {
    let alive = true;
    loadCatalog().then((l) => alive && setAll(l));
    return () => {
      alive = false;
    };
  }, []);
  const msg = catalogMismatch(all, code, name);
  return msg ? <p role="status" className="text-xs text-amber-200">⚠ {msg}</p> : null;
}

export function CoursePicker({ departmentId, onPick }: { departmentId?: string; onPick: (c: CatalogCourse) => void }) {
  const [all, setAll] = useState<CatalogCourse[] | null>(null);
  const [prog, setProg] = useState("");
  useEffect(() => {
    loadCatalog().then((data) => {
      const list = data.filter((c) => !departmentId || c.department_id === departmentId);
      setAll(list);
      const last = localStorage.getItem(LAST) ?? "";
      setProg(list.some((c) => c.program_id === last) ? last : (list[0]?.program_id ?? ""));
    });
  }, [departmentId]);
  const programs = useMemo(() => {
    const m = new Map<string, string>();
    for (const c of all ?? []) m.set(c.program_id, [c.program_code, c.program_name, c.cohort].filter(Boolean).join(" · "));
    return [...m.entries()];
  }, [all]);
  const bySem = useMemo(() => {
    const m = new Map<number | null, CatalogCourse[]>();
    for (const c of all ?? []) if (c.program_id === prog) m.set(c.semester_no, [...(m.get(c.semester_no) ?? []), c]);
    return [...m.entries()];
  }, [all, prog]);

  if (!all?.length) return null;
  const list = bySem.flatMap(([, l]) => l);
  return (
    <div className="space-y-1.5 rounded-xl border border-violet-400/25 bg-violet-500/[0.06] p-2.5">
      <p className="flex items-center gap-1.5 text-xs font-medium text-violet-200"><BookOpen size={13} aria-hidden /> Chọn từ chương trình đào tạo (tự điền mã, tên, tín chỉ)</p>
      <div className="grid gap-2 sm:grid-cols-[minmax(0,14rem)_1fr]">
        {programs.length > 1 ? (
          <Select value={prog} onChange={(e) => { setProg(e.target.value); localStorage.setItem(LAST, e.target.value); }} aria-label="Chương trình đào tạo">
            {programs.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
          </Select>
        ) : (
          <span className="self-center truncate text-sm text-slate-300">{programs[0]?.[1]}</span>
        )}
        <Select value="" onChange={(e) => { const c = list[Number(e.target.value)]; if (c) onPick(c); }} aria-label="Chọn môn trong chương trình">
          <option value="">— Chọn môn —</option>
          {bySem.map(([sem, l]) => (
            <optgroup key={sem ?? "x"} label={sem ? `Học kỳ ${sem}` : "Chưa xếp học kỳ"}>
              {l.map((c) => (
                <option key={`${c.course_code}-${c.course_name}`} value={list.indexOf(c)}>
                  {[c.course_code, c.course_name].filter(Boolean).join(" – ")}{c.credits ? ` (${c.credits} TC)` : ""}
                </option>
              ))}
            </optgroup>
          ))}
        </Select>
      </div>
    </div>
  );
}
