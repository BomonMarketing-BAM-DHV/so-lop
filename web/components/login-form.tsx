"use client";
import { useState } from "react";
import { sb, viError } from "@/lib/supabase/client";
import { APP_NAME } from "@/lib/brand";
import { Sparkles } from "lucide-react";
import { Button, Card, ErrorText, Field, Input, Notice } from "./ui";

export function LoginForm({ student }: { student?: boolean } = {}) {
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [info, setInfo] = useState("");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr("");
    setInfo("");
    try {
      if (mode === "login") {
        const { error } = await sb().auth.signInWithPassword({ email: email.trim(), password });
        if (error) throw error;
      } else {
        const { data, error } = await sb().auth.signUp({
          email: email.trim(),
          password,
          options: { data: { full_name: name.trim() } },
        });
        if (error) throw error;
        if (!data.session) setInfo("Đã tạo tài khoản. Hãy mở email để xác nhận rồi đăng nhập.");
      }
    } catch (e) {
      setErr(viError(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="flex min-h-dvh items-center justify-center p-4">
      <Card className="w-full max-w-sm p-6">
        <div className="flex items-center gap-2">
          <span className="grid h-9 w-9 place-items-center rounded-xl bg-gradient-to-br from-cyan-400 to-violet-600 text-white"><Sparkles size={18} /></span>
          <h1 className="text-xl font-semibold">{APP_NAME}</h1>
        </div>
        <p className="mt-2 text-sm text-slate-300">{student
            ? mode === "login"
              ? "Cổng sinh viên: đăng nhập để nộp bài, xem điểm, điểm danh."
              : "Đăng ký bằng email trường (đúng email trong danh sách lớp) và mật khẩu tự đặt."
            : mode === "login"
              ? "Đăng nhập vào Sổ lớp"
              : "Tạo tài khoản (giảng viên được mời hoặc sinh viên)"}</p>
        <form onSubmit={submit} className="mt-5 space-y-4">
          {mode === "signup" && (
            <Field label="Họ tên">
              <Input value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />
            </Field>
          )}
          <Field label="Email">
            <Input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
          </Field>
          <Field label="Mật khẩu" hint={mode === "signup" ? "Ít nhất 6 ký tự." : undefined}>
            <Input
              type="password"
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete={mode === "login" ? "current-password" : "new-password"}
            />
          </Field>
          <ErrorText>{err}</ErrorText>
          <Notice>{info}</Notice>
          <Button type="submit" disabled={busy} className="w-full">
            {busy ? "Đang xử lý…" : mode === "login" ? "Đăng nhập" : "Tạo tài khoản"}
          </Button>
        </form>
        <button
          className="mt-4 w-full text-center text-sm text-cyan-300 hover:underline"
          onClick={() => {
            setMode(mode === "login" ? "signup" : "login");
            setErr("");
            setInfo("");
          }}
        >
          {mode === "login" ? "Chưa có tài khoản? Tạo tài khoản" : "Đã có tài khoản? Đăng nhập"}
        </button>
      </Card>
    </main>
  );
}
