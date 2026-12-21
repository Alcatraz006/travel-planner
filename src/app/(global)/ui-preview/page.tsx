"use client";
import { useState } from "react";
import { ActionLink, Button, Card, Chip, StatusLabel, TextField } from "@/components/ui/primitives";

export default function UIPreview() {
  const [category, setCategory] = useState("Semua");
  const [location, setLocation] = useState("");
  return <div className="responsive-grid">
    <div className="stack grid-full"><h1>Pratinjau komponen UI</h1><p className="text-muted">Katalog komponen lokal untuk review desain — bukan fitur perjalanan aktif.</p></div>
    <Card className="grid-half"><h2>Tombol dan pilihan</h2><div className="button-row"><ActionLink href="/planning-preview">Buka demo wizard</ActionLink><ActionLink variant="secondary" href="/">Beranda</ActionLink><Button disabled>Belum tersedia</Button></div>
      <div className="button-row" role="group" aria-label="Kategori contoh">{["Semua", "Budaya", "Pantai", "Alam"].map(item => <Chip key={item} selected={item === category} onClick={() => setCategory(item)}>{item}</Chip>)}</div>
    </Card>
    <Card className="grid-half"><h2>Input dan validasi</h2><TextField id="location" label="Titik keberangkatan" help="Contoh input lokal (tidak disimpan)." value={location} onChange={event => setLocation(event.target.value)} error={!location.trim() ? "Titik awal belum diisi" : undefined} /><StatusLabel tone={location.trim() ? "success" : "warning"}>{location.trim() ? "Input telah diisi" : "Masukkan lokasi"}</StatusLabel></Card>
    <Card className="grid-full"><h2>Status</h2><StatusLabel tone="success">Tersimpan (contoh)</StatusLabel><StatusLabel tone="warning">Perlu konfirmasi</StatusLabel><StatusLabel tone="error">Gagal menyusun rencana (contoh)</StatusLabel></Card>
  </div>;
}
