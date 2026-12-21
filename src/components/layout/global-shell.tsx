"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { ActionLink } from "@/components/ui/primitives";

const navigation = [
  { href: "/", label: "Beranda" },
  { href: "/explore", label: "Jelajahi" },
  { href: "/trips", label: "Perjalanan" },
  { href: "/account", label: "Akun" },
] as const;
function NavigationLinks({ desktop = false }: { desktop?: boolean }) {
  const path = usePathname();
  return navigation.filter(item => !desktop || item.href !== "/").map(item =>
    <Link key={item.href} className="nav-link" href={item.href} aria-current={(path === item.href || (item.href === "/explore" && path.startsWith("/regions/"))) ? "page" : undefined}>{desktop && item.href === "/trips" ? "Perjalanan Saya" : item.label}</Link>
  );
}
export function GlobalShell({ children }: { children: ReactNode }) {
  return <>
    <a href="#main-content" className="skip-link button button-primary">Lewati ke konten</a>
    <header className="app-header">
      <div className="page-container header-row">
        <Link className="brand" href="/">Travel Planner</Link>
        <nav className="desktop-nav" aria-label="Navigasi utama"><NavigationLinks desktop /><ActionLink href="/planning-preview">Buat perjalanan</ActionLink></nav>
      </div>
    </header>
    <main id="main-content" tabIndex={-1} className="page-container global-main">{children}</main>
    <nav className="mobile-nav" aria-label="Navigasi utama"><NavigationLinks /></nav>
  </>;
}
