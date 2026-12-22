import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "./globals.css";
import {PwaStatus} from "@/features/pwa/status";

export const metadata: Metadata = {
  title: "Travel Planner",
  description: "Fondasi pengembangan Travel Planner.",
  manifest: "/manifest.webmanifest",
  icons: {icon:"/pwa/icon-192-v1.png",apple:"/pwa/apple-touch-180-v1.png"},
};

export const viewport:Viewport={themeColor:"#165D54"};

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="id">
      <body><PwaStatus enabled={process.env.NODE_ENV==="development"&&process.env.PWA_MODE==="local-mock"}/>{children}</body>
    </html>
  );
}
