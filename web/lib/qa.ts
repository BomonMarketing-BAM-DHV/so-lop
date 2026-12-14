// Hỏi đáp tự động cho sinh viên cố vấn (0021). Hàm thuần, dùng được ở cả trình duyệt lẫn máy chủ.

export type QaFaq = { id: string; question: string; answer: string; topic: string | null };
export type QaSource = { title: string; content: string };
export type QaStatus = "ai_wait" | "auto" | "pending" | "answered" | "closed";

export const QA_STATUS_LABEL: Record<QaStatus, string> = {
  ai_wait: "Đang trả lời tự động",
  auto: "Đã trả lời tự động",
  pending: "Chờ giảng viên",
  answered: "Giảng viên đã trả lời",
  closed: "Đã xong",
};

/** Bỏ dấu tiếng Việt, chữ thường, chỉ giữ chữ + số. */
export function fold(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "d")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

// Từ quá phổ biến trong câu hỏi của sinh viên, không giúp phân biệt câu hỏi.
const STOP = new Set(
  "a ah a la ai ban bao be bi biet cac cai can cho co cua cung da dang de den di do duoc em gi giup hay hoi khi khong la lam len luc ma minh moi mot nao nay neu nhu nhung nhe o oi phai qua ra roi sao se tai thay the thi thu toi tren trong tu va van ve vi voi vay vo xin a".split(" "),
);
const words = (s: string) => fold(s).split(" ").filter((w) => w.length > 1 && !STOP.has(w));

/** Câu hỏi thường gặp gần với câu hỏi nhất (đếm từ trùng, cả cặp từ liền nhau). Dùng khi gõ câu hỏi và khi không có AI. */
export function rankFaqs<T extends { question: string; answer?: string; topic?: string | null }>(q: string, faqs: T[], limit = 3): T[] {
  const qw = words(q);
  if (!qw.length) return [];
  const qset = new Set(qw);
  const qpairs = new Set(qw.slice(1).map((w, i) => qw[i] + " " + w));
  const scored = faqs.map((f, i) => {
    const fw = words(`${f.question} ${f.topic ?? ""}`);
    const fset = new Set(fw);
    let score = 0;
    for (const w of qset) if (fset.has(w)) score += 1;
    for (let k = 1; k < fw.length; k++) if (qpairs.has(fw[k - 1] + " " + fw[k])) score += 1.5;
    if (f.answer) for (const w of new Set(words(f.answer))) if (qset.has(w)) score += 0.2;
    return { f, i, score: score / Math.sqrt(Math.max(fset.size, 1)) };
  });
  return scored
    .filter((x) => x.score >= 0.5)
    .sort((a, b) => b.score - a.score || a.i - b.i)
    .slice(0, limit)
    .map((x) => x.f);
}

/** Lọc câu hỏi thường gặp theo ô tìm (không dấu). */
export function filterFaqs<T extends { question: string; answer: string; topic?: string | null }>(q: string, faqs: T[]): T[] {
  const k = fold(q);
  if (!k) return faqs;
  const parts = k.split(" ");
  return faqs.filter((f) => {
    const h = fold(`${f.question} ${f.answer} ${f.topic ?? ""}`);
    return parts.every((p) => h.includes(p));
  });
}

/** Che MSSV, email, số điện thoại trước khi gửi câu hỏi cho AI (sinh viên có thể gõ nhầm vào). */
export function scrubPersonal(s: string): string {
  return s
    .replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, "[email]")
    .replace(/(\+?84|0)(\s?\d){9,10}\b/g, "[số điện thoại]")
    .replace(/\b\w*\d{7,}\w*\b/g, "[mã số]");
}

/** Đoạn tài liệu gửi AI: câu hỏi thường gặp + tài liệu nguồn, cắt bớt cho vừa. */
export function knowledgeText(faqs: QaFaq[], sources: QaSource[], max = 150_000): string {
  const out: string[] = [];
  let used = 0;
  const push = (s: string) => {
    if (used >= max) return;
    const t = s.slice(0, max - used);
    out.push(t);
    used += t.length;
  };
  push("=== CÂU HỎI THƯỜNG GẶP (giảng viên đã duyệt) ===");
  for (const f of faqs) push(`[FAQ ${f.id}]${f.topic ? ` (${f.topic})` : ""}\nHỏi: ${f.question}\nĐáp: ${f.answer}\n`);
  if (sources.length) push("=== TÀI LIỆU NGUỒN (giảng viên đã đăng) ===");
  for (const s of sources) push(`--- ${s.title} ---\n${s.content}\n`);
  return out.join("\n");
}

/** Mã của các câu hỏi đã gửi, lưu trên máy sinh viên (theo từng trang). */
export const ticketKey = (code: string) => `solop.hoi.${code}`;
