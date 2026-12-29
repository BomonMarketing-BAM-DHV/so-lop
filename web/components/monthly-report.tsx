"use client";
// Báo cáo công tác tháng theo mẫu của trường (26/12/2026): gom dữ liệu kỳ 25 → 24, chỉ một trường (mặc định Hùng Vương),
// soạn sẵn 5 mục + phương hướng, sửa từng dòng (tick / sửa chữ / đổi mục / thêm dòng), xem trước như trang Word,
// tải .docx đúng mẫu. Bản sửa giữ trên máy này. Bật nhắc → việc "Nộp báo cáo công tác tháng" hạn 17:00 ngày 25.
import { ArrowDown, ArrowUp, BellRing, CalendarRange, Copy, Download, Eye, FileText, PenLine, Plus, RefreshCw, RotateCcw, Settings2, Trash2 } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { downloadDocx } from "@/lib/report-docx";
import { markReminderDone, reminderOn, setReminder } from "@/lib/report-reminder";
import { sb, viError } from "@/lib/supabase/client";
import {
  applyEdits, buildLines, clearEdits, currentReportMonth, dmy, emptyEdits, fetchReportSources, loadEdits, loadHeader, monthLabel,
  orgHeading, reportPeriod, reportText, saveEdits, saveHeader, schoolMatch, SECTIONS, sectionTitle, SOURCE_LABEL,
  type ReportEdits, type ReportHeader, type ReportLine, type ReportSources, type SectionId,
} from "@/lib/work-report";
import { copyText } from "@/lib/zalo";
import { useAuth } from "./auth";
import { Badge, Button, Card, cx, ErrorText, FoldCard, Input, Select, Spinner, Textarea, type Tone } from "./ui";

const SCHOOL_KEY = "solop.workreport.school";
const SOURCE_TONE: Record<ReportLine["source"], Tone> = { "so-lop": "cyan", outlook: "blue", viec: "violet", "bo-mon": "emerald", "minh-chung": "amber", tay: "slate" };
const newKey = () => `tay:${Math.random().toString(36).slice(2, 10)}`;
const todayVN = () => new Date().toLocaleString("sv-SE", { timeZone: "Asia/Ho_Chi_Minh" }).slice(0, 10);

export function MonthlyReport() {
  const { profile, session } = useAuth();
  const [month, setMonth] = useState(currentReportMonth);
  const [src, setSrc] = useState<ReportSources | null>(null);
  const [edits, setEdits] = useState<ReportEdits>(emptyEdits);
  const [school, setSchool] = useState("Hùng Vương");
  const [header, setHeader] = useState<ReportHeader | null>(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [view, setView] = useState<"edit" | "preview">("edit");
  const [copied, setCopied] = useState(false);
  const [remind, setRemind] = useState(false);
  const [remindMsg, setRemindMsg] = useState("");

  // Đầu trang mặc định: tên trường của lớp + tên bộ môn + họ tên người đăng nhập (sửa được, giữ trên máy).
  useEffect(() => {
    if (!profile) return;
    const saved = localStorage.getItem(SCHOOL_KEY);
    Promise.resolve().then(() => {
      if (saved) setSchool(saved);
      setRemind(reminderOn());
    });
    Promise.all([
      sb().from("classes").select("school").not("school", "is", null).limit(200),
      sb().from("departments").select("name").limit(1),
    ]).then(([c, d]) => {
      const schools = [...new Set(((c.data ?? []) as { school: string }[]).map((r) => r.school))];
      const target = saved ?? "Hùng Vương";
      const full = schools.find((s) => schoolMatch(s, target)) ?? schools[0] ?? "";
      const dept = (d.data as { name: string }[] | null)?.[0]?.name ?? "";
      setHeader(loadHeader({
        org: full ? orgHeading(full) : "",
        unit: dept ? dept.toLocaleUpperCase("vi-VN") : "",
        place: "TP. Hồ Chí Minh",
        signer: profile.full_name ?? "",
      }));
    });
  }, [profile]);

  const load = useCallback(async (m: string) => {
    if (!profile) return;
    setBusy(true);
    setErr("");
    try {
      setSrc(await fetchReportSources(m, profile.id));
      setEdits(loadEdits(m));
    } catch (e) {
      setErr(viError(e));
    } finally {
      setBusy(false);
    }
  }, [profile]);

  useEffect(() => {
    Promise.resolve().then(() => load(month));
  }, [month, load]);

  const built = useMemo(() => (src ? buildLines(src, { month, school, today: todayVN() }) : null), [src, month, school]);
  const lines = useMemo(() => (built ? applyEdits(built.lines, edits) : []), [built, edits]);
  const autoKeys = useMemo(() => new Set(built?.lines.map((l) => l.key) ?? []), [built]);

  function update(next: ReportEdits) {
    setEdits(next);
    saveEdits(month, next);
  }
  function patch(l: ReportLine, p: Partial<Pick<ReportLine, "text" | "on" | "section">>) {
    if (!autoKeys.has(l.key)) {
      update({ ...edits, manual: edits.manual.map((x) => (x.key === l.key ? { ...x, ...p } : x)) });
    } else {
      update({ ...edits, edits: { ...edits.edits, [l.key]: { ...edits.edits[l.key], ...p } } });
    }
  }
  function reset(l: ReportLine) {
    const rest = { ...edits.edits };
    delete rest[l.key];
    update({ ...edits, edits: rest });
  }
  function remove(l: ReportLine) {
    update({ ...edits, manual: edits.manual.filter((x) => x.key !== l.key), order: edits.order.filter((k) => k !== l.key) });
  }
  function add(section: SectionId) {
    const l: ReportLine = { key: newKey(), section, text: "", on: true, source: "tay" };
    update({ ...edits, manual: [...edits.manual, l], order: [...lines.map((x) => x.key), l.key] });
  }
  function move(l: ReportLine, dir: -1 | 1) {
    const same = lines.filter((x) => x.section === l.section);
    const i = same.findIndex((x) => x.key === l.key);
    const j = i + dir;
    if (j < 0 || j >= same.length) return;
    const keys = lines.map((x) => x.key);
    const a = keys.indexOf(same[i].key), b = keys.indexOf(same[j].key);
    [keys[a], keys[b]] = [keys[b], keys[a]];
    update({ ...edits, order: keys });
  }
  function startOver() {
    if (!confirm("Bỏ hết phần đã sửa tay của báo cáo tháng này và soạn lại từ dữ liệu mới nhất?")) return;
    clearEdits(month);
    load(month);
  }
  function setHead(p: Partial<ReportHeader>) {
    if (!header) return;
    const h = { ...header, ...p };
    setHeader(h);
    saveHeader(h);
  }
  function changeSchool(v: string) {
    setSchool(v);
    localStorage.setItem(SCHOOL_KEY, v);
  }
  async function toggleRemind(on: boolean) {
    setRemind(on);
    setRemindMsg("");
    try {
      await setReminder(on);
      setRemindMsg(on ? "Đã thêm việc “Nộp báo cáo công tác tháng” hạn 17:00 ngày 25 vào Việc của tôi." : "Đã tắt. Việc nhắc đã có vẫn giữ trong Việc của tôi.");
    } catch (e) {
      setRemindMsg(viError(e));
    }
  }
  function exportWord() {
    if (!header) return;
    downloadDocx(month, lines, header, session?.user.email);
    markReminderDone(month).catch(() => {});
  }

  const p = reportPeriod(month);
  const daysLeft = Math.round((Date.parse(`${p.sign}T00:00:00Z`) - Date.parse(`${todayVN()}T00:00:00Z`)) / 86400e3);
  const counts = SECTIONS.map((s) => ({ ...s, n: lines.filter((l) => l.section === s.id && l.on && l.text.trim()).length }));
  const offCount = lines.filter((l) => !l.on).length;

  return (
    <div className="space-y-4">
      {/* Kỳ báo cáo */}
      <Card className="p-4">
        <div className="flex flex-wrap items-end gap-3">
          <label className="text-sm text-slate-300">
            Báo cáo tháng
            <Input type="month" value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} className="mt-1 w-auto!" />
          </label>
          <div className="min-w-0 flex-1 text-sm">
            <p className="flex items-center gap-1.5 font-medium text-slate-100"><CalendarRange size={16} className="text-cyan-300" aria-hidden /> Từ {dmy(p.from)} đến {dmy(p.to)}</p>
            <p className="text-xs text-slate-400">
              Ngày ký {dmy(p.sign)} ·{" "}
              {daysLeft > 0 ? <span className={daysLeft <= 5 ? "text-amber-200" : ""}>còn {daysLeft} ngày đến hạn nộp</span>
                : daysLeft === 0 ? <span className="text-amber-200">hạn nộp hôm nay</span>
                : <span>đã qua ngày nộp {-daysLeft} ngày</span>}
            </p>
          </div>
          <Button variant="secondary" onClick={() => load(month)} disabled={busy}><RefreshCw size={15} className={busy ? "animate-spin" : ""} aria-hidden /> Lấy dữ liệu mới</Button>
        </div>
        {built && (
          <div className="mt-3 flex flex-wrap gap-1.5">
            {counts.map((c) => <Badge key={c.id} tone={c.n ? "cyan" : "slate"}>{c.id}. {c.short}: {c.n}</Badge>)}
            {offCount > 0 && <Badge tone="amber">{offCount} dòng đang bỏ ra</Badge>}
            {built.skippedSessions > 0 && <Badge tone="slate">Đã bỏ {built.skippedSessions} buổi dạy ở trường khác</Badge>}
          </div>
        )}
      </Card>

      <ErrorText>{err}</ErrorText>
      {!src && busy && <Spinner label="Đang gom lịch dạy, Outlook, việc, bộ môn, minh chứng…" />}

      {src && header && (
        <>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <FoldCard icon={Settings2} title="Đầu trang và trường" summary={header.org || "Chưa có tên trường"}>
              <div className="grid gap-2 text-sm">
                <label>Chỉ lấy hoạt động của trường có chữ
                  <Input value={school} onChange={(e) => changeSchool(e.target.value)} className="mt-1" placeholder="Hùng Vương" />
                </label>
                <label>Dòng tên trường<Input value={header.org} onChange={(e) => setHead({ org: e.target.value })} className="mt-1" /></label>
                <label>Dòng đơn vị<Input value={header.unit} onChange={(e) => setHead({ unit: e.target.value })} className="mt-1" /></label>
                <div className="grid grid-cols-2 gap-2">
                  <label>Nơi ký<Input value={header.place} onChange={(e) => setHead({ place: e.target.value })} className="mt-1" /></label>
                  <label>Người báo cáo<Input value={header.signer} onChange={(e) => setHead({ signer: e.target.value })} className="mt-1" placeholder="ThS. …" /></label>
                </div>
                <p className="text-xs text-slate-400">Lớp ở trường khác không được đưa vào. Dòng từ Outlook hay Việc của tôi có chữ Văn Hiến, NCS… để sẵn bỏ tick.</p>
              </div>
            </FoldCard>
            <FoldCard icon={BellRing} title="Nhắc nộp ngày 25" summary={remind ? "Đang bật" : "Đang tắt"}>
              <label className="flex items-start gap-2 text-sm">
                <input type="checkbox" className="mt-1 size-4" checked={remind} onChange={(e) => toggleRemind(e.target.checked)} />
                <span>Mỗi tháng tự thêm việc <b>Nộp báo cáo công tác tháng</b> hạn 17:00 ngày 25 vào Việc của tôi. Chuông và thông báo điện thoại báo trước 24 giờ. Tải file Word xong thì việc tự đánh dấu xong.</span>
              </label>
              {remindMsg && <p className="mt-2 text-xs text-slate-300">{remindMsg}</p>}
            </FoldCard>
          </div>

          {/* Soạn / Xem trước: điện thoại chuyển qua lại, máy tính để cạnh nhau */}
          <div className="flex gap-1 lg:hidden" role="tablist" aria-label="Chế độ xem">
            {([["edit", "Soạn", PenLine], ["preview", "Xem trước", Eye]] as const).map(([k, label, Icon]) => (
              <button key={k} role="tab" aria-selected={view === k} onClick={() => setView(k)}
                className={cx("inline-flex min-h-10 items-center gap-1.5 rounded-xl px-3 text-sm", view === k ? "bg-violet-500/30 text-violet-50" : "text-slate-300")}>
                <Icon size={15} aria-hidden /> {label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
            <div className={cx("space-y-3", view !== "edit" && "hidden lg:block")}>
              {SECTIONS.map((s) => {
                const ls = lines.filter((l) => l.section === s.id);
                return (
                  <Card key={s.id} className="space-y-2 p-3">
                    <h2 className="text-sm font-semibold text-slate-100">{s.id}. {sectionTitle(s.id, month)}</h2>
                    {!ls.length && <p className="text-xs text-slate-400">Chưa có dòng nào. Bản Word sẽ ghi “Không có.”</p>}
                    {ls.map((l, i) => (
                      <LineEditor key={l.key} line={l} first={i === 0} last={i === ls.length - 1} edited={!!edits.edits[l.key]} manual={!autoKeys.has(l.key)}
                        onPatch={(p2) => patch(l, p2)} onMove={(d) => move(l, d)} onReset={() => reset(l)} onRemove={() => remove(l)} />
                    ))}
                    <button onClick={() => add(s.id)} className="inline-flex min-h-9 items-center gap-1 rounded-lg px-2 text-xs text-cyan-300 hover:bg-white/5">
                      <Plus size={14} aria-hidden /> Thêm dòng
                    </button>
                  </Card>
                );
              })}
              <p className="text-xs text-slate-400">
                Nguồn: buổi đã dạy trong sổ lớp, lịch Outlook đã đồng bộ, <Link href="/viec" className="text-cyan-300 hover:underline">Việc của tôi</Link>,
                việc và lịch bộ môn, <Link href="/viec/minh-chung" className="text-cyan-300 hover:underline">Minh chứng</Link>. Bản sửa giữ trên máy này; sổ lớp không gửi báo cáo đi đâu.{" "}
                <button onClick={startOver} className="inline-flex items-center gap-1 text-rose-300 hover:underline"><RotateCcw size={12} aria-hidden />Soạn lại từ đầu</button>
              </p>
            </div>

            <div className={cx("space-y-2 lg:sticky lg:top-4 lg:self-start", view !== "preview" && "hidden lg:block")}>
              <Paper month={month} lines={lines} header={header} />
              <div className="flex flex-wrap gap-2">
                <Button onClick={exportWord}><Download size={15} aria-hidden /> Tải file Word</Button>
                <Button variant="secondary" onClick={async () => { if (await copyText(reportText(month, lines, header))) { setCopied(true); setTimeout(() => setCopied(false), 2000); } }}>
                  <Copy size={15} aria-hidden /> {copied ? "Đã chép" : "Chép chữ"}
                </Button>
              </div>
              <p className="text-xs text-slate-400">File Word khổ A4, Times New Roman 14, giãn dòng 1,5 như mẫu. Ký tên rồi nộp theo đường của trường.</p>
            </div>
          </div>
        </>
      )}
      {src && !header && <Spinner label="Đang đọc thông tin đầu trang…" />}
    </div>
  );
}

function LineEditor({ line, first, last, edited, manual, onPatch, onMove, onReset, onRemove }: {
  line: ReportLine; first: boolean; last: boolean; edited: boolean; manual: boolean;
  onPatch: (p: Partial<Pick<ReportLine, "text" | "on" | "section">>) => void; onMove: (d: -1 | 1) => void; onReset: () => void; onRemove: () => void;
}) {
  return (
    <div className={cx("rounded-xl border border-white/10 p-2", !line.on && "opacity-60")}>
      <div className="flex items-start gap-2">
        <input type="checkbox" className="mt-2 size-4 shrink-0" checked={line.on} onChange={(e) => onPatch({ on: e.target.checked })} aria-label="Đưa dòng này vào báo cáo" />
        <Textarea value={line.text} rows={Math.min(8, Math.max(2, Math.ceil(line.text.length / 70)))} onChange={(e) => onPatch({ text: e.target.value })}
          placeholder="Nội dung (không cần gõ dấu - ở đầu)" aria-label="Nội dung dòng" className="text-sm leading-relaxed" />
      </div>
      <div className="mt-1 flex flex-wrap items-center gap-1 pl-6">
        <Badge tone={SOURCE_TONE[line.source]}>{SOURCE_LABEL[line.source]}</Badge>
        {line.hint && <Badge tone="amber">{line.hint}</Badge>}
        <span className="flex-1" />
        <Select value={line.section} onChange={(e) => onPatch({ section: e.target.value as SectionId })} aria-label="Chuyển sang mục" className="h-8! w-auto! py-0! text-xs">
          {SECTIONS.map((s) => <option key={s.id} value={s.id}>Mục {s.id}</option>)}
        </Select>
        <IconBtn label="Lên" disabled={first} onClick={() => onMove(-1)}><ArrowUp size={14} /></IconBtn>
        <IconBtn label="Xuống" disabled={last} onClick={() => onMove(1)}><ArrowDown size={14} /></IconBtn>
        {manual ? <IconBtn label="Xoá dòng" onClick={onRemove}><Trash2 size={14} /></IconBtn>
          : edited && <IconBtn label="Về bản tự soạn" onClick={onReset}><RotateCcw size={14} /></IconBtn>}
      </div>
    </div>
  );
}

function IconBtn({ label, disabled, onClick, children }: { label: string; disabled?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" title={label} aria-label={label} disabled={disabled} onClick={onClick}
      className="inline-flex size-8 items-center justify-center rounded-lg text-slate-300 hover:bg-white/5 disabled:opacity-30">{children}</button>
  );
}

/** Xem trước như trang A4 của file Word (luôn nền trắng, chữ đen, Times New Roman). */
function Paper({ month, lines, header }: { month: string; lines: ReportLine[]; header: ReportHeader }) {
  const p = reportPeriod(month);
  const [y, m] = month.split("-");
  const [sy, sm, sd] = p.sign.split("-");
  return (
    <div className="max-h-[78vh] overflow-auto rounded-2xl bg-neutral-200 p-3 shadow-inner" aria-label="Xem trước bản Word">
      <div className="mx-auto w-full max-w-[640px] bg-white px-[7%] py-[6%] text-[13px] leading-normal text-black shadow-lg" style={{ fontFamily: '"Times New Roman", Times, serif' }}>
        <div className="grid grid-cols-[41%_59%] text-center text-[11.5px] font-bold">
          <div><p>{header.org}</p><p>{header.unit}</p></div>
          <div>
            <p>CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM</p><p>Độc lập - Tự do - Hạnh phúc</p>
            <p className="mt-3 font-normal italic">{header.place || "TP. Hồ Chí Minh"}, ngày {sd} tháng {sm} năm {sy}</p>
          </div>
        </div>
        <p className="mt-6 text-center font-bold">BÁO CÁO CÔNG TÁC THÁNG {Number(m)} NĂM {y}</p>
        <p className="mb-3 text-center italic">(Từ ngày {dmy(p.from)} đến ngày {dmy(p.to)})</p>
        {SECTIONS.map((s) => {
          const ls = lines.filter((l) => l.on && l.section === s.id && l.text.trim());
          return (
            <div key={s.id} className="text-justify leading-[1.6]">
              <p className="indent-8 font-bold">{s.id}. {sectionTitle(s.id, month)}</p>
              {(ls.length ? ls.map((l) => l.text.trim()) : ["Không có."]).map((t, i) => <p key={i} className="indent-8">- {t}</p>)}
            </div>
          );
        })}
        <div className="mt-4 ml-auto w-1/2 text-center">
          <p className="font-bold">NGƯỜI BÁO CÁO</p>
          <p className="italic">(Ký, ghi rõ họ tên)</p>
          <p className="mt-14 font-bold">{header.signer}</p>
        </div>
      </div>
      <p className="mt-2 flex items-center justify-center gap-1 text-xs text-neutral-600"><FileText size={12} aria-hidden /> Báo cáo tháng {monthLabel(month)}</p>
    </div>
  );
}
