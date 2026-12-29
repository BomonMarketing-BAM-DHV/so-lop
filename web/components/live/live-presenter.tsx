"use client";
// Màn chiếu tương tác (0055): phủ toàn màn hình trong khung giảng viên. Câu trả lời / câu hỏi / người vào đến qua Realtime
// (postgres_changes, giảng viên chủ phiên đọc được theo RLS), số người vào đếm lại mỗi 3 giây; mỗi lần đổi câu, khoá, ẩn kết quả thì gửi tín hiệu "sync"
// trên kênh broadcast live-<mã> để điện thoại sinh viên tải lại (điện thoại cũng tự tải lại định kỳ nếu mất kênh).
// Phím tắt: → / Space câu sau, ← câu trước, L khoá / mở trả lời, R ẩn / hiện kết quả, F toàn màn hình, Q mã vào, B xếp hạng.
import type { RealtimeChannel } from "@supabase/supabase-js";
import {
  ChevronLeft, ChevronRight, Download, Eye, EyeOff, Lock, LockOpen, Maximize2, Minimize2, Power, QrCode, RotateCcw, Trophy, Users, X,
} from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { joinUrl, KIND_LABEL, leaderboard, secondsLeft, sortQuestions, spacedCode, tally, wordCloud, type LiveAnswer, type LiveDeck, type LivePlayer, type LiveQuestion, type LiveSlide } from "@/lib/live";
import { qrSvg } from "@/lib/qr";
import { sb, viError } from "@/lib/supabase/client";
import { cx, ErrorText, Spinner } from "../ui";
import { Bars, Cloud, Leaderboard, OpenCards, OptionList, QaList } from "./live-visuals";

export function LivePresenterPage() {
  const id = useSearchParams().get("phien");
  if (!id) return <p className="text-sm text-slate-400">Thiếu mã phiên. <Link className="underline" href="/tuong-tac">Về danh sách</Link></p>;
  return <LivePresenter id={id} />;
}

function LivePresenter({ id }: { id: string }) {
  const router = useRouter();
  const [deck, setDeck] = useState<LiveDeck | null | undefined>(undefined);
  const [slides, setSlides] = useState<LiveSlide[]>([]);
  const [players, setPlayers] = useState<LivePlayer[]>([]);
  const [answers, setAnswers] = useState<LiveAnswer[]>([]);
  const [questions, setQuestions] = useState<LiveQuestion[]>([]);
  const [review, setReview] = useState(0); // câu đang xem khi phiên đã kết thúc
  const [showJoin, setShowJoin] = useState(true);
  const [showBoard, setShowBoard] = useState(false);
  const [full, setFull] = useState(false);
  const [err, setErr] = useState("");
  const [svg, setSvg] = useState("");
  const [now, setNow] = useState(() => Date.now());
  const bc = useRef<RealtimeChannel | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const origin = typeof window === "undefined" ? "" : location.origin;

  const loadAll = useCallback(async () => {
    const [d, s, p, a, q] = await Promise.all([
      sb().from("live_decks").select("*").eq("id", id).maybeSingle(),
      sb().from("live_slides").select("*").eq("deck_id", id).order("position").order("created_at"),
      sb().from("live_players").select("id, name, created_at").eq("deck_id", id).order("created_at").limit(1000),
      sb().from("live_answers").select("id, slide_id, player_id, value, correct, points, created_at").eq("deck_id", id).limit(20000),
      sb().from("live_questions").select("*").eq("deck_id", id).limit(2000),
    ]);
    const e = d.error ?? s.error ?? p.error ?? a.error ?? q.error;
    if (e) return setErr(viError(e));
    setDeck((d.data as LiveDeck | null) ?? null);
    setSlides((s.data ?? []) as LiveSlide[]);
    setPlayers((p.data ?? []) as LivePlayer[]);
    setAnswers((a.data ?? []) as LiveAnswer[]);
    setQuestions((q.data ?? []) as LiveQuestion[]);
    return (d.data as LiveDeck | null) ?? null;
  }, [id]);

  const sync = useCallback((nonce?: number) => {
    bc.current?.send({ type: "broadcast", event: "sync", payload: { nonce: nonce ?? 0 } });
  }, []);

  const update = useCallback(async (p: Partial<LiveDeck>) => {
    setDeck((d) => (d ? { ...d, ...p } : d));
    const { data, error } = await sb().from("live_decks").update(p).eq("id", id).select("*").single();
    if (error) {
      setErr(viError(error));
      return;
    }
    setErr("");
    setDeck(data as LiveDeck);
    sync((data as LiveDeck).nonce);
    // câu vừa mở lần đầu được máy chủ ghi giờ bắt đầu (câu đố tính giờ)
    if (p.current_slide || p.status === "live") {
      const s = await sb().from("live_slides").select("*").eq("deck_id", id).order("position").order("created_at");
      if (!s.error) setSlides((s.data ?? []) as LiveSlide[]);
    }
  }, [id, sync]);

  // Tải lần đầu; phiên chưa chiếu thì bắt đầu ở câu 1
  useEffect(() => {
    let stop = false;
    Promise.resolve().then(async () => {
      const d = await loadAll();
      if (stop || !d) return;
      const first = (await sb().from("live_slides").select("id").eq("deck_id", id).order("position").order("created_at").limit(1)).data?.[0]?.id;
      if (d.status === "draft" && first) await update({ status: "live", current_slide: first, accepting: true });
      else if (d.status === "live" && !d.current_slide && first) await update({ current_slide: first });
      if (d.status === "ended") setShowJoin(false);
    });
    return () => {
      stop = true;
    };
  }, [id, loadAll, update]);

  // QR vào phiên
  useEffect(() => {
    if (!deck?.code) return;
    qrSvg(joinUrl(origin, deck.code)).then(setSvg);
  }, [deck?.code, origin]);

  // Realtime: câu trả lời, câu hỏi, người vào
  const qaPing = useRef(0);
  useEffect(() => {
    if (!deck?.code) return;
    const pingQa = () => {
      const t = Date.now();
      if (t - qaPing.current < 2000) return;
      qaPing.current = t;
      setTimeout(() => sync(), 300);
    };
    const db = sb()
      .channel(`live-db-${id}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "live_answers", filter: `deck_id=eq.${id}` }, (m) =>
        setAnswers((xs) => (xs.some((x) => x.id === (m.new as LiveAnswer).id) ? xs : [...xs, m.new as LiveAnswer])))
      .on("postgres_changes", { event: "*", schema: "public", table: "live_questions", filter: `deck_id=eq.${id}` }, (m) => {
        if (m.eventType === "DELETE") return;
        const q = m.new as LiveQuestion;
        setQuestions((xs) => (xs.some((x) => x.id === q.id) ? xs.map((x) => (x.id === q.id ? q : x)) : [...xs, q]));
        pingQa();
      })
      .subscribe();
    const ch = sb().channel(`live-${deck.code}`, { config: { broadcast: { self: false } } }).subscribe();
    bc.current = ch;
    // người vào: đếm lại mỗi 3 giây (bảng người tham gia không phát Realtime vì có mã riêng của sinh viên)
    const p = setInterval(async () => {
      const r = await sb().from("live_players").select("id, name, created_at").eq("deck_id", id).order("created_at").limit(1000);
      if (!r.error) setPlayers((r.data ?? []) as LivePlayer[]);
    }, 3_000);
    // phòng khi mất Realtime: tải lại toàn bộ mỗi 20 giây
    const t = setInterval(loadAll, 20_000);
    return () => {
      clearInterval(t);
      clearInterval(p);
      sb().removeChannel(db);
      sb().removeChannel(ch);
      bc.current = null;
    };
  }, [deck?.code, id, loadAll, sync]);

  // Đồng hồ cho câu đố
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    const on = () => setFull(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", on);
    return () => document.removeEventListener("fullscreenchange", on);
  }, []);

  const ended = deck?.status === "ended";
  const idx = useMemo(() => {
    if (!deck) return 0;
    if (ended) return Math.min(review, Math.max(0, slides.length - 1));
    const i = slides.findIndex((s) => s.id === deck.current_slide);
    return i < 0 ? 0 : i;
  }, [deck, ended, review, slides]);
  const slide = slides[idx] as LiveSlide | undefined;
  const slideAnswers = useMemo(() => answers.filter((a) => a.slide_id === slide?.id), [answers, slide?.id]);
  const board = useMemo(() => leaderboard(players, answers), [players, answers]);
  const hasQuiz = slides.some((s) => s.kind === "quiz");

  const go = useCallback((d: -1 | 1) => {
    const j = idx + d;
    if (j < 0 || j >= slides.length) return;
    setShowBoard(false);
    if (ended) setReview(j);
    else void update({ current_slide: slides[j].id, accepting: true });
  }, [ended, idx, slides, update]);

  const toggleFull = useCallback(() => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void root.current?.requestFullscreen?.();
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.closest("input, textarea, select")) return;
      if (e.key === "ArrowRight" || e.key === "PageDown" || e.key === " ") {
        e.preventDefault();
        go(1);
      } else if (e.key === "ArrowLeft" || e.key === "PageUp") go(-1);
      else if (e.key.toLowerCase() === "f") toggleFull();
      else if (e.key.toLowerCase() === "q") setShowJoin((x) => !x);
      else if (e.key.toLowerCase() === "b" && hasQuiz) setShowBoard((x) => !x);
      else if (!ended && deck && e.key.toLowerCase() === "l") void update({ accepting: !deck.accepting });
      else if (!ended && deck && e.key.toLowerCase() === "r") void update({ show_results: !deck.show_results });
      else if (e.key === "Escape") {
        setShowJoin(false);
        setShowBoard(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [deck, ended, go, hasQuiz, toggleFull, update]);

  async function reset() {
    if (!slide || !confirm("Làm lại câu này? Câu trả lời / câu hỏi của câu này sẽ bị xoá.")) return;
    const { error } = await sb().rpc("live_reset_slide", { p_slide: slide.id });
    if (error) return setErr(viError(error));
    await loadAll();
    sync();
  }

  async function toggleQuestion(qid: string, field: "answered" | "hidden") {
    const q = questions.find((x) => x.id === qid);
    if (!q) return;
    const v = !q[field];
    setQuestions((xs) => xs.map((x) => (x.id === qid ? { ...x, [field]: v } : x)));
    const { error } = await sb().from("live_questions").update({ [field]: v }).eq("id", qid);
    if (error) setErr(viError(error));
    sync();
  }

  async function exportXlsx() {
    if (!deck) return;
    const XLSX = await import("xlsx");
    const names = new Map(players.map((p) => [p.id, p.name]));
    const at = (s: string) => new Date(s).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" });
    const rows = slides.flatMap((s, i) => {
      const label = (v: string) => s.options.find((o) => o.id === v)?.label ?? v;
      return answers
        .filter((a) => a.slide_id === s.id)
        .map((a) => ({
          "Câu": i + 1, "Loại": KIND_LABEL[s.kind], "Nội dung câu": s.prompt, "Tên": names.get(a.player_id) ?? "",
          "Trả lời": a.value.map(s.kind === "poll" || s.kind === "quiz" ? label : (x: string) => x).join("; "),
          "Đúng": s.kind === "quiz" ? (a.correct ? "Đúng" : "Sai") : "", "Điểm": s.kind === "quiz" ? a.points : "", "Lúc": at(a.created_at),
        }));
    });
    const qa = slides.flatMap((s, i) => sortQuestions(questions.filter((q) => q.slide_id === s.id)).map((q) => ({
      "Câu": i + 1, "Câu hỏi của sinh viên": q.body, "Người hỏi": names.get(q.player_id) ?? "", "Lượt thích": q.votes,
      "Đã trả lời": q.answered ? "Có" : "", "Ẩn": q.hidden ? "Có" : "", "Lúc": at(q.created_at),
    })));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows.length ? rows : [{ "Câu": "", "Trả lời": "Chưa có" }]), "Câu trả lời");
    if (hasQuiz) XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(board.map((r) => ({ "Hạng": r.rank, "Tên": r.name, "Số câu đúng": r.right, "Điểm": r.points }))), "Xếp hạng câu đố");
    if (qa.length) XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(qa), "Hỏi đáp");
    XLSX.writeFile(wb, `Kết quả tương tác - ${deck.title.replace(/[\\/:*?"<>|]/g, " ").trim()}.xlsx`);
  }

  if (deck === undefined) return <Spinner />;
  if (deck === null) return <p className="text-sm text-slate-400">Không thấy phiên này. <Link className="underline" href="/tuong-tac">Về danh sách</Link></p>;

  const left = slide?.kind === "quiz" ? secondsLeft(slide.opened_at, slide.time_limit, now) : 0;
  const quizRunning = !ended && slide?.kind === "quiz" && deck.accepting && left > 0;
  const showRes = ended || deck.show_results;
  const host = origin.replace(/^https?:\/\//, "");

  return (
    <div ref={root} className="fixed inset-0 z-[60] flex flex-col bg-galaxy-900 text-slate-50">
      {/* Đầu: cách vào phiên */}
      <header className="flex flex-wrap items-center gap-x-6 gap-y-1 border-b border-white/10 px-5 py-3">
        <button type="button" onClick={() => setShowJoin(true)} className="flex items-center gap-3 text-left" aria-label="Hiện mã QR to">
          <span className="grid h-14 w-14 shrink-0 place-items-center rounded-lg bg-[#fff] p-1 [&>svg]:h-full [&>svg]:w-full" dangerouslySetInnerHTML={{ __html: svg }} />
          <span className="text-lg leading-tight">
            Vào <b>{host}/vao</b>
            <br />
            mã <b className="text-2xl tracking-widest text-[var(--accent)] tabular-nums">{spacedCode(deck.code)}</b>
          </span>
        </button>
        <span className="flex items-center gap-2 text-lg text-slate-300"><Users size={20} aria-hidden /><b className="tabular-nums text-slate-50">{players.length}</b> người vào</span>
        <span className="ml-auto truncate text-lg text-slate-400">{deck.title}</span>
      </header>

      {/* Thân: câu đang chiếu */}
      <main className="flex min-h-0 flex-1 flex-col overflow-y-auto px-6 py-6 md:px-12">
        <ErrorText>{err}</ErrorText>
        {!slide ? (
          <p className="m-auto text-2xl text-slate-400">Phiên chưa có câu nào. <Link className="underline" href={`/tuong-tac?phien=${id}`}>Soạn câu</Link></p>
        ) : (
          <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6">
            <div className="flex flex-wrap items-center gap-3 text-lg text-slate-400">
              <span>Câu {idx + 1}/{slides.length} · {KIND_LABEL[slide.kind]}</span>
              {!ended && !deck.accepting && <span className="rounded-full bg-amber-500/15 px-3 py-0.5 text-amber-300">Đã khoá trả lời</span>}
              {ended && <span className="rounded-full bg-violet-500/15 px-3 py-0.5 text-violet-300">Phiên đã kết thúc · đang xem lại</span>}
              <span className="ml-auto tabular-nums">
                {slide.kind === "qa" ? `${questions.filter((q) => q.slide_id === slide.id).length} câu hỏi` : `${slideAnswers.length} trả lời`}
              </span>
            </div>
            <h2 className="text-3xl font-bold leading-tight md:text-5xl">{slide.prompt}</h2>
            {slide.kind === "quiz" && !ended && (
              <div className={cx("text-center text-6xl font-bold tabular-nums", left <= 5 && left > 0 ? "text-rose-300" : "text-[var(--accent)]")} aria-live="polite">
                {left > 0 && deck.accepting ? left : "Hết giờ"}
              </div>
            )}
            <div className="flex-1">
              <SlideBody slide={slide} answers={slideAnswers} questions={questions.filter((q) => q.slide_id === slide.id)}
                showRes={showRes} quizRunning={quizRunning} onToggle={toggleQuestion} />
            </div>
          </div>
        )}
      </main>

      {/* Điều khiển */}
      <footer className="flex flex-wrap items-center gap-2 border-t border-white/10 px-4 py-2">
        <Ctl label="Câu trước (←)" onClick={() => go(-1)} disabled={idx === 0}><ChevronLeft size={20} /></Ctl>
        <span className="min-w-14 text-center text-sm tabular-nums text-slate-300">{slides.length ? idx + 1 : 0}/{slides.length}</span>
        <Ctl label="Câu sau (→)" onClick={() => go(1)} disabled={idx >= slides.length - 1} primary><ChevronRight size={20} /></Ctl>
        {!ended && (
          <>
            <Ctl label={deck.accepting ? "Khoá trả lời (L)" : "Mở trả lời (L)"} onClick={() => update({ accepting: !deck.accepting })} text={deck.accepting ? "Khoá" : "Mở lại"}>
              {deck.accepting ? <Lock size={18} /> : <LockOpen size={18} />}
            </Ctl>
            <Ctl label={deck.show_results ? "Ẩn kết quả (R)" : "Hiện kết quả (R)"} onClick={() => update({ show_results: !deck.show_results })} text={deck.show_results ? "Ẩn kết quả" : "Hiện kết quả"}>
              {deck.show_results ? <EyeOff size={18} /> : <Eye size={18} />}
            </Ctl>
            <Ctl label="Làm lại câu này" onClick={reset} text="Làm lại"><RotateCcw size={18} /></Ctl>
          </>
        )}
        {hasQuiz && <Ctl label="Bảng xếp hạng (B)" onClick={() => setShowBoard((x) => !x)} text="Xếp hạng"><Trophy size={18} /></Ctl>}
        <span className="ml-auto flex flex-wrap gap-2">
          <Ctl label="Mã vào (Q)" onClick={() => setShowJoin(true)}><QrCode size={18} /></Ctl>
          <Ctl label="Tải kết quả Excel" onClick={exportXlsx}><Download size={18} /></Ctl>
          <Ctl label={full ? "Thoát toàn màn hình (F)" : "Toàn màn hình (F)"} onClick={toggleFull}>{full ? <Minimize2 size={18} /> : <Maximize2 size={18} />}</Ctl>
          {ended ? (
            <Ctl label="Mở lại phiên" onClick={() => update({ status: "live", current_slide: slides[idx]?.id ?? null, accepting: true })} text="Mở lại"><Power size={18} /></Ctl>
          ) : (
            <Ctl label="Kết thúc phiên" onClick={() => confirm("Kết thúc phiên? Sinh viên không trả lời được nữa, kết quả vẫn được lưu.") && update({ status: "ended" })} text="Kết thúc"><Power size={18} /></Ctl>
          )}
          <Ctl label="Đóng màn chiếu" onClick={() => {
            if (document.fullscreenElement) void document.exitFullscreen();
            router.push(`/tuong-tac?phien=${id}`);
          }}><X size={18} /></Ctl>
        </span>
      </footer>

      {showJoin && (
        <Overlay onClose={() => setShowJoin(false)}>
          <div className="flex flex-col items-center gap-6 md:flex-row md:gap-12">
            <div className="aspect-square w-[min(60dvh,440px)] rounded-3xl bg-[#fff] p-4 [&>svg]:h-full [&>svg]:w-full" role="img" aria-label="Mã QR vào phiên" dangerouslySetInnerHTML={{ __html: svg }} />
            <div className="space-y-3 text-center md:text-left">
              <p className="text-2xl text-slate-300">Quét QR, hoặc vào</p>
              <p className="text-4xl font-bold">{host}/vao</p>
              <p className="text-2xl text-slate-300">rồi gõ mã</p>
              <p className="text-7xl font-bold tracking-widest text-[var(--accent)] tabular-nums">{spacedCode(deck.code)}</p>
              <p className="flex items-center justify-center gap-2 text-2xl text-slate-300 md:justify-start"><Users size={26} aria-hidden /><b className="text-slate-50 tabular-nums">{players.length}</b> người đã vào</p>
              <button type="button" onClick={() => setShowJoin(false)} className="mt-2 rounded-xl bg-[var(--accent)] px-6 py-3 text-xl font-semibold text-[#fff]">Bắt đầu</button>
            </div>
          </div>
        </Overlay>
      )}
      {showBoard && (
        <Overlay onClose={() => setShowBoard(false)}>
          <div className="w-full max-w-3xl space-y-4">
            <h2 className="flex items-center gap-3 text-4xl font-bold"><Trophy className="text-amber-300" size={40} aria-hidden /> Bảng xếp hạng</h2>
            <Leaderboard rows={board} big />
          </div>
        </Overlay>
      )}
    </div>
  );
}

function SlideBody({ slide, answers, questions, showRes, quizRunning, onToggle }: {
  slide: LiveSlide;
  answers: LiveAnswer[];
  questions: LiveQuestion[];
  showRes: boolean;
  quizRunning: boolean;
  onToggle: (id: string, f: "answered" | "hidden") => void;
}) {
  if (slide.kind === "qa") return <QaList items={sortQuestions(questions)} big onToggle={onToggle} />;
  if (!showRes) return <p className="py-10 text-center text-3xl text-slate-400">Kết quả đang ẩn · {answers.length} bạn đã trả lời</p>;
  if (slide.kind === "poll") return answers.length ? <Bars rows={tally(slide.options, answers)} big /> : <OptionList options={slide.options} big />;
  if (slide.kind === "quiz") {
    if (quizRunning || !answers.length) return <OptionList options={slide.options} big />;
    return <Bars rows={tally(slide.options, answers)} correct={slide.correct} big />;
  }
  if (slide.kind === "cloud") return <Cloud words={wordCloud(answers)} big />;
  return <OpenCards items={[...answers].sort((a, b) => b.created_at.localeCompare(a.created_at)).map((a) => ({ id: a.id, text: a.value.join(" ") }))} big />;
}

function Ctl({ label, onClick, disabled, primary, text, children }: { label: string; onClick: () => void; disabled?: boolean; primary?: boolean; text?: string; children: ReactNode }) {
  return (
    <button type="button" aria-label={label} title={label} disabled={disabled} onClick={onClick}
      className={cx("flex h-10 items-center gap-1.5 rounded-xl px-3 text-sm font-medium disabled:opacity-30",
        primary ? "bg-[var(--accent)] text-[#fff] hover:bg-[var(--accent-hover)]" : "border border-white/15 text-slate-200 hover:border-[var(--accent)]")}>
      {children}
      {text && <span className="hidden sm:inline">{text}</span>}
    </button>
  );
}

function Overlay({ onClose, children }: { onClose: () => void; children: ReactNode }) {
  return (
    <div className="absolute inset-0 z-10 flex items-center justify-center bg-galaxy-900/95 p-6" role="dialog" aria-modal>
      <button type="button" onClick={onClose} aria-label="Đóng (Esc)" className="absolute top-4 right-4 grid h-11 w-11 place-items-center rounded-xl border border-white/15 text-slate-200 hover:border-[var(--accent)]">
        <X size={22} />
      </button>
      {children}
    </div>
  );
}
