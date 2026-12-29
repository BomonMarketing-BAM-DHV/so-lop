// Cảnh nền khung chào Tổng quan (25/12/2026, thầy Kiên: "nền tạo động lực, có nội dung chuyển động, cảnh quan, thiên nhiên,
// vũ trụ, trái đất, câu quotes"). "auto" = mỗi ngày một cảnh; chọn cố định thì lưu ở user_prefs.layout.heroScene
// (cột có sẵn từ 0026, không cần SQL mới) + một bản trong máy để hiện ngay.
import { useSyncExternalStore } from "react";
import { readLayout } from "./class-layout";
import { sb } from "./supabase/client";

/** Ảnh thật (Unsplash License: dùng miễn phí, kể cả thương mại, không cần xin phép). Ảnh tải thẳng từ CDN của Unsplash
 * (images.unsplash.com tự chọn AVIF / WebP và cỡ ảnh theo màn hình), không lưu trong repo. by = tác giả, ghi ở góc ảnh. */
export const SCENES = [
  { key: "dao-reu", name: "Đảo rêu giữa mây", photo: "photo-1583923569087-f3019fb975e5", by: "Till Rottmann", tint: "#5b7f6a", mist: true, fx: 0.5, fy: 0.55 },
  { key: "vu-tru", name: "Trái đất từ vũ trụ", photo: "photo-1643330683233-ff2ac89b002c", by: "Javier Miranda", tint: "#0b1026", mist: false, fx: 0.55, fy: 0.35 },
  { key: "nui", name: "Biển mây bình minh", photo: "photo-1772089003128-2092ae0191bf", by: "ki Zhang", tint: "#7c5a8a", mist: true, fx: 0.5, fy: 0.5 },
  { key: "bien", name: "Sóng biển hoàng hôn", photo: "photo-1793087091870-e69386d0d3f9", by: "Yue WU", tint: "#a0583a", mist: false, fx: 0.5, fy: 0.55 },
  { key: "cuc-quang", name: "Cực quang", photo: "photo-1485724417692-19b9fb72d5ce", by: "Jonatan Pie", tint: "#0f2a3f", mist: false, fx: 0.45, fy: 0.4 },
] as const;
export type Scene = (typeof SCENES)[number];

/** Đường dẫn ảnh theo bề rộng (CDN tự nén AVIF / WebP). */
export const photoUrl = (photo: string, w: number) => `https://images.unsplash.com/${photo}?auto=format&fit=crop&w=${w}&q=72`;
/** Ảnh dọc cho điện thoại: cắt sẵn theo tỉ lệ 9:19 quanh điểm chính (fx, fy) của cảnh → nhẹ hơn, không trống nửa trên. */
export const photoUrlPortrait = (s: { photo: string; fx: number; fy: number }, w: number) =>
  `https://images.unsplash.com/${s.photo}?auto=format&fit=crop&crop=focalpoint&fp-x=${s.fx}&fp-y=${s.fy}&w=${w}&h=${Math.round((w * 19) / 9)}&q=70`;
export type SceneKey = (typeof SCENES)[number]["key"];
export type ScenePick = SceneKey | "auto";

/** Câu tục ngữ, ca dao và lời của danh nhân Việt Nam (nguồn ghi đúng, không dịch ngang câu nước ngoài). Đổi theo ngày. */
export const QUOTES: { text: string; by: string }[] = [
  { text: "Không có việc gì khó, chỉ sợ lòng không bền. Đào núi và lấp biển, quyết chí ắt làm nên.", by: "Hồ Chí Minh" },
  { text: "Vì lợi ích mười năm thì phải trồng cây, vì lợi ích trăm năm thì phải trồng người.", by: "Hồ Chí Minh" },
  { text: "Hiền tài là nguyên khí của quốc gia.", by: "Thân Nhân Trung" },
  { text: "Có công mài sắt, có ngày nên kim.", by: "Tục ngữ" },
  { text: "Đi một ngày đàng, học một sàng khôn.", by: "Tục ngữ" },
  { text: "Một cây làm chẳng nên non, ba cây chụm lại nên hòn núi cao.", by: "Ca dao" },
  { text: "Kiến tha lâu cũng đầy tổ.", by: "Tục ngữ" },
  { text: "Nước chảy đá mòn.", by: "Tục ngữ" },
  { text: "Học thầy không tày học bạn.", by: "Tục ngữ" },
  { text: "Thất bại là mẹ thành công.", by: "Tục ngữ" },
  { text: "Muốn sang thì bắc cầu kiều, muốn con hay chữ thì yêu lấy thầy.", by: "Ca dao" },
  { text: "Ăn quả nhớ kẻ trồng cây.", by: "Tục ngữ" },
  { text: "Dù ai nói ngả nói nghiêng, lòng ta vẫn vững như kiềng ba chân.", by: "Ca dao" },
  { text: "Một chữ cũng là thầy, nửa chữ cũng là thầy.", by: "Tục ngữ" },
];

/** Số thứ tự ngày (theo ngày dạng YYYY-MM-DD giờ Việt Nam) để đổi cảnh / câu mỗi ngày. */
export function dayIndex(iso: string) {
  const [y, m, d] = iso.split("-").map(Number);
  return Math.floor(Date.UTC(y, m - 1, d) / 86_400_000);
}

const KEY = "so-lop:hero-scene";
const EVENT = "so-lop:hero-scene";
const valid = (v: unknown): v is ScenePick => v === "auto" || SCENES.some((s) => s.key === v);
let cur: ScenePick | null = null;
let synced = false;

function read(): ScenePick {
  if (cur) return cur;
  try {
    const v = localStorage.getItem(KEY);
    cur = valid(v) ? v : "auto";
  } catch {
    cur = "auto";
  }
  return cur;
}
function write(v: ScenePick) {
  cur = v;
  try {
    localStorage.setItem(KEY, v);
  } catch {
    /* chế độ riêng tư */
  }
  window.dispatchEvent(new Event(EVENT));
}
function subscribe(cb: () => void) {
  window.addEventListener(EVENT, cb);
  if (!synced) {
    synced = true;
    readLayout().then((l) => l && valid(l.heroScene) && write(l.heroScene), () => {});
  }
  return () => window.removeEventListener(EVENT, cb);
}

export function useScenePick(): ScenePick {
  return useSyncExternalStore(subscribe, read, () => "auto");
}

export async function saveScene(v: ScenePick) {
  write(v);
  const { data } = await sb().auth.getUser();
  if (!data.user) return;
  const l = await readLayout();
  if (!l) return;
  const { error } = await sb().from("user_prefs").upsert({ user_id: data.user.id, layout: { ...l, heroScene: v }, updated_at: new Date().toISOString() });
  if (error) throw error;
}
