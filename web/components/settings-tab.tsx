"use client";
// Tab Cài đặt lớp: Cổng sinh viên (bật/tắt từng chức năng), thông tin lớp, lịch học cố định
// (xếp lại ngày cho các buổi), cấu hình điểm (tham số của công thức cũ — không đổi công thức).
import { CalendarCog, Check, Copy, Globe, Save, SlidersHorizontal } from "lucide-react";
import { useState } from "react";
import { DEFAULT_GRADING, withDefaults, type GradingConfig } from "@/lib/grading/config";
import { portalInviteText, portalUrl } from "@/lib/portal-invite";
import { planSessions, scheduleSummary, shortDate, type ScheduleSlot } from "@/lib/schedule";
import { sb, viError } from "@/lib/supabase/client";
import { isMissingObject } from "@/lib/system-status";
import type { ClassRow, ScheduleRow } from "@/lib/types";
import { TransferCard } from "./class-transfer";
import { ExamCard } from "./grade-due";
import { SlotRows } from "./slot-rows";
import { Button, ErrorText, Field, FoldCard, Input, Notice, Select } from "./ui";
import { Xh } from "./xh";
import { XhWord } from "@/lib/xung-ho";

type Cls = ClassRow & { class_schedules: ScheduleRow[] };

const PORTAL: { k: string; label: string; hint: string }[] = [
  { k: "open", label: "Mở Cổng sinh viên cho lớp này", hint: "Sinh viên đăng nhập thấy lớp, bài tập đã công bố, điểm danh, gửi đơn." },
  { k: "show_grades", label: "Cho sinh viên xem điểm", hint: "Xem TX, BT, TT, điểm quá trình, điểm cuối kỳ, tình trạng chuyên cần của chính mình." },
  { k: "qr", label: "Điểm danh bằng mã QR", hint: "Giảng viên chiếu mã ở tab Điểm danh, sinh viên bấm “Quét mã điểm danh” trong Cổng sinh viên để tự điểm danh." },
  { k: "self_register", label: "Cho sinh viên tự chọn nhóm", hint: "Đặt số nhóm, nhóm trưởng, số bạn tối đa ở Bảng điểm → Quản lý nhóm → “Sinh viên tự chọn nhóm”." },
  { k: "peer_tt", label: "Mở đánh giá % đóng góp nhóm giữa kỳ (TT)", hint: "Sinh viên chấm % đóng góp cho bạn cùng nhóm." },
  { k: "peer_ck", label: "Mở đánh giá % đóng góp nhóm cuối kỳ (CK)", hint: "" },
  { k: "confirm", label: "Mở xác nhận điểm", hint: "Sinh viên bấm Xác nhận hoặc Khiếu nại điểm (cần bật “Cho sinh viên xem điểm”)." },
];

const GRADING_FIELDS: { k: keyof GradingConfig; label: string; kind?: "bool" | "select"; options?: [string, string][] }[] = [
  { k: "tx_goc", label: "TX gốc" },
  { k: "tx_max", label: "TX tối đa" },
  { k: "tru_kp", label: "Trừ mỗi buổi vắng không phép" },
  { k: "tru_cp", label: "Trừ mỗi buổi vắng có phép" },
  { k: "tru_tre", label: "Trừ mỗi lần đi trễ" },
  { k: "tru_som", label: "Trừ mỗi lần về sớm" },
  { k: "hs_cong", label: "1 điểm cộng = … điểm TX" },
  { k: "hs_tru", label: "1 điểm trừ = … điểm TX" },
  { k: "gk_tx", label: "Hệ số TX trong điểm quá trình" },
  { k: "gk_bt", label: "Hệ số BT trong điểm quá trình" },
  { k: "gk_tt", label: "Hệ số TT trong điểm quá trình" },
  { k: "gk_max", label: "Điểm quá trình tối đa" },
  { k: "rot", label: "Ngưỡng Rớt môn (tỉ lệ vắng, vd 0.3)" },
  { k: "ct", label: "Ngưỡng Cải thiện chuyên cần (vd 0.05)" },
  { k: "lech_pct", label: "Cảnh báo lệch % đóng góp (điểm %)" },
  { k: "dem_buoi", label: "Số buổi đã học", kind: "select", options: [["marked", "Buổi đã điểm danh"], ["total", "Tổng số buổi"]] },
  { k: "mau_so", label: "Tỉ lệ vắng chia cho", kind: "select", options: [["total", "Tổng số buổi"], ["marked", "Số buổi đã điểm danh"]] },
  { k: "phep_khop_ngay", label: "Đơn xin phép chỉ tính khi trùng ngày có buổi học", kind: "bool" },
  { k: "tre_tru_vang", label: "Đi trễ / về sớm được trừ bớt số buổi vắng", kind: "bool" },
  { k: "ck_pct_trong", label: "%CK để trống thì tính 100%", kind: "bool" },
];

export function SettingsTab({ cls, onSaved, sessionsNeedReload }: { cls: Cls; onSaved: (patch: Partial<Cls>) => void; sessionsNeedReload: () => void }) {
  return (
    // Máy tính rộng: thẻ đang gập xếp 2 cột cho gọn, thẻ đang mở trải cả hàng (không để nửa trang trống);
    // grid-flow-dense dồn các thẻ gập lấp chỗ trống.
    <div className="grid grid-flow-dense grid-cols-1 gap-4 xl:grid-cols-2 xl:[&>details[open]]:col-span-2 xl:[&>details>div]:max-w-5xl">
      <PortalCard cls={cls} onSaved={onSaved} />
      <InfoCard cls={cls} onSaved={onSaved} sessionsNeedReload={sessionsNeedReload} />
      <ScheduleCard cls={cls} onSaved={onSaved} sessionsNeedReload={sessionsNeedReload} />
      <ExamCard cls={cls} onSaved={onSaved} />
      <GradingCard cls={cls} onSaved={onSaved} />
      <TransferCard cls={cls} />
    </div>
  );
}

function PortalCard({ cls, onSaved }: { cls: Cls; onSaved: (p: Partial<Cls>) => void }) {
  const [err, setErr] = useState("");
  async function toggle(k: string, v: boolean) {
    setErr("");
    const portal = { ...cls.portal, [k]: v, ...(v && k !== "open" ? { open: true } : {}) };
    onSaved({ portal }); // lạc quan
    const { error } = await sb().from("classes").update({ portal }).eq("id", cls.id);
    if (error) {
      onSaved({ portal: cls.portal });
      setErr(viError(error));
    }
  }
  const origin = typeof window === "undefined" ? "" : window.location.origin;
  return (
    <FoldCard icon={Globe} title="Cổng sinh viên" defaultOpen={!cls.portal?.open} summary={cls.portal?.open ? "Đang mở cho sinh viên" : "Chưa mở"} hint={<>
        Sinh viên vào <span className="break-all font-mono text-cyan-200">{origin}/sv</span>, lần đầu bấm “Kích hoạt” bằng MSSV + họ tên (như danh sách lớp) rồi tự đặt mật khẩu. Không dùng email.
      </>}>
      <div className="grid gap-1 xl:grid-cols-2 xl:gap-x-4">
        {PORTAL.map((p) => (
          <label key={p.k} className="flex items-start gap-3 rounded-xl px-2 py-1.5 hover:bg-white/[0.03]">
            <input type="checkbox" className="mt-0.5 h-4 w-4 shrink-0 accent-cyan-400" checked={cls.portal?.[p.k] === true} onChange={(e) => toggle(p.k, e.target.checked)} />
            <span className="min-w-0">
              <span className="text-sm text-slate-100">{p.label}</span>
              {p.hint && <span className="block text-xs text-slate-400">{p.hint}</span>}
            </span>
          </label>
        ))}
      </div>
      {cls.portal?.open === true && origin && <PortalShare cls={cls} origin={origin} onSaved={onSaved} />}
      <ErrorText>{err}</ErrorText>
    </FoldCard>
  );
}

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    ta.remove();
    return ok;
  }
}

/** Link + tin mẫu gửi sinh viên; luôn hiện khi cổng đang mở để gửi lại được. */
function PortalShare({ cls, origin, onSaved }: { cls: Cls; origin: string; onSaved: (p: Partial<Cls>) => void }) {
  const [done, setDone] = useState<"" | "link" | "msg" | "fail">("");
  const url = portalUrl(origin);
  const name = [cls.courses?.name, cls.section_code].filter(Boolean).join(" – ");
  const precreated = cls.portal?.accounts_ready === true;
  async function copy(kind: "link" | "msg") {
    const ok = await copyText(kind === "link" ? url : portalInviteText(origin, name, precreated));
    setDone(ok ? kind : "fail");
    setTimeout(() => setDone(""), 2500);
  }
  return (
    <div className="mt-3 rounded-xl border border-cyan-300/30 bg-cyan-400/[0.06] p-3">
      <div className="text-sm font-medium text-slate-100">Gửi sinh viên link này</div>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <input readOnly value={url} aria-label="Link Cổng sinh viên" onFocus={(e) => e.currentTarget.select()}
          className="min-h-10 min-w-[min(100%,20rem)] flex-1 rounded-lg bg-black/20 px-3 py-1.5 font-mono text-sm text-cyan-100 ring-1 ring-inset ring-white/15" />
        <Button variant="secondary" onClick={() => copy("link")}>
          {done === "link" ? <Check size={16} /> : <Copy size={16} />} {done === "link" ? "Đã chép" : "Sao chép link"}
        </Button>
        <Button variant="secondary" onClick={() => copy("msg")}>
          {done === "msg" ? <Check size={16} /> : <Copy size={16} />} {done === "msg" ? "Đã chép" : "Chép tin gửi lớp"}
        </Button>
      </div>
      <p className="mt-2 text-xs text-slate-400">
        “Chép tin gửi lớp” chép sẵn link kèm hướng dẫn kích hoạt để dán vào nhóm Zalo. Link này luôn ở đây để gửi lại.
        {done === "fail" && <span className="text-rose-300"> Trình duyệt không cho chép, <Xh /> bôi đen link để chép tay.</span>}
      </p>
      <PrecreateAccounts cls={cls} onSaved={onSaved} />
    </div>
  );
}

/** Tạo sẵn tài khoản cho cả lớp: đăng nhập bằng MSSV, mật khẩu ban đầu = MSSV (0036). */
function PrecreateAccounts({ cls, onSaved }: { cls: Cls; onSaved: (p: Partial<Cls>) => void }) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  async function run() {
    if (!confirm("Tạo sẵn tài khoản Cổng cho cả lớp?\n\nSinh viên đăng nhập bằng MSSV, mật khẩu ban đầu cũng là MSSV. Ai biết MSSV của bạn nào đều vào được tài khoản đó cho tới khi bạn ấy tự đổi mật khẩu.\n\nBạn nào đã tự kích hoạt thì giữ nguyên mật khẩu cũ.")) return;
    setBusy(true);
    setErr("");
    setMsg("");
    const { data, error } = await sb().rpc("create_class_portal_accounts", { p_class: cls.id });
    if (error) {
      setBusy(false);
      return setErr(isMissingObject(error) ? "Cần chạy file nâng cấp database mới nhất (2026-12-21-tao-san-tai-khoan-sv.sql) trước." : viError(error));
    }
    const portal = { ...cls.portal, accounts_ready: true };
    const { error: e2 } = await sb().from("classes").update({ portal }).eq("id", cls.id);
    setBusy(false);
    if (!e2) onSaved({ portal });
    const n = Number(data) || 0;
    setMsg(n ? `Đã tạo ${n} tài khoản. Bạn nào đã có tài khoản thì giữ nguyên.` : "Cả lớp đều đã có tài khoản, không cần tạo thêm.");
  }
  return (
    <div className="mt-3 border-t border-white/10 pt-3">
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="secondary" disabled={busy} onClick={run}>{busy ? "Đang tạo…" : "Tạo sẵn tài khoản cả lớp"}</Button>
        <span className="text-xs text-slate-400">Mật khẩu ban đầu là MSSV; sinh viên tự đổi được sau khi vào.</span>
      </div>
      {msg && <p className="mt-2 text-sm text-emerald-300">{msg}</p>}
      <ErrorText>{err}</ErrorText>
    </div>
  );
}

function InfoCard({ cls, onSaved, sessionsNeedReload }: { cls: Cls; onSaved: (p: Partial<Cls>) => void; sessionsNeedReload: () => void }) {
  const [label, setLabel] = useState(cls.label ?? "");
  const [total, setTotal] = useState(cls.session_total);
  const [err, setErr] = useState("");
  const [info, setInfo] = useState("");
  const [busy, setBusy] = useState(false);

  async function save() {
    setErr("");
    setInfo("");
    if (total < 1 || total > 30) return setErr("Số buổi từ 1 đến 30.");
    setBusy(true);
    try {
      const c = sb();
      if (total !== cls.session_total) {
        const { data: ss, error } = await c.from("sessions").select("id, no").eq("class_id", cls.id);
        if (error) throw error;
        const have = new Set((ss as { no: number }[]).map((s) => s.no));
        const add = Array.from({ length: total }, (_, i) => i + 1).filter((no) => !have.has(no));
        if (add.length) {
          const { error: e1 } = await c.from("sessions").insert(add.map((no) => ({ class_id: cls.id, no })));
          if (e1) throw e1;
        }
        const extra = (ss as { id: string; no: number }[]).filter((s) => s.no > total);
        if (extra.length) {
          const { count, error: e2 } = await c.from("attendance").select("session_id", { count: "exact", head: true }).in("session_id", extra.map((s) => s.id));
          if (e2) throw e2;
          if (count) throw new Error(`Buổi ${extra.map((s) => s.no).join(", ")} đã có điểm danh nên không bớt được. ${XhWord()} bỏ chọn “Tính điểm danh” cho các buổi đó ở tab Điểm danh.`);
          // Sổ theo dõi (0035): buổi đã ghi thì cũng không bớt; database chưa có bảng thì bỏ qua.
          const t = await c.from("tracker_marks").select("session_id", { count: "exact", head: true }).in("session_id", extra.map((s) => s.id));
          if (t.error && !isMissingObject(t.error)) throw t.error;
          if (t.count) throw new Error(`Buổi ${extra.map((s) => s.no).join(", ")} đã có dữ liệu ở Sổ theo dõi nên không bớt được.`);
          const { error: e3 } = await c.from("sessions").delete().in("id", extra.map((s) => s.id));
          if (e3) throw e3;
        }
      }
      const { error } = await c.from("classes").update({ label: label.trim() || null, session_total: total }).eq("id", cls.id);
      if (error) throw error;
      onSaved({ label: label.trim() || null, session_total: total });
      sessionsNeedReload();
      setInfo("Đã lưu.");
    } catch (e) {
      setErr(viError(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <FoldCard icon={SlidersHorizontal} title="Thông tin lớp" summary={`${cls.label ? cls.label + " · " : ""}${cls.session_total} buổi`}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Ghi chú lớp (vd: Chiều T2–T3)">
          <Input value={label} onChange={(e) => setLabel(e.target.value)} />
        </Field>
        <Field label="Tổng số buổi" hint="Dùng để tính tỉ lệ vắng khi chia cho tổng số buổi.">
          <Input type="number" min={1} max={30} value={total} onChange={(e) => setTotal(Number(e.target.value) || 1)} />
        </Field>
      </div>
      <div className="mt-3 space-y-2">
        <ErrorText>{err}</ErrorText>
        <Notice>{info}</Notice>
        <Button onClick={save} disabled={busy}><Save size={16} /> {busy ? "Đang lưu…" : "Lưu thông tin"}</Button>
      </div>
    </FoldCard>
  );
}

function ScheduleCard({ cls, onSaved, sessionsNeedReload }: { cls: Cls; onSaved: (p: Partial<Cls>) => void; sessionsNeedReload: () => void }) {
  const [start, setStart] = useState(cls.start_date ?? "");
  const [end, setEnd] = useState(cls.end_date ?? "");
  const [slots, setSlots] = useState<ScheduleSlot[]>(() =>
    (cls.class_schedules ?? []).map((r) => ({ weekday: r.weekday, period_from: r.period_from, period_to: r.period_to, start_time: r.start_time?.slice(0, 5) ?? "", end_time: r.end_time?.slice(0, 5) ?? "", room: r.room ?? "" })),
  );
  const [err, setErr] = useState("");
  const [info, setInfo] = useState("");
  const [busy, setBusy] = useState(false);
  const plan = start && slots.length ? planSessions(start, end, slots, cls.session_total) : [];

  async function save() {
    setErr("");
    setInfo("");
    if (!start) return setErr("Chọn ngày bắt đầu.");
    if (!slots.length) return setErr("Thêm ít nhất một ca học trong tuần.");
    if (!confirm(`Xếp lại ngày và phòng cho ${cls.session_total} buổi theo lịch mới? Điểm danh đã có vẫn giữ nguyên theo số buổi.`)) return;
    setBusy(true);
    try {
      const c = sb();
      const { error: e1 } = await c.from("classes").update({ start_date: start, end_date: end || null }).eq("id", cls.id);
      if (e1) throw e1;
      // Ghi lịch mới trước, được rồi mới xoá lịch cũ: ghi lỗi thì lớp vẫn còn lịch cũ.
      const { data: old, error: e2 } = await c.from("class_schedules").select("id").eq("class_id", cls.id);
      if (e2) throw e2;
      const rows = slots.map((s) => ({
        class_id: cls.id,
        weekday: s.weekday,
        period_from: s.period_from || null,
        period_to: s.period_to || s.period_from || null,
        start_time: s.start_time || null,
        end_time: s.end_time || null,
        room: s.room.trim() || null,
      }));
      const { data: saved, error: e3 } = await c.from("class_schedules").insert(rows).select("id, weekday, period_from, period_to, start_time, end_time, room");
      if (e3) throw e3;
      const oldIds = ((old ?? []) as { id: string }[]).map((r) => r.id);
      if (oldIds.length) {
        const { error: e5 } = await c.from("class_schedules").delete().in("id", oldIds);
        if (e5) throw e5;
      }
      const { data: n, error: e4 } = await c.rpc("apply_class_schedule", { p_class: cls.id });
      if (e4) throw e4;
      onSaved({ start_date: start, end_date: end || null, class_schedules: saved as ScheduleRow[] });
      sessionsNeedReload();
      setInfo(`Đã xếp ngày cho ${n} buổi.`);
    } catch (e) {
      setErr(viError(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <FoldCard icon={CalendarCog} title="Lịch học cố định" defaultOpen={!(cls.class_schedules?.length)} summary={scheduleSummary(cls.class_schedules ?? []) || "Chưa có lịch"}
      hint="Đổi lịch rồi bấm “Lưu & xếp lại ngày”: ngày và phòng của các buổi được tính lại, hiện trên Thời khoá biểu.">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Ngày bắt đầu">
          <Input type="date" value={start} onChange={(e) => setStart(e.target.value)} />
        </Field>
        <Field label="Ngày kết thúc (tuỳ chọn)">
          <Input type="date" value={end} min={start || undefined} onChange={(e) => setEnd(e.target.value)} />
        </Field>
      </div>
      <div className="mt-3 space-y-2">
        <SlotRows slots={slots} setSlots={setSlots} />
      </div>
      {plan.length > 0 && (
        <div className="mt-3 rounded-xl border border-white/10 bg-white/[0.03] p-3 text-xs text-slate-300">
          <div className="mb-1 font-medium text-slate-100">Xếp được {plan.length}/{cls.session_total} buổi{plan.length < cls.session_total && " (ngày kết thúc quá sớm, thiếu buổi)"}:</div>
          <div className="flex flex-wrap gap-x-3 gap-y-1 tabular-nums">
            {plan.map((p) => (
              <span key={p.no}>B{p.no}: {shortDate(p.date)}</span>
            ))}
          </div>
        </div>
      )}
      <div className="mt-3 space-y-2">
        <ErrorText>{err}</ErrorText>
        <Notice>{info}</Notice>
        <Button onClick={save} disabled={busy}><Save size={16} /> {busy ? "Đang xếp…" : "Lưu & xếp lại ngày"}</Button>
      </div>
    </FoldCard>
  );
}

function GradingCard({ cls, onSaved }: { cls: Cls; onSaved: (p: Partial<Cls>) => void }) {
  const [g, setG] = useState<GradingConfig>(() => withDefaults(cls.grading));
  // ô số giữ nguyên chữ đang gõ (vd "0," hay "0.2"), chỉ đổi sang số khi lưu
  const [raw, setRaw] = useState<Record<string, string>>(() => Object.fromEntries(GRADING_FIELDS.filter((f) => !f.kind).map((f) => [f.k, String(g[f.k])])));
  const [err, setErr] = useState("");
  const [info, setInfo] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (k: keyof GradingConfig, v: unknown) => setG((x) => ({ ...x, [k]: v }));
  const cur = (f: (typeof GRADING_FIELDS)[number]) => (f.kind ? g[f.k] : Number((raw[f.k] ?? "").replace(",", ".")));
  const changed = GRADING_FIELDS.filter((f) => cur(f) !== DEFAULT_GRADING[f.k]).length;

  async function save() {
    setErr("");
    setInfo("");
    const next = { ...g } as Record<string, unknown>;
    for (const f of GRADING_FIELDS) {
      if (f.kind) continue;
      const v = Number((raw[f.k] ?? "").trim().replace(",", "."));
      if ((raw[f.k] ?? "").trim() === "" || !Number.isFinite(v) || v < 0) return setErr(`“${f.label}” phải là số không âm.`);
      next[f.k] = v;
    }
    const ng = next as GradingConfig;
    if (ng.gk_tx + ng.gk_tt <= 0) return setErr("Hệ số TX + TT phải lớn hơn 0.");
    setBusy(true);
    const { error } = await sb().from("classes").update({ grading: ng }).eq("id", cls.id);
    setBusy(false);
    if (error) return setErr(viError(error));
    setG(ng);
    onSaved({ grading: ng });
    setInfo("Đã lưu. Bảng điểm đã tính lại theo cấu hình mới.");
  }

  return (
    <FoldCard icon={SlidersHorizontal} title="Cấu hình điểm" summary={changed ? `${changed} mục khác mặc định` : "Đang dùng mặc định"} hint={<>
        Các tham số của công thức điểm cũ (giống Google Sheets). {changed ? `${changed} mục khác mặc định.` : "Đang dùng mặc định."} Đổi xong, mọi điểm của lớp tính lại ngay.
      </>}>
      <div className="grid gap-x-4 gap-y-3 sm:grid-cols-2 lg:grid-cols-3">
        {GRADING_FIELDS.map((f) =>
          f.kind === "bool" ? (
            <label key={f.k} className="flex items-center gap-2 text-sm text-slate-200 lg:col-span-1">
              <input type="checkbox" className="h-4 w-4 accent-cyan-400" checked={g[f.k] as boolean} onChange={(e) => set(f.k, e.target.checked)} />
              {f.label}
            </label>
          ) : f.kind === "select" ? (
            <Field key={f.k} label={f.label}>
              <Select value={g[f.k] as string} onChange={(e) => set(f.k, e.target.value)}>
                {f.options!.map(([v, l]) => (
                  <option key={v} value={v}>{l}</option>
                ))}
              </Select>
            </Field>
          ) : (
            <Field key={f.k} label={f.label} hint={cur(f) !== DEFAULT_GRADING[f.k] ? `Mặc định: ${DEFAULT_GRADING[f.k]}` : undefined}>
              <Input inputMode="decimal" value={raw[f.k] ?? ""} onChange={(e) => setRaw((r) => ({ ...r, [f.k]: e.target.value }))} />
            </Field>
          ),
        )}
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <Button onClick={save} disabled={busy}><Save size={16} /> {busy ? "Đang lưu…" : "Lưu cấu hình điểm"}</Button>
        <Button
          variant="ghost"
          onClick={() => {
            setG({ ...DEFAULT_GRADING });
            setRaw(Object.fromEntries(GRADING_FIELDS.filter((f) => !f.kind).map((f) => [f.k, String(DEFAULT_GRADING[f.k])])));
          }}
        >
          Về mặc định
        </Button>
      </div>
      <div className="mt-2 space-y-2">
        <ErrorText>{err}</ErrorText>
        <Notice>{info}</Notice>
      </div>
    </FoldCard>
  );
}
