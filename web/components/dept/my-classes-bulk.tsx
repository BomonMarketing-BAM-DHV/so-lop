"use client";
// "Tạo các lớp của tôi": lớp được phân công cho mình mà chưa có trong Sổ lớp → tạo hàng loạt (môn, mã lớp, trường,
// học kỳ, lịch học, ngày thi điền sẵn từ phân công). Mỗi lớp 15 buổi; sửa sau ở Cài đặt lớp.
import { BookPlus, Check, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { slotsLabel } from "@/lib/assignment-ai";
import { createFromPrefill, fetchPrefills, termParts } from "@/lib/class-setup";
import type { Section } from "@/lib/dept";
import { sb, viError } from "@/lib/supabase/client";
import { Button, Dialog, ErrorText, Notice } from "../ui";

type Status = { state: "wait" | "ok" | "err"; msg?: string; classId?: string };

export function CreateMyClassesButton({ sections, termName, school, label }: {
  sections: (Section & { schedule?: Parameters<typeof slotsLabel>[0] })[]; termName: string; school: string; label: (s: Section) => string;
}) {
  const [linked, setLinked] = useState<Set<string> | null>(null);
  const [open, setOpen] = useState(false);
  const ids = sections.map((s) => s.id).join(",");

  useEffect(() => {
    if (!ids) return;
    let alive = true;
    sb().from("classes").select("dept_section_id").in("dept_section_id", ids.split(",")).then(({ data, error }) => {
      if (alive) setLinked(new Set(error ? [] : (data ?? []).map((r) => r.dept_section_id as string)));
    });
    return () => {
      alive = false;
    };
  }, [ids, open]);

  const todo = linked ? sections.filter((s) => !linked.has(s.id)) : [];
  if (!todo.length && !open) return null;
  return (
    <>
      <Button onClick={() => setOpen(true)}><BookPlus size={15} aria-hidden /> Tạo {todo.length} lớp của tôi trong Sổ lớp</Button>
      {open && <BulkDialog todo={todo} termName={termName} school={school} label={label} onClose={() => setOpen(false)} />}
    </>
  );
}

function BulkDialog({ todo, termName, school, label, onClose }: {
  todo: (Section & { schedule?: Parameters<typeof slotsLabel>[0] })[]; termName: string; school: string; label: (s: Section) => string; onClose: () => void;
}) {
  const [pick, setPick] = useState(() => new Set(todo.map((s) => s.id)));
  const [status, setStatus] = useState<Record<string, Status>>({});
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const { year, term } = termParts(termName);
  const done = Object.values(status).filter((x) => x.state === "ok").length;

  async function run() {
    setBusy(true);
    setErr("");
    try {
      const list = await fetchPrefills(todo.filter((s) => pick.has(s.id)).map((s) => s.id));
      for (const p of list) {
        setStatus((m) => ({ ...m, [p.deptSectionId]: { state: "wait" } }));
        try {
          const id = await createFromPrefill(p, { school, yearName: year, term });
          setStatus((m) => ({ ...m, [p.deptSectionId]: { state: "ok", classId: id } }));
        } catch (e) {
          setStatus((m) => ({ ...m, [p.deptSectionId]: { state: "err", msg: viError(e) } }));
        }
      }
    } catch (e) {
      setErr(viError(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open wide onClose={onClose} title="Tạo các lớp được phân công trong Sổ lớp của tôi">
      <div className="space-y-3">
        <p className="text-sm text-slate-300">
          Học kỳ <b>{year || "?"} {term || "?"}</b>{school ? ` · ${school}` : ""}. Mỗi lớp có 15 buổi; lịch học và ngày thi lấy từ phân công (sửa sau ở Cài đặt lớp).
        </p>
        <ul className="space-y-1.5">
          {todo.map((s) => {
            const st = status[s.id];
            return (
              <li key={s.id} className="flex items-start gap-2 rounded-xl bg-white/[0.04] px-3 py-2 text-sm ring-1 ring-white/10">
                <input type="checkbox" className="mt-1 h-4 w-4 accent-cyan-400" disabled={busy || !!st} checked={pick.has(s.id)} aria-label={`Tạo lớp ${s.section_code}`}
                  onChange={(e) => setPick((x) => { const t = new Set(x); if (e.target.checked) t.add(s.id); else t.delete(s.id); return t; })} />
                <div className="min-w-0 flex-1">
                  <div><b className="font-mono text-cyan-100">{s.section_code}</b> · {label(s)}</div>
                  <div className="text-xs text-slate-400">{slotsLabel(s.schedule) || "Chưa có lịch học: tạo xong vào Cài đặt lớp để xếp lịch."}</div>
                  {st?.state === "err" && <p className="text-xs text-rose-300">Không tạo được: {st.msg}</p>}
                </div>
                {st?.state === "wait" && <span className="text-xs text-slate-400">Đang tạo…</span>}
                {st?.state === "ok" && <Link href={`/lop/${st.classId}`} className="inline-flex items-center gap-1 text-xs text-emerald-300 hover:underline"><Check size={13} /> Đã tạo · Mở</Link>}
                {st?.state === "err" && <X size={14} className="text-rose-300" aria-label="Lỗi" />}
              </li>
            );
          })}
        </ul>
        {done > 0 && !busy && <Notice>Đã tạo {done} lớp. Vào từng lớp để nhập danh sách sinh viên.</Notice>}
        <ErrorText>{err}</ErrorText>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>Đóng</Button>
          {!Object.keys(status).length && <Button onClick={run} disabled={busy || pick.size === 0}><BookPlus size={15} /> {busy ? "Đang tạo…" : `Tạo ${pick.size} lớp`}</Button>}
        </div>
      </div>
    </Dialog>
  );
}
