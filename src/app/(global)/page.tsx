import { getFoundationProvider } from "@/shared/foundation";
import { ActionLink, Card, StatusLabel } from "@/components/ui/primitives";

export default function Home() {
  const provider = getFoundationProvider(process.env.ROUTE_PROVIDER);
  return <div className="responsive-grid">
    <section className="hero-panel stack grid-full">
      <h1>Travel Planner</h1>
      <h2 className="display-heading">Jelajahi Indonesia.<br />Rencanakan perjalananmu.</h2>
      <p className="text-muted">Siapkan perjalanan dengan memilih destinasi sendiri atau menerima rekomendasi. Fitur perencanaan masih dalam pengembangan.</p>
      <div className="button-row"><ActionLink href="/planning-preview">Lihat alur perencanaan</ActionLink></div>
      <StatusLabel>Mode pengembangan: {provider}</StatusLabel>
    </section>
    <Card className="grid-half"><h2>Jelajahi</h2><p className="text-muted">Katalog wilayah dan destinasi akan hadir pada tahap berikutnya.</p><div><ActionLink href="/explore" variant="secondary">Lihat status katalog</ActionLink></div></Card>
    <Card className="grid-half"><h2>Perjalanan Saya</h2><p className="text-muted">Penyimpanan draf dan perjalanan belum aktif.</p><div><ActionLink href="/trips" variant="secondary">Lihat perjalanan</ActionLink></div></Card>
  </div>;
}
