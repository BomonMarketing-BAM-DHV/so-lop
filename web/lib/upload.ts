// Đường dẫn file nộp trong Storage: <semester_id>/<class_id>/<assignment_id>/<MSSV>_<tên file>
// (CLAUDE.md §4). Tên file bỏ dấu tiếng Việt và ký tự lạ để Storage nhận.

export function safeFileName(name: string): string {
  const dot = name.lastIndexOf(".");
  const base = dot > 0 ? name.slice(0, dot) : name;
  const ext = dot > 0 ? name.slice(dot + 1) : "";
  const clean = (s: string) =>
    s
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .replace(/đ/g, "d")
      .replace(/Đ/g, "D")
      .replace(/[^A-Za-z0-9._-]+/g, "_")
      .replace(/_+/g, "_")
      .replace(/^[_.]+|_+$/g, "");
  const b = clean(base).slice(0, 80) || "file";
  const e = clean(ext).toLowerCase().slice(0, 10);
  return e ? `${b}.${e}` : b;
}

export function submissionPath(semesterId: string, classId: string, assignmentId: string, mssv: string, fileName: string) {
  return `${semesterId}/${classId}/${assignmentId}/${mssv}_${safeFileName(fileName)}`;
}

/** File nộp bổ sung (0044): thêm mã ngẫu nhiên để không ghi đè file cùng tên đã nộp trước. */
export function appendPath(semesterId: string, classId: string, assignmentId: string, mssv: string, fileName: string, rand = Math.random().toString(36).slice(2, 8)) {
  return `${semesterId}/${classId}/${assignmentId}/${mssv}_bs${rand}_${safeFileName(fileName)}`;
}

/** File đề / tài liệu giảng viên đính vào bài tập (0038): de/<class_id>/<assignment_id>/<ngẫu nhiên>_<tên file>. */
export function assignmentFilePath(classId: string, assignmentId: string, fileName: string) {
  const rand = Math.random().toString(36).slice(2, 10);
  return `de/${classId}/${assignmentId}/${rand}_${safeFileName(fileName)}`;
}

export function extOf(name: string) {
  const i = name.lastIndexOf(".");
  return i > 0 ? name.slice(i + 1).toLowerCase() : "";
}

/** Kiểm tra file trước khi tải lên; trả về câu lỗi hoặc "" nếu hợp lệ. */
export function checkFile(f: { name: string; size: number }, accept: string[] | null, maxMb: number): string {
  if (accept?.length && !accept.includes(extOf(f.name))) return `“${f.name}”: chỉ nhận file ${accept.map((a) => "." + a).join(", ")}.`;
  if (f.size > maxMb * 1048576) return `“${f.name}” nặng ${(f.size / 1048576).toFixed(1)} MB, vượt giới hạn ${maxMb} MB.`;
  if (f.size === 0) return `“${f.name}” rỗng.`;
  return "";
}

/** Header Content-Disposition cho link tải file R2: giữ tên tiếng Việt (RFC 5987) + tên ASCII dự phòng. */
export function contentDisposition(name: string, download: boolean) {
  const ascii = name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[đĐ]/g, "d").replace(/[^\x20-\x7e]|["\\]/g, "_");
  const star = encodeURIComponent(name).replace(/['()*]/g, (c) => "%" + c.charCodeAt(0).toString(16).toUpperCase());
  return `${download ? "attachment" : "inline"}; filename="${ascii}"; filename*=UTF-8''${star}`;
}
