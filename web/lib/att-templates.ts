// Mẫu điểm danh riêng của từng giảng viên (22/12/2026): lưu trong user_prefs.layout.attTemplates
// (cột layout có từ 0026, giới hạn 8000 ký tự cho cả cột, nên tối đa 4 mẫu). Không cần SQL mới.
// Mẫu đánh dấu `def` là mẫu mặc định: hiện đầu tiên khi lớp chưa chọn mẫu, và nút "Dùng cho mọi lớp chưa có mẫu".
import { sb } from "@/lib/supabase/client";
import { isMissingObject } from "@/lib/system-status";
import { cleanTracker, type TrackerConfig } from "@/lib/tracker";
import { XhWord, xhWord } from "@/lib/xung-ho";

export type AttTemplate = { name: string; config: TrackerConfig; def?: boolean };
export const MAX_TEMPLATES = 4;

export function cleanTemplates(raw: unknown): AttTemplate[] {
  if (!Array.isArray(raw)) return [];
  const out: AttTemplate[] = [];
  for (const t of raw) {
    if (!t || typeof t !== "object" || out.length >= MAX_TEMPLATES) continue;
    const o = t as Record<string, unknown>;
    const name = typeof o.name === "string" ? o.name.trim().slice(0, 60) : "";
    const config = cleanTracker(o.config);
    if (!name || !config) continue;
    out.push({ name, config, ...(o.def === true && !out.some((x) => x.def) ? { def: true } : {}) });
  }
  return out;
}

async function readLayout(): Promise<Record<string, unknown> | null> {
  const { data, error } = await sb().from("user_prefs").select("layout").maybeSingle();
  if (error) {
    if (isMissingObject(error) || /layout/.test(error.message)) return null;
    throw error;
  }
  const l = data?.layout;
  return l && typeof l === "object" && !Array.isArray(l) ? (l as Record<string, unknown>) : {};
}

export async function fetchTemplates(): Promise<AttTemplate[]> {
  const l = await readLayout();
  return cleanTemplates(l?.attTemplates);
}

/** Lưu cả danh sách (giữ các tuỳ chọn bố cục khác). Trả lỗi bằng chữ, "" = đã lưu. */
export async function saveTemplates(list: AttTemplate[]): Promise<string> {
  const { data } = await sb().auth.getUser();
  if (!data.user) return `Phiên đăng nhập đã hết, ${xhWord()} đăng nhập lại.`;
  const l = await readLayout();
  if (!l) return "Database chưa có chỗ lưu mẫu (cần bản 26).";
  const next = { ...l, attTemplates: cleanTemplates(list) };
  if (JSON.stringify(next).length > 8000) return `Mẫu quá dài để lưu. ${XhWord()} xoá bớt một mẫu cũ hoặc bớt cột rồi lưu lại.`;
  const { error } = await sb().from("user_prefs").upsert({ user_id: data.user.id, layout: next, updated_at: new Date().toISOString() });
  return error ? error.message : "";
}

/** Thêm / thay mẫu cùng tên; def = đặt làm mặc định (bỏ cờ mặc định ở mẫu khác). */
export function upsertTemplate(list: AttTemplate[], t: AttTemplate): AttTemplate[] {
  const rest = list.filter((x) => x.name !== t.name).map((x) => (t.def ? { ...x, def: undefined } : x));
  return [t, ...rest].slice(0, MAX_TEMPLATES);
}
