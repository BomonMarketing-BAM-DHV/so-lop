"use client";
// Kho minh chứng (0027): file, ảnh, link gắn với việc của tôi (my_items) hoặc công việc bộ môn (dept_tasks),
// hoặc để riêng trong kho. File lưu ở mc/<id người tải lên>/<ngẫu nhiên>_<tên file> (R2, hoặc bucket "evidence").
import { openStored, removeStored, storeFile, type Store } from "@/lib/files";
import { sb } from "@/lib/supabase/client";
import { safeFileName } from "@/lib/upload";

export const EVIDENCE_MAX_MB = 50;

export const CATEGORIES = [
  { v: "anh", label: "Ảnh hoạt động" },
  { v: "quyet_dinh", label: "Quyết định, phân công" },
  { v: "giay_moi", label: "Giấy mời, thông báo, kế hoạch" },
  { v: "xuat_ban", label: "Bìa, trang xuất bản, mục lục" },
  { v: "toan_van", label: "Toàn văn bài, báo cáo" },
  { v: "chung_nhan", label: "Giấy chứng nhận, xác nhận" },
  { v: "bien_ban", label: "Biên bản, danh sách ký tên" },
  { v: "khac", label: "Khác" },
] as const;
export type Category = (typeof CATEGORIES)[number]["v"];
export const categoryLabel = (v: string) => CATEGORIES.find((c) => c.v === v)?.label ?? "Khác";

export type Evidence = {
  id: string;
  owner_id: string;
  item_id: string | null;
  task_id: string | null;
  kind: "file" | "link";
  category: Category;
  title: string;
  note: string | null;
  happened_on: string | null;
  storage: Store | null;
  storage_path: string | null;
  size_bytes: number | null;
  mime: string | null;
  url: string | null;
  created_at: string;
  my_items?: { title: string } | null;
  dept_tasks?: { title: string; department_id: string } | null;
};

export type Target = { itemId?: string | null; taskId?: string | null };
export type Meta = { category: Category; happened_on: string | null; note?: string | null };

/** Đoán loại minh chứng theo file: ảnh → "Ảnh hoạt động", còn lại để người dùng chọn. */
export function guessCategory(file: { type: string; name: string }, fallback: Category = "khac"): Category {
  if (file.type.startsWith("image/") || /\.(jpe?g|png|heic|heif|webp)$/i.test(file.name)) return "anh";
  return fallback;
}

export function evidencePath(uid: string, fileName: string, rand = crypto.randomUUID().slice(0, 8)) {
  return `mc/${uid}/${rand}_${safeFileName(fileName)}`;
}

/** Tên hiển thị khi người dùng không đặt tên: bỏ đuôi file. */
export const titleFromFile = (name: string) => name.replace(/\.[A-Za-z0-9]{1,6}$/, "").trim() || name;

/** Ngày hôm nay theo giờ Việt Nam, dạng yyyy-mm-dd. */
export const todayVN = () => new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10);

const SELECT = "*, my_items(title), dept_tasks(title, department_id)";

export async function fetchEvidence(t: Target = {}): Promise<Evidence[]> {
  let q = sb().from("evidence").select(SELECT).order("happened_on", { ascending: false, nullsFirst: false }).order("created_at", { ascending: false });
  if (t.itemId) q = q.eq("item_id", t.itemId);
  if (t.taskId) q = q.eq("task_id", t.taskId);
  const { data, error } = await q.limit(500);
  if (error) throw error;
  return data as Evidence[];
}

/** Số minh chứng của từng việc (để hiện số trên nút kẹp giấy). */
export async function fetchItemCounts(): Promise<Map<string, number>> {
  const { data, error } = await sb().from("evidence").select("item_id").not("item_id", "is", null).limit(5000);
  if (error) throw error;
  const m = new Map<string, number>();
  for (const r of data as { item_id: string }[]) m.set(r.item_id, (m.get(r.item_id) ?? 0) + 1);
  return m;
}

export async function addEvidenceFile(uid: string, file: File, t: Target, meta: Meta, onProgress?: (pct: number) => void) {
  if (file.size > EVIDENCE_MAX_MB * 1048576) throw new Error(`“${file.name}” vượt ${EVIDENCE_MAX_MB} MB. File lớn hãy để trên Drive rồi gắn link.`);
  const key = evidencePath(uid, file.name);
  const store = await storeFile("evidence", key, file, onProgress);
  const { error } = await sb().from("evidence").insert({
    kind: "file", title: titleFromFile(file.name), storage: store, storage_path: key, size_bytes: file.size, mime: file.type || null,
    item_id: t.itemId ?? null, task_id: t.taskId ?? null, category: meta.category, happened_on: meta.happened_on, note: meta.note || null,
  });
  if (error) {
    await removeStored("evidence", [{ key, store }]).catch(() => {});
    throw error;
  }
}

export async function addEvidenceLink(url: string, title: string, t: Target, meta: Meta) {
  const { error } = await sb().from("evidence").insert({
    kind: "link", url, title: title.trim() || new URL(url).hostname.replace(/^www\./, ""),
    item_id: t.itemId ?? null, task_id: t.taskId ?? null, category: meta.category, happened_on: meta.happened_on, note: meta.note || null,
  });
  if (error) throw error;
}

export type EvidencePatch = Partial<Pick<Evidence, "title" | "category" | "happened_on" | "note" | "item_id" | "task_id">>;
export async function updateEvidence(id: string, p: EvidencePatch) {
  const { error } = await sb().from("evidence").update(p).eq("id", id);
  if (error) throw error;
}

export async function deleteEvidence(e: Pick<Evidence, "id" | "storage_path" | "storage">) {
  const { error } = await sb().from("evidence").delete().eq("id", e.id);
  if (error) throw error;
  if (e.storage_path) await removeStored("evidence", [{ key: e.storage_path, store: e.storage }]).catch(() => {});
}

export async function openEvidence(e: Pick<Evidence, "kind" | "url" | "storage_path" | "storage" | "title" | "mime">, download = false) {
  if (e.kind === "link" && e.url) return void window.open(e.url, "_blank", "noopener");
  if (e.storage_path) {
    const ext = e.storage_path.match(/\.[A-Za-z0-9]{1,6}$/)?.[0] ?? "";
    await openStored("evidence", e.storage_path, e.storage, e.title.endsWith(ext) ? e.title : e.title + ext, download);
  }
}

/** Lọc kho theo loại và chữ (tên, ghi chú, tên việc), không phân biệt dấu. */
export function filterEvidence(list: Evidence[], category: string, q: string): Evidence[] {
  const fold = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/gi, "d").toLowerCase();
  const needle = fold(q.trim());
  return list.filter((e) => {
    if (category && e.category !== category) return false;
    if (!needle) return true;
    return fold([e.title, e.note ?? "", e.my_items?.title ?? "", e.dept_tasks?.title ?? ""].join(" ")).includes(needle);
  });
}
