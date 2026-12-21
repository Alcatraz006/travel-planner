"use client";
import { useState } from "react";
import { ActionLink, Button, Card, StatusLabel, TextField } from "../ui/primitives";
import { DEMO_CODE, nextAuthPreview, type AuthPreviewState } from "../../shared/auth-preview";
import { isSession } from "../../shared/contracts/guards";

export function AuthPreview({ enabled }: { enabled: boolean }) {
  const [state,setState]=useState<AuthPreviewState>("signed-out");
  const [code,setCode]=useState("");
  const [error,setError]=useState("");
  const [guest,setGuest]=useState<"idle"|"busy"|"ready"|"error">("idle");
  async function bootstrap() {
    setGuest("busy");
    try {
      const response=await fetch("/api/v1/guest-sessions",{method:"POST",credentials:"same-origin",cache:"no-store"});
      const data: unknown=await response.json();
      setGuest(response.ok && isSession(data) ? "ready" : "error");
    } catch { setGuest("error"); }
  }
  return <div className="stack">
    <Card>
      <h2>Masuk dengan Email OTP</h2>
      {!enabled ? <><StatusLabel>Belum tersedia</StatusLabel><p>Masuk dengan kode email akan tersedia setelah autentikasi diaktifkan. Anda tetap dapat menjelajahi aplikasi.</p><ActionLink href="/explore" variant="secondary">Jelajahi</ActionLink></> :
      <>
        <StatusLabel>Simulasi lokal — tidak ada email yang dikirim atau akun sungguhan.</StatusLabel>
        {state === "signed-out" && <><p>Akun contoh: demo@example.invalid</p><Button onClick={()=>setState(nextAuthPreview(state,"request"))}>Coba kirim kode demo</Button></>}
        {state === "awaiting-otp" && <form className="stack" onSubmit={e=>{
          e.preventDefault();
          const next=nextAuthPreview(state,"verify",code);
          if(next===state) setError("Kode demo tidak cocok.");
          else {setState(next);setCode("");setError("");}
        }}><TextField id="demo-otp" label="Kode demo" help={"Gunakan kode simulasi "+DEMO_CODE+"."} error={error || undefined} inputMode="numeric" autoComplete="off" maxLength={6} value={code} onChange={e=>{setCode(e.target.value);setError("");}}/>
        <Button type="submit">Verifikasi kode demo</Button>
        <Button variant="secondary" onClick={()=>{setState("signed-out");setCode("");setError("");}}>Batal</Button></form>}
        {state === "demo-signed-in" && <><StatusLabel tone="success">Simulasi masuk berhasil. Ini bukan sesi akun server.</StatusLabel><p>Draf tamu tidak diimpor secara otomatis. Setelah keluar, Anda dapat menghapus draf melalui Perjalanan Saya.</p><Button variant="secondary" onClick={()=>{setState(nextAuthPreview(state,"logout"));setCode("");setError("");}}>Keluar dari simulasi</Button></>}
      </>}
    </Card>
    <Card>
      <h2>Lanjutkan sebagai tamu</h2>
      <p>Anda tidak perlu akun untuk mencoba perencanaan. Draf privat tidak diunggah secara otomatis.</p>
      {enabled && <><Button variant="secondary" disabled={guest==="busy"} onClick={bootstrap}>{guest==="busy"?"Menyiapkan sesi…":"Siapkan sesi tamu lokal"}</Button>
      <div aria-live="polite">{guest==="ready" && <StatusLabel tone="success">Sesi tamu lokal siap (maksimal 24 jam).</StatusLabel>}{guest==="error" && <StatusLabel tone="error">Sesi tidak tersedia. Coba lagi.</StatusLabel>}</div></>}
      <ActionLink href="/explore">Mulai perjalanan</ActionLink><ActionLink href="/planning-preview" variant="secondary">Mulai demo perjalanan</ActionLink><ActionLink href="/trips" variant="secondary">Kelola dan hapus draf perangkat</ActionLink>
    </Card>
  </div>;
}
