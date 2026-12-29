"use client";
// Trang hỏi đáp công khai cho sinh viên cố vấn (0021). Không đăng nhập: câu hỏi của bạn được nhận ra bằng mã riêng
// lưu trên máy này (localStorage), hoặc đường link có ?t=<mã> để mở trên máy khác. Không thấy câu hỏi của người khác.
import { AnimatePresence, m as motion } from "framer-motion";
import { AlertTriangle, CheckCircle2, ChevronDown, Copy, MessageCircle, Search, Send, Sparkles, UserRound } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { filterFaqs, QA_STATUS_LABEL, rankFaqs, ticketKey, type QaFaq, type QaStatus } from "@/lib/qa";
import { sb } from "@/lib/supabase/client";
import { Badge, Button, Card, cx, ErrorText, Field, Input, Notice, Spinner, Textarea, type Tone } from "../ui";

type Channel = { name: string; intro: string | null; ai_enabled: boolean; faqs: QaFaq[] };
type Ticket = {
  token: string; id: string; channel_code: string; question: string; status: QaStatus; ai_answer: string | null; answer: string | null;
  answered_by_name: string | null; answered_at: string | null; helpful: boolean | null; created_at: string;
};

const TONE: Record<QaStatus, Tone> = { ai_wait: "cyan", auto: "violet", pending: "amber", answered: "emerald", closed: "slate" };

function readTokens(code: string): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(ticketKey(code)) ?? "[]");
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string").slice(0, 50) : [];
  } catch {
    return [];
  }
}
function saveTokens(code: string, list: string[]) {
  try {
    localStorage.setItem(ticketKey(code), JSON.stringify([...new Set(list)].slice(0, 50)));
  } catch {
    /* chế độ riêng tư: chỉ giữ trong phiên */
  }
}

export function PublicAsk({ code }: { code: string }) {
  const [ch, setCh] = useState<Channel | null | undefined>(undefined);
  const [tokens, setTokens] = useState<string[]>([]);
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [find, setFind] = useState("");
  const [q, setQ] = useState("");
  const [contact, setContact] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [fresh, setFresh] = useState<{ status: string; answer: string | null; suggestions: QaFaq[] } | null>(null);

  useEffect(() => {
    Promise.resolve().then(async () => {
      const { data, error } = await sb().rpc("qa_channel_public", { p_code: code });
      setCh(error ? null : ((data as Channel | null) ?? null));
      // ?t=<mã> mở câu hỏi đã gửi từ máy khác
      const t = new URLSearchParams(window.location.search).get("t");
      const list = readTokens(code);
      if (t && /^[0-9a-f]{48}$/.test(t) && !list.includes(t)) list.unshift(t);
      saveTokens(code, list);
      setTokens(list);
    });
  }, [code]);

  const loadTickets = useCallback(async (list: string[]) => {
    if (!list.length) return setTickets([]);
    const { data } = await sb().rpc("qa_tickets", { p_tokens: list });
    setTickets((data as Ticket[] | null) ?? []);
  }, []);

  useEffect(() => {
    Promise.resolve().then(() => loadTickets(tokens));
    if (!tokens.length) return;
    const t = setInterval(() => loadTickets(tokens), 60_000); // xem giảng viên đã trả lời chưa
    const onFocus = () => loadTickets(tokens);
    window.addEventListener("focus", onFocus);
    return () => {
      clearInterval(t);
      window.removeEventListener("focus", onFocus);
    };
  }, [tokens, loadTickets]);

  const shown = useMemo(() => filterFaqs(find, ch?.faqs ?? []), [find, ch]);
  const similar = useMemo(() => (q.trim().length >= 8 ? rankFaqs(q, ch?.faqs ?? []) : []), [q, ch]);

  async function ask(e: React.FormEvent) {
    e.preventDefault();
    setErr("");
    setFresh(null);
    setBusy(true);
    try {
      const res = await fetch("/api/hoi/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code, question: q, contact }),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.error || "Chưa gửi được câu hỏi. Thử lại sau ít phút.");
      const list = [j.token as string, ...tokens];
      saveTokens(code, list);
      setTokens(list);
      setFresh({ status: j.status, answer: j.answer ?? null, suggestions: j.suggestions ?? [] });
      setQ("");
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  if (ch === undefined) return <Spinner />;
  if (ch === null)
    return (
      <Card className="p-6 text-center">
        <MessageCircle className="mx-auto mb-2 text-slate-400" aria-hidden />
        <p className="font-medium">Không tìm thấy trang hỏi đáp</p>
        <p className="mt-1 text-sm text-slate-400">Đường link có thể đã đổi hoặc trang đã đóng. Bạn hỏi lại giảng viên cố vấn để lấy link mới.</p>
        {tokens.length > 0 && <MyTickets tickets={tickets} tokens={tokens} code={code} onChange={() => loadTickets(tokens)} />}
      </Card>
    );

  return (
    <div className="space-y-4">
      <header className="flex items-start gap-3">
        <span className="mt-1 grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-cyan-400/15 text-cyan-200">
          <MessageCircle size={22} aria-hidden />
        </span>
        <div>
          <h1 className="text-xl font-semibold">{ch.name}</h1>
          {ch.intro && <p className="mt-1 whitespace-pre-line text-sm text-slate-300">{ch.intro}</p>}
        </div>
      </header>

      <Card className="flex gap-2 p-3 text-xs text-slate-300">
        <AlertTriangle size={16} className="mt-0.5 shrink-0 text-amber-300" aria-hidden />
        <p>
          {ch.ai_enabled
            ? "Câu trả lời đầu tiên do máy trả lời tự động dựa trên tài liệu giảng viên đã duyệt, có thể chưa đúng hết với trường hợp của bạn. Chưa rõ thì bấm “Hỏi giảng viên”. "
            : "Giảng viên sẽ trả lời khi rảnh. "}
          Không ghi MSSV, điểm, số điện thoại hay chuyện riêng tư vào câu hỏi; việc riêng nên gặp trực tiếp giảng viên.
        </p>
      </Card>

      {ch.faqs.length > 0 && (
        <section aria-labelledby="faq-h" className="space-y-2">
          <h2 id="faq-h" className="text-sm font-semibold text-slate-200">Câu hỏi thường gặp ({ch.faqs.length})</h2>
          {ch.faqs.length > 5 && (
            <label className="relative block">
              <span className="sr-only">Tìm trong câu hỏi thường gặp</span>
              <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden />
              <Input value={find} onChange={(e) => setFind(e.target.value)} placeholder="Tìm: học phí, tốt nghiệp, đăng ký môn…" className="pl-9" />
            </label>
          )}
          <div className="space-y-1.5">
            {shown.slice(0, 60).map((f) => <FaqItem key={f.id} f={f} />)}
            {!shown.length && <p className="px-1 text-sm text-slate-400">Không có câu nào khớp. Bạn gửi câu hỏi ở dưới nhé.</p>}
          </div>
        </section>
      )}

      <Card className="p-4">
        <form onSubmit={ask} className="space-y-3">
          <h2 className="text-sm font-semibold">Đặt câu hỏi</h2>
          <Field label="Câu hỏi của bạn">
            <Textarea value={q} onChange={(e) => setQ(e.target.value)} rows={4} maxLength={1000} required minLength={5}
              placeholder="Ví dụ: Em cần bao nhiêu tín chỉ để được xét tốt nghiệp?" />
          </Field>
          {similar.length > 0 && (
            <div className="space-y-1.5 rounded-xl border border-cyan-300/20 bg-cyan-400/5 p-2">
              <p className="px-1 text-xs text-cyan-200">Có thể câu này đã có trả lời:</p>
              {similar.map((f) => <FaqItem key={f.id} f={f} />)}
            </div>
          )}
          <Field label="Lớp hoặc tên để giảng viên biết ai hỏi (không bắt buộc)" hint="Chỉ giảng viên của trang thấy. Không ghi MSSV.">
            <Input value={contact} onChange={(e) => setContact(e.target.value)} maxLength={120} placeholder="Ví dụ: 25MAR1" />
          </Field>
          <ErrorText>{err}</ErrorText>
          <Button type="submit" disabled={busy || q.trim().length < 5} className="w-full sm:w-auto">
            <Send size={16} aria-hidden /> {busy ? "Đang tìm câu trả lời…" : "Gửi câu hỏi"}
          </Button>
        </form>
        <AnimatePresence>
          {fresh && (
            <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="mt-3 space-y-2" aria-live="polite">
              {fresh.status === "auto" && fresh.answer ? (
                <div className="rounded-xl border border-violet-300/25 bg-violet-400/10 p-3 text-sm">
                  <p className="mb-1 flex items-center gap-1.5 text-xs font-medium text-violet-200"><Sparkles size={14} aria-hidden /> Trả lời tự động</p>
                  <p className="whitespace-pre-line">{fresh.answer}</p>
                  <p className="mt-2 text-xs text-slate-400">Bấm “Đã rõ” hoặc “Hỏi giảng viên” ở mục Câu hỏi của bạn bên dưới.</p>
                </div>
              ) : (
                <Notice>Đã gửi. Câu hỏi đang chờ giảng viên trả lời; bạn mở lại trang này trên máy này để xem câu trả lời.</Notice>
              )}
              {fresh.status !== "auto" && fresh.suggestions.length > 0 && (
                <div className="space-y-1.5">
                  <p className="text-xs text-slate-400">Trong lúc chờ, các câu sau có thể giúp bạn:</p>
                  {fresh.suggestions.map((f) => <FaqItem key={f.id} f={f} />)}
                </div>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </Card>

      {tokens.length > 0 && <MyTickets tickets={tickets} tokens={tokens} code={code} onChange={() => loadTickets(tokens)} />}
    </div>
  );
}

function FaqItem({ f }: { f: QaFaq }) {
  return (
    <details className="group mirror rounded-xl px-3 py-2 text-sm">
      <summary className="flex cursor-pointer list-none items-start justify-between gap-2 font-medium">
        <span>{f.question}</span>
        <ChevronDown size={16} className="mt-0.5 shrink-0 text-slate-400 transition group-open:rotate-180" aria-hidden />
      </summary>
      <p className="mt-2 whitespace-pre-line text-slate-300">{f.answer}</p>
      {f.topic && <Badge className="mt-2">{f.topic}</Badge>}
    </details>
  );
}

function MyTickets({ tickets, tokens, code, onChange }: { tickets: Ticket[]; tokens: string[]; code: string; onChange: () => void }) {
  return (
    <section aria-labelledby="mine-h" className="space-y-2">
      <h2 id="mine-h" className="text-sm font-semibold text-slate-200">Câu hỏi của bạn</h2>
      {!tickets.length && tokens.length > 0 && <Spinner />}
      {tickets.map((t) => <TicketCard key={t.token} t={t} code={code} onChange={onChange} />)}
      <p className="px-1 text-xs text-slate-500">Chỉ máy này thấy các câu hỏi trên. Muốn xem trên máy khác, bấm “Chép link” ở từng câu.</p>
    </section>
  );
}

function TicketCard({ t, code, onChange }: { t: Ticket; code: string; onChange: () => void }) {
  const [more, setMore] = useState("");
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [copied, setCopied] = useState(false);
  const answered = t.status === "auto" || t.status === "answered";

  async function feedback(helpful: boolean) {
    setBusy(true);
    setErr("");
    const { error } = await sb().rpc("qa_feedback", { p_token: t.token, p_helpful: helpful, p_more: helpful ? null : more });
    setBusy(false);
    if (error) return setErr(error.message);
    setAsking(false);
    setMore("");
    onChange();
  }
  async function copyLink() {
    await navigator.clipboard?.writeText(`${window.location.origin}/hoi/${code}?t=${t.token}`).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <Card className="space-y-2 p-3 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Badge tone={TONE[t.status]}>{QA_STATUS_LABEL[t.status]}</Badge>
        <span className="text-xs text-slate-500">{new Date(t.created_at).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", dateStyle: "short", timeStyle: "short" })}</span>
      </div>
      <p className="whitespace-pre-line text-slate-200">{t.question}</p>
      {t.answer && (
        <div className="rounded-xl border border-emerald-300/25 bg-emerald-400/10 p-2.5">
          <p className="mb-1 flex items-center gap-1.5 text-xs font-medium text-emerald-200">
            <UserRound size={14} aria-hidden /> {t.answered_by_name ? `${t.answered_by_name} trả lời` : "Giảng viên trả lời"}
          </p>
          <p className="whitespace-pre-line">{t.answer}</p>
        </div>
      )}
      {!t.answer && t.ai_answer && (
        <div className="rounded-xl border border-violet-300/25 bg-violet-400/10 p-2.5">
          <p className="mb-1 flex items-center gap-1.5 text-xs font-medium text-violet-200"><Sparkles size={14} aria-hidden /> Trả lời tự động</p>
          <p className="whitespace-pre-line">{t.ai_answer}</p>
        </div>
      )}
      {answered && t.helpful !== true && (
        <div className="space-y-2">
          {asking ? (
            <>
              <Textarea value={more} onChange={(e) => setMore(e.target.value)} rows={2} maxLength={1000} placeholder="Bạn còn chưa rõ chỗ nào? (không bắt buộc)" aria-label="Hỏi thêm" />
              <div className="flex flex-wrap gap-2">
                <Button variant="secondary" disabled={busy} onClick={() => feedback(false)}><Send size={14} aria-hidden /> Gửi giảng viên</Button>
                <Button variant="ghost" onClick={() => setAsking(false)}>Huỷ</Button>
              </div>
            </>
          ) : (
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" disabled={busy} onClick={() => feedback(true)}><CheckCircle2 size={14} aria-hidden /> Đã rõ</Button>
              <Button variant="ghost" disabled={busy} onClick={() => setAsking(true)}>Chưa rõ, hỏi giảng viên</Button>
            </div>
          )}
        </div>
      )}
      <ErrorText>{err}</ErrorText>
      <button type="button" onClick={copyLink} className={cx("flex items-center gap-1 text-xs", copied ? "text-emerald-300" : "text-slate-400 hover:text-white")}>
        <Copy size={12} aria-hidden /> {copied ? "Đã chép link" : "Chép link câu hỏi này"}
      </button>
    </Card>
  );
}
