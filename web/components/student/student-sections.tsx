"use client";
// Các mục còn lại của Cổng sinh viên: Điểm, Điểm danh, Đơn từ, Nhóm (% đóng góp), Xác nhận điểm.
import { Check, Send, X } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { vnDateTime } from "@/lib/datetime";
import { fmt } from "@/lib/grading/words";
import { dmy, todayVN } from "@/lib/schedule";
import { sb, viError } from "@/lib/supabase/client";
import { n, type GradeRow } from "@/lib/types";
import { CONF_LABEL } from "../confirm-tab";
import { REQ_LABEL, STATUS_LABEL, type Req, type ReqType } from "../requests-tab";
import { Badge, Button, Card, cx, ErrorText, Field, Input, LoadError, Notice, Select, Spinner, Textarea } from "../ui";
import type { MyClass } from "./portal";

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
    ["Giữa kỳ (GK)", n(g.gk), 1, "text-cyan-200"],
    ["Cuối kỳ (CK)", n(g.ck), 1, "text-cyan-200"],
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

export function StudentAttendance({ cls }: { cls: MyClass }) {
  const [rows, setRows] = useState<{ no: number; date: string | null; counted: boolean; present: boolean | null; source: string | null }[] | null>(null);
  const [err, setErr] = useState("");
  const load = useCallback(async () => {
    const [s, a] = await Promise.all([
      sb().from("sessions").select("id, no, date, counted").eq("class_id", cls.class_id).order("no"),
      sb().from("attendance").select("session_id, present, source").eq("enrollment_id", cls.enrollment_id),
    ]);
    if (s.error || a.error) return setErr(viError(s.error ?? a.error));
    const m = new Map((a.data as { session_id: string; present: boolean; source: string }[]).map((x) => [x.session_id, x]));
    setRows((s.data as { id: string; no: number; date: string | null; counted: boolean }[]).map((x) => ({ ...x, present: m.get(x.id)?.present ?? null, source: m.get(x.id)?.source ?? null })));
  }, [cls.class_id, cls.enrollment_id]);
  useLoad(load);

  if (err) return <ErrorText>{err}</ErrorText>;
  if (!rows) return <Spinner />;
  const today = todayVN();
  return (
    <Card dense className="overflow-hidden">
      <ul className="divide-y divide-white/[0.06]">
        {rows.map((r) => (
          <li key={r.no} className="flex items-center justify-between gap-3 px-4 py-2 text-sm">
            <span>
              <b>Buổi {r.no}</b> <span className="text-slate-400">{dmy(r.date)}</span>
              {!r.counted && <span className="ml-2 text-xs text-slate-500">(không tính)</span>}
            </span>
            {r.present ? (
              <Badge tone="green">Có mặt{r.source === "qr" && " (QR)"}</Badge>
            ) : r.present === false ? (
              <Badge tone="rose">Vắng</Badge>
            ) : r.date && r.date < today ? (
              <Badge>Chưa ghi</Badge>
            ) : (
              <span className="text-xs text-slate-500">—</span>
            )}
          </li>
        ))}
      </ul>
      {cls.portal?.qr === true && <p className="border-t border-white/10 px-4 py-2 text-xs text-slate-400">Điểm danh QR: quét mã giảng viên chiếu trên lớp bằng camera điện thoại.</p>}
    </Card>
  );
}

/* ---------------------------- Đơn từ ---------------------------- */

export function StudentRequests({ cls }: { cls: MyClass }) {
  const [list, setList] = useState<Req[] | null>(null);
  const [type, setType] = useState<ReqType>("leave");
  const [date, setDate] = useState(todayVN());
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

  async function send(e: React.FormEvent) {
    e.preventDefault();
    setErr("");
    setInfo("");
    if (!reason.trim()) return setErr("Ghi lý do.");
    setBusy(true);
    const { error } = await sb().from("requests").insert({ class_id: cls.class_id, enrollment_id: cls.enrollment_id, type, for_date: date || null, reason: reason.trim(), status: "pending" });
    setBusy(false);
    if (error) return setErr(viError(error));
    setReason("");
    setInfo("Đã gửi đơn. Giảng viên sẽ duyệt.");
    await load();
  }

  return (
    <div className="space-y-3">
      <Card className="p-4">
        <form onSubmit={send} className="space-y-3">
          <h3 className="font-semibold">Gửi đơn</h3>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Loại đơn">
              <Select value={type} onChange={(e) => setType(e.target.value as ReqType)}>
                {(["leave", "late", "early"] as ReqType[]).map((t) => (
                  <option key={t} value={t}>{REQ_LABEL[t]}</option>
                ))}
              </Select>
            </Field>
            <Field label="Ngày">
              <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
            </Field>
          </div>
          <Field label="Lý do">
            <Textarea value={reason} onChange={(e) => setReason(e.target.value)} className="min-h-16" placeholder="Vd: bị ốm, có giấy khám bệnh" />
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
                    <b>{REQ_LABEL[r.type]}</b> {dmy(r.for_date)}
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
  return (
    <div className="space-y-3">
      <GroupCard cls={cls} kind="TT" title="Nhóm giữa kỳ (Thuyết trình)" open={cls.portal?.peer_tt === true} />
      <GroupCard cls={cls} kind="CK" title="Nhóm cuối kỳ (Tiểu luận)" open={cls.portal?.peer_ck === true} />
    </div>
  );
}

function GroupCard({ cls, kind, title, open }: { cls: MyClass; kind: "TT" | "CK"; title: string; open: boolean }) {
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
  return (
    <Card className="p-4">
      <h3 className="font-semibold">{title}</h3>
      {m.length === 0 ? (
        <p className="mt-1 text-sm text-slate-400">Bạn chưa có nhóm.</p>
      ) : (
        <>
          <div className="mt-1 text-sm text-slate-300">
            <Badge tone={kind === "TT" ? "violet" : "cyan"}>{m[0].group_name}</Badge>
            {m[0].topic && cls.portal?.show_topics !== false && <span className="ml-2">Đề tài: {m[0].topic}</span>}
          </div>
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
