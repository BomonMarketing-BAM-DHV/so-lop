"use client";
// Chuyển lớp sang giảng viên khác cùng bộ môn (0035, RPC transfer_class): chuyển hẳn sinh viên, buổi, điểm danh,
// sổ theo dõi, bài tập, bài nộp, nhóm, đơn, điểm. Người chuyển mất quyền với lớp ngay, nên phải gõ lại mã lớp để chắc chắn.
import { ArrowRightLeft } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { sb, viError } from "@/lib/supabase/client";
import { isMissingObject } from "@/lib/system-status";
import type { ClassRow } from "@/lib/types";
import { Button, ErrorText, Field, FoldCard, Input, Select } from "./ui";
import { xhWord } from "@/lib/xung-ho";

type Target = { user_id: string; full_name: string | null; email: string };

export function TransferCard({ cls }: { cls: ClassRow }) {
  const router = useRouter();
  const [targets, setTargets] = useState<Target[] | null>(null);
  const [missing, setMissing] = useState(false);
  const [to, setTo] = useState("");
  const [typed, setTyped] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    sb().rpc("class_transfer_targets").then(({ data, error }) => {
      if (error) {
        if (isMissingObject(error)) setMissing(true);
        else setErr(viError(error));
        return;
      }
      setTargets((data ?? []) as Target[]);
    });
  }, []);

  const who = targets?.find((t) => t.user_id === to);
  const name = (t: Target) => t.full_name?.trim() || t.email;

  async function go() {
    if (!who || typed.trim() !== cls.section_code) return;
    setErr("");
    setBusy(true);
    const { error } = await sb().rpc("transfer_class", { p_class: cls.id, p_to: to });
    setBusy(false);
    if (error) return setErr(viError(error));
    router.push("/");
  }

  return (
    <FoldCard icon={ArrowRightLeft} title="Chuyển lớp cho giảng viên khác" summary="Chuyển hẳn cả lớp, kèm dữ liệu"
      hint={`Dùng khi đổi người dạy. Người nhận có đủ danh sách, điểm danh, sổ theo dõi, bài tập, bài nộp và điểm; ${xhWord()} không còn thấy lớp này nữa.`}>
      {missing ? (
        <p className="text-sm text-slate-300">Cần database bản 35. Chạy file nâng cấp 2026-12-21-so-theo-doi-chuyen-lop.sql rồi tải lại trang.</p>
      ) : (
        <div className="space-y-3">
          <Field label="Chuyển cho" hint="Chỉ hiện giảng viên cùng bộ môn đã có tài khoản Sổ lớp.">
            <Select value={to} onChange={(e) => setTo(e.target.value)}>
              <option value="">Chọn giảng viên…</option>
              {(targets ?? []).map((t) => <option key={t.user_id} value={t.user_id}>{name(t)}{t.full_name ? ` · ${t.email}` : ""}</option>)}
            </Select>
          </Field>
          {who && (
            <Field label={`Gõ mã lớp ${cls.section_code} để xác nhận`} hint={`Sau khi chuyển, lớp nằm trong học kỳ cùng tên của ${name(who)} và ${name(who)} nhận được thông báo.`}>
              <Input value={typed} onChange={(e) => setTyped(e.target.value)} placeholder={cls.section_code} />
            </Field>
          )}
          <ErrorText>{err}</ErrorText>
          <Button variant="danger" disabled={busy || !who || typed.trim() !== cls.section_code} onClick={go}>
            <ArrowRightLeft size={16} /> {busy ? "Đang chuyển…" : who ? `Chuyển lớp cho ${name(who)}` : "Chuyển lớp"}
          </Button>
        </div>
      )}
    </FoldCard>
  );
}
