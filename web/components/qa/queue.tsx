"use client";
// Hàng chờ câu hỏi (pending) và câu đã trả lời (done) của một trang hỏi đáp.
import { BookPlus, Check, CheckCircle2, RotateCcw, Send, Sparkles, UserCheck, UserRound, X, XCircle } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { useAuth } from "../auth";
import { QA_STATUS_LABEL, type QaStatus } from "@/lib/qa";
import { timeAgo } from "@/lib/notifications";
import { sb, viError } from "@/lib/supabase/client";
import { Badge, Button, Card, cx, ErrorText, Field, Input, Notice, Spinner, Textarea, type Tone } from "../ui";
import type { QaChannel } from "./hub";
import { Xh } from "../xh";

type Row = {
  id: string; question: string; contact: string | null; status: QaStatus; ai_answer: string | null; ai_note: string | null;
  answer: string | null; answered_by_name: string | null; answered_at: string | null; claimed_by: string | null;
  claimed_by_name: string | null; claimed_at: string | null; helpful: boolean | null; followups: number; created_at: string;
};
const TONE: Record<QaStatus, Tone> = { ai_wait: "cyan", auto: "violet", pending: "amber", answered: "emerald", closed: "slate" };

export function QaQueue({ channel, scope, focus, onChanged }: { channel: QaChannel; scope: "pending" | "done"; focus: string | null; onChanged: () => void }) {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [err, setErr] = useState("");
  const [filter, setFilter] = useState<"all" | "auto" | "answered" | "closed">("all");

  const load = useCallback(async () => {
    const { data, error } = await sb().rpc("qa_list", { p_channel: channel.id, p_scope: scope });
    if (error) return setErr(viError(error));
    setErr("");
    setRows((data ?? []) as Row[]);
  }, [channel.id, scope]);
  useEffect(() => {
    Promise.resolve().then(load);
    const t = setInterval(load, 60_000);
    return () => clearInterval(t);
  }, [load]);

  const refresh = async () => {
    await load();
    onChanged();
  };

  // lỗi một lần tải lại (60 giây/lần) không che mất danh sách đang có
  if (!rows) return err ? <ErrorText>{err}</ErrorText> : <Spinner />;
  const shown = scope === "done" && filter !== "all" ? rows.filter((r) => r.status === filter) : rows;

  return (
    <div className="space-y-2">
      <ErrorText>{err}</ErrorText>
      {scope === "pending" && !rows.length && (
        <Card className="p-5 text-center text-sm text-slate-300">
          <CheckCircle2 className="mx-auto mb-2 text-emerald-300" aria-hidden />
          Không có câu hỏi nào đang chờ. Có câu mới, chuông sẽ báo cho <Xh />{channel.department_name ? ` và các giảng viên ${channel.department_name}` : ""}.
        </Card>
      )}
      {scope === "done" && (
        <div className="flex flex-wrap items-center gap-1.5 text-sm" role="group" aria-label="Lọc câu đã trả lời">
          {([["all", "Tất cả"], ["auto", "Máy trả lời"], ["answered", "Giảng viên trả lời"], ["closed", "Đã xong"]] as const).map(([k, l]) => (
            <button key={k} onClick={() => setFilter(k)} aria-pressed={filter === k}
              className={cx("rounded-lg px-2.5 py-1", filter === k ? "bg-violet-500/30 text-violet-50" : "text-slate-300 hover:text-white")}>
              {l}
            </button>
          ))}
          <span className="ml-auto text-xs text-slate-400">Xem lại máy trả lời có đúng không; sai thì trả lời lại.</span>
        </div>
      )}
      {scope === "done" && !shown.length && <p className="px-1 text-sm text-slate-400">Chưa có câu nào.</p>}
      {shown.map((r) => <QuestionCard key={r.id} r={r} scope={scope} focus={focus === r.id} onDone={refresh} />)}
    </div>
  );
}

function QuestionCard({ r, scope, focus, onDone }: { r: Row; scope: "pending" | "done"; focus: boolean; onDone: () => void }) {
  const { session } = useAuth();
  const me = session?.user.id;
  const [open, setOpen] = useState(focus && scope === "pending");
  const [text, setText] = useState(r.answer ?? r.ai_answer ?? "");
  const [save, setSave] = useState(false);
  const [faqQ, setFaqQ] = useState(r.question.split("\n\nHỏi thêm:")[0]);
  const [topic, setTopic] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [ok, setOk] = useState("");
  const box = useRef<HTMLDivElement>(null);
  const claimedByOther = r.claimed_by && r.claimed_by !== me;

  useEffect(() => {
    if (focus) box.current?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [focus]);

  async function run(fn: () => PromiseLike<{ error: unknown }>, msg?: string) {
    setBusy(true);
    setErr("");
    const { error } = await fn();
    setBusy(false);
    if (error) {
      setErr(viError(error));
      return false;
    }
    if (msg) setOk(msg);
    onDone();
    return true;
  }
  const claim = (take: boolean) => run(() => sb().rpc("qa_claim", { p_q: r.id, p_take: take }));
  async function openAnswer() {
    // người khác vừa nhận câu này thì không mở ô trả lời (tránh hai thầy cô trả lời đè nhau)
    if (scope === "pending" && !r.claimed_by && !(await claim(true))) return;
    setOpen(true);
  }
  async function send(e: React.FormEvent) {
    e.preventDefault();
    const done = await run(() => sb().rpc("qa_answer", { p_q: r.id, p_answer: text, p_save_faq: save, p_faq_question: save ? faqQ : null, p_topic: save ? topic : null }),
      save ? "Đã trả lời và lưu thành câu hỏi thường gặp." : "Đã trả lời.");
    if (done) setOpen(false);
  }

  return (
    <div ref={box}>
      <Card className={cx("space-y-2 p-3 text-sm", focus && "ring-2 ring-cyan-300/50")}>
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={TONE[r.status]}>{QA_STATUS_LABEL[r.status]}</Badge>
          {r.followups > 0 && <Badge tone="rose">Hỏi lại lần {r.followups}</Badge>}
          {r.helpful === true && <Badge tone="emerald"><Check size={12} aria-hidden /> Sinh viên đã rõ</Badge>}
          {r.helpful === false && <Badge tone="rose"><X size={12} aria-hidden /> Sinh viên chưa rõ</Badge>}
          {r.contact && <span className="text-xs text-slate-300">{r.contact}</span>}
          <span className="ml-auto text-xs text-slate-500">{timeAgo(r.created_at)}</span>
        </div>
        <p className="whitespace-pre-line text-slate-100">{r.question}</p>
        {r.ai_note && scope === "pending" && <p className="text-xs text-amber-200/80">Máy không trả lời: {r.ai_note}</p>}
        {r.ai_answer && (
          <div className="rounded-xl border border-violet-300/20 bg-violet-400/5 p-2.5">
            <p className="mb-1 flex items-center gap-1.5 text-xs text-violet-200"><Sparkles size={14} aria-hidden /> Máy đã trả lời</p>
            <p className="whitespace-pre-line text-slate-300">{r.ai_answer}</p>
          </div>
        )}
        {r.answer && (
          <div className="rounded-xl border border-emerald-300/20 bg-emerald-400/5 p-2.5">
            <p className="mb-1 flex items-center gap-1.5 text-xs text-emerald-200"><UserRound size={14} aria-hidden /> {r.answered_by_name ?? "Giảng viên"} trả lời{r.answered_at ? ` · ${timeAgo(r.answered_at)}` : ""}</p>
            <p className="whitespace-pre-line text-slate-300">{r.answer}</p>
          </div>
        )}
        {claimedByOther && <p className="flex items-center gap-1.5 text-xs text-cyan-200"><UserCheck size={14} aria-hidden /> {r.claimed_by_name ?? "Giảng viên khác"} đang trả lời câu này</p>}

        {open ? (
          <form onSubmit={send} className="space-y-2 border-t border-white/10 pt-2">
            <Field label="Câu trả lời gửi sinh viên">
              <Textarea value={text} onChange={(e) => setText(e.target.value)} rows={4} maxLength={4000} required autoFocus />
            </Field>
            <label className="flex items-start gap-2 text-xs text-slate-300">
              <input type="checkbox" checked={save} onChange={(e) => setSave(e.target.checked)} className="mt-0.5" />
              <span>Lưu thành câu hỏi thường gặp, để lần sau máy tự trả lời câu tương tự (mọi sinh viên có link đều xem được).</span>
            </label>
            {save && (
              <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_12rem]">
                <Field label="Câu hỏi thường gặp (viết lại chung, bỏ chi tiết riêng)">
                  <Input value={faqQ} onChange={(e) => setFaqQ(e.target.value)} maxLength={500} />
                </Field>
                <Field label="Chủ đề (không bắt buộc)">
                  <Input value={topic} onChange={(e) => setTopic(e.target.value)} maxLength={80} placeholder="Học phí, tốt nghiệp…" />
                </Field>
              </div>
            )}
            <div className="flex flex-wrap gap-2">
              <Button type="submit" disabled={busy || !text.trim()}><Send size={14} aria-hidden /> Gửi trả lời</Button>
              <Button type="button" variant="ghost" onClick={async () => { setOpen(false); if (r.claimed_by === me) await claim(false); }}>Để sau</Button>
            </div>
          </form>
        ) : (
          <div className="flex flex-wrap gap-2">
            {scope === "pending" ? (
              <>
                <Button variant="secondary" disabled={busy || !!claimedByOther} onClick={openAnswer}><UserCheck size={14} aria-hidden /> {r.claimed_by === me ? "Tiếp tục trả lời" : "Nhận trả lời"}</Button>
                <Button variant="ghost" disabled={busy} onClick={() => run(() => sb().rpc("qa_set_status", { p_q: r.id, p_status: "closed" }))}><XCircle size={14} aria-hidden /> Đóng (không cần trả lời)</Button>
              </>
            ) : (
              <>
                <Button variant="ghost" disabled={busy} onClick={() => setOpen(true)}><Send size={14} aria-hidden /> {r.status === "auto" ? "Trả lời lại" : "Sửa trả lời"}</Button>
                {r.status === "auto" && !r.answer && (
                  <Button variant="ghost" disabled={busy} onClick={() => { setText(r.ai_answer ?? ""); setSave(true); setOpen(true); }}><BookPlus size={14} aria-hidden /> Lưu làm câu hỏi thường gặp</Button>
                )}
                {r.status !== "closed" && r.status !== "answered" && (
                  <Button variant="ghost" disabled={busy} onClick={() => run(() => sb().rpc("qa_set_status", { p_q: r.id, p_status: "pending" }))}><RotateCcw size={14} aria-hidden /> Đưa vào hàng chờ</Button>
                )}
              </>
            )}
          </div>
        )}
        <ErrorText>{err}</ErrorText>
        <Notice>{ok}</Notice>
      </Card>
    </div>
  );
}
