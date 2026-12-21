import { Card, StatusLabel, ActionLink } from "@/components/ui/primitives";
export default function Page() {
  return <div className="stack"><h1>Akun</h1><Card><StatusLabel>Belum tersedia</StatusLabel><p>Autentikasi dan pengelolaan akun belum tersedia.</p><div><ActionLink href="/" variant="secondary">Kembali ke Beranda</ActionLink></div></Card></div>;
}
