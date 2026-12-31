"use client";
// Trang /tuong-tac (0055): danh sách phiên tương tác + soạn câu. Chiếu ở /tuong-tac/chieu?phien=<id>.
import { ArrowDown, ArrowUp, Copy, MonitorPlay, Plus, Save, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { vnDateTime } from "@/lib/datetime";
import { blankSlide, cleanSlide, KIND_HINT, KIND_LABEL, letter, newOptionId, slideProblem, spacedCode, type LiveDeck, type LiveKind, type LiveSlide } from "@/lib/live";
import { sb, viError } from "@/lib/supabase/client";
import { Badge, Button, Card, cx, ErrorText, Field, Input, Select, Spinner, Textarea } from "../ui";
import { OPTION_COLORS } from "./live-visuals";
import { Xh } from "../xh";

type ClassOpt = { id: string; section_code: string; label: string | null; courses: { name: string } | null; semesters: { is_current: boolean } | null };
type DeckRow = LiveDeck & { live_slides: { count: number }[] };

const KINDS: LiveKind[] = ["poll", "cloud", "quiz", "open", "qa"];
const STATUS: Record<LiveDeck["status"], { label: string; tone: "slate" | "emerald" | "violet" }> = {
  draft: { label: "Chưa chiếu", tone: "slate" },
  live: { label: "Đang chiếu", tone: "emerald" },
  ended: { label: "Đã kết thúc", tone: "violet" },
};

const classText = (c: ClassOpt) => `${c.courses?.name ?? c.label ?? "Lớp"} · ${c.section_code}`;

export function LiveHub() {
  const params = useSearchParams();
  const id = params.get("phien");
  return id ? <LiveEditor id={id} /> : <DeckList preClass={params.get("lop")} />;
}

function DeckList({ preClass }: { preClass: string | null }) {
  const router = useRouter();
  const [decks, setDecks] = useState<DeckRow[] | null>(null);
  const [classes, setClasses] = useState<ClassOpt[]>([]);
  const [title, setTitle] = useState("");
  const [classId, setClassId] = useState(preClass ?? "");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const [d, c] = await Promise.all([
      sb().from("live_decks").select("*, live_slides!live_slides_deck_id_fkey(count)").order("created_at", { ascending: false }).limit(200),
      sb().from("classes").select("id, section_code, label, courses(name), semesters(is_current)").order("created_at", { ascending: false }).limit(300),
    ]);
    if (d.error) {
      setErr(viError(d.error));
      setDecks([]);
      return;
    }
    setDecks((d.data ?? []) as unknown as DeckRow[]);
    setClasses(((c.data ?? []) as unknown as ClassOpt[]).sort((a, b) => Number(!!b.semesters?.is_current) - Number(!!a.semesters?.is_current)));
  }, []);
  useEffect(() => {
    Promise.resolve().then(load);
  }, [load]);

  const byClass = useMemo(() => new Map(classes.map((c) => [c.id, c])), [classes]);
  const shown = useMemo(() => (decks ?? []).filter((d) => !preClass || d.class_id === preClass), [decks, preClass]);

  async function create() {
    setBusy(true);
    setErr("");
    const { data, error } = await sb()
      .from("live_decks")
      .insert({ title: title.trim() || `Tương tác ${new Date().toLocaleDateString("vi-VN")}`, class_id: classId || null, code: "" })
      .select("id")
      .single();
    setBusy(false);
    if (error) return setErr(viError(error));
    router.push(`/tuong-tac?phien=${data.id}`);
  }

  async function remove(d: DeckRow) {
    if (!confirm(`Xoá phiên "${d.title}" cùng mọi câu trả lời? Không khôi phục được.`)) return;
    const { error } = await sb().from("live_decks").delete().eq("id", d.id);
    if (error) return setErr(viError(error));
    setDecks((x) => x?.filter((y) => y.id !== d.id) ?? null);
  }

  async function duplicate(d: DeckRow) {
    setErr("");
    const s = await sb().from("live_slides").select("*").eq("deck_id", d.id).order("position").order("created_at");
    if (s.error) return setErr(viError(s.error));
    const n = await sb().from("live_decks").insert({ title: `${d.title} (bản sao)`, class_id: d.class_id, code: "" }).select("id").single();
    if (n.error) return setErr(viError(n.error));
    const rows = (s.data as LiveSlide[]).map((x, i) => ({ deck_id: n.data.id, position: i, kind: x.kind, prompt: x.prompt, options: x.options, correct: x.correct, multi: x.multi, time_limit: x.time_limit }));
    if (rows.length) {
      const r = await sb().from("live_slides").insert(rows);
      if (r.error) return setErr(viError(r.error));
    }
    router.push(`/tuong-tac?phien=${n.data.id}`);
  }

  return (
    <div className="space-y-4">
      <p className="max-w-3xl text-sm text-slate-300">
        <Xh cap /> soạn vài câu (bình chọn, đám mây từ, câu đố có bảng xếp hạng, câu hỏi mở, hỏi đáp), bấm <b>Chiếu</b> rồi đưa màn hình lên máy chiếu.
        Sinh viên quét QR hoặc vào <b>/vao</b> gõ mã 6 số, không cần đăng nhập. Kết quả hiện ngay và được lưu lại để xem sau.
      </p>
      <Card className="space-y-3 p-4">
        <h2 className="font-semibold">Tạo phiên mới</h2>
        <div className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
          <Field label="Tên phiên">
            <Input value={title} maxLength={200} placeholder="vd Khởi động buổi 5 IMC (phím N)" data-hotkey="n" onChange={(e) => setTitle(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && !busy && create()} />
          </Field>
          <Field label="Gắn với lớp (không bắt buộc)">
            <Select value={classId} onChange={(e) => setClassId(e.target.value)}>
              <option value="">Không gắn lớp</option>
              {classes.map((c) => (
                <option key={c.id} value={c.id}>{classText(c)}</option>
              ))}
            </Select>
          </Field>
          <Button disabled={busy} onClick={create}>
            <Plus size={16} className="mr-1 inline" aria-hidden />
            {busy ? "Đang tạo…" : "Tạo phiên"}
          </Button>
        </div>
      </Card>
      <ErrorText>{err}</ErrorText>
      {decks === null ? (
        <Spinner />
      ) : !shown.length ? (
        <p className="text-sm text-slate-400">{preClass ? "Lớp này chưa có phiên tương tác." : "Chưa có phiên nào."}</p>
      ) : (
        <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {shown.map((d) => {
            const n = d.live_slides?.[0]?.count ?? 0;
            const c = d.class_id ? byClass.get(d.class_id) : undefined;
            return (
              <li key={d.id}>
                <Card className="lift flex h-full flex-col gap-2 p-4">
                  <div className="flex items-start justify-between gap-2">
                    <Link href={`/tuong-tac?phien=${d.id}`} className="font-semibold text-slate-50 hover:underline">{d.title}</Link>
                    <Badge tone={STATUS[d.status].tone}>{STATUS[d.status].label}</Badge>
                  </div>
                  <p className="text-xs text-slate-400">
                    {c ? `${classText(c)} · ` : ""}{n} câu · mã {spacedCode(d.code)} · {vnDateTime(d.started_at ?? d.created_at)}
                  </p>
                  <div className="mt-auto flex flex-wrap gap-2 pt-2">
                    <Button disabled={!n} onClick={() => router.push(`/tuong-tac/chieu?phien=${d.id}`)} className="px-3 py-1.5 text-sm">
                      <MonitorPlay size={15} className="mr-1 inline" aria-hidden />
                      {d.status === "ended" ? "Xem kết quả" : "Chiếu"}
                    </Button>
                    <Button variant="ghost" onClick={() => router.push(`/tuong-tac?phien=${d.id}`)} className="px-3 py-1.5 text-sm">Soạn câu</Button>
                    <Button variant="ghost" onClick={() => duplicate(d)} className="px-3 py-1.5 text-sm" aria-label="Tạo bản sao để dùng lại cho lớp khác">
                      <Copy size={15} className="inline" aria-hidden /> Bản sao
                    </Button>
                    <Button variant="ghost" onClick={() => remove(d)} className="px-2 py-1.5 text-sm" aria-label={`Xoá phiên ${d.title}`}>
                      <Trash2 size={15} aria-hidden />
                    </Button>
                  </div>
                </Card>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

type Draft = Pick<LiveSlide, "kind" | "prompt" | "options" | "correct" | "multi" | "time_limit"> & { id: string | null; key: string; dirty: boolean; position: number };

const toDraft = (s: LiveSlide): Draft => ({ ...s, key: s.id, dirty: false });

function LiveEditor({ id }: { id: string }) {
  const router = useRouter();
  const [deck, setDeck] = useState<LiveDeck | null | undefined>(undefined);
  const [items, setItems] = useState<Draft[]>([]);
  const [err, setErr] = useState("");
  const [saving, setSaving] = useState<string | null>(null);

  useEffect(() => {
    Promise.resolve().then(async () => {
      const [d, s] = await Promise.all([
        sb().from("live_decks").select("*").eq("id", id).maybeSingle(),
        sb().from("live_slides").select("*").eq("deck_id", id).order("position").order("created_at"),
      ]);
      if (d.error || s.error) return setErr(viError(d.error ?? s.error));
      setDeck((d.data as LiveDeck | null) ?? null);
      const list = ((s.data ?? []) as LiveSlide[]).map(toDraft);
      setItems(list.length ? list : [{ ...blankSlide("poll"), id: null, key: "new-0", dirty: true, position: 0 }]);
    });
  }, [id]);

  const patch = (key: string, p: Partial<Draft>) => setItems((xs) => xs.map((x) => (x.key === key ? { ...x, ...p, dirty: true } : x)));

  async function save(x: Draft): Promise<boolean> {
    const problem = slideProblem(x);
    if (problem) {
      setErr(`Câu ${items.indexOf(x) + 1}: ${problem}`);
      return false;
    }
    setSaving(x.key);
    setErr("");
    const c = cleanSlide(x);
    const row = { deck_id: id, position: x.position, kind: c.kind, prompt: c.prompt, options: c.options, correct: c.correct, multi: x.kind === "poll" && x.multi, time_limit: x.time_limit };
    const r = x.id ? await sb().from("live_slides").update(row).eq("id", x.id).select("*").single() : await sb().from("live_slides").insert(row).select("*").single();
    setSaving(null);
    if (r.error) {
      setErr(viError(r.error));
      return false;
    }
    setItems((xs) => xs.map((y) => (y.key === x.key ? { ...toDraft(r.data as LiveSlide), key: x.key } : y)));
    return true;
  }

  async function saveAll(): Promise<boolean> {
    for (const x of items) if (x.dirty && !(await save(x))) return false;
    return true;
  }

  function add(kind: LiveKind) {
    const position = items.length ? Math.max(...items.map((x) => x.position)) + 1 : 0;
    setItems((xs) => [...xs, { ...blankSlide(kind), id: null, key: `new-${Date.now()}`, dirty: true, position }]);
  }

  async function remove(x: Draft) {
    if (x.id) {
      if (!confirm("Xoá câu này cùng các câu trả lời của nó?")) return;
      const { error } = await sb().from("live_slides").delete().eq("id", x.id);
      if (error) return setErr(viError(error));
    }
    setItems((xs) => xs.filter((y) => y.key !== x.key));
  }

  async function move(i: number, d: -1 | 1) {
    const j = i + d;
    if (j < 0 || j >= items.length) return;
    const a = items[i];
    const b = items[j];
    const next = items.map((x, k) => (k === i ? { ...b, position: a.position } : k === j ? { ...a, position: b.position } : x));
    // vị trí trùng (câu thêm cùng lúc) → đánh lại 0..n
    const fixed = new Set(next.map((x) => x.position)).size === next.length ? next : next.map((x, k) => ({ ...x, position: k }));
    setItems(fixed);
    const changed = fixed.filter((x) => x.id && x.position !== items.find((y) => y.key === x.key)?.position);
    for (const x of changed) {
      const { error } = await sb().from("live_slides").update({ position: x.position }).eq("id", x.id!);
      if (error) return setErr(viError(error));
    }
  }

  async function rename(title: string) {
    if (!deck || !title.trim() || title.trim() === deck.title) return;
    const { error } = await sb().from("live_decks").update({ title: title.trim() }).eq("id", id);
    if (error) return setErr(viError(error));
    setDeck({ ...deck, title: title.trim() });
  }

  if (deck === undefined) return <Spinner />;
  if (deck === null) return <p className="text-sm text-slate-400">Không thấy phiên này. <Link className="underline" href="/tuong-tac">Về danh sách</Link></p>;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Link href="/tuong-tac" className="text-sm text-slate-400 hover:underline">← Các phiên</Link>
        <span className="text-sm text-slate-400">· mã {spacedCode(deck.code)}</span>
        <Badge tone={STATUS[deck.status].tone}>{STATUS[deck.status].label}</Badge>
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-64 flex-1">
          <Field label="Tên phiên">
            <Input defaultValue={deck.title} maxLength={200} onBlur={(e) => rename(e.target.value)} />
          </Field>
        </div>
        <Button
          disabled={!items.length || saving != null}
          onClick={async () => {
            if (await saveAll()) router.push(`/tuong-tac/chieu?phien=${id}`);
          }}
        >
          <MonitorPlay size={16} className="mr-1 inline" aria-hidden />
          {deck.status === "ended" ? "Xem kết quả" : "Lưu và chiếu"}
        </Button>
      </div>
      <ErrorText>{err}</ErrorText>

      <ol className="space-y-3">
        {items.map((x, i) => (
          <li key={x.key}>
            <Card className="space-y-3 p-4">
              <div className="flex flex-wrap items-center gap-2">
                <b className="text-slate-50">Câu {i + 1}</b>
                <Select value={x.kind} onChange={(e) => {
                  const k = e.target.value as LiveKind;
                  const need = k === "poll" || k === "quiz";
                  patch(x.key, { kind: k, options: need && x.options.length < 2 ? blankSlide(k).options : x.options });
                }} className="w-auto" aria-label="Loại câu">
                  {KINDS.map((k) => (
                    <option key={k} value={k}>{KIND_LABEL[k]}</option>
                  ))}
                </Select>
                <span className="ml-auto flex gap-1">
                  <IconBtn label="Lên trên" disabled={i === 0} onClick={() => move(i, -1)}><ArrowUp size={16} /></IconBtn>
                  <IconBtn label="Xuống dưới" disabled={i === items.length - 1} onClick={() => move(i, 1)}><ArrowDown size={16} /></IconBtn>
                  <IconBtn label="Xoá câu" onClick={() => remove(x)}><Trash2 size={16} /></IconBtn>
                </span>
              </div>
              <p className="text-xs text-slate-400">{KIND_HINT[x.kind]}</p>
              <Textarea value={x.prompt} maxLength={300} rows={2} placeholder={x.kind === "qa" ? "vd Các bạn còn thắc mắc gì về bài tập nhóm?" : "Nội dung câu hỏi"}
                onChange={(e) => patch(x.key, { prompt: e.target.value })} aria-label={`Nội dung câu ${i + 1}`} />
              {(x.kind === "poll" || x.kind === "quiz") && (
                <div className="space-y-2">
                  {x.options.map((o, k) => (
                    <div key={o.id} className="flex items-center gap-2">
                      <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-sm font-bold text-[#fff]" style={{ background: OPTION_COLORS[k % OPTION_COLORS.length] }}>{letter(k)}</span>
                      <Input value={o.label} maxLength={120} placeholder={`Lựa chọn ${letter(k)}`} aria-label={`Lựa chọn ${letter(k)}`}
                        onChange={(e) => patch(x.key, { options: x.options.map((y) => (y.id === o.id ? { ...y, label: e.target.value } : y)) })} />
                      {x.kind === "quiz" && (
                        <label className={cx("flex shrink-0 cursor-pointer items-center gap-1 rounded-lg border px-2 py-1.5 text-xs", x.correct.includes(o.id) ? "border-emerald-400/60 text-emerald-300" : "border-white/15 text-slate-300")}>
                          <input type="checkbox" checked={x.correct.includes(o.id)}
                            onChange={(e) => patch(x.key, { correct: e.target.checked ? [...x.correct, o.id] : x.correct.filter((c) => c !== o.id) })} />
                          Đúng
                        </label>
                      )}
                      <IconBtn label={`Bỏ lựa chọn ${letter(k)}`} disabled={x.options.length <= 2}
                        onClick={() => patch(x.key, { options: x.options.filter((y) => y.id !== o.id), correct: x.correct.filter((c) => c !== o.id) })}>
                        <Trash2 size={15} />
                      </IconBtn>
                    </div>
                  ))}
                  <div className="flex flex-wrap items-center gap-3">
                    {x.options.length < 8 && (
                      <Button variant="ghost" className="px-3 py-1.5 text-sm" onClick={() => patch(x.key, { options: [...x.options, { id: newOptionId(x.options), label: "" }] })}>
                        + Thêm lựa chọn
                      </Button>
                    )}
                    {x.kind === "poll" && (
                      <label className="flex items-center gap-2 text-sm text-slate-300">
                        <input type="checkbox" checked={x.multi} onChange={(e) => patch(x.key, { multi: e.target.checked })} />
                        Cho chọn nhiều
                      </label>
                    )}
                    {x.kind === "quiz" && (
                      <label className="flex items-center gap-2 text-sm text-slate-300">
                        Thời gian
                        <Select className="w-auto" value={x.time_limit} onChange={(e) => patch(x.key, { time_limit: Number(e.target.value) })}>
                          {[10, 15, 20, 30, 45, 60, 90, 120].map((t) => (
                            <option key={t} value={t}>{t} giây</option>
                          ))}
                        </Select>
                      </label>
                    )}
                  </div>
                </div>
              )}
              {x.dirty && (
                <div className="flex items-center gap-2">
                  <Button disabled={saving === x.key} onClick={() => save(x)} className="px-3 py-1.5 text-sm">
                    <Save size={15} className="mr-1 inline" aria-hidden />
                    {saving === x.key ? "Đang lưu…" : "Lưu câu"}
                  </Button>
                  <span className="text-xs text-amber-300">Chưa lưu</span>
                </div>
              )}
            </Card>
          </li>
        ))}
      </ol>
      <div className="flex flex-wrap gap-2">
        {KINDS.map((k) => (
          <Button key={k} variant="secondary" onClick={() => add(k)} className="px-3 py-1.5 text-sm">
            + {KIND_LABEL[k]}
          </Button>
        ))}
      </div>
    </div>
  );
}

function IconBtn({ label, onClick, disabled, children }: { label: string; onClick: () => void; disabled?: boolean; children: React.ReactNode }) {
  return (
    <button type="button" aria-label={label} title={label} disabled={disabled} onClick={onClick}
      className="grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-white/10 text-slate-300 hover:border-[var(--accent)] hover:text-white disabled:opacity-30">
      {children}
    </button>
  );
}
