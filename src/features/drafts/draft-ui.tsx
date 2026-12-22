"use client";
import { useEffect,useState } from "react";
import { useRouter } from "next/navigation";
import { ActionLink,Button,Card } from "@/components/ui/primitives";
import { WizardShell } from "@/components/layout/wizard-shell";
import { clearDrafts,DraftError,listDrafts,readDraft,removeDraft,setDraftMode,startDraft } from "./repository";
import type { LocalDraft,Mode } from "./schema";

const methodLabel=(mode:Mode|null)=>mode==="manual"?"Pilih sendiri":mode==="auto"?"Buatkan untuk saya":"Belum memilih metode";
const methodHref=(id:string)=>"/trips/"+id+"/method";
function errorText(error:unknown){
  return error instanceof DraftError&&error.code==="CONFLICT"?"Draf berubah di tab lain. Muat ulang sebelum melanjutkan.":
    error instanceof DraftError&&error.code==="CORRUPT"?"Draf tidak dapat dibaca. Data tidak diubah. Kelola draf di Perjalanan Saya.":
    error instanceof DraftError&&error.code==="MISSING"?"Draf sudah tidak tersedia.":"Penyimpanan perangkat tidak tersedia. Periksa pengaturan browser dan coba lagi.";
}
export function StartDraft({region}:{region:{id:string;name:string}}){
  const router=useRouter();const [busy,setBusy]=useState(false);const [error,setError]=useState("");
  async function start(){
    setBusy(true);setError("");
    try{const draft=await startDraft(region);router.push(methodHref(draft.draftId));}
    catch(e){setError(errorText(e));}finally{setBusy(false);}
  }
  return <div className="stack"><div><Button disabled={busy} onClick={start}>{busy?"Menyiapkan draf…":"Mulai atau lanjutkan draf"}</Button></div>{error&&<p role="alert" className="field-error">{error}</p>}</div>;
}
type State={status:"loading"}|{status:"missing"}|{status:"error";message:string}|{status:"ready";draft:LocalDraft};
export function MethodScreen({id}:{id:string}){
  const [state,setState]=useState<State>({status:"loading"});const [attempt,setAttempt]=useState(0);const [busy,setBusy]=useState(false);const [error,setError]=useState("");
  useEffect(()=>{let active=true;readDraft(id).then(draft=>{if(active)setState(draft?{status:"ready",draft}:{status:"missing"});},e=>{if(active)setState({status:"error",message:errorText(e)});});return()=>{active=false;};},[id,attempt]);
  function reload(){setError("");setState({status:"loading"});setAttempt(n=>n+1);}
  async function choose(mode:Mode){
    if(state.status!=="ready"||busy)return;
    setBusy(true);setError("");
    try{const draft=await setDraftMode(id,state.draft.localVersion,mode);setState({status:"ready",draft});}
    catch(e){setError(errorText(e));}finally{setBusy(false);}
  }
  return <WizardShell step={1} total={4} backHref="/trips" actions={<><ActionLink href="/trips" variant="secondary">Perjalanan Saya</ActionLink>{state.status==="ready"&&state.draft.mode&&!busy&&!error&&<ActionLink href={"/trips/"+id+"/places"}>Pilih destinasi</ActionLink>}</>}>
    <div className="stack"><h1>Pilih cara merencanakan</h1>
      {state.status==="loading"?<p role="status">Memuat draf…</p>:state.status==="missing"?<Card><p>Draf tidak ditemukan pada perangkat ini.</p><ActionLink href="/explore">Cari wilayah</ActionLink></Card>:state.status==="error"?<Card><p role="alert">{state.message}</p><Button onClick={reload}>Coba lagi</Button></Card>:<>
        <p className="text-muted">Draf lokal · {state.draft.regionName}</p>
        <fieldset className="stack" disabled={busy||Boolean(error)}><legend className="text-muted">Metode perencanaan</legend>
          <label className="option"><input type="radio" name="method" checked={state.draft.mode==="manual"} onChange={()=>void choose("manual")}/><span><strong>Pilih sendiri — Build My Trip</strong><br/>Tentukan destinasi yang ingin dikunjungi.</span></label>
          <label className="option"><input type="radio" name="method" checked={state.draft.mode==="auto"} onChange={()=>void choose("auto")}/><span><strong>Buatkan untuk saya — Plan for Me</strong><br/>Rekomendasi berdasarkan preferensi.</span></label>
        </fieldset>
        {error?<Card><p role="alert">{error}</p><Button onClick={reload}>Muat ulang draf</Button></Card>:<p role="status">{busy?"Menyimpan…":state.draft.mode?"Metode tersimpan di perangkat.":"Draf tersimpan di perangkat."}</p>}
        <Card><h2>Ringkasan draf</h2><p>{state.draft.selectedIds.length} destinasi dipilih</p><p className="text-muted">Pilihan tetap tersimpan saat berganti metode. Pilih destinasi, lalu tinjau shortlist. Pembuatan itinerary belum aktif.</p></Card>
        <p className="text-muted">Draf tersedia di browser ini, tanpa login atau sinkronisasi cloud. Pada perangkat bersama, hapus draf melalui Perjalanan Saya.</p>
      </>}
    </div>
  </WizardShell>;
}
type ListState={status:"loading"}|{status:"error";message:string}|{status:"ready";drafts:LocalDraft[];unreadable:number};
export function DraftList(){
  const [state,setState]=useState<ListState>({status:"loading"});const [attempt,setAttempt]=useState(0);
  const [confirm,setConfirm]=useState<string|null>(null);const [busy,setBusy]=useState(false);const [error,setError]=useState("");
  useEffect(()=>{let active=true;listDrafts().then(value=>{if(active)setState({status:"ready",...value});},e=>{if(active)setState({status:"error",message:errorText(e)});});return()=>{active=false;};},[attempt]);
  function refresh(){setState({status:"loading"});setAttempt(n=>n+1);}
  async function erase(draft?:LocalDraft){
    setBusy(true);setError("");
    try{if(draft)await removeDraft(draft.draftId,draft.localVersion);else await clearDrafts();setConfirm(null);refresh();}
    catch(e){setError(errorText(e));setConfirm(null);}finally{setBusy(false);}
  }
  return <div className="stack"><h1>Perjalanan Saya</h1><p className="text-muted">Draf pada perangkat ini. Draf lokal terpisah dari penyimpanan akun fixture; tidak ada sinkronisasi cloud.</p><div className="button-row"><ActionLink href="/explore">Buat perjalanan</ActionLink><Button variant="secondary" disabled={busy} onClick={refresh}>Muat ulang</Button></div>
    {error&&<p role="alert">{error}</p>}
    {state.status==="loading"?<p role="status">Memuat draf…</p>:state.status==="error"?<Card><p role="alert">{state.message}</p><Button onClick={refresh}>Coba lagi</Button></Card>:<>
      {state.drafts.length===0&&state.unreadable===0?<Card><h2>Belum ada draf</h2><p>Pilih wilayah untuk memulai perjalanan.</p></Card>:null}
      {state.drafts.map(d=><Card key={d.draftId}><h2>{d.regionName}</h2><p>{methodLabel(d.mode)} · {d.selectedIds.length} destinasi</p><div className="button-row"><ActionLink href={methodHref(d.draftId)}>Lanjutkan draf</ActionLink><Button variant="secondary" disabled={busy} onClick={()=>setConfirm(d.draftId)}>Hapus draf</Button></div>
        {confirm===d.draftId&&<div className="stack"><p>Hapus draf {d.regionName} dari perangkat ini? Tidak dapat dipulihkan.</p><div className="button-row"><Button disabled={busy} onClick={()=>void erase(d)}>Ya, hapus draf</Button><Button variant="secondary" disabled={busy} onClick={()=>setConfirm(null)}>Batal</Button></div></div>}</Card>)}
      {state.unreadable>0&&<Card><p role="alert">{state.unreadable} draf tidak dapat dibaca. Data asli tidak diubah. Versi ini belum dapat memulihkannya.</p></Card>}
      {(state.drafts.length>0||state.unreadable>0)&&<Card><h2>Perangkat bersama</h2><p>Hapus semua draf lokal sebelum meninggalkan perangkat bersama. Tindakan ini tidak menghapus akun atau data cloud.</p><div><Button variant="secondary" disabled={busy} onClick={()=>setConfirm("all")}>Hapus semua draf lokal</Button></div>
        {confirm==="all"&&<div className="stack"><p>Semua draf pada browser ini akan dihapus permanen, termasuk draf yang tidak dapat dibaca.</p><div className="button-row"><Button disabled={busy} onClick={()=>void erase()}>Ya, hapus semua</Button><Button variant="secondary" disabled={busy} onClick={()=>setConfirm(null)}>Batal</Button></div></div>}</Card>}
    </>}
  </div>;
}
