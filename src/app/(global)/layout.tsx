import type { ReactNode } from "react";
import { GlobalShell } from "@/components/layout/global-shell";
export default function Layout({ children }: { children: ReactNode }) { return <GlobalShell>{children}</GlobalShell>; }
