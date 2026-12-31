// Bảng tin lớp (0018): giảng viên đăng, sinh viên của lớp xem ở Cổng sinh viên.
import { sb } from "./supabase/client";

export type Post = { id: string; body: string; pinned: boolean; created_at: string; move_id?: string | null };

export const postTime = (ts: string) =>
  new Date(ts).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit", year: "numeric" });

export async function fetchPosts(classId: string) {
  const { data, error } = await sb().from("class_posts").select("id, body, pinned, created_at, move_id").eq("class_id", classId)
    .order("pinned", { ascending: false }).order("created_at", { ascending: false }).limit(100);
  if (error) throw error;
  return data as Post[];
}

/** Đăng 1 tin lên bảng tin lớp (dùng cả ở hộp "Soạn thông báo (AI)"). */
export async function addPost(classId: string, body: string, pinned = false) {
  const { error } = await sb().from("class_posts").insert({ class_id: classId, body: body.trim(), pinned });
  if (error) throw error;
}
