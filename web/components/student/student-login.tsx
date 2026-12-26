"use client";
// Đăng nhập Cổng sinh viên bằng MSSV + mật khẩu (không dùng email).
// Lần đầu: "Kích hoạt" bằng MSSV + họ tên đúng như danh sách lớp, tự đặt mật khẩu.
import { GraduationCap } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { APP_NAME } from "@/lib/brand";
import { sb, viError } from "@/lib/supabase/client";
import { Button, Card, cx, ErrorText, Field, Input } from "../ui";
import { markDefaultPassword } from "./change-password";

export const loginEmailOf = (mssv: string) => `${mssv.replace(/\s/g, "").toLowerCase()}@sv.solop.invalid`;

export type LoginMode = "login" | "activate";
/** Ô MSSV có id cố định để trang mở đầu Cổng sinh viên đưa con trỏ vào. */
export const MSSV_INPUT_ID = "sv-mssv";

export function StudentLogin() {
  return (
    <main className="flex min-h-dvh items-center justify-center p-4">
      <StudentLoginCard className="w-full max-w-sm" />
    </main>
  );
}

/** Thẻ đăng nhập / kích hoạt. mode + onModeChange để trang mở đầu (/sv) chuyển tab từ thanh trên. */
export function StudentLoginCard({
  className,
  mode: outer,
  onModeChange,
  title,
}: {
  className?: string;
  mode?: LoginMode;
  onModeChange?: (m: LoginMode) => void;
  /** Có title: thẻ nằm trong trang mở đầu, tiêu đề lớn của trang đã là h1 nên thẻ dùng h2. */
  title?: string;
}) {
  const [own, setOwn] = useState<LoginMode>("login");
  const mode = outer ?? own;
  const setMode = (m: LoginMode) => {
    setOwn(m);
    onModeChange?.(m);
  };
  const [mssv, setMssv] = useState("");
  const [name, setName] = useState("");
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  async function signIn(code: string, password: string) {
    return sb().auth.signInWithPassword({ email: loginEmailOf(code), password });
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr("");
    const code = mssv.replace(/\s/g, "").toUpperCase();
    if (!code) return setErr("Nhập MSSV.");
    setBusy(true);
    try {
      if (mode === "activate") {
        if (pw !== pw2) throw new Error("Hai lần nhập mật khẩu chưa giống nhau.");
        const { error } = await sb().rpc("activate_student", { p_mssv: code, p_name: name, p_password: pw });
        if (error) {
          if (!/đã kích hoạt/i.test(error.message)) throw error;
          // MSSV + họ tên đã khớp, nhưng giảng viên đã tạo sẵn tài khoản (mật khẩu ban đầu = MSSV):
          // vào bằng mật khẩu ban đầu rồi đặt luôn mật khẩu bạn vừa chọn.
          const r = await signIn(code, code);
          if (r.error) throw new Error("MSSV này đã có tài khoản và đã đổi mật khẩu. Bấm “Đăng nhập” với mật khẩu của bạn; quên thì nhắn giảng viên bấm “Đặt lại”.");
          const u = await sb().auth.updateUser({ password: pw });
          markDefaultPassword(u.error ? code : null);
          if (u.error) throw new Error(`Đã vào được tài khoản nhưng chưa đổi được mật khẩu (${viError(u.error)}). Mật khẩu hiện vẫn là MSSV; bạn đổi lại ở nút chìa khoá.`);
          return;
        }
      }
      let { error } = await signIn(code, pw);
      // Mật khẩu ban đầu là MSSV viết hoa (vd 2305MK0123): gõ chữ thường hoặc có khoảng trắng vẫn nhận.
      const typedCode = pw.replace(/\s/g, "").toUpperCase();
      if (error && /Invalid login credentials/i.test(error.message) && typedCode === code && pw !== code)
        ({ error } = await signIn(code, code));
      if (!error) markDefaultPassword(typedCode === code ? code : null);
      if (error) {
        if (/Invalid login credentials/i.test(error.message))
          throw new Error("MSSV hoặc mật khẩu không đúng. Nếu giảng viên đã tạo sẵn tài khoản, mật khẩu ban đầu chính là MSSV. Đã đổi mật khẩu mà quên thì nhắn giảng viên bấm “Đặt lại”.");
        throw error;
      }
    } catch (e) {
      setErr(viError(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className={cx("p-6", className)}>
      <div className="flex items-center gap-2">
        <span className="grid h-9 w-9 place-items-center rounded-xl bg-[#0f766e] text-[#fff]"><GraduationCap size={18} /></span>
        {title ? <h2 className="text-lg font-semibold">{title}</h2> : <h1 className="text-xl font-semibold">{APP_NAME} · Sinh viên</h1>}
      </div>

      <div className="mirror mt-4 grid grid-cols-2 rounded-xl p-0.5" role="tablist">
        {([["login", "Đăng nhập"], ["activate", "Kích hoạt lần đầu"]] as const).map(([k, l]) => (
          <button
            key={k}
            role="tab"
            aria-selected={mode === k}
            onClick={() => {
              setMode(k);
              setErr("");
            }}
            className={cx("rounded-lg px-3 py-1.5 text-sm", mode === k ? "bg-[var(--accent)] font-medium text-[#042f2e]" : "text-slate-300 hover:text-white")}
          >
            {l}
          </button>
        ))}
      </div>
      {mode === "login" ? (
        <p className="mt-3 text-sm text-slate-300">
          Đăng nhập bằng MSSV và mật khẩu. Nếu giảng viên đã tạo sẵn tài khoản, mật khẩu ban đầu chính là MSSV (đổi được sau khi vào, ở nút chìa khoá).{" "}
          <button type="button" className="text-cyan-300 hover:underline" onClick={() => { setMode("activate"); setErr(""); }}>
            Chưa có tài khoản? Kích hoạt
          </button>
        </p>
      ) : (
        <ol className="mt-3 list-decimal space-y-1 pl-5 text-sm text-slate-300">
          <li>Nhập <b>MSSV</b> của bạn.</li>
          <li>Nhập <b>họ và tên</b> đúng như danh sách lớp, có dấu (viết hoa hay thường đều được).</li>
          <li>Tự đặt <b>mật khẩu</b> từ 6 ký tự trở lên, nhập lại lần nữa, rồi bấm <b>Kích hoạt và đăng nhập</b>.</li>
          <li>Lần sau chỉ cần bấm <b>Đăng nhập</b> với MSSV và mật khẩu này. Quên mật khẩu thì nhắn giảng viên đặt lại.</li>
        </ol>
      )}

      <form onSubmit={submit} className="mt-4 space-y-4">
        <Field label="MSSV">
          <Input id={MSSV_INPUT_ID} value={mssv} onChange={(e) => setMssv(e.target.value)} autoComplete="username" autoCapitalize="characters" required />
        </Field>
        {mode === "activate" && (
          <Field label="Họ và tên">
            <Input value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" required />
          </Field>
        )}
        <Field label={mode === "activate" ? "Đặt mật khẩu" : "Mật khẩu"} hint={mode === "activate" ? "Ít nhất 6 ký tự. Nhớ kỹ, quên thì nhờ giảng viên đặt lại." : undefined}>
          <Input type="password" value={pw} onChange={(e) => setPw(e.target.value)} minLength={6} required autoComplete={mode === "activate" ? "new-password" : "current-password"} />
        </Field>
        {mode === "activate" && (
          <Field label="Nhập lại mật khẩu">
            <Input type="password" value={pw2} onChange={(e) => setPw2(e.target.value)} minLength={6} required autoComplete="new-password" />
          </Field>
        )}
        <ErrorText>{err}</ErrorText>
        <Button type="submit" disabled={busy} className="w-full">
          {busy ? "Đang xử lý…" : mode === "login" ? "Đăng nhập" : "Kích hoạt và đăng nhập"}
        </Button>
      </form>
      <p className="mt-4 text-center text-xs text-slate-400">
        Giảng viên? <Link href="/" className="text-cyan-300 hover:underline">Đăng nhập trang giảng viên</Link>
      </p>
    </Card>
  );
}
