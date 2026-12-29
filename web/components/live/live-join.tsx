"use client";
// Trang /vao cho sinh viên (0055): gõ mã 6 số (hoặc quét QR có sẵn mã), ghi tên, trả lời câu đang chiếu.
// Không cần đăng nhập: mã riêng (token) lưu trong localStorage theo từng phiên, tải lại trang vẫn là mình.
// Nhận tín hiệu "sync" trên kênh broadcast live-<mã> để tải lại ngay; mất kênh thì tự tải lại mỗi 4 giây (có kênh: 10 giây, phòng tín hiệu bị lỡ).
import type { RealtimeChannel } from "@supabase/supabase-js";
import { CheckCircle2, Clock, Send, Trophy, XCircle } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { cleanCode, letter, playerKey, secondsLeft, spacedCode, type LiveKind, type LiveOption } from "@/lib/live";
import { sb, viError } from "@/lib/supabase/client";
import { Button, Card, cx, ErrorText, Input, Spinner, Textarea } from "../ui";
import { Bars, OPTION_COLORS, QaList } from "./live-visuals";

type View = {
  title: string;
  status: "draft" | "live" | "ended";
  accepting: boolean;
  show_results: boolean;
  nonce: number;
  now: string;
  name: string;
  points: number;
  rank: number | null;
  players: number | null;
  slide: null | {
    id: string; kind: LiveKind; prompt: string; multi: boolean; time_limit: number; opened_at: string | null; pos: number; total: number;
    options: LiveOption[]; results: Record<string, number> | null; voters: number | null; reveal: string[] | null;
    questions: { id: string; body: string; votes: number; answered: boolean; mine: boolean; voted: boolean }[] | null;
  };
  me: null | { value: string[] | null; correct: boolean | null; points: number | null };
};

function readToken(code: string) {
  try {
    return localStorage.getItem(playerKey(code));
  } catch {
    return null;
  }
}
function saveToken(code: string, t: string) {
  try {
    localStorage.setItem(playerKey(code), t);
  } catch {
    /* chế độ riêng tư: chỉ giữ trong phiên */
  }
}

export function LiveJoin({ initialCode }: { initialCode: string }) {
  const [code, setCode] = useState(cleanCode(initialCode));
  const [typed, setTyped] = useState(cleanCode(initialCode));
  if (code.length !== 6) {
    return (
      <Card className="mx-auto mt-10 max-w-sm space-y-4 p-6 text-center">
        <h1 className="text-2xl font-bold">Tham gia tương tác</h1>
        <p className="text-sm text-slate-300">Gõ mã 6 số trên màn chiếu của giảng viên.</p>
        <form className="space-y-3" onSubmit={(e) => {
          e.preventDefault();
          if (typed.length === 6) setCode(typed);
        }}>
          <Input value={spacedCode(typed)} inputMode="numeric" autoFocus placeholder="123 456" aria-label="Mã phiên"
            onChange={(e) => setTyped(cleanCode(e.target.value))} className="text-center text-3xl tracking-widest tabular-nums" />
          <Button type="submit" disabled={typed.length !== 6} className="w-full py-3 text-lg">Vào</Button>
        </form>
      </Card>
    );
  }
  return <Room code={code} onBack={() => {
    setCode("");
    setTyped("");
    history.replaceState(null, "", "/vao");
  }} />;
}

function Room({ code, onBack }: { code: string; onBack: () => void }) {
  const [token, setToken] = useState<string | null | undefined>(undefined);
  const [title, setTitle] = useState("");
  const [name, setName] = useState("");
  const [view, setView] = useState<View | null>(null);
  const [skew, setSkew] = useState(0);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const live = useRef(false);

  // Đã vào phiên này trên máy này chưa
  useEffect(() => {
    Promise.resolve().then(async () => {
      const t = readToken(code);
      const { data, error } = await sb().rpc("live_join", { p_code: code, p_name: "", p_token: t });
      if (error) {
        if (/ghi tên/.test(error.message)) {
          setToken(null);
          return;
        }
        setErr(viError(error));
        setToken(null);
        return;
      }
      const j = data as { token: string; title: string };
      setTitle(j.title);
      setToken(j.token);
    });
  }, [code]);

  const load = useCallback(async () => {
    if (!token) return;
    const { data, error } = await sb().rpc("live_view", { p_code: code, p_token: token });
    if (error) return setErr(viError(error));
    const v = data as View;
    setSkew(new Date(v.now).getTime() - Date.now());
    setView(v);
  }, [code, token]);

  useEffect(() => {
    if (!token) return;
    Promise.resolve().then(load);
    let ch: RealtimeChannel | null = sb()
      .channel(`live-${code}`)
      .on("broadcast", { event: "sync" }, () => {
        // giãn ngẫu nhiên tới 0,8 giây để 100 điện thoại không gọi máy chủ cùng lúc
        setTimeout(load, Math.random() * 800);
      })
      .subscribe((s) => {
        live.current = s === "SUBSCRIBED";
      });
    let last = 0;
    const t = setInterval(() => {
      const gap = live.current ? 10_000 : 4_000;
      if (Date.now() - last >= gap && document.visibilityState === "visible") {
        last = Date.now();
        void load();
      }
    }, 1000);
    const onVis = () => document.visibilityState === "visible" && load();
    document.addEventListener("visibilitychange", onVis);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", onVis);
      if (ch) sb().removeChannel(ch);
      ch = null;
    };
  }, [code, token, load]);

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, []);

  async function join() {
    setBusy(true);
    setErr("");
    const { data, error } = await sb().rpc("live_join", { p_code: code, p_name: name, p_token: null });
    setBusy(false);
    if (error) return setErr(viError(error));
    const j = data as { token: string; title: string };
    saveToken(code, j.token);
    setTitle(j.title);
    setToken(j.token);
  }

  async function act(fn: string, args: Record<string, unknown>) {
    if (!token) return false;
    setBusy(true);
    setErr("");
    const { error } = await sb().rpc(fn, { p_code: code, p_token: token, ...args });
    setBusy(false);
    if (error) setErr(viError(error));
    await load();
    return !error;
  }

  if (token === undefined) return <Spinner label="Đang vào phiên…" />;
  if (token === null) {
    return (
      <Card className="mx-auto mt-10 max-w-sm space-y-4 p-6">
        <p className="text-sm text-slate-400">Mã {spacedCode(code)}</p>
        <h1 className="text-2xl font-bold">Bạn tên gì?</h1>
        <form className="space-y-3" onSubmit={(e) => {
          e.preventDefault();
          if (!busy && name.trim()) join();
        }}>
          <Input value={name} maxLength={40} autoFocus placeholder="vd Minh Anh (thêm 2 số cuối MSSV nếu trùng)" aria-label="Tên hiển thị"
            onChange={(e) => setName(e.target.value)} className="text-lg" />
          <ErrorText>{err}</ErrorText>
          <Button type="submit" disabled={busy || !name.trim()} className="w-full py-3 text-lg">{busy ? "Đang vào…" : "Vào phiên"}</Button>
        </form>
        <button type="button" onClick={onBack} className="text-sm text-slate-400 underline">Nhập mã khác</button>
      </Card>
    );
  }
  if (!view) return <><ErrorText>{err}</ErrorText><Spinner label="Đang tải câu hỏi…" /></>;

  return (
    <div className="mx-auto max-w-lg space-y-4 pb-10">
      <div className="flex items-center justify-between gap-2 text-sm text-slate-400">
        <span className="truncate">{title || view.title}</span>
        <span className="shrink-0">{view.name}{view.points > 0 ? ` · ${view.points} điểm` : ""}</span>
      </div>
      <ErrorText>{err}</ErrorText>
      {view.status === "ended" ? (
        <Card className="space-y-3 p-6 text-center">
          <h1 className="text-2xl font-bold">Phiên đã kết thúc</h1>
          <p className="text-slate-300">Cảm ơn bạn đã tham gia.</p>
          {view.points > 0 && view.rank && (
            <p className="flex items-center justify-center gap-2 text-xl"><Trophy className="text-amber-300" aria-hidden /> {view.points} điểm · hạng {view.rank}/{view.players}</p>
          )}
        </Card>
      ) : !view.slide ? (
        <Card className="space-y-2 p-6 text-center">
          <Clock className="mx-auto text-[var(--accent)]" size={36} aria-hidden />
          <h1 className="text-xl font-bold">Bạn đã vào phiên</h1>
          <p className="text-slate-300">Chờ giảng viên chiếu câu đầu tiên…</p>
        </Card>
      ) : (
        <SlideCard key={view.slide.id} v={view} now={now} skew={skew} busy={busy} act={act} />
      )}
    </div>
  );
}

function SlideCard({ v, now, skew, busy, act }: { v: View; now: number; skew: number; busy: boolean; act: (fn: string, a: Record<string, unknown>) => Promise<boolean> }) {
  const s = v.slide!;
  const mine = v.me?.value ?? null;
  const [pick, setPick] = useState<string[]>([]);
  const [words, setWords] = useState(["", "", ""]);
  const [text, setText] = useState("");
  const left = s.kind === "quiz" ? secondsLeft(s.opened_at, s.time_limit, now, skew) : 1;
  const closed = !v.accepting || left <= 0;
  const send = (value: string[]) => act("live_answer", { p_slide: s.id, p_value: value });

  return (
    <Card className="space-y-4 p-5">
      <div className="flex items-center justify-between text-xs text-slate-400">
        <span>Câu {s.pos}/{s.total}</span>
        {s.kind === "quiz" && !mine && !closed && <span className={cx("text-lg font-bold tabular-nums", left <= 5 ? "text-rose-300" : "text-[var(--accent)]")}>{left}s</span>}
      </div>
      <h1 className="text-xl font-bold leading-snug">{s.prompt}</h1>

      {s.kind === "qa" ? (
        <QaBlock v={v} busy={busy} act={act} />
      ) : mine ? (
        <Answered v={v} mine={mine} />
      ) : closed ? (
        <p className="rounded-xl bg-amber-500/10 px-3 py-2 text-amber-200">{left <= 0 ? "Hết giờ trả lời câu này." : "Giảng viên đã khoá trả lời câu này."}</p>
      ) : s.kind === "poll" || s.kind === "quiz" ? (
        <div className="space-y-2">
          {s.options.map((o, i) => {
            const on = pick.includes(o.id);
            return (
              <button key={o.id} type="button" disabled={busy}
                onClick={() => {
                  if (s.multi) setPick((p) => (on ? p.filter((x) => x !== o.id) : [...p, o.id]));
                  else void send([o.id]);
                }}
                className={cx("flex min-h-14 w-full items-center gap-3 rounded-2xl px-4 py-3 text-left text-lg font-semibold text-[#fff] transition-transform active:scale-[0.98] disabled:opacity-60",
                  s.multi && on && "ring-4 ring-[var(--accent-ring)]")}
                style={{ background: OPTION_COLORS[i % OPTION_COLORS.length] }}>
                <span className="opacity-80">{letter(i)}</span>
                <span className="flex-1">{o.label}</span>
                {s.multi && on && <CheckCircle2 aria-label="Đã chọn" />}
              </button>
            );
          })}
          {s.multi && <Button disabled={busy || !pick.length} onClick={() => send(pick)} className="w-full py-3 text-lg">Gửi {pick.length ? `(${pick.length})` : ""}</Button>}
          {s.kind === "quiz" && <p className="text-xs text-slate-400">Chỉ chọn 1 lần, không đổi được. Đúng và nhanh thì được nhiều điểm.</p>}
        </div>
      ) : s.kind === "cloud" ? (
        <form className="space-y-2" onSubmit={(e) => {
          e.preventDefault();
          void send(words);
        }}>
          {words.map((w, i) => (
            <Input key={i} value={w} maxLength={30} placeholder={i === 0 ? "Một từ hoặc cụm từ" : "Thêm từ (không bắt buộc)"} aria-label={`Từ ${i + 1}`}
              onChange={(e) => setWords((ws) => ws.map((x, k) => (k === i ? e.target.value : x)))} />
          ))}
          <Button type="submit" disabled={busy || !words.some((w) => w.trim())} className="w-full py-3 text-lg"><Send size={18} className="mr-1 inline" aria-hidden />Gửi</Button>
        </form>
      ) : (
        <form className="space-y-2" onSubmit={(e) => {
          e.preventDefault();
          void send([text]);
        }}>
          <Textarea value={text} maxLength={500} rows={4} placeholder="Câu trả lời của bạn" aria-label="Câu trả lời" onChange={(e) => setText(e.target.value)} />
          <Button type="submit" disabled={busy || !text.trim()} className="w-full py-3 text-lg"><Send size={18} className="mr-1 inline" aria-hidden />Gửi</Button>
        </form>
      )}
    </Card>
  );
}

function Answered({ v, mine }: { v: View; mine: string[] }) {
  const s = v.slide!;
  const label = (id: string) => s.options.find((o) => o.id === id)?.label ?? id;
  const voters = Math.max(1, s.voters ?? 1);
  return (
    <div className="space-y-3">
      <p className="flex items-center gap-2 rounded-xl bg-emerald-500/10 px-3 py-2 text-emerald-200">
        <CheckCircle2 size={18} aria-hidden /> Đã gửi: {s.kind === "poll" || s.kind === "quiz" ? mine.map(label).join(", ") : mine.join(", ")}
      </p>
      {s.kind === "quiz" && v.me?.correct != null && (
        <p className={cx("flex items-center gap-2 rounded-xl px-3 py-3 text-lg font-semibold", v.me.correct ? "bg-emerald-500/15 text-emerald-200" : "bg-rose-500/15 text-rose-200")}>
          {v.me.correct ? <CheckCircle2 aria-hidden /> : <XCircle aria-hidden />}
          {v.me.correct ? `Đúng! +${v.me.points} điểm` : `Chưa đúng. Đáp án: ${(s.reveal ?? []).map(label).join(", ")}`}
        </p>
      )}
      {s.kind === "quiz" && v.rank && <p className="text-sm text-slate-300">Bạn đang hạng {v.rank}/{v.players} với {v.points} điểm.</p>}
      {s.results && s.kind === "poll" && (
        <Bars rows={s.options.map((o) => ({ ...o, n: s.results![o.id] ?? 0, pct: Math.round(((s.results![o.id] ?? 0) / voters) * 100) }))} />
      )}
      {s.kind === "quiz" && v.me?.correct == null && <p className="text-sm text-slate-400">Chờ hết giờ để xem đáp án…</p>}
      {(s.kind === "cloud" || s.kind === "open") && <p className="text-sm text-slate-400">Xem kết quả trên màn chiếu nhé.</p>}
    </div>
  );
}

function QaBlock({ v, busy, act }: { v: View; busy: boolean; act: (fn: string, a: Record<string, unknown>) => Promise<boolean> }) {
  const s = v.slide!;
  const [q, setQ] = useState("");
  const qs = s.questions ?? [];
  const mineCount = qs.filter((x) => x.mine).length;
  return (
    <div className="space-y-4">
      {v.accepting && mineCount < 3 ? (
        <form className="space-y-2" onSubmit={async (e) => {
          e.preventDefault();
          if (await act("live_ask", { p_slide: s.id, p_body: q })) setQ("");
        }}>
          <Textarea value={q} maxLength={300} rows={3} placeholder="Câu hỏi của bạn (không hiện tên trên màn chiếu)" aria-label="Câu hỏi" onChange={(e) => setQ(e.target.value)} />
          <Button type="submit" disabled={busy || !q.trim()} className="w-full py-3 text-lg"><Send size={18} className="mr-1 inline" aria-hidden />Gửi câu hỏi</Button>
        </form>
      ) : (
        <p className="text-sm text-slate-400">{v.accepting ? "Bạn đã gửi đủ 3 câu hỏi." : "Giảng viên đã khoá gửi câu hỏi."}</p>
      )}
      <QaList items={qs} voted={new Set(qs.filter((x) => x.voted).map((x) => x.id))} onVote={v.accepting && !busy ? (id) => void act("live_vote", { p_question: id }) : undefined} />
    </div>
  );
}
