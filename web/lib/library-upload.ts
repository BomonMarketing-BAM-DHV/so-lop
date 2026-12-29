import { sb } from "@/lib/supabase/client";
import { storeFile } from "@/lib/files";
import { courseFilePath, planSlideUploads, type LibFile, type Material } from "@/lib/course-library";

/**
 * Nạp nhiều file vào thư mục môn: "Buổi 03 - …" vào slide buổi 3 (còn trống), PDF cùng tên với file đã có thành bản xem nhanh,
 * còn lại thành slide mới (không rõ buổi thì vào phần "Cả môn"). Dừng ở file lỗi đầu tiên.
 */
export async function uploadToFolder(folderId: string, files: File[], list: Pick<Material, "id" | "kind" | "session_no" | "files">[], onBusy: (s: string) => void) {
  const plan = planSlideUploads(files, list);
  let done = 0;
  for (const p of plan) {
    const label = `Đang tải ${done + 1}/${plan.length}: ${p.file.name}`;
    onBusy(label);
    const path = courseFilePath(folderId, p.file.name);
    const store = await storeFile("course-library", path, p.file, (pct) => onBusy(`${label} (${pct}%)`)).catch((e) => { throw Object.assign(e instanceof Error ? e : new Error(String(e)), { fileName: p.file.name, done }); });
    const ref: LibFile = { path, name: p.file.name, size: p.file.size, type: p.file.type || undefined, store };
    let r;
    if (p.material_id && p.append) {
      const cur = await sb().from("course_materials").select("files").eq("id", p.material_id).single();
      if (cur.error) throw Object.assign(cur.error, { fileName: p.file.name, done });
      r = await sb().from("course_materials").update({ files: [...((cur.data?.files ?? []) as LibFile[]), ref] }).eq("id", p.material_id);
    } else if (p.material_id) {
      r = await sb().from("course_materials").update({ files: [ref] }).eq("id", p.material_id);
    } else {
      r = await sb().from("course_materials").insert({ folder_id: folderId, kind: "slide", session_no: p.session_no, title: p.title, files: [ref] });
    }
    if (r.error) throw Object.assign(r.error, { fileName: p.file.name, done });
    done++;
  }
  return done;
}
