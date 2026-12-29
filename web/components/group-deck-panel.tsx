"use client";
// Tab Thuyết trình → "Bài thuyết trình các nhóm nộp" (0056, 29/12/2026, thầy Kiên: sinh viên nộp bài thuyết trình nhóm,
// các nhóm khác xem để theo dõi, nộp trước 3 ngày trước ngày thuyết trình).
// Giảng viên xem nhóm nào đã nộp / nộp trễ / chưa nộp, mở file (PDF xem ngay trên trang), nộp hộ / sửa / huỷ bài của nhóm.
// Hạn tự tính theo ngày buổi thuyết trình của nhóm, nên đổi buổi ở bảng đề tài là hạn đổi theo.
import { ChevronDown, RefreshCw, Upload } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { deckState, fetchDecks, fmtDue, type Deck } from "@/lib/group-decks";
import { shortDate } from "@/lib/schedule";
import type { ClassRow } from "@/lib/types";
import { DeckEditor, DeckFileList } from "./group-deck";
import { Badge, Card, cx, ErrorText, Notice } from "./ui";

const isTeamName = (n: string) => /^Nhóm \d+$/.test(n);
const teamNo = (n: string) => Number(n.match(/\d+/)?.[0] ?? 0);

export function GroupDeckPanel({ cls, memberCount, version }: { cls: ClassRow; memberCount: Map<string, number>; version: number }) {
  const [decks, setDecks] = useState<Deck[] | null>(null);
  const [missing, setMissing] = useState(false);
  const [err, setErr] = useState("");
  const [fold, setFold] = useState(true);
  const [edit, setEdit] = useState<string | null>(null);

  const load = useCallback(async () => {
    const r = await fetchDecks(cls.id);
    setMissing(r.missing);
    setErr(r.error);
    if (r.decks) setDecks(r.decks);
  }, [cls.id]);
  useEffect(() => {
    Promise.resolve().then(load);
  }, [load, version]);

  if (missing) {
    return <Notice>Nộp bài thuyết trình nhóm cần chạy file <b>2026-12-29-nop-bai-thuyet-trinh.sql</b> trên Supabase.</Notice>;
  }
  if (!decks) return err ? <ErrorText>{err}</ErrorText> : null;
  const rows = decks
    .filter((d) => isTeamName(d.group_name) || memberCount.get(d.group_id) || d.files.length || d.url)
    .sort((a, b) => (a.present_session ?? 1e9) - (b.present_session ?? 1e9) || teamNo(a.group_name) - teamNo(b.group_name));
  if (!rows.length) return null;
  const sent = rows.filter((d) => d.files.length || d.url);
  const late = sent.filter((d) => d.late).length;
  const overdue = rows.filter((d) => deckState(d).tone === "rose").length;

  return (
    <Card className="overflow-hidden">
      <button type="button" onClick={() => setFold(!fold)} aria-expanded={!fold}
        className="tap flex w-full flex-wrap items-center gap-2 px-4 py-3 text-left hover:bg-white/[0.03]">
        <Upload size={16} className="text-cyan-300" aria-hidden />
        <span className="font-semibold text-slate-50">Bài thuyết trình các nhóm nộp</span>
        <Badge tone={sent.length === rows.length ? "green" : "cyan"}>{sent.length}/{rows.length} nhóm đã nộp</Badge>
        {late > 0 && <Badge tone="amber">{late} nộp trễ</Badge>}
        {overdue > 0 && <Badge tone="rose">{overdue} quá hạn chưa nộp</Badge>}
        <ChevronDown size={16} className={cx("ml-auto text-slate-400 transition-transform", !fold && "rotate-180")} aria-hidden />
      </button>
      {!fold && (
        <div className="space-y-2 border-t border-white/[0.06] px-4 pb-4 pt-3">
          <div className="flex flex-wrap items-center gap-2 text-sm text-slate-300">
            <span>Sinh viên nộp ở Cổng sinh viên → Thuyết trình, hạn 23:59 ngày trước buổi thuyết trình 3 ngày. Các nhóm trong lớp xem được bài của nhau.</span>
            <button type="button" onClick={load} className="tap ml-auto inline-flex items-center gap-1 text-[#0f766e] hover:underline">
              <RefreshCw size={14} aria-hidden /> Tải lại
            </button>
          </div>
          <ErrorText>{err}</ErrorText>
          <ul className="space-y-2">
            {rows.map((d) => {
              const st = deckState(d);
              const has = d.files.length > 0 || !!d.url;
              return (
                <li key={d.group_id} className="rounded-xl border border-white/10 px-3 py-2.5">
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    <Badge tone="violet">{d.group_name}</Badge>
                    <span className="min-w-0 flex-1 truncate text-slate-100">{d.topic?.trim() || <span className="text-slate-400">Chưa có đề tài</span>}</span>
                    <Badge tone={st.tone}>{st.label}</Badge>
                  </div>
                  <div className="mt-1 text-xs text-slate-400">
                    {d.present_session ? `Buổi ${d.present_session}${d.present_date ? ` · ${shortDate(d.present_date)}` : " · chưa có ngày"}` : "Chưa chọn buổi"}
                    {d.due_at && ` · Hạn ${fmtDue(d.due_at)}`}
                    {has && d.first_at && ` · Nộp ${fmtDue(d.first_at)}`}
                    {has && d.submitted_at && d.first_at && d.submitted_at !== d.first_at && ` · sửa lần cuối ${fmtDue(d.submitted_at)}`}
                    {has && d.submitted_by_name && ` · ${d.submitted_by_name}`}
                  </div>
                  {has && <div className="mt-2"><DeckFileList deck={d} /></div>}
                  <button type="button" onClick={() => setEdit(edit === d.group_id ? null : d.group_id)}
                    className="tap mt-1.5 text-sm text-[#0f766e] underline-offset-2 hover:underline">
                    {edit === d.group_id ? "Đóng" : has ? "Sửa / thay file" : "Nộp hộ nhóm"}
                  </button>
                  {edit === d.group_id && (
                    <div className="mt-2">
                      <DeckEditor key={d.submitted_at ?? "new"} classId={cls.id} deck={d} byTeacher onSaved={() => { setEdit(null); load(); }} />
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </Card>
  );
}
