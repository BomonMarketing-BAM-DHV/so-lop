"use client";
// Link chia sẻ (+ mã QR) và cài đặt của một trang hỏi đáp.
import { Bell, BellOff, Copy, ExternalLink, RefreshCw, Trash2 } from "lucide-react";
import QRCode from "qrcode";
import { useEffect, useState } from "react";
import { publicOrigin } from "@/lib/brand";
import { sb, viError } from "@/lib/supabase/client";
import { Button, Card, ErrorText, Field, Input, Notice, Select, Textarea } from "../ui";
import type { QaChannel } from "./hub";

export function QaSettings({ channel, depts, onChanged }: { channel: QaChannel; depts: { id: string; name: string }[]; onChanged: (id?: string) => void }) {
  const link = `${publicOrigin()}/hoi/${channel.code}`;
  const [svg, setSvg] = useState("");
  const [copied, setCopied] = useState(false);
  const [name, setName] = useState(channel.name);
  const [intro, setIntro] = useState(channel.intro ?? "");
  const [isOpen, setIsOpen] = useState(channel.is_open);
  const [ai, setAi] = useState(channel.ai_enabled);
  const [dept, setDept] = useState(channel.department_id ?? "");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [ok, setOk] = useState("");

  useEffect(() => {
    QRCode.toString(link, { type: "svg", margin: 1, errorCorrectionLevel: "M", color: { dark: "#060818", light: "#ffffff" } }).then(setSvg).catch(() => setSvg(""));
  }, [link]);

  async function call(fn: () => PromiseLike<{ error: unknown }>, msg: string) {
    setBusy(true);
    setErr("");
    setOk("");
    const { error } = await fn();
    setBusy(false);
    if (error) return setErr(viError(error));
    setOk(msg);
    onChanged(channel.id);
  }
  const deptChoices = channel.department_id && !depts.some((d) => d.id === channel.department_id)
    ? [...depts, { id: channel.department_id, name: channel.department_name ?? "Bộ môn" }] : depts;

  return (
    <div className="grid gap-3 lg:grid-cols-2">
      <Card className="space-y-3 p-4">
        <h2 className="text-sm font-semibold">Link cho sinh viên</h2>
        <p className="text-sm text-slate-300">Sinh viên mở link này, không cần tài khoản. Thầy/cô gửi link vào nhóm lớp cố vấn khi sẵn sàng.</p>
        <div className="flex gap-2">
          <Input readOnly value={link} aria-label="Link trang hỏi đáp" onFocus={(e) => e.target.select()} />
          <Button variant="secondary" onClick={async () => { await navigator.clipboard?.writeText(link).catch(() => {}); setCopied(true); setTimeout(() => setCopied(false), 2000); }}>
            <Copy size={16} aria-hidden /> {copied ? "Đã chép" : "Chép"}
          </Button>
        </div>
        <a href={link} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-sm text-cyan-300 hover:underline">
          <ExternalLink size={14} aria-hidden /> Xem thử như sinh viên
        </a>
        {svg && <div className="mx-auto w-48 rounded-xl bg-white p-2" role="img" aria-label="Mã QR của link hỏi đáp" dangerouslySetInnerHTML={{ __html: svg }} />}
        {channel.can_manage && (
          <Button variant="ghost" disabled={busy} onClick={() => {
            if (confirm("Đổi link mới? Link cũ sẽ không mở được nữa (sinh viên vẫn xem lại câu đã hỏi).")) {
              call(() => sb().rpc("qa_regen_code", { p_id: channel.id }), "Đã đổi link. Nhớ gửi link mới cho sinh viên.");
            }
          }}><RefreshCw size={14} aria-hidden /> Đổi link</Button>
        )}
      </Card>

      <Card className="space-y-3 p-4">
        <h2 className="text-sm font-semibold">Thông báo của tôi</h2>
        <p className="text-sm text-slate-300">
          {channel.notify ? "Chuông báo khi có câu hỏi máy không trả lời được." : "Đang tắt chuông cho trang này. Hàng chờ vẫn hiện số câu chờ."}
        </p>
        <Button variant="secondary" disabled={busy} onClick={() => call(() => sb().rpc("qa_set_notify", { p_channel: channel.id, p_on: !channel.notify }), channel.notify ? "Đã tắt chuông." : "Đã bật chuông.")}>
          {channel.notify ? <><BellOff size={16} aria-hidden /> Tắt chuông trang này</> : <><Bell size={16} aria-hidden /> Bật chuông</>}
        </Button>
      </Card>

      {channel.can_manage ? (
        <Card className="space-y-3 p-4 lg:col-span-2">
          <h2 className="text-sm font-semibold">Cài đặt trang</h2>
          <form className="space-y-3" onSubmit={(e) => {
            e.preventDefault();
            call(() => sb().rpc("qa_update_channel", { p_id: channel.id, p_name: name, p_intro: intro, p_open: isOpen, p_ai: ai, p_dept: dept || null }), "Đã lưu.");
          }}>
            <Field label="Tên trang"><Input value={name} onChange={(e) => setName(e.target.value)} maxLength={120} required /></Field>
            <Field label="Lời chào (sinh viên thấy ở đầu trang)">
              <Textarea value={intro} onChange={(e) => setIntro(e.target.value)} rows={3} maxLength={2000}
                placeholder="Chào các bạn lớp cố vấn K25. Hỏi ở đây trước, câu nào máy chưa trả lời được thầy/cô sẽ trả lời trong giờ hành chính." />
            </Field>
            <Field label="Giảng viên cùng trả lời">
              <Select value={dept} onChange={(e) => setDept(e.target.value)}>
                <option value="">Chỉ người tạo trang</option>
                {deptChoices.map((d) => <option key={d.id} value={d.id}>Cả {d.name}</option>)}
              </Select>
            </Field>
            <label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={ai} onChange={(e) => setAi(e.target.checked)} className="mt-1" />
              <span>Máy trả lời tự động trước (cần khoá Gemini trên máy chủ). Tắt thì mọi câu hỏi vào hàng chờ giảng viên.</span></label>
            <label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={isOpen} onChange={(e) => setIsOpen(e.target.checked)} className="mt-1" />
              <span>Đang mở: sinh viên gửi được câu hỏi mới.</span></label>
            <div className="flex flex-wrap gap-2">
              <Button type="submit" disabled={busy}>Lưu cài đặt</Button>
              <Button type="button" variant="danger" disabled={busy} onClick={async () => {
                if (!confirm(`Xoá hẳn trang “${channel.name}” cùng mọi câu hỏi, câu hỏi thường gặp và tài liệu? Không khôi phục được.`)) return;
                setBusy(true);
                const { error } = await sb().from("qa_channels").delete().eq("id", channel.id);
                setBusy(false);
                if (error) return setErr(viError(error));
                onChanged();
              }}><Trash2 size={16} aria-hidden /> Xoá trang</Button>
            </div>
          </form>
        </Card>
      ) : (
        <Card className="p-4 text-sm text-slate-300 lg:col-span-2">Chỉ người tạo trang hoặc trưởng bộ môn sửa được cài đặt.</Card>
      )}
      <div className="lg:col-span-2"><ErrorText>{err}</ErrorText><Notice>{ok}</Notice></div>
    </div>
  );
}
