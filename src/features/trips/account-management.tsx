"use client";
import {useCallback,useEffect,useState} from "react";
import Link from "next/link";
import {Button,Card,StatusLabel} from "../../components/ui/primitives";
import {MockAccount} from "./account";
import {eraseAccount,getEraseStatus,reauthAccount,TripError} from "./client";

export function AccountManagement(){
  const [account,setAccount]=useState<"a"|"b"|null>(null),[mode,setMode]=useState<"checking"|"normal"|"pending"|"done"|"unknown">("checking");
  const [code,setCode]=useState(""),[proof,setProof]=useState(false),[confirm,setConfirm]=useState(false),[busy,setBusy]=useState(false),[message,setMessage]=useState("");
  const onAccount=useCallback((a:"a"|"b"|null)=>{setAccount(a);setProof(false);setConfirm(false);setCode("");},[]);
  useEffect(()=>{let active=true;void getEraseStatus().then(s=>{if(active)setMode(s??"normal");},()=>{if(active)setMode("unknown");});return()=>{active=false;};},[]);
  async function verify(){
    setBusy(true);setMessage("");try{await reauthAccount(code);setProof(true);setCode("");setMessage("Verifikasi berhasil. Berlaku maksimal 5 menit untuk satu penghapusan.");}catch{setProof(false);setMessage("Verifikasi gagal. Periksa sesi dan kode fixture.");}finally{setBusy(false);}
  }
  async function remove(){
    setBusy(true);setMessage("");
    try{await eraseAccount();onAccount(null);setMode("done");}
    catch(e){
      if(e instanceof TripError&&e.status===403){setProof(false);setConfirm(false);setMode("normal");setMessage("Verifikasi ulang diperlukan.");}
      else if(e instanceof TripError&&e.status===401){onAccount(null);setMode("normal");setMessage("Sesi tidak tersedia. Penghapusan tertunda dapat diselesaikan pemulihan lokal.");}
      else{setMode("pending");setMessage("Penghapusan belum terkonfirmasi selesai. Lanjutkan tanpa mengaktifkan kembali akun.");}
    }finally{setBusy(false);}
  }
  if(mode==="checking")return <p role="status">Memeriksa status akun…</p>;
  if(mode==="unknown")return <Card><p role="status">Status penghapusan sementara tidak tersedia.</p><Button onClick={()=>location.reload()}>Periksa kembali</Button></Card>;
  if(mode==="done")return <Card><StatusLabel tone="success">Penghapusan akun fixture selesai.</StatusLabel><p>Draft lokal dan sesi tamu terpisah tidak ikut dihapus.</p><Link href="/trips">Kelola draft lokal</Link></Card>;
  if(mode==="pending")return <Card><h2>Penghapusan sedang diproses</h2><p>Akses akun diblokir setelah tahap pertama berhasil. Lanjutkan penghapusan untuk memastikan pembersihan selesai.</p>{message&&<p role="status">{message}</p>}<Button disabled={busy} onClick={()=>void remove()}>Lanjutkan penghapusan</Button></Card>;
  return <div className="stack"><MockAccount account={account} onChange={onAccount} disabled={busy}/>{account&&<Card><h2>Hapus akun fixture</h2><p>Penghapusan permanen mencakup perjalanan, revisi, pekerjaan generasi, dan akses berbagi akun ini. Draft lokal dan sesi tamu terpisah tidak ikut dihapus. Tidak ada backup eksternal.</p>
    {!proof&&<form className="stack" onSubmit={e=>{e.preventDefault();void verify();}}><label className="field">Kode verifikasi ulang fixture (123456)<input value={code} onChange={e=>setCode(e.target.value)} inputMode="numeric" maxLength={6} autoComplete="off"/></label><Button type="submit" disabled={busy}>Verifikasi ulang</Button></form>}
    {proof&&<><label><input type="checkbox" checked={confirm} onChange={e=>setConfirm(e.target.checked)}/> Saya memahami dan mengonfirmasi penghapusan permanen akun fixture.</label><Button disabled={!confirm||busy} onClick={()=>void remove()}>Hapus akun permanen</Button></>}
    {message&&<p role="status">{message}</p>}<Link href="/trips">Kelola draft lokal</Link></Card>}</div>;
}
