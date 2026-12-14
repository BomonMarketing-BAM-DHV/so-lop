// Phía MÁY CHỦ: tải link lịch .ics công khai (chặn địa chỉ nội bộ, tối đa 8 MB, 15 giây, ≤ 4 lần chuyển hướng).
import "server-only";
import { lookup } from "node:dns/promises";
import { FeedError, isPrivateIp, normalizeFeedUrl } from "./feed-url";

const MAX_BYTES = 8 * 1024 * 1024;
const TIMEOUT_MS = 15_000;


async function assertPublicHost(url: string) {
  const host = new URL(url).hostname;
  let addrs: { address: string }[];
  try {
    addrs = await lookup(host, { all: true });
  } catch {
    throw new FeedError("Không tìm thấy máy chủ của link lịch. Kiểm tra lại đường link.");
  }
  if (addrs.length === 0 || addrs.some((a) => isPrivateIp(a.address))) {
    throw new FeedError("Link phải là địa chỉ công khai trên Internet.");
  }
}

/** Tải nội dung .ics: tự theo tối đa 4 lần chuyển hướng (kiểm tra lại từng địa chỉ), giới hạn 8 MB, 15 giây. */
export async function fetchIcs(raw: string): Promise<string> {
  let url = normalizeFeedUrl(raw);
  const signal = AbortSignal.timeout(TIMEOUT_MS);
  for (let hop = 0; hop < 5; hop++) {
    await assertPublicHost(url);
    let res: Response;
    try {
      res = await fetch(url, { redirect: "manual", signal, headers: { Accept: "text/calendar, text/plain;q=0.9, */*;q=0.5", "User-Agent": "SoLop-Calendar/1.0" } });
    } catch {
      throw new FeedError("Không tải được lịch (máy chủ lịch không phản hồi). Thử lại sau ít phút.");
    }
    if (res.status >= 300 && res.status < 400 && res.headers.get("location")) {
      url = normalizeFeedUrl(new URL(res.headers.get("location")!, url).toString());
      continue;
    }
    if (res.status === 404 || res.status === 410) throw new FeedError("Link lịch không còn tồn tại (có thể thầy/cô đã huỷ xuất bản). Hãy xuất bản lại và dán link mới.");
    if (res.status === 401 || res.status === 403) throw new FeedError("Máy chủ lịch từ chối truy cập. Hãy dùng link ICS đã \"Xuất bản\" (Publish), không phải link xem lịch.");
    if (!res.ok || !res.body) throw new FeedError(`Máy chủ lịch báo lỗi ${res.status}. Thử lại sau.`);
    const len = Number(res.headers.get("content-length") ?? 0);
    if (len > MAX_BYTES) throw new FeedError("Lịch quá lớn (trên 8 MB).");
    const reader = res.body.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_BYTES) {
        await reader.cancel();
        throw new FeedError("Lịch quá lớn (trên 8 MB).");
      }
      chunks.push(value);
    }
    return new TextDecoder("utf-8").decode(Buffer.concat(chunks));
  }
  throw new FeedError("Link lịch chuyển hướng quá nhiều lần.");
}

