"use client";
// Cổng sinh viên → Thuyết trình: chấm nhóm đang thuyết trình (29/12/2026, thầy Kiên; SQL 0054).
// Giảng viên mở chấm cho một nhóm (portal.review_group); mỗi nhóm khác gửi 1 nhận xét + 1 điểm 0–10 lẻ tới 0,1.
// Bạn nào trong nhóm gửi cũng được, gửi lại thì sửa. Chỉ qua 2 hàm group_review_state / submit_group_review.
// Database chưa chạy 0054 hoặc thầy chưa mở chấm thì không hiện gì.
import { MessageSquareText } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { fmtScore, parseReviewScore } from "@/lib/group-review";
import { sb, viError } from "@/lib/supabase/client";
import { Badge, Button, Card, cx, ErrorText, Input, Notice, Textarea } from "../ui";

type State = {
  target_id: string;
  target_name: string;
  target_topic: string | null;
  my_group_id: string | null;
  my_group_name: string | null;
  score: number | string | null;
  comment: string | null;
  by_me: boolean | null;
  updated_at: string | null;
};

export function StudentGroupReview({ classId }: { classId: string }) {
  const [st, setSt] = useState<State | null>(null);
  const [scoreText, setScoreText] = useState("");
  const [comment, setComment] = useState("");
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [info, setInfo] = useState("");
  const lastTarget = useRef<string | null>(null);

  const load = useCallback(async () => {
    const { data, error } = await sb().rpc("group_review_state", { p_class: classId });
    if (error) return setSt(null); // database chưa có 0054: im lặng
    const row = ((data ?? []) as State[])[0] ?? null;
    // đổi nhóm được chấm thì nạp lại ô gõ theo nhận xét nhóm mình đã gửi cho nhóm mới
    if (lastTarget.current !== (row?.target_id ?? null)) {
      lastTarget.current = row?.target_id ?? null;
      setScoreText(row?.score != null ? fmtScore(Number(row.score)) : "");
      setComment(row?.comment ?? "");
      setEditing(false);
      setInfo("");
    }
    setSt(row);
  }, [classId]);

  useEffect(() => {
    Promise.resolve().then(load);
    // Thầy mở / đổi nhóm ngay trong giờ học: tải lại mỗi 20 giây và khi quay lại trang
    const t = setInterval(load, 20000);
    const onFocus = () => load();
    window.addEventListener("focus", onFocus);
    return () => {
      clearInterval(t);
      window.removeEventListener("focus", onFocus);
    };
  }, [load]);

  if (!st) return null;
  const sent = st.score != null;
  const isTarget = st.my_group_id === st.target_id;

  async function send() {
    setErr("");
    setInfo("");
    const v = parseReviewScore(scoreText);
    if (v === null || v === "bad") return setErr("Điểm từ 0 đến 10, lẻ tới 0,1 (vd 7,5).");
    if (!comment.trim()) return setErr("Bạn ghi nhận xét cho nhóm bạn đang chấm.");
    setBusy(true);
    const { error } = await sb().rpc("submit_group_review", { p_class: classId, p_score: v, p_comment: comment.trim() });
    setBusy(false);
    if (error) return setErr(viError(error));
    setEditing(false);
    setInfo(`Đã gửi ${fmtScore(v)} điểm cho ${st!.target_name}. Bạn cùng nhóm sẽ thấy và sửa được cho tới khi giảng viên đóng chấm.`);
    await load();
  }

  return (
    <Card className="space-y-3 border-cyan-300/30 p-4" aria-label="Chấm nhóm đang thuyết trình">
      <div className="flex flex-wrap items-center gap-2">
        <MessageSquareText size={16} className="text-cyan-300" aria-hidden />
        <h3 className="mr-auto font-semibold text-slate-50">Chấm nhóm đang thuyết trình</h3>
        <Badge tone="violet">{st.target_name}</Badge>
      </div>
      {st.target_topic?.trim() && <p className="text-sm text-slate-200">{st.target_topic}</p>}

      {isTarget ? (
        <p className="text-sm text-slate-300">Nhóm bạn đang thuyết trình. Các nhóm khác đang nhận xét và chấm điểm nhóm bạn.</p>
      ) : !st.my_group_id ? (
        <p className="text-sm text-amber-200">Bạn chưa có nhóm thuyết trình nên chưa chấm được. Bạn nhắn giảng viên xếp nhóm.</p>
      ) : sent && !editing ? (
        <div className="space-y-2 text-sm">
          <p className="text-slate-200">
            {st.my_group_name} đã chấm <b className="text-slate-50">{fmtScore(Number(st.score))}</b> điểm
            {st.by_me ? " (bạn gửi)" : " (một bạn trong nhóm gửi)"}.
          </p>
          <p className="whitespace-pre-wrap rounded-xl border border-white/10 px-3 py-2 text-slate-200">{st.comment}</p>
          <Button variant="secondary" onClick={() => setEditing(true)}>Sửa nhận xét</Button>
        </div>
      ) : (
        <div className="space-y-2">
          <p className="text-xs text-slate-400">Nhận xét của cả {st.my_group_name}: một bạn gửi là đủ, gửi lại thì sửa.</p>
          <label className="block text-sm text-slate-200">
            Điểm (0–10, lẻ tới 0,1)
            <Input
              inputMode="decimal"
              value={scoreText}
              placeholder="vd 7,5"
              onChange={(e) => setScoreText(e.target.value)}
              className={cx("mt-1 w-28", parseReviewScore(scoreText) === "bad" && "border-rose-400")}
            />
          </label>
          <label className="block text-sm text-slate-200">
            Nhận xét
            <Textarea rows={4} maxLength={2000} value={comment} placeholder="Điểm mạnh, điểm cần cải thiện, câu hỏi cho nhóm…" onChange={(e) => setComment(e.target.value)} className="mt-1" />
          </label>
          <div className="flex flex-wrap gap-2">
            <Button disabled={busy} onClick={send}>{sent ? "Lưu nhận xét" : "Gửi nhận xét"}</Button>
            {sent && <Button variant="ghost" disabled={busy} onClick={() => { setEditing(false); setScoreText(fmtScore(Number(st.score))); setComment(st.comment ?? ""); }}>Huỷ</Button>}
          </div>
        </div>
      )}
      <ErrorText>{err}</ErrorText>
      <Notice>{info}</Notice>
    </Card>
  );
}
