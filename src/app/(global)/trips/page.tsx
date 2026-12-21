import { Card, StatusLabel, ActionLink } from "@/components/ui/primitives";
export default function Page() {
  return <div className="stack"><h1>Perjalanan Saya</h1><Card><StatusLabel>Belum tersedia</StatusLabel><p>Penyimpanan draf dan perjalanan belum tersedia.</p><div><ActionLink href="/" variant="secondary">Kembali ke Beranda</ActionLink></div></Card></div>;
}
