"use client";
// Dạy thay (0037). Trang /day-thay: buổi tôi dạy thay (mở danh sách lớp, điểm danh 1 chạm, ghi nội dung buổi),
// buổi tôi nhờ người khác (huỷ được), tổng số tiết để kê khai + xuất Excel.
// Người dạy thay không mở được lớp của người nhờ: mọi thao tác đi qua hàm sub_* chỉ cho đúng buổi được nhờ.
import { ArrowLeftRight, CheckCheck, Download, Users, X } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { shortDate, slotText, todayVN } from "@/lib/schedule";
import { viError } from "@/lib/supabase/client";
import {
  clearSubstitute, fetchRoster, fetchSubstitutions, markAttendance, periodsOf, saveTopic,
  type RosterRow, type Substitution,
} from "@/lib/substitutes";
import { Badge, Button, Card, cx, ErrorText, Input, Notice, Spinner } from "./ui";
import { Xh } from "./xh";

const fmtSlot = (s: Substitution) => slotText({ ...s, room: null });

export function DayThay() {
  const params = useSearchParams();
  const router = useRouter();
  const [subs, setSubs] = useState<Substitution[] | null>(null);
  const [err, setErr] = useState("");
  const [missing, setMissing] = useState(false);
  const sel = params.get("buoi");

  const load = useCallback(async () => {
    try {
      const xs = await fetchSubstitutions(null, null);
      setSubs(xs);
    } catch (e) {
      setErr(viError(e as Error));
    }
  }, []);
  useEffect(() => {
    Promise.resolve().then(load);
    // Database chưa có 0037: fetchSubstitutions trả rỗng; dò riêng để báo đúng.
    import("@/lib/supabase/client").then(({ sb }) =>
      sb().from("session_substitutes").select("session_id").limit(0).then(({ error }) => { if (error) setMissing(true); }));
  }, [load]);

  const today = todayVN();
  const mine = useMemo(() => (subs ?? []).filter((s) => s.role === "in"), [subs]);
  const out = useMemo(() => (subs ?? []).filter((s) => s.role === "out"), [subs]);
  const cur = mine.find((s) => s.session_id === sel)
    ?? (sel ? undefined : mine.find((s) => s.at_date === today));

  if (err) return <ErrorText>{err}</ErrorText>;
  if (!subs) return <Spinner />;
  if (missing) return <Notice>Cần database bản 37. Chạy file nâng cấp 2026-12-22-day-thay.sql rồi tải lại trang.</Notice>;

  const pick = (id: string | null) => router.replace(id ? `/day-thay?buoi=${id}` : "/day-thay", { scroll: false });

  return (
    <div className="space-y-4">
      {cur && <SubSessionPanel key={cur.session_id} sub={cur} onClose={() => pick(null)} onChanged={load} />}

      <section className="space-y-2">
        <h2 className="flex items-center gap-2 font-semibold"><Users size={18} className="text-cyan-300" aria-hidden /> Buổi <Xh /> dạy thay</h2>
        {!mine.length && <p className="text-sm text-slate-400">Chưa có buổi nào. Khi đồng nghiệp nhờ dạy thay, buổi đó hiện ở đây, trên Thời khoá biểu và chuông thông báo.</p>}
        <ul className="space-y-1.5">
          {mine.map((s) => (
            <li key={s.session_id}>
              <button onClick={() => pick(s.session_id)}
                className={cx("flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-sm ring-1 ring-inset",
                  s.session_id === cur?.session_id ? "bg-violet-500/20 ring-violet-300/40" : "bg-white/[0.04] ring-white/10 hover:bg-white/[0.08]")}>
                <span className="w-24 shrink-0 tabular-nums text-slate-200">{s.at_date ? shortDate(s.at_date) : "Chưa có ngày"}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold text-slate-50">{s.course_name || s.section_code}</span>
                  <span className="block truncate text-xs text-slate-300"><span className="font-mono">{s.section_code}</span> · buổi {s.session_no} · nhờ: {s.other_name}</span>
                </span>
                <Badge tone={s.marked ? "emerald" : (s.at_date ?? "") <= today ? "amber" : "slate"}>{s.marked ? `Đã điểm danh ${s.marked}/${s.total}` : "Chưa điểm danh"}</Badge>
              </button>
            </li>
          ))}
        </ul>
      </section>

      <section className="space-y-2">
        <h2 className="flex items-center gap-2 font-semibold"><ArrowLeftRight size={18} className="text-cyan-300" aria-hidden /> Buổi <Xh /> nhờ người khác dạy</h2>
        {!out.length && <p className="text-sm text-slate-400">Chưa nhờ ai. Muốn nhờ: mở lớp → tab Buổi học → tick buổi → “Nhờ dạy thay”.</p>}
        <ul className="space-y-1.5">
          {out.map((s) => <OutRow key={s.session_id} s={s} onChanged={load} />)}
        </ul>
      </section>

      <Declare subs={subs} />
    </div>
  );
}

function OutRow({ s, onChanged }: { s: Substitution; onChanged: () => void }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  return (
    <li className="flex flex-wrap items-center gap-2 rounded-xl bg-white/[0.04] px-3 py-2 text-sm ring-1 ring-inset ring-white/10">
      <span className="w-24 shrink-0 tabular-nums text-slate-200">{s.at_date ? shortDate(s.at_date) : "Chưa có ngày"}</span>
      <Link href={`/lop/${s.class_id}?tab=buoi`} className="min-w-0 flex-1 hover:underline">
        <span className="block truncate font-semibold text-slate-50">{s.course_name || s.section_code}</span>
        <span className="block truncate text-xs text-slate-300"><span className="font-mono">{s.section_code}</span> · buổi {s.session_no} · dạy thay: {s.other_name}</span>
      </Link>
      <Badge tone={s.marked ? "emerald" : "slate"}>{s.marked ? `Điểm danh ${s.marked}/${s.total}` : "Chưa điểm danh"}</Badge>
      <Button variant="ghost" disabled={busy} aria-label={`Huỷ nhờ dạy thay buổi ${s.session_no}`}
        onClick={async () => {
          setBusy(true);
          setErr("");
          try { await clearSubstitute([s.session_id]); onChanged(); } catch (e) { setErr(viError(e as Error)); } finally { setBusy(false); }
        }}><X size={15} /> Huỷ</Button>
      <ErrorText>{err}</ErrorText>
    </li>
  );
}

/** Điểm danh + nội dung buổi cho người dạy thay. */
export function SubSessionPanel({ sub, onClose, onChanged }: { sub: Substitution; onClose?: () => void; onChanged?: () => void }) {
  const [rows, setRows] = useState<RosterRow[] | null>(null);
  const [err, setErr] = useState("");
  const [saved, setSaved] = useState(false);
  const [q, setQ] = useState("");

  const load = useCallback(async () => {
    try { setRows(await fetchRoster(sub.session_id)); } catch (e) { setErr(viError(e as Error)); }
  }, [sub.session_id]);
  useEffect(() => { Promise.resolve().then(load); }, [load]);

  async function set(changes: { e: string; p: boolean | null }[]) {
    if (!rows || !changes.length) return;
    const before = rows;
    const m = new Map(changes.map((c) => [c.e, c.p]));
    setRows(rows.map((r) => (m.has(r.enrollment_id) ? { ...r, present: m.get(r.enrollment_id)! } : r)));
    setErr("");
    try {
      await markAttendance(sub.session_id, changes);
      onChanged?.();
    } catch (e) {
      setRows(before);
      setErr(viError(e as Error));
    }
  }

  const present = rows?.filter((r) => r.present === true).length ?? 0;
  const absent = rows?.filter((r) => r.present === false).length ?? 0;
  const left = rows?.filter((r) => r.present === null) ?? [];
  const shown = (rows ?? []).filter((r) => !q || `${r.student_code} ${r.full_name}`.toLowerCase().includes(q.toLowerCase()));
  const slot = fmtSlot(sub);

  return (
    <Card className="space-y-3 p-4">
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <div className="text-xs text-slate-400">{sub.at_date ? shortDate(sub.at_date) : ""}{slot ? ` · ${slot}` : ""}{sub.room ? ` · ${sub.room}` : ""}</div>
          <h2 className="text-xl font-bold leading-snug text-slate-50">{sub.course_name || sub.section_code}</h2>
          <div className="text-sm text-slate-300"><span className="font-mono font-semibold text-cyan-200">{sub.section_code}</span> · Buổi {sub.session_no} · dạy thay cho {sub.other_name}</div>
          {sub.note && <div className="mt-1 text-sm text-amber-200">Lời nhắn: {sub.note}</div>}
        </div>
        {onClose && <Button variant="ghost" onClick={onClose} aria-label="Đóng"><X size={16} /></Button>}
      </div>
      <label className="block">
        <span className="mb-1 flex items-center gap-2 text-sm text-slate-200">Nội dung buổi {saved && <span className="text-xs text-emerald-300">✓ Đã lưu</span>}</span>
        <Input defaultValue={sub.topic ?? ""} placeholder="Nội dung đã dạy…" onBlur={async (e) => {
          if ((e.target.value.trim() || null) === (sub.topic ?? null)) return;
          try { await saveTopic(sub.session_id, e.target.value); setSaved(true); setTimeout(() => setSaved(false), 1500); } catch (x) { setErr(viError(x as Error)); }
        }} />
      </label>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <Badge tone="emerald">{present} có mặt</Badge>
        <Badge tone="rose">{absent} vắng</Badge>
        <Badge tone="slate">{left.length} chưa điểm danh</Badge>
        <Button className="ml-auto min-h-11" disabled={!left.length} onClick={() => set(left.map((r) => ({ e: r.enrollment_id, p: true })))}>
          <CheckCheck size={16} /> Còn lại có mặt
        </Button>
      </div>
      <p className="text-xs text-slate-400">Chạm vào tên: chưa điểm danh → có mặt → vắng → chưa điểm danh. Tự lưu vào sổ lớp của {sub.other_name}.</p>
      {rows && rows.length > 12 && <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tìm MSSV hoặc tên…" />}
      <ErrorText>{err}</ErrorText>
      {!rows ? <Spinner /> : (
        <ul className="grid gap-1.5 sm:grid-cols-2">
          {shown.map((r) => (
            <li key={r.enrollment_id}>
              <button onClick={() => set([{ e: r.enrollment_id, p: r.present === null ? true : r.present ? false : null }])}
                className={cx("flex min-h-12 w-full items-center gap-2 rounded-xl px-3 py-1.5 text-left text-sm ring-1 ring-inset",
                  r.present === true ? "bg-emerald-500/15 ring-emerald-300/40" : r.present === false ? "bg-rose-500/15 ring-rose-300/40" : "bg-white/[0.04] ring-white/10")}>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium text-slate-50">{r.full_name}</span>
                  <span className="font-mono text-xs text-slate-400">{r.student_code}</span>
                </span>
                <span className={cx("shrink-0 text-xs font-semibold", r.present === true ? "text-emerald-300" : r.present === false ? "text-rose-300" : "text-slate-500")}>
                  {r.present === true ? "Có mặt" : r.present === false ? "Vắng" : "—"}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

/** Tổng tiết dạy thay theo khoảng ngày + xuất Excel để kê khai. */
function Declare({ subs }: { subs: Substitution[] }) {
  const today = todayVN();
  const [from, setFrom] = useState(today.slice(0, 8) + "01");
  const [to, setTo] = useState(today);
  const rows = subs.filter((s) => s.at_date && s.at_date >= from && s.at_date <= to && s.at_date <= today);
  const sum = (role: "in" | "out") => rows.filter((s) => s.role === role).reduce((n, s) => n + (periodsOf(s) ?? 0), 0);

  async function exportXlsx() {
    const XLSX = await import("xlsx");
    const data = rows.map((s) => ({
      "Ngày": s.at_date ? s.at_date.split("-").reverse().join("/") : "",
      "Loại": s.role === "in" ? "Dạy thay cho" : "Nhờ dạy thay",
      "Giảng viên": s.other_name,
      "Mã lớp": s.section_code,
      "Môn": s.course_name ?? "",
      "Buổi": s.session_no,
      "Tiết": s.period_from ? `${s.period_from}-${s.period_to ?? s.period_from}` : "",
      "Số tiết": periodsOf(s),
      "Phòng": s.room ?? "",
      "Nội dung": s.topic ?? "",
    }));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(data), "Dạy thay");
    XLSX.writeFile(wb, `Day-thay-${from}-den-${to}.xlsx`);
  }

  return (
    <section className="space-y-2">
      <h2 className="font-semibold">Kê khai giờ dạy thay</h2>
      <div className="flex flex-wrap items-end gap-2 text-sm">
        <label className="block"><span className="mb-1 block text-xs text-slate-400">Từ ngày</span><Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></label>
        <label className="block"><span className="mb-1 block text-xs text-slate-400">Đến ngày</span><Input type="date" value={to} onChange={(e) => setTo(e.target.value)} /></label>
        <Button variant="secondary" disabled={!rows.length} onClick={exportXlsx}><Download size={15} /> Xuất Excel</Button>
      </div>
      <p className="text-sm text-slate-300">
        Đã dạy thay <b className="tabular-nums">{sum("in")}</b> tiết · đã nhờ người khác <b className="tabular-nums">{sum("out")}</b> tiết
        ({rows.length} buổi đã diễn ra trong khoảng này).
      </p>
    </section>
  );
}
