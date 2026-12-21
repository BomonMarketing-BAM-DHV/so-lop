"use client";
// Sinh viên tự đổi mật khẩu Cổng (vd tài khoản giảng viên tạo sẵn, mật khẩu ban đầu là MSSV).
import { KeyRound } from "lucide-react";
import { useState } from "react";
import { sb, viError } from "@/lib/supabase/client";
import { Button, Dialog, ErrorText, Field, Input } from "../ui";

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
