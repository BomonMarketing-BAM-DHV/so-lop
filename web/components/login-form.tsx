"use client";
import { useState } from "react";
import { sb, viError } from "@/lib/supabase/client";
import { APP_NAME } from "@/lib/brand";
import { CalendarClock, ClipboardCheck, Presentation, QrCode, Sparkles, Table2 } from "lucide-react";
import { MotionLanding } from "./motion-landing";
import { Button, Card, cx, ErrorText, Field, Input, Notice } from "./ui";

export type TeacherLoginMode = "login" | "signup";
const EMAIL_INPUT_ID = "gv-email";
const TASKS = ["Điểm danh", "Nhập điểm", "Giao bài", "Lịch dạy", "Việc bộ môn"] as const;

/** Trang giảng viên khi chưa đăng nhập: trang mở đầu theo phong cách mẫu MotionSites (24/12/2026). */
export function LoginForm() {
  return (
    <MotionLanding<TeacherLoginMode>
      label="Trang giảng viên"
      icon={Presentation}
      homeHref="/"
      eyebrow="Sổ lớp của bộ môn · dành cho giảng viên"
      headline={"Chào thầy cô,\nlớp đã sẵn sàng."}
      features={["Điểm danh bằng mã QR", "Bảng điểm nhập như Excel", "Thời khoá biểu tuần / tháng", "Báo nghỉ, dạy bù bằng AI", "Giao bài, chấm bài", "Việc bộ môn, hạn chót", "Cổng sinh viên bằng MSSV", "Nhắc việc trên điện thoại"]}
      previews={[
        { icon: QrCode, title: "Điểm danh buổi 9", value: "42 / 45 có mặt", pct: 93 },
        { icon: CalendarClock, title: "Hạn nộp điểm", value: "Còn 6 ngày" },
      ]}
      showcase={{
        eyebrow: "Bên trong sổ lớp",
        title: "Mọi việc của một buổi dạy,\ntrên một màn hình.",
        image: { src: "/landing/so-lop-tong-quan.webp", small: "/landing/so-lop-tong-quan-720.webp", alt: "Trang Tổng quan của sổ lớp: buổi dạy tiếp theo, lịch hôm nay, việc tồn và hạn chót (dữ liệu mẫu)" },
        points: [
          { icon: QrCode, title: "Điểm danh trong một phút", text: "Chiếu mã QR, sinh viên quét bằng điện thoại, sĩ số cập nhật ngay trên màn hình." },
          { icon: Table2, title: "Bảng điểm như Excel", text: "Gõ điểm, dán cả cột từ Excel, công thức điểm tổng kết tự tính theo đề cương." },
          { icon: ClipboardCheck, title: "Lịch dạy và việc tự nhắc", text: "Thời khoá biểu, báo nghỉ dạy bù, hạn nộp điểm và việc bộ môn nằm chung một chỗ." },
        ],
        cta: "Vào trang giảng viên",
      }}
      description={
        <>
          Điểm danh, nhập điểm, giao bài và theo dõi lịch dạy, việc của bộ môn ở cùng một chỗ.
          <br className="hidden sm:block" /> Dùng được trên máy tính lẫn điện thoại.
        </>
      }
      question="Hôm nay thầy cô cần làm gì?"
      tasks={TASKS}
      ctaLabel="Đăng nhập"
      nav={[
        { label: "Đăng nhập", mode: "login" },
        { label: "Tạo tài khoản", mode: "signup" },
      ]}
      other={{ label: "Cổng sinh viên", href: "/sv" }}
      initialMode="login"
      focusId={EMAIL_INPUT_ID}
      card={(mode, setMode) => (
        <LoginCard className="landing-glass w-full max-w-md shadow-[0_30px_80px_rgba(0,0,0,0.45)]" title="Vào trang giảng viên" mode={mode} onModeChange={setMode} />
      )}
    />
  );
}

/** Thẻ đăng nhập / tạo tài khoản giảng viên. Có title: nằm trong trang mở đầu nên tiêu đề dùng h2. */
export function LoginCard({
  className,
  mode: outer,
  onModeChange,
  title,
}: {
  className?: string;
  mode?: TeacherLoginMode;
  onModeChange?: (m: TeacherLoginMode) => void;
  title?: string;
}) {
  const [own, setOwn] = useState<TeacherLoginMode>("login");
  const mode = outer ?? own;
  const setMode = (m: TeacherLoginMode) => {
    setOwn(m);
    onModeChange?.(m);
  };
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
    <Card className={cx("p-6", className)}>
      <div className="flex items-center gap-2">
        <span className="grid h-9 w-9 place-items-center rounded-xl bg-[#0f766e] text-[#fff]"><Sparkles size={18} /></span>
        {title ? <h2 className="text-lg font-semibold">{title}</h2> : <h1 className="text-xl font-semibold">{APP_NAME}</h1>}
      </div>
      <p className="mt-2 text-sm text-slate-300">{mode === "login" ? "Đăng nhập trang giảng viên" : "Tạo tài khoản giảng viên (bằng đúng email được quản trị mời)"}</p>
      <form onSubmit={submit} className="mt-5 space-y-4">
        {mode === "signup" && (
          <Field label="Họ tên">
            <Input value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />
          </Field>
        )}
        <Field label="Email">
          <Input id={EMAIL_INPUT_ID} type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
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
      <p className="mt-3 text-center text-xs text-slate-400">
        Sinh viên? <a href="/sv" className="text-cyan-300 hover:underline">Vào Cổng sinh viên (đăng nhập bằng MSSV)</a>
      </p>
    </Card>
  );
}
