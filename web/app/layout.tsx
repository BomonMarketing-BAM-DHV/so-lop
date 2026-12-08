import type { Metadata, Viewport } from "next";
import { AuthProvider } from "@/components/auth";
import { GalaxyBackground } from "@/components/ui";
import "./globals.css";

export const metadata: Metadata = {
  title: "Sổ lớp",
  description: "Sổ lớp mini-LMS — Nghiên cứu sinh. Thạc sĩ. Lê Nguyễn Trung Kiên",
  manifest: "/manifest.webmanifest",
  appleWebApp: { capable: true, title: "Sổ lớp", statusBarStyle: "black-translucent" },
};

export const viewport: Viewport = {
  themeColor: "#060818",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="vi" className="h-full antialiased">
      <body className="min-h-full text-slate-50">
        <GalaxyBackground />
        <AuthProvider>{children}</AuthProvider>
      </body>
    </html>
  );
}
