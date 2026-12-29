// Tương tác trực tiếp trên lớp kiểu Mentimeter (0055): kiểu dữ liệu + phép tính dùng chung cho
// trang soạn, màn chiếu của giảng viên và trang trả lời của sinh viên (/vao). Không gọi mạng ở đây.

export type LiveKind = "poll" | "cloud" | "quiz" | "open" | "qa";
export type LiveOption = { id: string; label: string };

export type LiveDeck = {
  id: string;
  class_id: string | null;
  title: string;
  code: string;
  status: "draft" | "live" | "ended";
  current_slide: string | null;
  accepting: boolean;
  show_results: boolean;
  nonce: number;
  started_at: string | null;
  ended_at: string | null;
  created_at: string;
};

export type LiveSlide = {
  id: string;
  deck_id: string;
  position: number;
  kind: LiveKind;
  prompt: string;
  options: LiveOption[];
  correct: string[];
  multi: boolean;
  time_limit: number;
  opened_at: string | null;
  created_at: string;
};

export type LivePlayer = { id: string; name: string; created_at: string };
export type LiveAnswer = { id: string; slide_id: string; player_id: string; value: string[]; correct: boolean | null; points: number; created_at: string };
export type LiveQuestion = { id: string; slide_id: string; player_id: string; body: string; votes: number; answered: boolean; hidden: boolean; created_at: string };

export const KIND_LABEL: Record<LiveKind, string> = {
  poll: "Bình chọn",
  cloud: "Đám mây từ",
  quiz: "Câu đố",
  open: "Câu hỏi mở",
  qa: "Hỏi đáp",
};

export const KIND_HINT: Record<LiveKind, string> = {
  poll: "Sinh viên chọn 1 (hoặc nhiều) lựa chọn, màn chiếu hiện biểu đồ cột.",
  cloud: "Mỗi bạn gửi tối đa 3 từ, từ nhiều người gửi hiện to hơn.",
  quiz: "Có đáp án đúng, tính giờ. Trả lời đúng và nhanh được nhiều điểm, có bảng xếp hạng.",
  open: "Mỗi bạn gửi 1 câu trả lời ngắn, hiện thành các thẻ trên màn chiếu.",
  qa: "Sinh viên gửi câu hỏi và bấm thích câu hỏi của bạn khác, câu nhiều lượt thích lên đầu.",
};

/** Chữ cái đặt trước lựa chọn: A, B, C… */
export const letter = (i: number) => String.fromCharCode(65 + i);

/** Mã lựa chọn mới không trùng các mã đã có. */
export function newOptionId(existing: LiveOption[]): string {
  const used = new Set(existing.map((o) => o.id));
  for (let i = 0; ; i++) {
    const id = `o${i + 1}`;
    if (!used.has(id)) return id;
  }
}

/** Câu mới theo loại, kèm 2 lựa chọn trống cho bình chọn / câu đố. */
export function blankSlide(kind: LiveKind): Pick<LiveSlide, "kind" | "prompt" | "options" | "correct" | "multi" | "time_limit"> {
  const two = [{ id: "o1", label: "" }, { id: "o2", label: "" }];
  return {
    kind,
    prompt: "",
    options: kind === "poll" || kind === "quiz" ? two : [],
    correct: [],
    multi: false,
    time_limit: 20,
  };
}

/** Lỗi của câu trước khi lưu (giống kiểm tra trong database), chuỗi rỗng = hợp lệ. */
export function slideProblem(s: Pick<LiveSlide, "kind" | "prompt" | "options" | "correct">): string {
  if (!s.prompt.trim()) return "Câu chưa có nội dung";
  if (s.prompt.trim().length > 300) return "Nội dung câu dài quá 300 ký tự";
  if (s.kind === "poll" || s.kind === "quiz") {
    const filled = s.options.filter((o) => o.label.trim());
    if (filled.length < 2) return "Cần ít nhất 2 lựa chọn có chữ";
    if (s.options.length > 8) return "Tối đa 8 lựa chọn";
    if (s.options.some((o) => o.label.trim().length > 120)) return "Mỗi lựa chọn tối đa 120 ký tự";
    if (s.kind === "quiz" && !s.correct.some((c) => filled.some((o) => o.id === c))) return "Câu đố chưa chọn đáp án đúng";
  }
  return "";
}

/** Bỏ lựa chọn trống trước khi lưu, giữ đáp án đúng còn hợp lệ. */
export function cleanSlide<T extends Pick<LiveSlide, "kind" | "prompt" | "options" | "correct">>(s: T): T {
  const options = s.kind === "poll" || s.kind === "quiz" ? s.options.map((o) => ({ id: o.id, label: o.label.trim() })).filter((o) => o.label) : [];
  const correct = s.kind === "quiz" ? s.correct.filter((c) => options.some((o) => o.id === c)) : [];
  return { ...s, prompt: s.prompt.trim(), options, correct };
}

/** Đếm số bạn chọn từng lựa chọn (poll / quiz). */
export function tally(options: LiveOption[], answers: Pick<LiveAnswer, "value">[]): { id: string; label: string; n: number; pct: number }[] {
  const count = new Map<string, number>();
  for (const a of answers) for (const v of a.value) count.set(v, (count.get(v) ?? 0) + 1);
  const voters = answers.length;
  return options.map((o) => {
    const n = count.get(o.id) ?? 0;
    return { ...o, n, pct: voters ? Math.round((n / voters) * 100) : 0 };
  });
}

/** Bỏ dấu + chữ thường để gom "Sáng tạo" và "sang tao" thành một. */
export function foldWord(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

/** Đám mây từ: gom từ giống nhau (không phân biệt hoa thường / dấu), lấy cách viết hay gặp nhất, nhiều nhất trước. */
export function wordCloud(answers: Pick<LiveAnswer, "value">[], max = 60): { word: string; n: number; size: number }[] {
  const groups = new Map<string, { n: number; forms: Map<string, number> }>();
  for (const a of answers)
    for (const raw of a.value) {
      const w = raw.replace(/\s+/g, " ").trim();
      if (!w) continue;
      const k = foldWord(w);
      const g = groups.get(k) ?? { n: 0, forms: new Map() };
      g.n++;
      g.forms.set(w, (g.forms.get(w) ?? 0) + 1);
      groups.set(k, g);
    }
  const list = [...groups.values()]
    .map((g) => ({ word: [...g.forms.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "vi"))[0][0], n: g.n }))
    .sort((a, b) => b.n - a.n || a.word.localeCompare(b.word, "vi"))
    .slice(0, max);
  const top = list[0]?.n ?? 1;
  const low = list[list.length - 1]?.n ?? 1;
  // cỡ chữ 1 → 5 theo số lần, từ ít nhất = 1, nhiều nhất = 5
  return list.map((x) => ({ ...x, size: top === low ? 3 : 1 + Math.round(((x.n - low) / (top - low)) * 4) }));
}

/** Bảng xếp hạng câu đố: tổng điểm mỗi bạn, cùng điểm thì cùng hạng. */
export function leaderboard(players: Pick<LivePlayer, "id" | "name">[], answers: Pick<LiveAnswer, "player_id" | "points" | "correct">[]) {
  const sum = new Map<string, { points: number; right: number }>();
  for (const a of answers) {
    const s = sum.get(a.player_id) ?? { points: 0, right: 0 };
    s.points += a.points;
    if (a.correct) s.right++;
    sum.set(a.player_id, s);
  }
  const rows = players
    .map((p) => ({ id: p.id, name: p.name, points: sum.get(p.id)?.points ?? 0, right: sum.get(p.id)?.right ?? 0 }))
    .sort((a, b) => b.points - a.points || a.name.localeCompare(b.name, "vi"));
  let rank = 0;
  return rows.map((r, i) => {
    if (i === 0 || r.points !== rows[i - 1].points) rank = i + 1;
    return { ...r, rank };
  });
}

/** Số giây còn lại của câu đố (âm = đã hết). `skew` = giờ máy chủ − giờ máy này (ms). */
export function secondsLeft(openedAt: string | null, limit: number, nowMs = Date.now(), skew = 0): number {
  if (!openedAt) return limit;
  return Math.ceil(limit - (nowMs + skew - new Date(openedAt).getTime()) / 1000);
}

/** Câu hỏi hỏi đáp trên màn chiếu: chưa trả lời trước, nhiều lượt thích trước, cũ trước. */
export function sortQuestions<T extends Pick<LiveQuestion, "answered" | "votes" | "created_at">>(qs: T[]): T[] {
  return [...qs].sort((a, b) => Number(a.answered) - Number(b.answered) || b.votes - a.votes || a.created_at.localeCompare(b.created_at));
}

/** Đường link sinh viên mở (QR trên màn chiếu). */
export const joinUrl = (origin: string, code: string) => `${origin}/vao?m=${code}`;

/** Mã 6 số viết cách: "123 456". */
export const spacedCode = (code: string) => (code.length === 6 ? `${code.slice(0, 3)} ${code.slice(3)}` : code);

/** Chỉ giữ chữ số, tối đa 6 (ô nhập mã). */
export const cleanCode = (s: string) => s.replace(/\D/g, "").slice(0, 6);

/** Khoá localStorage giữ mã riêng của sinh viên cho từng phiên. */
export const playerKey = (code: string) => `so-lop:live:${code}`;
