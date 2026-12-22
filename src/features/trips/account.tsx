"use client";
import {useEffect,useState} from "react";
import {Button,Card,StatusLabel} from "../../components/ui/primitives";
import {getAccount,login,logout,TripError} from "./client";
export function MockAccount({account,onChange,disabled=false}:{account:"a"|"b"|null;onChange:(value:"a"|"b"|null)=>void;disabled?:boolean}){
  const [choice,setChoice]=useState<"a"|"b">("a"),[code,setCode]=useState(""),[busy,setBusy]=useState(false),[error,setError]=useState(""),[ready,setReady]=useState(false);
  useEffect(()=>{let active=true;void getAccount().then(a=>{if(active){onChange(a.account);setReady(true);}},e=>{if(active){setReady(true);if(!(e instanceof TripError&&e.status===401))setError("Akun fixture belum tersedia.");}});return()=>{active=false;};},[onChange]);
  useEffect(()=>{if(!account)return;let active=true;const check=()=>{void getAccount().then(a=>{if(active&&a.account!==account)onChange(a.account);},e=>{if(active&&e instanceof TripError&&e.status===401)onChange(null);});};window.addEventListener("focus",check);return()=>{active=false;window.removeEventListener("focus",check);};},[account,onChange]);
  async function submit(){if(busy||disabled)return;setBusy(true);setError("");try{if(account){await logout();onChange(null);}else{const a=await login(choice,code);onChange(a.account);setCode("");}}catch(e){setError(e instanceof Error?e.message:"Akun fixture tidak tersedia.");}finally{setBusy(false);}}
  return <Card><h2>Akun fixture lokal</h2><p>Dua akun sintetis untuk pengujian isolasi. Tidak ada email atau OTP sungguhan.</p>{error&&<StatusLabel tone="warning">{error}</StatusLabel>}
    {!ready?<p role="status">Memeriksa sesi…</p>:account?<><StatusLabel tone="success">Masuk akun demo {account.toUpperCase()}</StatusLabel><Button variant="secondary" disabled={busy||disabled} onClick={()=>void submit()}>Keluar akun fixture</Button></>:<form className="stack" onSubmit={e=>{e.preventDefault();void submit();}}>
    <label className="field">Akun demo<select value={choice} onChange={e=>setChoice(e.target.value==="b"?"b":"a")}><option value="a">Akun A</option><option value="b">Akun B</option></select></label>
    <label className="field">Kode OTP fixture (123456)<input value={code} onChange={e=>setCode(e.target.value)} inputMode="numeric" maxLength={6} autoComplete="off"/></label><Button type="submit" disabled={busy||disabled}>Masuk akun fixture</Button></form>}
  </Card>;
}
