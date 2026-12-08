"use client";
// Cột "Cổng SV" ở tab Sinh viên: ai đã kích hoạt tài khoản (MSSV + mật khẩu), nút Đặt lại.
import { KeyRound } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { sb, viError } from "@/lib/supabase/client";
import type { Enrollment } from "@/lib/types";
import { Badge, Button } from "./ui";

export function useAccounts(classId: string, deps: unknown) {
  const [acc, setAcc] = useState<Map<string, boolean>>(new Map());
  const [err, setErr] = useState("");
  const load = useCallback(async () => {
    const { data, error } = await sb().rpc("class_portal_accounts", { p_class: classId });
    if (error) return setErr(viError(error));
    setAcc(new Map((data as { enrollment_id: string; activated: boolean }[]).map((r) => [r.enrollment_id, r.activated])));
  }, [classId]);
  useEffect(() => {
    Promise.resolve().then(load);
  }, [load, deps]);
  return { acc, err, setErr, load };
}

export function AccountCell({ e, activated, onReset, onError }: { e: Enrollment; activated: boolean | undefined; onReset: () => void; onError: (m: string) => void }) {
  const [busy, setBusy] = useState(false);
  if (!activated) return <Badge>Chưa kích hoạt</Badge>;
  return (
    <span className="inline-flex items-center gap-1">
      <Badge tone="green">Đã kích hoạt</Badge>
      <Button
        variant="ghost"
        className="px-2 py-0.5 text-xs"
        disabled={busy}
        title="Quên mật khẩu, hoặc người khác kích hoạt nhầm"
        onClick={async () => {
          if (!confirm(`Đặt lại tài khoản Cổng của ${e.students.full_name} (${e.students.student_code})? Bạn ấy sẽ phải bấm “Kích hoạt lần đầu” và đặt mật khẩu mới. Bài nộp, điểm, điểm danh vẫn giữ nguyên.`)) return;
          setBusy(true);
          const { error } = await sb().rpc("reset_student_login", { p_enrollment: e.id });
          setBusy(false);
          if (error) onError(viError(error));
          else onReset();
        }}
      >
        <KeyRound size={13} /> Đặt lại
      </Button>
    </span>
  );
}
