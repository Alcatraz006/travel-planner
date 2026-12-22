"use client";
import {useState,useRef} from "react";
import {ActionLink,Button,Card,StatusLabel} from "../../components/ui/primitives";
import type {Generation} from "../../shared/contracts/generated";
import {MockAccount} from "./account";
import {guestProof,importTrip} from "./client";
export function ImportPanel({job,draftId}:{job:Generation;draftId:string}){
  const [account,setAccount]=useState<"a"|"b"|null>(null),[open,setOpen]=useState(false),[ack,setAck]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(""),[saved,setSaved]=useState<string|null>(null);
  const key=useRef<string|null>(null),p=job.result;
  if(!p)return null;
  async function save(){
    if(!account||!p||busy)return;setBusy(true);setError("");
    try{key.current??=crypto.randomUUID();const proof=await guestProof();const t=await importTrip({clientDraftId:draftId,draft:{title:"Bali — fixture",input:p.input},generationId:job.id,partialAcknowledged:ack},key.current,proof);setSaved(t.id);}
    catch(e){setError(e instanceof Error?e.message:"Penyimpanan gagal.");}finally{setBusy(false);}
  }
  return <Card><h2>Simpan itinerary fixture</h2><p>Hanya proposal sintetis ini yang diimpor. Draf asli pada perangkat tidak diunggah atau dihapus.</p>
    {saved?<><StatusLabel tone="success">Itinerary tersimpan pada akun fixture.</StatusLabel><ActionLink href="/trips">Buka Perjalanan Saya</ActionLink></>:!open?<Button variant="secondary" onClick={()=>setOpen(true)}>Tinjau penyimpanan akun</Button>:<>
      <MockAccount account={account} onChange={setAccount} disabled={busy}/>
      {p.status==="partial"&&<label className="option"><input type="checkbox" checked={ack} onChange={e=>{setAck(e.target.checked);key.current=null;}}/>Saya memahami hasil sebagian dan peringatannya.</label>}
      {p.warnings.some(w=>w.severity==="blocking")&&<StatusLabel tone="error">Konflik memblokir penyimpanan.</StatusLabel>}
      {error&&<p role="alert">{error}</p>}
      <div className="button-row"><Button disabled={!account||busy||p.status==="partial"&&!ack||p.warnings.some(w=>w.severity==="blocking")} onClick={()=>void save()}>Konfirmasi impor fixture</Button><Button variant="secondary" disabled={busy} onClick={()=>setOpen(false)}>Batalkan impor</Button></div>
    </>}
  </Card>;
}
