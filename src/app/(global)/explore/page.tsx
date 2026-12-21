import { Card, StatusLabel, ActionLink } from "@/components/ui/primitives";
export default function Page() {
  return <div className="stack"><h1>Jelajahi</h1><Card><StatusLabel>Belum tersedia</StatusLabel><p>Katalog destinasi belum tersedia. Pengembangan discovery dijadwalkan pada Phase 03.</p><div><ActionLink href="/" variant="secondary">Kembali ke Beranda</ActionLink></div></Card></div>;
}
