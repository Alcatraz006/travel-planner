"use client";
import {useCallback,useEffect,useRef,useState} from "react";
import {ActionLink,Button,Card,StatusLabel} from "../../components/ui/primitives";
import type {Generation,GenerationRequest,PlanInput,Revision,RevisionSummary,Trip,TripSummary} from "../../shared/contracts/generated";
import {SharePanel} from "../shares/panel";
import {MockAccount} from "./account";
import {acceptRevision,cancelCloud,deleteTrip,generateCloud,getRevision,getTrip,importTrip,listRevisions,listTrips,patchTrip,pollCloud} from "./client";
import {pending,pollDelay} from "../generation/client";
const minute=(v:number)=>String(Math.floor(v/60)).padStart(2,"0")+":"+String(v%60).padStart(2,"0");
function Snapshot({revision:r,preview=false}:{revision:Revision;preview?:boolean}){
  const p=r.proposal,names=new Map(p.candidates.map(c=>[c.destinationId,c.name]));
  return <Card><h3>{preview?"Pratinjau proposal":"Revisi "+r.version} — {r.titleSnapshot}</h3><StatusLabel>{p.status==="partial"?(preview?"Sebagian":"Sebagian (diakui)"):"Siap"} · fixture, bukan jadwal nyata</StatusLabel>{p.days.map(d=><section key={d.dayIndex}><h4>Hari {d.dayIndex}</h4>{d.items.length?<ul>{d.items.map(i=><li key={i.destinationId}>{minute(i.startMinute)} · {names.get(i.destinationId)} · {i.visitMinutes} menit</li>)}</ul>:<p>Hari fleksibel</p>}</section>)}{p.unplaced.map(u=><p key={u.destinationId}>{names.get(u.destinationId)} — belum terjadwal ({u.reasonCodes.join(", ")})</p>)}{p.warnings.map((w,i)=><p key={i}>{w.message}</p>)}</Card>;
}
export function MyTrips({baseline}:{baseline:PlanInput}){
  const [account,setAccount]=useState<"a"|"b"|null>(null),[items,setItems]=useState<TripSummary[]>([]),[cursor,setCursor]=useState<string|null>(null),[trip,setTrip]=useState<Trip|null>(null),[history,setHistory]=useState<RevisionSummary[]>([]),[historyCursor,setHistoryCursor]=useState<string|null>(null),[view,setView]=useState<Revision|null>(null),[title,setTitle]=useState(""),[days,setDays]=useState(3),[confirm,setConfirm]=useState(false),[error,setError]=useState(""),[busy,setBusy]=useState(false),[job,setJob]=useState<Generation|null>(null),[q,setQ]=useState<GenerationRequest|null>(null),[ack,setAck]=useState(false);
  const serial=useRef(false),keys=useRef(new Map<string,string>()),draftId=useRef<string|null>(null);
  function key(op:string,body:unknown){const s=account+":"+op+":"+JSON.stringify(body);let k=keys.current.get(s);if(!k){k=crypto.randomUUID();keys.current.set(s,k);}return k;}
  async function refresh(){const page=await listTrips();setItems(page.items);setCursor(page.nextCursor);}
  async function load(id:string){const [t,h]=await Promise.all([getTrip(id),listRevisions(id)]);setTrip(t);setTitle(t.title);setDays(t.draft.input.days);setHistory(h.items);setHistoryCursor(h.nextCursor);setView(t.activeRevision);setJob(null);setQ(null);setAck(false);setConfirm(false);}
  useEffect(()=>{let active=true;if(!account)return;void listTrips().then(p=>{if(active){setItems(p.items);setCursor(p.nextCursor);}},e=>{if(active)setError(e.message);});return()=>{active=false;};},[account]);
  useEffect(()=>{if(!job||!q||!pending(job)||busy||error)return;let active=true;const timer=setTimeout(()=>void pollCloud(job.id,q).then(g=>{if(active)setJob(g);},e=>{if(active)setError(e.message);}),pollDelay(job));return()=>{active=false;clearTimeout(timer);};},[job,q,busy,error]);
  async function action(fn:()=>Promise<void>){if(serial.current)return;serial.current=true;setBusy(true);setError("");try{await fn();}catch(e){setError(e instanceof Error?e.message:"Permintaan gagal.");}finally{serial.current=false;setBusy(false);}}
  const onAccount=useCallback((a:"a"|"b"|null)=>{setAccount(a);setItems([]);setCursor(null);setTrip(null);setHistory([]);setView(null);setJob(null);setQ(null);setError("");keys.current.clear();draftId.current=null;},[]);
  const running=!!job&&pending(job);
  return <section className="stack account-trips"><h2>Perjalanan akun fixture</h2><MockAccount account={account} onChange={onAccount} disabled={busy||running}/>
    {account&&<><p>Data tersimpan pada database lokal terisolasi. Tidak ada sinkronisasi perangkat atau layanan akun nyata.</p>{error&&<p role="alert">{error}</p>}
      <div className="button-row"><Button disabled={busy||running} onClick={()=>void action(async()=>{draftId.current??=crypto.randomUUID();const b={clientDraftId:draftId.current,draft:{title:"Bali — draf fixture",input:baseline},generationId:null,partialAcknowledged:false};const t=await importTrip(b,key("create",b));draftId.current=null;await refresh();await load(t.id);})}>Buat draf akun fixture</Button><Button variant="secondary" disabled={busy||running} onClick={()=>void action(refresh)}>Muat ulang perjalanan akun</Button></div>
      {items.length===0&&<p>Belum ada perjalanan akun fixture.</p>}
      {items.map(t=><Card key={t.id}><h3>{t.title}</h3><p>{t.status==="saved"?"Tersimpan":"Draf"} · versi {t.rowVersion}</p><Button variant="secondary" disabled={busy||running} onClick={()=>void action(()=>load(t.id))}>Buka {t.title}</Button></Card>)}
      {cursor&&<Button variant="secondary" disabled={busy||running} onClick={()=>void action(async()=>{const p=await listTrips(cursor);setItems(v=>[...v,...p.items]);setCursor(p.nextCursor);})}>Muat perjalanan lainnya</Button>}
      {trip&&<Card><h2>Kelola {trip.title}</h2><p>Versi draf {trip.rowVersion}; revisi aktif {trip.activeRevision?.version??"belum ada"}</p>
        <form className="stack" onSubmit={e=>{e.preventDefault();void action(async()=>{const b={expectedRowVersion:trip.rowVersion,title,input:{...trip.draft.input,days}};await patchTrip(trip.id,b,key("patch",b));await refresh();await load(trip.id);});}}><label className="field">Judul perjalanan akun<input value={title} onChange={e=>setTitle(e.target.value)} maxLength={120} required disabled={busy||running}/></label><label className="field">Jumlah hari akun<input type="number" min={1} max={7} value={days} onChange={e=>setDays(Number(e.target.value))} required disabled={busy||running}/></label><Button type="submit" disabled={busy||running}>Simpan perubahan draf akun</Button></form>
        <div className="button-row"><Button disabled={busy||running} onClick={()=>void action(async()=>{const req:GenerationRequest={intent:"generate",input:trip.draft.input,edit:null,cloudContext:{tripId:trip.id,expectedRowVersion:trip.rowVersion,baseRevisionId:trip.activeRevisionId}};if(job&&!pending(job))keys.current.delete(account+":generate:"+JSON.stringify(req));setQ(req);setAck(false);setJob(await generateCloud(req,key("generate",req)));})}>Buat proposal akun</Button>
        {job&&running&&q&&<Button variant="secondary" disabled={busy} onClick={()=>void action(async()=>setJob(await cancelCloud(job.id,q)))}>Batalkan proposal akun</Button>}</div>
        {job&&<StatusLabel>{job.status==="ready"?"Proposal siap":job.status==="partial"?"Proposal sebagian":job.status==="failed"?"Proposal gagal":job.status==="cancelled"?"Proposal dibatalkan":"Menunggu worker fixture"}</StatusLabel>}
        {error&&running&&<Button variant="secondary" onClick={()=>setError("")}>Periksa status lagi</Button>}
        {job?.result&&q?.cloudContext&&<><Snapshot preview revision={{id:job.id,tripId:trip.id,version:(trip.activeRevision?.version??0)+1,baseRevisionId:trip.activeRevisionId,acceptedAt:job.createdAt,status:job.result.status,titleSnapshot:trip.title,proposal:job.result,partialAcknowledged:ack}}/>
          {job.result.status==="partial"&&<label className="option"><input type="checkbox" checked={ack} onChange={e=>setAck(e.target.checked)}/>Saya memahami hasil sebagian.</label>}
          <Button disabled={busy||job.result.status==="partial"&&!ack||job.result.warnings.some(w=>w.severity==="blocking")} onClick={()=>void action(async()=>{const b={generationId:job.id,expectedRowVersion:q.cloudContext!.expectedRowVersion,baseRevisionId:q.cloudContext!.baseRevisionId,partialAcknowledged:ack};await acceptRevision(trip.id,b,key("accept",b));await refresh();await load(trip.id);})}>Terima dan simpan revisi</Button></>}
        {trip.activeRevision&&<ActionLink href={"/trips/"+trip.id+"/visual"} variant="secondary">Buka visual revisi aktif</ActionLink>}
        <h3>Riwayat revisi</h3>{history.length===0&&<p>Belum ada revisi diterima.</p>}{history.map(r=><Button key={r.id} variant="secondary" disabled={busy||running} onClick={()=>void action(async()=>setView(await getRevision(trip.id,r.id)))}>Buka revisi {r.version}</Button>)}
        {historyCursor&&<Button disabled={busy||running} variant="secondary" onClick={()=>void action(async()=>{const p=await listRevisions(trip.id,historyCursor);setHistory(v=>[...v,...p.items]);setHistoryCursor(p.nextCursor);})}>Muat revisi lainnya</Button>}
        {view&&<Snapshot revision={view}/>}
        {trip.activeRevision&&view&&<SharePanel key={trip.id+":"+view.id} tripId={trip.id} revision={view} disabled={busy||running}/> }
        {!confirm?<Button variant="secondary" disabled={busy||running} onClick={()=>setConfirm(true)}>Hapus perjalanan akun</Button>:<><StatusLabel tone="warning">Hapus perjalanan dan seluruh revisi fixture? Draf perangkat tetap tersedia.</StatusLabel><Button disabled={busy} onClick={()=>void action(async()=>{await deleteTrip(trip.id,key("delete",trip.id));setTrip(null);setView(null);setHistory([]);await refresh();})}>Ya, hapus perjalanan akun</Button><Button variant="secondary" disabled={busy} onClick={()=>setConfirm(false)}>Batal</Button></>}
      </Card>}
    </>}
  </section>;
}
