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
  owner_role?: Role | null;
  owner_share?: number | null;
  my_items?: { title: string } | null;
  dept_tasks?: { title: string; department_id: string } | null;
  evidence_tags?: { id: string; status: TagStatus | null; user_id?: string | null }[];
};

/** Minh chứng của tôi: tôi tải lên, hoặc đã xác nhận thẻ. Trưởng bộ môn còn xem được minh chứng
 *  việc bộ môn của người khác, nhưng không được kê khai hay xuất như của mình. */
export function isMine(e: Pick<Evidence, "owner_id" | "evidence_tags">, uid: string) {
  return e.owner_id === uid || !!e.evidence_tags?.some((t) => t.user_id === uid && t.status === "xac_nhan");
}

/** Ngày dùng để lọc theo kỳ: ngày diễn ra, không có thì ngày tải lên (giờ Việt Nam). */
export function evidenceDay(e: Pick<Evidence, "happened_on" | "created_at">): string | null {
  if (e.happened_on) return e.happened_on;
  const t = new Date(e.created_at).getTime();
  return Number.isFinite(t) ? new Date(t + 7 * 3600e3).toISOString().slice(0, 10) : null;
}

/** Có nằm trong kỳ không (không rõ ngày thì tính là có). */
export function inPeriod(e: Pick<Evidence, "happened_on" | "created_at">, from: string, to: string) {
  const d = evidenceDay(e);
  return d == null || ((!from || d >= from) && (!to || d <= to));
}

// ===== Gắn thẻ người cùng làm (0028) =====
export const ROLES = [
  { v: "chu_tri", label: "Chủ trì" },
  { v: "tac_gia_chinh", label: "Tác giả chính" },
  { v: "dong_tac_gia", label: "Đồng tác giả" },
  { v: "huong_dan", label: "Hướng dẫn" },
  { v: "thanh_vien", label: "Thành viên" },
  { v: "khac", label: "Khác" },
] as const;
export type Role = (typeof ROLES)[number]["v"];
export const roleLabel = (v: string | null | undefined) => ROLES.find((r) => r.v === v)?.label ?? "";
export type TagStatus = "cho" | "xac_nhan" | "tu_choi";
export const TAG_STATUS: Record<TagStatus, { label: string; tone: "amber" | "emerald" | "rose" }> = {
  cho: { label: "Chờ xác nhận", tone: "amber" },
  xac_nhan: { label: "Đã xác nhận", tone: "emerald" },
  tu_choi: { label: "Không phải tôi", tone: "rose" },
};
export type Colleague = { user_id: string; full_name: string | null; email: string | null };
export const colleagueName = (c: Colleague) => c.full_name?.trim() || c.email || "Đồng nghiệp";
export type TagName = { tag_id: string; user_id: string | null; name: string; role: Role; share: number | null; status: TagStatus | null };
export type Pending = { tag_id: string; evidence_id: string; title: string; category: string; happened_on: string | null; role: Role; owner_name: string; task_title: string | null; created_at: string };
/** Người được thêm: có tài khoản (user_id) hoặc người ngoài ghi tên. */
export type NewTag = { user_id?: string; name?: string; role: Role; share?: number | null };

export type Target = { itemId?: string | null; taskId?: string | null };
export type Meta = { category: Category; happened_on: string | null; note?: string | null; title?: string | null };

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
const SELECT_TAGS = SELECT + ", evidence_tags(id, status, user_id)";

/** Lỗi "chưa có bảng / cột / hàm" (chưa chạy file SQL tương ứng). */
const missing = (e: { code?: string; message?: string } | null) =>
  !!e && (["42P01", "42703", "42883", "PGRST200", "PGRST202", "PGRST204", "PGRST205"].includes(e.code ?? "") || /does not exist|schema cache/i.test(e.message ?? ""));

export async function fetchEvidence(t: Target = {}): Promise<Evidence[]> {
  const run = (sel: string) => {
    let q = sb().from("evidence").select(sel).order("happened_on", { ascending: false, nullsFirst: false }).order("created_at", { ascending: false });
    if (t.itemId) q = q.eq("item_id", t.itemId);
    if (t.taskId) q = q.eq("task_id", t.taskId);
    return q.limit(500);
  };
  let { data, error } = await run(SELECT_TAGS);
  // Chưa chạy 0028 (chưa có bảng thẻ): vẫn hiện kho như 0027.
  if (missing(error)) ({ data, error } = await run(SELECT));
  if (error) throw error;
  return data as unknown as Evidence[];
}

export async function fetchColleagues(): Promise<Colleague[]> {
  const { data, error } = await sb().rpc("my_colleagues");
  if (missing(error)) return [];
  if (error) throw error;
  return (data ?? []) as Colleague[];
}

export async function fetchTagNames(evidenceId: string): Promise<TagName[]> {
  const { data, error } = await sb().rpc("evidence_tag_names", { p_evidence: evidenceId });
  if (error) throw error;
  return (data ?? []) as TagName[];
}

/** Minh chứng chờ tôi xác nhận (null: chưa chạy 0028). */
export async function fetchPending(): Promise<Pending[] | null> {
  const { data, error } = await sb().rpc("my_pending_evidence");
  if (missing(error)) return null;
  if (error) throw error;
  return (data ?? []) as Pending[];
}

/** Gắn thẻ cho một hoặc nhiều minh chứng. Bỏ qua người đã có thẻ. Trả số thẻ mới. */
export async function addTags(evidenceIds: string[], people: NewTag[]): Promise<number> {
  let n = 0;
  for (const evidence_id of evidenceIds) {
    for (const p of people) {
      const row: Record<string, unknown> = { evidence_id, role: p.role, share: p.share ?? null };
      if (p.user_id) row.user_id = p.user_id;
      else row.name = p.name?.trim();
      const { error } = await sb().from("evidence_tags").insert(row);
      if (error && error.code !== "23505") throw error;
      if (!error) n++;
    }
  }
  return n;
}

export async function updateTag(tagId: string, p: { role?: Role; share?: number | null; status?: TagStatus }) {
  const { error } = await sb().from("evidence_tags").update(p).eq("id", tagId);
  if (error) throw error;
}

export async function removeTag(tagId: string) {
  const { error } = await sb().from("evidence_tags").delete().eq("id", tagId);
  if (error) throw error;
}

/** Người được giao một công việc bộ môn (để gắn thẻ nhanh). */
export async function fetchTaskAssignees(taskId: string): Promise<string[]> {
  const { data, error } = await sb().from("dept_task_assignees").select("user_id").eq("task_id", taskId);
  if (error) throw error;
  return (data ?? []).map((r: { user_id: string }) => r.user_id);
}

/** "2 người · 1 chờ" cho dòng minh chứng của tôi. */
export function tagSummary(tags: { status: TagStatus | null }[] | undefined): string {
  if (!tags?.length) return "";
  const wait = tags.filter((t) => t.status === "cho").length;
  return `Cùng làm: ${tags.length} người${wait ? ` · ${wait} chờ xác nhận` : ""}`;
}

/** Số minh chứng của từng việc (để hiện số trên nút kẹp giấy). */
export async function fetchItemCounts(): Promise<Map<string, number>> {
  const { data, error } = await sb().from("evidence").select("item_id").not("item_id", "is", null).limit(5000);
  if (error) throw error;
  const m = new Map<string, number>();
  for (const r of data as { item_id: string }[]) m.set(r.item_id, (m.get(r.item_id) ?? 0) + 1);
  return m;
}

/** Tải file lên rồi ghi minh chứng; trả id minh chứng mới. */
export async function addEvidenceFile(uid: string, file: File, t: Target, meta: Meta, onProgress?: (pct: number) => void): Promise<string> {
  if (file.size > EVIDENCE_MAX_MB * 1048576) throw new Error(`“${file.name}” vượt ${EVIDENCE_MAX_MB} MB. File lớn hãy để trên Drive rồi gắn link.`);
  const key = evidencePath(uid, file.name);
  const store = await storeFile("evidence", key, file, onProgress);
  const { data, error } = await sb().from("evidence").insert({
    kind: "file", title: meta.title?.trim() || titleFromFile(file.name), storage: store, storage_path: key, size_bytes: file.size, mime: file.type || null,
    item_id: t.itemId ?? null, task_id: t.taskId ?? null, category: meta.category, happened_on: meta.happened_on, note: meta.note || null,
  }).select("id").single();
  if (error) {
    await removeStored("evidence", [{ key, store }]).catch(() => {});
    throw error;
  }
  return (data as { id: string }).id;
}

export async function addEvidenceLink(url: string, title: string, t: Target, meta: Meta) {
  const { error } = await sb().from("evidence").insert({
    kind: "link", url, title: title.trim() || new URL(url).hostname.replace(/^www\./, ""),
    item_id: t.itemId ?? null, task_id: t.taskId ?? null, category: meta.category, happened_on: meta.happened_on, note: meta.note || null,
  });
  if (error) throw error;
}

export type EvidencePatch = Partial<Pick<Evidence, "title" | "category" | "happened_on" | "note" | "item_id" | "task_id" | "owner_role" | "owner_share">>;
export async function updateEvidence(id: string, p: EvidencePatch) {
  const { error } = await sb().from("evidence").update(p).eq("id", id);
  if (error) throw error;
}

export async function deleteEvidence(e: Pick<Evidence, "id" | "storage_path" | "storage">) {
  const { error } = await sb().from("evidence").delete().eq("id", e.id);
  if (error) throw error;
  if (e.storage_path) {
    await removeStored("evidence", [{ key: e.storage_path, store: e.storage }]).catch((err) => console.warn("Không xoá được file minh chứng", e.storage_path, err));
  }
  if (typeof window !== "undefined") window.dispatchEvent(new Event("evidence-changed"));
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

/** Bỏ dấu, chữ thường, bỏ học hàm học vị ở đầu tên (ThS., TS., PGS.TS., NCS., GV., CN.…). */
export function foldName(n: string) {
  let x = n.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/gi, "d").toLowerCase().replace(/\s+/g, " ").trim();
  for (let i = 0; i < 4; i++) x = x.replace(/^(gs|pgs|ts|ths|ncs|cn|ks|gv|gvc|tskh|bs|ds|thay|co|ong|ba)\.?\s*/, "");
  return x.replace(/[.,;:]+$/, "").trim();
}

/** Ghép tên AI đọc được với đồng nghiệp cùng bộ môn (trùng họ tên sau khi bỏ dấu / học vị). Bỏ chính mình. */
export function matchPeople(names: string[], colleagues: Colleague[], selfNames: string[] = []) {
  const me = new Set(selfNames.map(foldName).filter(Boolean));
  const byName = new Map<string, Colleague>();
  for (const c of colleagues) if (c.full_name?.trim()) byName.set(foldName(c.full_name), c);
  const matched: Colleague[] = [];
  const others: string[] = [];
  const seen = new Set<string>();
  for (const raw of names) {
    const f = foldName(raw);
    if (!f || me.has(f) || seen.has(f)) continue;
    seen.add(f);
    const c = byName.get(f);
    if (c) {
      if (!matched.includes(c)) matched.push(c);
    } else others.push(raw.trim());
  }
  return { matched, others };
}
