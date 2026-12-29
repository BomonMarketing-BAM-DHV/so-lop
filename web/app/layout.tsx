import type { Metadata, Viewport } from "next";
import { AuthProvider } from "@/components/auth";
import { IosViewport } from "@/components/ios-viewport";
import { SwRegister } from "@/components/sw-register";
import { UpdateBanner } from "@/components/update-banner";
import { GalaxyBackground } from "@/components/ui";
import { MotionProvider } from "@/components/ui/motion";
import { FX_BOOT } from "@/lib/fx";
import "./globals.css";

export const metadata: Metadata = {
  title: "Sổ lớp",
  description: "Sổ lớp mini-LMS của bộ môn",
  manifest: "/manifest.webmanifest",
  appleWebApp: { capable: true, title: "Sổ lớp", statusBarStyle: "default" },
};

export const viewport: Viewport = {
  themeColor: "#f7f7f5",
  width: "device-width",
  initialScale: 1,
  // Phủ cả vùng tai thỏ / Dynamic Island và thanh home trên iPhone; đầu trang và thanh dưới tự chừa chỗ bằng env(safe-area-inset-*)
  viewportFit: "cover",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    // data-fx (mức hiệu ứng) do FX_BOOT đặt trước khi vẽ, nên React không báo lệch thuộc tính
    <html lang="vi" className="h-full antialiased" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: FX_BOOT }} />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        {/* eslint-disable-next-line @next/next/no-page-custom-font */}
        <link href="https://fonts.googleapis.com/css2?family=Be+Vietnam+Pro:wght@400;500;600;700&display=swap" rel="stylesheet" />
      </head>
      <body className="min-h-full text-slate-50">
        <GalaxyBackground />
        <MotionProvider>
          <AuthProvider>{children}</AuthProvider>
        </MotionProvider>
        <SwRegister />
        <UpdateBanner />
        <IosViewport />
      </body>
    </html>
  );
}
