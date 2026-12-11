// Khoá VAPID tạo trên trình duyệt (trang Quản trị) phải dùng được với thư viện web-push của máy chủ.
import webpush from "web-push";
import { describe, expect, it } from "vitest";
import { generateVapidKeys } from "@/lib/push-client";

describe("khoá VAPID", () => {
  it("tạo trên trình duyệt (WebCrypto), web-push nhận được và ký được", async () => {
    const k = await generateVapidKeys();
    expect(k.publicKey).toMatch(/^[A-Za-z0-9_-]{87}$/); // 65 byte
    expect(k.privateKey).toMatch(/^[A-Za-z0-9_-]{43}$/); // 32 byte
    expect(() => webpush.setVapidDetails("https://so-lop-two.vercel.app", k.publicKey, k.privateKey)).not.toThrow();
    const h = webpush.getVapidHeaders("https://fcm.googleapis.com", "https://so-lop-two.vercel.app", k.publicKey, k.privateKey, "aes128gcm");
    expect(h.Authorization).toMatch(/^vapid t=.+, k=/);
  });
});
