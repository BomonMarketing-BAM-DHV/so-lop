"use client";
// Trang Quản trị: mời / khoá giảng viên, thống kê số đếm, dung lượng Storage.
// Admin chỉ thấy SỐ ĐẾM của giảng viên khác, không đọc được dữ liệu sinh viên của họ.
import { publicOrigin } from "@/lib/brand";
import { HardDrive, Lock, MailPlus, Unlock, UserX } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { sb, viError } from "@/lib/supabase/client";
import { r2Enabled } from "@/lib/files";
import { useAuth } from "./auth";
import { GradeRulesPanel } from "./grade-due";
import { PushAdminCard } from "./push-admin";
import { SystemStatusCard } from "./system-status";
import { Badge, Button, Card, cx, ErrorText, Field, Input, LoadError, Notice, Spinner } from "./ui";
import { Xh } from "./xh";

type Lecturer = {
  user_id: string;
  email: string | null;
  full_name: string | null;
  role: "admin" | "lecturer" | "student";
  created_at: string;
  semesters: number;
  classes: number;
  students: number;
  submissions: number;
  storage_mb: number | string;
};
type Invite = { email: string; invited_at: string };

const STORAGE_LIMIT_MB = 1024; // Supabase gói Free: 1 GB
const R2_LIMIT_MB = 10240; // Cloudflare R2 miễn phí: 10 GB
const dateVN = (ts: string) => new Intl.DateTimeFormat("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", dateStyle: "short" }).format(new Date(ts));

export function AdminPanel() {
  const { session } = useAuth();
  const [list, setList] = useState<Lecturer[] | null>(null);
  const [invites, setInvites] = useState<Invite[]>([]);
  const [deptMb, setDeptMb] = useState(0);
  const [r2, setR2] = useState(false);
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [info, setInfo] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  const reload = useCallback(() => setReloadKey((k) => k + 1), []);

  useEffect(() => {
    let alive = true;
    Promise.all([sb().rpc("admin_lecturers"), sb().rpc("admin_pending_invites")]).then(([a, b]) => {
      if (!alive) return;
      if (a.error || b.error) return setErr(viError(a.error ?? b.error));
      setList((a.data ?? []) as Lecturer[]);
      setInvites((b.data ?? []) as Invite[]);
    });
    r2Enabled().then((v) => alive && setR2(v));
    // Kho tài liệu bộ môn (0010); chưa chạy nâng cấp thì bỏ qua
    sb().rpc("admin_department_storage").then(({ data }) => {
      if (alive && data) setDeptMb((data as { storage_mb: number | string }[]).reduce((s, x) => s + Number(x.storage_mb || 0), 0));
    });
    return () => {
      alive = false;
    };
  }, [reloadKey]);

  async function call(fn: string, args: Record<string, unknown>, ok: string) {
    setBusy(true);
    setErr("");
    setInfo("");
    const { error } = await sb().rpc(fn, args);
    setBusy(false);
    if (error) return setErr(viError(error)), false;
    setInfo(ok);
    reload();
    return true;
  }

  async function invite(e: React.FormEvent) {
    e.preventDefault();
    const v = email.trim().toLowerCase();
    if (await call("admin_invite_lecturer", { p_email: v }, `Đã mời ${v}. Người này vào app, bấm "Tạo tài khoản" bằng đúng email này là thành giảng viên.`)) setEmail("");
  }

  if (!list) return err ? <LoadError>{err}</LoadError> : <Spinner />;
  const submissionsMb = list.reduce((s, x) => s + Number(x.storage_mb || 0), 0);
  const totalMb = submissionsMb + deptMb;
  const limitMb = r2 ? R2_LIMIT_MB : STORAGE_LIMIT_MB;
  const pct = Math.min(100, (totalMb / limitMb) * 100);
  const tone = pct >= 85 ? "rose" : pct >= 60 ? "amber" : "emerald";
  const appUrl = publicOrigin();

  return (
    <div className="space-y-5">
      <h1 className="text-xl font-semibold">Quản trị</h1>
      <ErrorText>{err}</ErrorText>
      <Notice>{info}</Notice>
      <SystemStatusCard />

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="space-y-3 p-4">
          <h2 className="flex items-center gap-2 font-semibold"><MailPlus size={18} className="text-cyan-300" aria-hidden /> Mời giảng viên</h2>
          <form onSubmit={invite} className="flex flex-wrap items-end gap-2">
            <div className="min-w-56 flex-1">
              <Field label="Email của giảng viên">
                <Input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="ten@vhu.edu.vn" />
              </Field>
            </div>
            <Button type="submit" disabled={busy}>Gửi lời mời</Button>
          </form>
          <p className="text-xs text-slate-400">
            App không tự gửi email. <Xh cap /> nhắn cho người được mời: mở <span className="font-mono text-slate-200">{appUrl}</span>, bấm
            “Tạo tài khoản” và dùng <b>đúng email</b> vừa nhập.
          </p>
          {invites.length > 0 && (
            <div>
              <h3 className="mb-1 text-sm font-medium text-slate-200">Đang chờ đăng ký ({invites.length})</h3>
              <ul className="divide-y divide-white/[0.06] text-sm">
                {invites.map((i) => (
                  <li key={i.email} className="flex items-center justify-between gap-2 py-1.5">
                    <span className="truncate">{i.email}</span>
                    <span className="flex items-center gap-2">
                      <span className="text-xs text-slate-400 tabular-nums">mời {dateVN(i.invited_at)}</span>
                      <Button variant="ghost" className="px-2 py-1" disabled={busy} aria-label={`Huỷ lời mời ${i.email}`}
                        onClick={() => call("admin_revoke_invite", { p_email: i.email }, `Đã huỷ lời mời ${i.email}.`)}>
                        <UserX size={15} /> Huỷ
                      </Button>
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </Card>

        <Card className="space-y-3 p-4">
          <h2 className="flex items-center gap-2 font-semibold"><HardDrive size={18} className="text-cyan-300" aria-hidden /> Dung lượng lưu trữ</h2>
          <div className="flex items-baseline gap-2 tabular-nums">
            <span className="text-2xl font-semibold">{totalMb.toLocaleString("vi-VN", { maximumFractionDigits: 1 })} MB</span>
            <span className="text-sm text-slate-400">/ {limitMb.toLocaleString("vi-VN")} MB ({r2 ? "Cloudflare R2, miễn phí" : "Supabase, gói miễn phí"})</span>
          </div>
          <div className="h-2.5 overflow-hidden rounded-full bg-white/10" role="progressbar" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100} aria-label="Dung lượng đã dùng">
            <div
              className={cx("h-full rounded-full", tone === "rose" ? "bg-rose-400" : tone === "amber" ? "bg-amber-400" : "bg-emerald-400")}
              style={{ width: `${Math.max(pct, 0.5)}%` }}
            />
          </div>
          <p className="text-xs text-slate-400 tabular-nums">
            Bài nộp sinh viên {submissionsMb.toLocaleString("vi-VN", { maximumFractionDigits: 1 })} MB · Kho tài liệu bộ môn {deptMb.toLocaleString("vi-VN", { maximumFractionDigits: 1 })} MB
          </p>
          <p className="text-xs text-slate-400">
            {pct >= 85
              ? r2
                ? "Sắp hết 10 GB miễn phí. Nên xoá bớt file học kỳ cũ; vượt mức R2 tính khoảng 0,015 USD/GB/tháng."
                : "Sắp đầy. Nên bật Cloudflare R2 (10 GB miễn phí), xoá bớt file học kỳ cũ hoặc nâng lên gói Pro (25 USD/tháng, 100 GB)."
              : `Đã dùng ${pct.toFixed(1)}%. Mỗi file tối đa 20 MB (có thể chỉnh tới 50 MB cho từng bài).`}
          </p>
        </Card>
      </div>

      <Card dense className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-sm">
            <thead className="bg-galaxy-panel text-left text-xs text-slate-300">
              <tr>
                <th className="px-3 py-2">Giảng viên</th>
                <th className="px-3 py-2">Vai trò</th>
                <th className="px-3 py-2 text-right">Học kỳ</th>
                <th className="px-3 py-2 text-right">Lớp</th>
                <th className="px-3 py-2 text-right">Sinh viên</th>
                <th className="px-3 py-2 text-right">Bài nộp</th>
                <th className="px-3 py-2 text-right">File (MB)</th>
                <th className="px-3 py-2" />
              </tr>
            </thead>
            <tbody>
              {list.map((l) => {
                const me = l.user_id === session?.user.id;
                const locked = l.role === "student";
                return (
                  <tr key={l.user_id} className="border-t border-white/[0.06]">
                    <td className="px-3 py-2">
                      <div className="font-medium">{l.full_name || "(chưa đặt tên)"}{me && <span className="text-slate-400"> · tôi</span>}</div>
                      <div className="text-xs text-slate-400">{l.email} · từ {dateVN(l.created_at)}</div>
                    </td>
                    <td className="px-3 py-2">
                      {l.role === "admin" ? <Badge tone="violet">Quản trị</Badge> : locked ? <Badge tone="rose">Đã khoá</Badge> : <Badge tone="cyan">Giảng viên</Badge>}
                    </td>
                    {[l.semesters, l.classes, l.students, l.submissions].map((v, i) => (
                      <td key={i} className="px-3 py-2 text-right tabular-nums">{v}</td>
                    ))}
                    <td className="px-3 py-2 text-right tabular-nums">{Number(l.storage_mb || 0).toLocaleString("vi-VN", { maximumFractionDigits: 1 })}</td>
                    <td className="px-3 py-2 text-right">
                      {!me && l.role !== "admin" && (
                        <Button
                          variant={locked ? "secondary" : "ghost"}
                          className="px-2 py-1"
                          disabled={busy}
                          onClick={() => {
                            if (!locked && !confirm(`Khoá tài khoản giảng viên ${l.email}? Người này sẽ không mở được lớp của mình nữa (dữ liệu vẫn giữ nguyên, mở khoá lại được).`)) return;
                            call("admin_set_role", { p_user: l.user_id, p_role: locked ? "lecturer" : "student" }, locked ? `Đã mở khoá ${l.email}.` : `Đã khoá ${l.email}.`);
                          }}
                        >
                          {locked ? <><Unlock size={15} /> Mở khoá</> : <><Lock size={15} /> Khoá</>}
                        </Button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>
      <PushAdminCard />
      <GradeRulesPanel />
    </div>
  );
}
