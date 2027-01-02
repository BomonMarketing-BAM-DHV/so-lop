import type { Metadata } from "next";

// Cổng sinh viên cài riêng như một app ("Cổng SV"): mở thẳng vào /sv, khác app của giảng viên (manifest gốc mở "/").
export const metadata: Metadata = {
  manifest: "/sv.webmanifest",
  appleWebApp: { capable: true, title: "Cổng SV", statusBarStyle: "default" },
};

export default function StudentLayout({ children }: LayoutProps<"/sv">) {
  return children;
}
