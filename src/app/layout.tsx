import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: "Ajandam — Takvim",
  description: "Ekibinin çalışma saatlerini planla ve yönet.",
  appleWebApp: {
    capable: true,
    title: "Ajandam",
    statusBarStyle: "default",
  },
};

export const viewport: Viewport = {
  themeColor: "#5664d8",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="tr" className="h-full antialiased">
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
