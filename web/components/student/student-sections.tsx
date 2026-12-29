"use client";
// Các mục còn lại của Cổng sinh viên: Điểm, Điểm danh, Đơn từ, Nhóm (% đóng góp), Xác nhận điểm.
import { Check, Send, X } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { vnDateTime } from "@/lib/datetime";
import { fmt } from "@/lib/grading/words";
import { dmy, todayVN, weekdayOf } from "@/lib/schedule";
import { sb, viError } from "@/lib/supabase/client";
import { n, type GradeRow } from "@/lib/types";
import { CONF_LABEL } from "../confirm-tab";
import { REQ_LABEL, STATUS_LABEL, type Req, type ReqType } from "../requests-tab";
import { Badge, Button, Card, cx, ErrorText, Field, Input, LoadError, Notice, Select, Spinner, Textarea } from "../ui";
import type { MyClass } from "./portal";
import { fitCaps, fitPlan, fitText, type FitPlan } from "@/lib/group-fit";
import { COLOR_CLS } from "@/lib/tracker";

/** Gọi hàm tải dữ liệu sau khi gắn component (tránh setState đồng bộ trong effect). */
function useLoad(load: () => Promise<void>) {
  useEffect(() => {
    Promise.resolve().then(load);
  }, [load]);
}

/* ----------------------------- Điểm ----------------------------- */

export function StudentGrades({ cls }: { cls: MyClass }) {
  const [g, setG] = useState<GradeRow | null | undefined>(undefined);
  const [err, setErr] = useState("");
  const show = cls.portal?.show_grades === true;
  const load = useCallback(async () => {
    if (!show) return setG(null);
    const { data, error } = await sb().from("v_grades").select("*").eq("enrollment_id", cls.enrollment_id).maybeSingle();
    if (error) return setErr(viError(error));
    setG(data as GradeRow | null);
  }, [cls.enrollment_id, show]);
  useLoad(load);

  if (!show) return <Card className="p-5 text-sm text-slate-300">Giảng viên chưa công bố điểm của lớp này.</Card>;
  if (err) return <ErrorText>{err}</ErrorText>;
  if (g === undefined) return <Spinner />;
  if (!g) return <Card className="p-5 text-sm text-slate-300">Chưa có điểm.</Card>;
  const st = g.attendance_status;
  const tone = st === "Rớt môn" ? "rose" : st === "Cải thiện chuyên cần" ? "amber" : "green";
  const cells: [string, number | null, number, string?][] = [
    ["Chuyên cần (TX)", n(g.tx), 2],
    ["Bài tập (BT)", n(g.bt), 2],
    ["Thuyết trình (TT)", n(g.tt), 2],
    ["Điểm quá trình (QT)", n(g.gk), 1, "text-cyan-200"],
    ["Điểm cuối kỳ (CK)", n(g.ck), 1, "text-cyan-200"],
  ];
  return (
    <div className="space-y-3">
      <Card dense className="grid grid-cols-2 gap-px overflow-hidden sm:grid-cols-5">
        {cells.map(([label, v, d, c]) => (
          <div key={label} className="bg-galaxy-panel/60 p-3">
            <div className="text-xs text-slate-400">{label}</div>
            <div className={cx("text-2xl font-semibold tabular-nums", c ?? "text-slate-50")}>{v == null ? "—" : fmt(v, d)}</div>
          </div>
        ))}
      </Card>
      <Card className="flex flex-wrap items-center gap-2 p-3 text-sm">
        {st && <Badge tone={tone}>{st}</Badge>}
        <span className="text-slate-300">
          Đã học {g.sessions_held} buổi · có mặt {g.present_n} · vắng {g.absent_n} ({g.absent_ok} có phép) · trễ {g.late_n} · về sớm {g.early_n}
          {Number(g.bonus_pts) > 0 && ` · điểm cộng ${g.bonus_pts}`}
        </span>
      </Card>
      <p className="text-xs text-slate-400">Điểm có thể thay đổi đến khi giảng viên chốt. Thắc mắc thì dùng mục “Xác nhận điểm” (khi giảng viên mở) hoặc hỏi trực tiếp.</p>
    </div>
  );
}

/* --------------------------- Điểm danh --------------------------- */

type AttRow = { no: number; date: string | null; counted: boolean; present: boolean | null; source: string | null };
type AttReq = { type: "leave" | "late" | "early"; for_date: string };
/** Trạng thái hiện cho sinh viên, cùng màu với sổ điểm danh của giảng viên:
 *  Nghỉ không phép đỏ · Nghỉ có phép cam · Đi trễ / về sớm vàng · Có mặt xanh dương.
 *  Sinh viên không đọc được sổ theo mẫu, nên "có phép / trễ / sớm" lấy từ đơn đã duyệt của buổi đó
 *  (giảng viên bấm Nghỉ có phép / Đi trễ trong sổ thì app cũng ghi kèm một đơn đã duyệt). */
export function attLabel(r: AttRow, reqs: AttReq[], today: string): { text: string; color: "rose" | "orange" | "yellow" | "blue" | null } {
  const mine = r.date ? reqs.filter((x) => x.for_date === r.date) : [];
  if (r.present === true) {
    const late = mine.some((x) => x.type === "late");
    const early = mine.some((x) => x.type === "early");
    if (late || early) return { text: late && early ? "Đi trễ, về sớm" : late ? "Đi trễ" : "Về sớm", color: "yellow" };
    return { text: r.source === "qr" ? "Có mặt (QR)" : "Có mặt", color: "blue" };
  }
  if (r.present === false) return mine.some((x) => x.type === "leave") ? { text: "Nghỉ có phép", color: "orange" } : { text: "Nghỉ không phép", color: "rose" };
  if (r.date && r.date < today) return { text: "Chưa ghi", color: null };
  return { text: "", color: null };
}

export function StudentAttendance({ cls }: { cls: MyClass }) {
  const [rows, setRows] = useState<AttRow[] | null>(null);
  const [reqs, setReqs] = useState<AttReq[]>([]);
  const [err, setErr] = useState("");
  const load = useCallback(async () => {
    const [s, a, r] = await Promise.all([
      sb().from("sessions").select("id, no, date, counted").eq("class_id", cls.class_id).order("no"),
      sb().from("attendance").select("session_id, present, source").eq("enrollment_id", cls.enrollment_id),
      sb().from("requests").select("type, for_date").eq("enrollment_id", cls.enrollment_id).eq("status", "approved").in("type", ["leave", "late", "early"]).not("for_date", "is", null),
    ]);
    if (s.error || a.error) return setErr(viError(s.error ?? a.error));
    const m = new Map((a.data as { session_id: string; present: boolean; source: string }[]).map((x) => [x.session_id, x]));
    setReqs(r.error ? [] : (r.data as AttReq[]));
    setRows((s.data as { id: string; no: number; date: string | null; counted: boolean }[]).map((x) => ({ ...x, present: m.get(x.id)?.present ?? null, source: m.get(x.id)?.source ?? null })));
  }, [cls.class_id, cls.enrollment_id]);
  useLoad(load);

  if (err) return <ErrorText>{err}</ErrorText>;
  if (!rows) return <Spinner />;
  const today = todayVN();
  const labels = rows.map((r) => attLabel(r, reqs, today));
  const counted = rows.map((r, i) => ({ r, l: labels[i] })).filter((x) => x.r.counted);
  const n = (c: string) => counted.filter((x) => x.l.color === c).length;
  const sum: [string, number, string][] = [
    ["Có mặt", n("blue"), "text-[#2563eb]"],
    ["Trễ / sớm", n("yellow"), "text-[#a16207]"],
    ["Có phép", n("orange"), "text-[#ea580c]"],
    ["Không phép", n("rose"), "text-[#e11d48]"],
  ];
  return (
    <div className="space-y-3">
      <Card dense className="grid grid-cols-4 gap-px overflow-hidden text-center">
        {sum.map(([label, v, c]) => (
          <div key={label} className="bg-galaxy-panel/60 px-1 py-2.5">
            <div className={cx("text-xl font-semibold tabular-nums", v ? c : "text-slate-400")}>{v}</div>
            <div className="text-[11px] text-slate-400">{label}</div>
          </div>
        ))}
      </Card>
      <Card dense className="overflow-hidden">
        <ul className="divide-y divide-white/[0.06]">
          {rows.map((r, i) => {
            const l = labels[i];
            return (
              <li key={r.no} className="flex items-center justify-between gap-3 px-4 py-2 text-sm">
                <span>
                  <b>Buổi {r.no}</b> <span className="text-slate-400">{dmy(r.date)}</span>
                  {!r.counted && <span className="ml-2 text-xs text-slate-500">(không tính)</span>}
                </span>
                {l.color ? (
                  <span className={cx("rounded-md px-2 py-0.5 text-xs font-medium", COLOR_CLS[l.color])}>{l.text}</span>
                ) : l.text ? (
                  <Badge>{l.text}</Badge>
                ) : (
                  <span className="text-xs text-slate-500">—</span>
                )}
              </li>
            );
          })}
        </ul>
        <p className="border-t border-white/10 px-4 py-2 text-xs text-slate-400">
          {cls.portal?.qr === true && "Điểm danh QR: quét mã giảng viên chiếu trên lớp. "}
          Ghi sai thì gửi đơn ở mục Đơn từ hoặc báo giảng viên.
        </p>
      </Card>
    </div>
  );
}

/* ---------------------------- Đơn từ ---------------------------- */

const WD = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"];
type DatedSession = { no: number; date: string };

/** Buổi mặc định khi mở form: buổi hôm nay, không có thì buổi sắp tới gần nhất, không có nữa thì buổi cuối. */
export function defaultSessionDate(list: DatedSession[], today: string): string {
  return (list.find((s) => s.date === today) ?? list.find((s) => s.date > today) ?? list.at(-1))?.date ?? today;
}

export function StudentRequests({ cls }: { cls: MyClass }) {
  const [list, setList] = useState<Req[] | null>(null);
  const [sessions, setSessions] = useState<DatedSession[] | null>(null);
  const [type, setType] = useState<ReqType>("leave");
  const [date, setDate] = useState(todayVN());
  const [other, setOther] = useState(false); // chọn ngày khác (không trùng buổi nào)
  const [reason, setReason] = useState("");
  const [err, setErr] = useState("");
  const [info, setInfo] = useState("");
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    const { data, error } = await sb().from("requests").select("id, enrollment_id, type, for_date, points, reason, status, created_at, decided_at").eq("enrollment_id", cls.enrollment_id).order("created_at", { ascending: false });
    if (error) return setErr(viError(error));
    setList(data as Req[]);
  }, [cls.enrollment_id]);
  useLoad(load);
  useEffect(() => {
    sb().from("sessions").select("no, date").eq("class_id", cls.class_id).not("date", "is", null).order("no").then(({ data }) => {
      const l = (data ?? []) as DatedSession[];
      setSessions(l);
      setDate(defaultSessionDate(l, todayVN()));
      setOther(!l.length);
    });
  }, [cls.class_id]);
  const noOf = (d: string | null) => (d ? sessions?.find((s) => s.date === d)?.no : undefined);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    setErr("");
    setInfo("");
    if (!date) return setErr("Chọn buổi học.");
    if (!reason.trim()) return setErr("Ghi lý do.");
    setBusy(true);
    const { error } = await sb().from("requests").insert({ class_id: cls.class_id, enrollment_id: cls.enrollment_id, type, for_date: date, reason: reason.trim(), status: "pending" });
    setBusy(false);
    if (error) return setErr(viError(error));
    setReason("");
    setInfo("Đã gửi đơn. Giảng viên duyệt xong thì điểm danh buổi đó tự cập nhật.");
    await load();
  }

  return (
    <div className="space-y-3">
      <Card className="p-4">
        <form onSubmit={send} className="space-y-3">
          <h3 className="font-semibold">Gửi đơn</h3>
          <Field label="Loại đơn">
            <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Loại đơn">
              {(["leave", "late", "early"] as ReqType[]).map((t) => (
                <button key={t} type="button" role="radio" aria-checked={type === t} onClick={() => setType(t)}
                  className={cx("tap rounded-xl border px-2 py-2 text-sm font-medium",
                    type === t ? "border-[#0f766e] bg-[#0f766e] text-[#fff]" : "border-white/25 text-slate-200 hover:border-[#0f766e]/55")}>
                  {t === "leave" ? "Vắng có phép" : t === "late" ? "Vào trễ" : "Về sớm"}
                </button>
              ))}
            </div>
          </Field>
          {sessions === null ? (
            <Spinner />
          ) : (
            <Field label="Buổi học" hint={sessions.length ? undefined : "Lớp chưa có lịch buổi học, chọn ngày."}>
              {!other ? (
                <Select value={date} onChange={(e) => { if (e.target.value === "__other") { setOther(true); setDate(todayVN()); } else setDate(e.target.value); }}>
                  {sessions.map((s) => (
                    <option key={s.no} value={s.date}>Buổi {s.no} · {WD[weekdayOf(s.date)]} {dmy(s.date)}{s.date === todayVN() ? " (hôm nay)" : ""}</option>
                  ))}
                  <option value="__other">Ngày khác…</option>
                </Select>
              ) : (
                <div className="flex gap-2">
                  <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
                  {sessions.length > 0 && <Button type="button" variant="ghost" onClick={() => { setOther(false); setDate(defaultSessionDate(sessions, todayVN())); }}>Chọn buổi</Button>}
                </div>
              )}
            </Field>
          )}
          <Field label="Lý do">
            <Textarea value={reason} onChange={(e) => setReason(e.target.value)} className="min-h-16" placeholder={type === "leave" ? "Vd: bị ốm" : type === "late" ? "Vd: kẹt xe, vào lớp khoảng 7 giờ 30" : "Vd: có việc gia đình, xin về lúc 10 giờ"} />
          </Field>
          <ErrorText>{err}</ErrorText>
          <Notice>{info}</Notice>
          <Button type="submit" disabled={busy}><Send size={16} /> {busy ? "Đang gửi…" : "Gửi đơn"}</Button>
        </form>
      </Card>
      {!list ? (
        <Spinner />
      ) : list.length > 0 && (
        <Card dense className="overflow-hidden">
          <ul className="divide-y divide-white/[0.06]">
            {list.map((r) => (
              <li key={r.id} className="space-y-0.5 px-4 py-2 text-sm">
                <div className="flex items-center justify-between gap-2">
                  <span>
                    <b>{REQ_LABEL[r.type]}</b> {noOf(r.for_date) ? `buổi ${noOf(r.for_date)} · ` : ""}{dmy(r.for_date)}
                    {r.type === "bonus" && r.points != null && <span className="text-emerald-300"> +{n(r.points)}</span>}
                  </span>
                  <Badge tone={STATUS_LABEL[r.status].tone}>{STATUS_LABEL[r.status].text}</Badge>
                </div>
                {r.reason && <div className="text-slate-300">{r.reason}</div>}
                <div className="text-xs text-slate-500">Gửi {vnDateTime(r.created_at)}</div>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}

/* ------------------------- Nhóm & % đóng góp ------------------------- */

type Member = { group_id: string; group_name: string; topic: string | null; enrollment_id: string; student_code: string; full_name: string; is_me: boolean; is_leader: boolean };

export function StudentGroups({ cls }: { cls: MyClass }) {
  const [ver, setVer] = useState(0); // tăng sau khi chọn / rời nhóm để thẻ nhóm tải lại
  const picking = cls.portal?.self_register === true;
  const pickKind = cls.portal?.pick_kind === "CK" ? "CK" : "TT";
  return (
    <div className="space-y-3">
      {picking && <GroupPicker cls={cls} kind={pickKind} onChanged={() => setVer((v) => v + 1)} />}
      {/* Thẻ nhóm trống chỉ hiện khi không còn gì khác để xem: lớp đang mở tự chọn nhóm thì khung chọn đã nói "chưa có nhóm". */}
      <GroupCard key={`TT${ver}`} cls={cls} kind="TT" title="Nhóm giữa kỳ (Thuyết trình)" open={cls.portal?.peer_tt === true} hideEmpty={picking} />
      <GroupCard key={`CK${ver}`} cls={cls} kind="CK" title="Nhóm cuối kỳ (Tiểu luận)" open={cls.portal?.peer_ck === true} hideEmpty />
    </div>
  );
}

type PickRow = { group_id: string; name: string; no: number; topic: string | null; present_session: number | null; members: number; leader_name: string | null; is_mine: boolean; is_leader: boolean };

/** Tự chọn nhóm (0039): giảng viên mở ở Quản lý nhóm. Nhóm trưởng đã có sẵn trong nhóm, không đổi được. */
function GroupPicker({ cls, kind, onChanged }: { cls: MyClass; kind: "TT" | "CK"; onChanged: () => void }) {
  const [rows, setRows] = useState<PickRow[] | null>(null);
  const [err, setErr] = useState("");
  const [info, setInfo] = useState("");
  const [busy, setBusy] = useState("");
  const raw = Number(cls.portal?.pick_max);
  const max = Number.isInteger(raw) && raw > 0 ? raw : null;
  // Tự khớp sĩ số (0051): số chỗ từng nhóm theo sĩ số lớp; database chưa có hàm thì dùng max chung như cũ.
  const [plan, setPlan] = useState<FitPlan | null>(null);
  const fitOn = cls.portal?.pick_fit === true;
  const peer = cls.portal?.[kind === "TT" ? "peer_tt" : "peer_ck"] === true;
  const load = useCallback(async () => {
    const { data, error } = await sb().rpc("group_pick_board", { p_class: cls.class_id });
    if (error) return setErr(viError(error));
    setErr("");
    setRows(data as PickRow[]);
    if (fitOn) {
      const f = await sb().rpc("group_pick_fit", { p_class: cls.class_id });
      const r = !f.error && Array.isArray(f.data) ? (f.data[0] as { n: number; k: number } | undefined) : undefined;
      setPlan(r ? fitPlan(r.n, r.k) : null);
    }
  }, [cls.class_id, fitOn]);
  useLoad(load);

  const mine = rows?.find((r) => r.is_mine) ?? null;
  const lead = rows?.find((r) => r.is_leader) ?? null;
  const caps = plan && rows ? fitCaps(plan, rows.map((r) => r.members)) : null;

  async function pick(r: PickRow | null) {
    if (mine && r && !confirm(`Chuyển từ ${mine.name} sang ${r.name}?`)) return;
    if (!r && mine && !confirm(`Rời ${mine.name}?`)) return;
    setBusy(r?.group_id ?? "leave");
    setErr("");
    setInfo("");
    const { error } = await sb().rpc("pick_my_group", { p_class: cls.class_id, p_group: r?.group_id ?? null });
    setBusy("");
    if (error) setErr(viError(error));
    else setInfo(r ? `Bạn đã vào ${r.name}.` : "Bạn đã rời nhóm.");
    await load();
    onChanged();
  }

  if (!rows) return err ? <LoadError>{err}</LoadError> : <Spinner />;
  return (
    <Card className="space-y-3 p-4">
      <div>
        <h3 className="font-semibold">Chọn {kind === "TT" ? "nhóm giữa kỳ (Thuyết trình)" : "nhóm cuối kỳ (Tiểu luận)"}</h3>
        <p className="mt-1 text-sm text-slate-300">
          {lead
            ? `Bạn là nhóm trưởng ${lead.name}. Báo số nhóm cho các bạn để vào đúng nhóm.`
            : mine
              ? `Bạn đang ở ${mine.name}. Đổi nhóm thì bấm "Vào" ở nhóm khác còn chỗ.`
              : "Bạn chưa có nhóm. Hỏi nhóm trưởng số nhóm rồi bấm \"Vào\" ở nhóm đó."}
          {plan ? ` Chia đều theo sĩ số: ${fitText(plan)}.` : max && ` Mỗi nhóm tối đa ${max} bạn.`}
        </p>
        {peer && <p className="mt-1 text-xs text-amber-200">Giảng viên đã mở đánh giá % đóng góp, nên không tự đổi nhóm được nữa.</p>}
      </div>
      {rows.length === 0 ? (
        <p className="text-sm text-slate-400">Giảng viên chưa tạo nhóm. Bạn quay lại sau nhé.</p>
      ) : (
        <ul className="divide-y divide-white/[0.06] overflow-hidden rounded-xl border border-white/10">
          {rows.map((r, i) => {
            const cap = caps?.[i] ?? max;
            const full = cap != null && r.members >= cap;
            return (
              <li key={r.group_id} className={cx("flex items-center gap-3 px-3 py-2.5", r.is_mine && "bg-violet-500/[0.12]")}>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <Badge tone={kind === "TT" ? "violet" : "cyan"}>{r.name}</Badge>
                    <span className={cx("text-xs tabular-nums", full ? "text-amber-200" : "text-slate-300")}>
                      {r.members}{cap ? `/${cap}` : ""} bạn{full ? " · đủ" : ""}
                    </span>
                  </div>
                  <div className="mt-0.5 truncate text-xs text-slate-400">
                    {r.leader_name ? `Nhóm trưởng: ${r.leader_name}` : "Chưa có nhóm trưởng"}
                    {r.topic && ` · ${r.topic}`}
                    {r.present_session != null && ` · Buổi ${r.present_session}`}
                  </div>
                </div>
                {r.is_mine ? (
                  lead || peer ? <Badge tone="green">Nhóm của bạn</Badge> : (
                    <Button variant="ghost" className="shrink-0 px-2.5 py-1.5 text-xs" disabled={!!busy} onClick={() => pick(null)}>
                      {busy === "leave" ? "Đang rời…" : "Rời nhóm"}
                    </Button>
                  )
                ) : !lead && !peer ? (
                  <Button variant={mine ? "secondary" : "primary"} className="shrink-0 px-3 py-1.5 text-xs" disabled={!!busy || full} onClick={() => pick(r)}>
                    {busy === r.group_id ? "Đang vào…" : full ? "Đã đủ" : "Vào"}
                  </Button>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
      <ErrorText>{err}</ErrorText>
      <Notice>{info}</Notice>
      <button type="button" onClick={() => { setInfo(""); load(); }} className="text-xs text-cyan-300 hover:underline">Tải lại số bạn mỗi nhóm</button>
    </Card>
  );
}

function GroupCard({ cls, kind, title, open, hideEmpty }: { cls: MyClass; kind: "TT" | "CK"; title: string; open: boolean; hideEmpty?: boolean }) {
  const [m, setM] = useState<Member[] | null>(null);
  const [rate, setRate] = useState<Record<string, string>>({});
  const [err, setErr] = useState("");
  const [info, setInfo] = useState("");
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    const { data, error } = await sb().rpc("my_group_members", { p_class: cls.class_id, p_kind: kind });
    if (error) return setErr(viError(error));
    const list = data as Member[];
    if (list.length && open) {
      // đọc đánh giá đã gửi; lỗi thì không hiện ô nhập (tránh gửi đè bằng 100% mặc định)
      const { data: pr, error: e2 } = await sb().from("peer_reviews").select("ratings").eq("group_id", list[0].group_id).eq("reviewer_id", cls.enrollment_id).maybeSingle();
      if (e2) return setErr(viError(e2));
      const r = (pr?.ratings ?? {}) as Record<string, number>;
      setRate(Object.fromEntries(list.map((x) => [x.enrollment_id, r[x.enrollment_id] != null ? String(r[x.enrollment_id]) : "100"])));
    }
    setM(list);
  }, [cls.class_id, cls.enrollment_id, kind, open]);
  useLoad(load);

  async function send() {
    setErr("");
    setInfo("");
    const ratings: Record<string, number> = {};
    for (const x of m ?? []) {
      const v = Number((rate[x.enrollment_id] ?? "").replace(",", "."));
      if (!Number.isFinite(v) || v < 0 || v > 100) return setErr(`% của ${x.full_name} phải từ 0 đến 100.`);
      ratings[x.enrollment_id] = v;
    }
    setBusy(true);
    const { error } = await sb().rpc("submit_peer_review", { p_group: m![0].group_id, p_ratings: ratings });
    setBusy(false);
    if (error) return setErr(viError(error));
    setInfo("Đã gửi. Bạn có thể sửa và gửi lại đến khi giảng viên đóng đánh giá.");
  }

  if (err && !m) return <ErrorText>{err}</ErrorText>;
  if (!m) return <Spinner />;
  if (!m.length && hideEmpty) return null;
  return (
    <Card className="p-4">
      <h3 className="font-semibold">{title}</h3>
      {m.length === 0 ? (
        <p className="mt-1 text-sm text-slate-400">Bạn chưa có nhóm. Giảng viên xếp nhóm xong thì nhóm của bạn hiện ở đây.</p>
      ) : (
        <>
          <div className="mt-1 text-sm text-slate-300">
            <Badge tone={kind === "TT" ? "violet" : "cyan"}>{m[0].group_name}</Badge>
          </div>
          <GroupTopic cls={cls} kind={kind} groupId={m[0].group_id} topic={m[0].topic} onSaved={(t) => setM((xs) => (xs ?? []).map((x) => ({ ...x, topic: t })))} />
          <ul className="mt-3 space-y-1.5">
            {m.map((x) => (
              <li key={x.enrollment_id} className="flex items-center gap-2 text-sm">
                <span className="min-w-0 flex-1 truncate">
                  {x.full_name}
                  {x.is_me && <span className="text-cyan-300"> (bạn)</span>}
                  {x.is_leader && <Badge tone="amber" className="ml-1">Nhóm trưởng</Badge>}
                </span>
                {open && (
                  <label className="flex items-center gap-1 text-xs text-slate-400">
                    <Input
                      inputMode="decimal"
                      value={rate[x.enrollment_id] ?? ""}
                      onChange={(e) => setRate({ ...rate, [x.enrollment_id]: e.target.value })}
                      className="w-16 px-2 py-1 text-right tabular-nums"
                      aria-label={`% đóng góp của ${x.full_name}`}
                    />
                    %
                  </label>
                )}
              </li>
            ))}
          </ul>
          {open && (
            <div className="mt-3 space-y-2">
              <p className="text-xs text-slate-400">Chấm % đóng góp của từng bạn (kể cả bạn): 100% = làm đủ phần việc. Chỉ giảng viên thấy điểm bạn chấm.</p>
              <ErrorText>{err}</ErrorText>
              <Notice>{info}</Notice>
              <Button onClick={send} disabled={busy}><Send size={16} /> {busy ? "Đang gửi…" : "Gửi đánh giá"}</Button>
            </div>
          )}
        </>
      )}
    </Card>
  );
}

/** Tên đề tài của nhóm (0042): bạn nào trong nhóm cũng ghi / sửa được, trừ khi giảng viên đã giao đề tài
 *  hoặc khoá việc ghi tên (portal.topic_lock). Giảng viên thấy ngay ở tab Thuyết trình. */
function GroupTopic({ cls, kind, groupId, topic, onSaved }: { cls: MyClass; kind: "TT" | "CK"; groupId: string; topic: string | null; onSaved: (t: string | null) => void }) {
  const [byStudent, setByStudent] = useState<boolean | null>(null);
  const [draft, setDraft] = useState(topic ?? "");
  const [err, setErr] = useState("");
  const [info, setInfo] = useState("");
  const [busy, setBusy] = useState(false);
  const locked = cls.portal?.topic_lock === true;
  const hidden = cls.portal?.show_topics === false;
  const load = useCallback(async () => {
    const { data } = await sb().from("class_groups").select("detail").eq("id", groupId).maybeSingle();
    setByStudent((data?.detail as Record<string, unknown> | null)?.topic_by === "sv");
  }, [groupId]);
  useLoad(load);

  const fromTeacher = !!topic?.trim() && byStudent === false;
  const canEdit = !locked && !fromTeacher && byStudent !== null;

  async function save() {
    setErr("");
    setInfo("");
    setBusy(true);
    const { data, error } = await sb().rpc("set_my_group_topic", { p_class: cls.class_id, p_kind: kind, p_topic: draft });
    setBusy(false);
    if (error) return setErr(viError(error));
    const t = (data as string | null) ?? null;
    setDraft(t ?? "");
    setByStudent(t != null);
    onSaved(t);
    setInfo(t ? "Đã lưu tên đề tài của nhóm. Giảng viên đã thấy tên này." : "Đã xoá tên đề tài của nhóm.");
  }

  if (!canEdit) {
    if (hidden || !topic) return null;
    return <div className="mt-2 text-sm text-slate-300">Đề tài: {topic}</div>;
  }
  return (
    <div className="mt-3 space-y-2">
      <Field label="Tên đề tài của nhóm" hint="Bạn nào trong nhóm cũng ghi / sửa được. Để trống rồi bấm Lưu để xoá.">
        <Input value={draft} maxLength={200} placeholder="Ví dụ: Phân tích content mix fanpage Highlands Coffee" onChange={(e) => setDraft(e.target.value)} />
      </Field>
      <ErrorText>{err}</ErrorText>
      <Notice>{info}</Notice>
      <Button variant="secondary" onClick={save} disabled={busy || draft.trim() === (topic ?? "").trim()}>
        <Send size={16} /> {busy ? "Đang lưu…" : "Lưu tên đề tài"}
      </Button>
    </div>
  );
}

/* --------------------------- Xác nhận điểm --------------------------- */

type MyConf = { status: keyof typeof CONF_LABEL; gk_snapshot: number | null; ck_snapshot: number | null; student_comment: string | null; teacher_reply: string | null; submitted_at: string | null; replied_at: string | null };

export function StudentConfirm({ cls }: { cls: MyClass }) {
  const [c, setC] = useState<MyConf | null | undefined>(undefined);
  const [dispute, setDispute] = useState(false);
  const [comment, setComment] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    const { data, error } = await sb().from("grade_confirmations").select("status, gk_snapshot, ck_snapshot, student_comment, teacher_reply, submitted_at, replied_at").eq("enrollment_id", cls.enrollment_id).maybeSingle();
    if (error) return setErr(viError(error));
    setC(data as MyConf | null);
  }, [cls.enrollment_id]);
  useLoad(load);

  async function send(status: "confirmed" | "disputed") {
    setErr("");
    setBusy(true);
    const { error } = await sb().rpc("confirm_my_grades", { p_class: cls.class_id, p_status: status, p_comment: status === "disputed" ? comment : null });
    setBusy(false);
    if (error) return setErr(viError(error));
    setDispute(false);
    setComment("");
    await load();
  }

  if (c === undefined) return err ? <LoadError>{err}</LoadError> : <Spinner />;
  return (
    <div className="space-y-3">
      <StudentGrades cls={cls} />
      <Card className="space-y-3 p-4 text-sm">
        <h3 className="font-semibold">Xác nhận điểm</h3>
        {c && (
          <div className="space-y-1 rounded-xl border border-white/10 bg-white/[0.03] p-3">
            <div className="flex items-center gap-2">
              <Badge tone={CONF_LABEL[c.status].tone}>{CONF_LABEL[c.status].text}</Badge>
              <span className="text-xs text-slate-400">Gửi {vnDateTime(c.submitted_at)} · GK {fmt(n(c.gk_snapshot), 1) || "—"} · CK {fmt(n(c.ck_snapshot), 1) || "—"}</span>
            </div>
            {c.student_comment && <div className="text-slate-300">Bạn viết: {c.student_comment}</div>}
            {c.teacher_reply && <div className="text-cyan-100">Giảng viên trả lời: {c.teacher_reply}</div>}
          </div>
        )}
        {dispute ? (
          <div className="space-y-2">
            <Textarea value={comment} onChange={(e) => setComment(e.target.value)} placeholder="Điểm nào chưa đúng? Vì sao? (vd: buổi 5 em có mặt nhưng bị ghi vắng)" autoFocus />
            <div className="flex gap-2">
              <Button variant="danger" onClick={() => send("disputed")} disabled={busy || !comment.trim()}><Send size={16} /> Gửi khiếu nại</Button>
              <Button variant="ghost" onClick={() => setDispute(false)}>Huỷ</Button>
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => send("confirmed")} disabled={busy}><Check size={16} /> Điểm đúng, em xác nhận</Button>
            <Button variant="secondary" onClick={() => setDispute(true)} disabled={busy}><X size={16} /> Điểm chưa đúng</Button>
          </div>
        )}
        <ErrorText>{err}</ErrorText>
      </Card>
    </div>
  );
}
