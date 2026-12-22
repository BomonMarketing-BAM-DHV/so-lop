"use client";
// Sinh viên tự đổi mật khẩu Cổng (vd tài khoản giảng viên tạo sẵn, mật khẩu ban đầu là MSSV).
import { KeyRound } from "lucide-react";
import { useState } from "react";
import { sb, viError } from "@/lib/supabase/client";
import { Button, Card, Dialog, ErrorText, Field, Input } from "../ui";

/** Đánh dấu trên máy: bạn vừa đăng nhập bằng mật khẩu ban đầu (= MSSV) → nhắc đổi mật khẩu. */
const DEFAULT_PW = "solop.sv.defaultPw";
export const markDefaultPassword = (code: string | null) => {
  try {
    if (code) localStorage.setItem(DEFAULT_PW, code);
    else localStorage.removeItem(DEFAULT_PW);
  } catch { /* trình duyệt chặn lưu: bỏ qua */ }
};
const hasDefaultPassword = (code: string) => {
  try { return localStorage.getItem(DEFAULT_PW) === code; } catch { return false; }
};

/** Thẻ nhắc đổi mật khẩu khi bạn vẫn dùng mật khẩu ban đầu là MSSV. */
export function DefaultPasswordNotice({ code }: { code: string }) {
  const [show, setShow] = useState(() => typeof window !== "undefined" && hasDefaultPassword(code));
  const [open, setOpen] = useState(false);
  if (!show) return null;
  return (
    <Card className="mb-4 flex flex-wrap items-center gap-3 border-amber-400/40 p-3 text-sm">
      <p className="min-w-0 flex-1 text-slate-200">Bạn đang dùng mật khẩu ban đầu là MSSV, ai biết MSSV cũng vào được. Bạn nên đổi mật khẩu riêng.</p>
      <Button onClick={() => setOpen(true)}>Đổi mật khẩu</Button>
      {open && <ChangePasswordDialog onClose={() => { setOpen(false); setShow(hasDefaultPassword(code)); }} />}
    </Card>
  );
}

export function ChangePasswordButton() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="ghost" className="h-11 min-w-11 px-2.5 md:h-auto md:min-w-0 md:px-3.5" onClick={() => setOpen(true)} aria-label="Đổi mật khẩu" title="Đổi mật khẩu">
        <KeyRound size={17} />
      </Button>
      {open && <ChangePasswordDialog onClose={() => setOpen(false)} />}
    </>
  );
}

function ChangePasswordDialog({ onClose }: { onClose: () => void }) {
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  async function save(e: React.FormEvent) {
    e.preventDefault();
    setErr("");
    if (pw.length < 6) return setErr("Mật khẩu cần ít nhất 6 ký tự.");
    if (pw !== pw2) return setErr("Hai lần nhập mật khẩu chưa giống nhau.");
    setBusy(true);
    const { error } = await sb().auth.updateUser({ password: pw });
    setBusy(false);
    if (error) return setErr(viError(error));
    markDefaultPassword(null);
    setDone(true);
  }
  return (
    <Dialog open onClose={onClose} title="Đổi mật khẩu">
      {done ? (
        <div className="space-y-4 text-sm">
          <p className="text-slate-200">Đã đổi mật khẩu. Lần sau bạn đăng nhập bằng MSSV và mật khẩu mới.</p>
          <Button onClick={onClose}>Xong</Button>
        </div>
      ) : (
        <form onSubmit={save} className="space-y-4">
          <Field label="Mật khẩu mới" hint="Ít nhất 6 ký tự.">
            <Input type="password" value={pw} onChange={(e) => setPw(e.target.value)} minLength={6} required autoComplete="new-password" autoFocus />
          </Field>
          <Field label="Nhập lại mật khẩu mới">
            <Input type="password" value={pw2} onChange={(e) => setPw2(e.target.value)} minLength={6} required autoComplete="new-password" />
          </Field>
          <ErrorText>{err}</ErrorText>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={onClose}>Huỷ</Button>
            <Button type="submit" disabled={busy}>{busy ? "Đang lưu…" : "Đổi mật khẩu"}</Button>
          </div>
        </form>
      )}
    </Dialog>
  );
}
