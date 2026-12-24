"use client";
// Tab Đơn từ: sinh viên gửi đơn xin phép / đi trễ / về sớm từ Cổng sinh viên (chờ duyệt);
// giảng viên duyệt / từ chối, hoặc tự ghi đơn (kể cả cộng điểm phát biểu). Đơn trùng bị
// database chặn (cùng bạn, cùng loại, cùng ngày).
import { Check, Plus, Trash2, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { dmy, todayVN } from "@/lib/schedule";
import { vnDateTime } from "@/lib/datetime";
import { markFromRequest } from "@/lib/att-requests-db";
import { sb, viError } from "@/lib/supabase/client";
import { n, type ClassRow, type Enrollment } from "@/lib/types";
import { parseNum } from "./grade-cells";
import { Badge, Button, Card, cx, Dialog, ErrorText, Field, Input, Select, Spinner, Textarea, type Tone } from "./ui";

export type ReqType = "leave" | "late" | "early" | "bonus";
export type ReqStatus = "pending" | "approved" | "rejected" | "duplicate";
export type Req = { id: string; enrollment_id: string; type: ReqType; for_date: string | null; points: number | null; reason: string | null; status: ReqStatus; created_at: string; decided_at: string | null };

export const REQ_LABEL: Record<ReqType, string> = { leave: "Xin phép vắng", late: "Đi trễ", early: "Về sớm", bonus: "Cộng điểm" };
export const STATUS_LABEL: Record<ReqStatus, { text: string; tone: Tone }> = {
  pending: { text: "Chờ duyệt", tone: "amber" },
  approved: { text: "Đã duyệt", tone: "green" },
  rejected: { text: "Từ chối", tone: "rose" },
  duplicate: { text: "Trùng", tone: "slate" },
};

export function RequestsTab({ cls, enrollments, onChanged, onPending }: { cls: ClassRow; enrollments: Enrollment[]; onChanged: () => void; onPending?: (n: number) => void }) {
  const [list, setList] = useState<Req[]>([]);
  const [filter, setFilter] = useState<ReqStatus | "all">("pending");
  const [adding, setAdding] = useState(false);
  const [err, setErr] = useState("");
  const [loading, setLoading] = useState(true);
  const first = useRef(true);
  const byId = useMemo(() => new Map(enrollments.map((e) => [e.id, e])), [enrollments]);
  const [noByDate, setNoByDate] = useState<Map<string, number>>(new Map()); // ngày → số buổi, để hiện "Buổi N"
  const [note, setNote] = useState("");

  const load = useCallback(async () => {
    const { data, error } = await sb().from("requests").select("id, enrollment_id, type, for_date, points, reason, status, created_at, decided_at").eq("class_id", cls.id).order("created_at", { ascending: false });
    if (error) return setErr(viError(error));
    const l = (data as Req[]).map((r) => ({ ...r, points: n(r.points) }));
    setList(l);
    // lần đầu mở mà không có đơn chờ thì hiện tất cả
    if (first.current) {
      first.current = false;
      if (!l.some((r) => r.status === "pending")) setFilter("all");
    }
    onPending?.(l.filter((r) => r.status === "pending").length);
  }, [cls.id, onPending]);

  useEffect(() => {
    Promise.resolve().then(load).finally(() => setLoading(false));
  }, [load]);
  useEffect(() => {
    sb().from("sessions").select("no, date").eq("class_id", cls.id).not("date", "is", null).order("no")
      .then(({ data }) => setNoByDate(new Map(((data ?? []) as { no: number; date: string }[]).map((x) => [x.date, x.no]))));
  }, [cls.id]);


  async function decide(r: Req, status: ReqStatus) {
    setErr("");
    setNote("");
    const { error } = await sb().rpc("decide_request", { p_id: r.id, p_status: status });
    if (error) return setErr(viError(error));
    // Đơn trễ / sớm / xin phép: đổi luôn ô điểm danh của buổi trùng ngày (duyệt → đặt, bỏ duyệt → gỡ).
    if (r.type !== "bonus" && (status === "approved" || r.status === "approved")) {
      const e = await markFromRequest(cls.id, r, status === "approved");
      if (e) setErr(`Đã ${status === "approved" ? "duyệt" : "đổi"} đơn nhưng chưa cập nhật được điểm danh: ${e}`);
      else if (status === "approved" && r.for_date && noByDate.has(r.for_date)) setNote(`Đã duyệt và cập nhật điểm danh buổi ${noByDate.get(r.for_date)}.`);
    }
    await load();
    onChanged();
  }
  async function remove(r: Req) {
    if (!confirm(`Xoá đơn “${REQ_LABEL[r.type]}” của ${byId.get(r.enrollment_id)?.students.full_name ?? "sinh viên"}?`)) return;
    const { error } = await sb().from("requests").delete().eq("id", r.id);
    if (error) return setErr(viError(error));
    if (r.status === "approved" && r.type !== "bonus") {
      const e = await markFromRequest(cls.id, r, false);
      if (e) setErr(`Đã xoá đơn nhưng chưa gỡ được ô điểm danh: ${e}`);
    }
    await load();
    onChanged();
  }

  if (loading) return <Spinner />;
  const shown = filter === "all" ? list : list.filter((r) => r.status === filter);
  const count = (s: ReqStatus) => list.filter((r) => r.status === s).length;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="mirror mr-auto flex flex-wrap rounded-xl p-0.5" role="tablist" aria-label="Lọc đơn">
          {([["pending", `Chờ duyệt (${count("pending")})`], ["approved", `Đã duyệt (${count("approved")})`], ["rejected", `Từ chối (${count("rejected")})`], ["all", `Tất cả (${list.length})`]] as const).map(([k, label]) => (
            <button key={k} role="tab" aria-selected={filter === k} onClick={() => setFilter(k)} className={cx("rounded-lg px-3 py-1.5 text-sm", filter === k ? "bg-violet-500/30 text-violet-50" : "text-slate-200 hover:text-white")}>
              {label}
            </button>
          ))}
        </div>
        <Button onClick={() => setAdding(true)} disabled={!enrollments.length}>
          <Plus size={16} /> Ghi đơn / cộng điểm
        </Button>
      </div>
      <ErrorText>{err}</ErrorText>
      {note && <p className="text-sm text-emerald-300">{note}</p>}

      <Card dense className="overflow-hidden">
        <div className="max-h-[65dvh] overflow-auto">
          <table className="w-full min-w-[46rem] text-sm">
            <thead className="sticky top-0 z-10 bg-galaxy-panel text-left text-xs text-slate-300">
              <tr>
                <th className="px-3 py-2">Sinh viên</th>
                <th className="px-3 py-2">Loại</th>
                <th className="px-3 py-2">Ngày</th>
                <th className="px-3 py-2">Lý do</th>
                <th className="px-3 py-2">Gửi lúc</th>
                <th className="px-3 py-2">Trạng thái</th>
                <th className="px-3 py-2 text-right">Xử lý</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((r) => {
                const e = byId.get(r.enrollment_id);
                const st = STATUS_LABEL[r.status];
                return (
                  <tr key={r.id} className="border-t border-white/[0.06] align-top">
                    <td className="px-3 py-1.5">
                      <div>{e?.students.full_name ?? "?"}</div>
                      <div className="font-mono text-[11px] text-slate-400">{e?.students.student_code}</div>
                    </td>
                    <td className="px-3 py-1.5">
                      {REQ_LABEL[r.type]}
                      {r.type === "bonus" && r.points != null && <span className="ml-1 text-emerald-300 tabular-nums">+{r.points}</span>}
                    </td>
                    <td className="px-3 py-1.5 tabular-nums">
                      {dmy(r.for_date)}
                      {r.for_date && noByDate.has(r.for_date) && <div className="text-xs text-slate-400">Buổi {noByDate.get(r.for_date)}</div>}
                    </td>
                    <td className="max-w-72 whitespace-pre-wrap px-3 py-1.5 text-slate-300">{r.reason}</td>
                    <td className="px-3 py-1.5 text-xs text-slate-400 tabular-nums">{vnDateTime(r.created_at)}</td>
                    <td className="px-3 py-1.5"><Badge tone={st.tone}>{st.text}</Badge></td>
                    <td className="px-2 py-1">
                      <div className="flex justify-end gap-1">
                        {r.status !== "approved" && (
                          <Button variant="secondary" className="px-2 py-1 text-xs" onClick={() => decide(r, "approved")} aria-label="Duyệt">
                            <Check size={14} /> Duyệt
                          </Button>
                        )}
                        {r.status !== "rejected" && (
                          <Button variant="ghost" className="px-2 py-1 text-xs" onClick={() => decide(r, "rejected")} aria-label="Từ chối">
                            <X size={14} /> Từ chối
                          </Button>
                        )}
                        <Button variant="ghost" className="px-2 py-1" onClick={() => remove(r)} aria-label="Xoá đơn">
                          <Trash2 size={14} />
                        </Button>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {shown.length === 0 && (
                <tr>
                  <td colSpan={7} className="p-6 text-center text-slate-400">Không có đơn nào ở mục này.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>
      <p className="text-xs text-slate-400">
        Duyệt đơn trễ / về sớm / xin phép thì ô điểm danh của buổi học trùng ngày tự đổi theo. Đơn đã duyệt được tính ngay vào điểm chuyên cần: xin phép vắng (trừ nhẹ hơn vắng không phép, nếu khớp ngày có buổi học), đi trễ / về sớm (trừ theo cấu hình), cộng điểm (× hệ số cộng).
      </p>

      {adding && (
        <AddRequest
          classId={cls.id}
          enrollments={enrollments}
          onClose={() => setAdding(false)}
          onSaved={async () => {
            setAdding(false);
            setFilter("all");
            await load();
            onChanged();
          }}
        />
      )}
    </div>
  );
}

function AddRequest({ classId, enrollments, onClose, onSaved }: { classId: string; enrollments: Enrollment[]; onClose: () => void; onSaved: () => void }) {
  const [who, setWho] = useState("");
  const [type, setType] = useState<ReqType>("bonus");
  const [date, setDate] = useState(todayVN());
  const [points, setPoints] = useState("1");
  const [reason, setReason] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const match = enrollments.find((e) => `${e.students.student_code} – ${e.students.full_name}` === who || e.students.student_code === who.trim().toUpperCase());

  async function save(ev: React.FormEvent) {
    ev.preventDefault();
    setErr("");
    if (!match) return setErr("Chọn sinh viên trong danh sách (gõ MSSV hoặc tên).");
    const p = parseNum(points);
    if (type === "bonus" && (p === "bad" || p == null)) return setErr("Nhập số điểm cộng.");
    setBusy(true);
    const { error } = await sb().from("requests").insert({
      class_id: classId,
      enrollment_id: match.id,
      type,
      for_date: date || null,
      points: type === "bonus" ? p : null,
      reason: reason.trim() || null,
      status: "approved",
      decided_at: new Date().toISOString(),
    });
    if (!error && type !== "bonus") {
      const e = await markFromRequest(classId, { enrollment_id: match.id, type, for_date: date || null }, true);
      if (e) { setBusy(false); return setErr(`Đã lưu đơn nhưng chưa cập nhật được điểm danh: ${e}`); }
    }
    setBusy(false);
    if (error) return setErr(viError(error));
    onSaved();
  }

  return (
    <Dialog open onClose={onClose} title="Ghi đơn / cộng điểm">
      <form onSubmit={save} className="space-y-3">
        <Field label="Sinh viên" hint={match ? `✓ ${match.students.full_name}` : "Gõ MSSV hoặc tên rồi chọn."}>
          <Input list="req-students" value={who} onChange={(e) => setWho(e.target.value)} autoFocus />
          <datalist id="req-students">
            {enrollments.map((e) => (
              <option key={e.id} value={`${e.students.student_code} – ${e.students.full_name}`} />
            ))}
          </datalist>
        </Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Loại">
            <Select value={type} onChange={(e) => setType(e.target.value as ReqType)}>
              {(Object.keys(REQ_LABEL) as ReqType[]).map((t) => (
                <option key={t} value={t}>{REQ_LABEL[t]}</option>
              ))}
            </Select>
          </Field>
          <Field label="Ngày">
            <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </Field>
        </div>
        {type === "bonus" && (
          <Field label="Số điểm cộng" hint="Vd: 1 lần phát biểu = 1 (cùng ngày phát biểu 2 lần thì ghi 2). Điểm thật cộng vào TX = số này × hệ số cộng (mặc định 0,25).">
            <Input inputMode="decimal" value={points} onChange={(e) => setPoints(e.target.value)} />
          </Field>
        )}
        <Field label="Ghi chú">
          <Textarea value={reason} onChange={(e) => setReason(e.target.value)} className="min-h-16" />
        </Field>
        <ErrorText>{err}</ErrorText>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onClose}>Huỷ</Button>
          <Button type="submit" disabled={busy}>{busy ? "Đang lưu…" : "Lưu (đã duyệt)"}</Button>
        </div>
      </form>
    </Dialog>
  );
}
