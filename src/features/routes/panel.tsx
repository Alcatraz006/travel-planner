"use client";
import {useEffect,useRef,useState,useSyncExternalStore} from "react";
import {Button,Card,StatusLabel} from "@/components/ui/primitives";
import type {Proposal,RoutePreview} from "@/shared/contracts/generated";
import {loadPreview,previewMessage} from "./client";
const subscribe=(notify:()=>void)=>{window.addEventListener("online",notify);window.addEventListener("offline",notify);return()=>{window.removeEventListener("online",notify);window.removeEventListener("offline",notify);};};
const offline=()=>!navigator.onLine;
const duration=(seconds:number)=>seconds===0?"0 menit":Math.ceil(seconds/60)+" menit";
export function RoutePanel({proposal:p,generationId}:{proposal:Proposal;generationId:string}){
  const [day,setDay]=useState(p.days[0].dayIndex),[preview,setPreview]=useState<RoutePreview|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState("");
  const isOffline=useSyncExternalStore(subscribe,offline,()=>false),operation=useRef<AbortController|null>(null);
  useEffect(()=>{
    function clear(){operation.current?.abort();operation.current=null;setPreview(null);setBusy(false);setError("");}
    window.addEventListener("offline",clear);
    return()=>{window.removeEventListener("offline",clear);operation.current?.abort();};
  },[]);
  const active=p.days.find(d=>d.dayIndex===day)!;
  const names=new Map(p.candidates.map(c=>[c.destinationId,c.name]));
  function select(next:number){if(next===day)return;operation.current?.abort();operation.current=null;setDay(next);setBusy(false);setError("");setPreview(null);}
  async function refresh(){
    if(operation.current||!navigator.onLine||!active.items.length)return;
    const c=new AbortController();operation.current=c;setPreview(null);setBusy(true);setError("");
    try{const value=await loadPreview(generationId,p,day,crypto.randomUUID(),c.signal);if(!c.signal.aborted)setPreview(value);}
    catch(e){if(!c.signal.aborted)setError(previewMessage(e));}
    finally{if(operation.current===c){operation.current=null;setBusy(false);}}
  }
  return <Card className="route-panel"><h2>Rute per hari</h2><p className="text-muted">Skema urutan kunjungan, bukan peta geografis. Data sintetis Travel Planner; bukan ETA atau navigasi nyata.</p>
    <nav aria-label="Pilih hari rute" className="button-row">{p.days.map(d=><Button key={d.dayIndex} variant={day===d.dayIndex?"primary":"secondary"} aria-pressed={day===d.dayIndex} onClick={()=>select(d.dayIndex)}>Hari {d.dayIndex}</Button>)}</nav>
    <h3>Hari {day}{active.localDate?" · "+active.localDate:""}</h3>
    {active.items.length>0&&<div className="button-row"><Button disabled={busy||isOffline} onClick={()=>void refresh()}>{busy?"Memuat…":preview?"Refresh rute":"Muat pratinjau rute"}</Button></div>}
    {isOffline?<StatusLabel tone="warning">Sedang offline. Pratinjau memerlukan koneksi; jadwal tetap tersedia.</StatusLabel>:busy?<p role="status">Memeriksa rute fixture…</p>:error?<p role="alert">{error}</p>:null}
    {!active.items.length?<p>Hari fleksibel — tidak perlu rute.</p>:preview&&!isOffline?<div className="stack">
      <StatusLabel tone={preview.status==="fixture_only"?"info":"warning"}>{preview.status==="fixture_only"?"Estimasi fixture":preview.status==="partial"?"Sebagian waktu tempuh belum diketahui":"Waktu tempuh belum diketahui"}</StatusLabel>
      <ol className="route-schematic" aria-label="Urutan titik rute">{preview.stops.map((s,i)=><li key={s.sequenceNo}>
        <div className="route-node"><span className="route-pin" aria-hidden="true">{s.kind==="start"?"A":s.kind==="end"?"B":s.sequenceNo}</span><div><strong>{s.label}</strong><p className="text-muted">{s.kind==="start"?"Titik awal":s.kind==="end"?"Titik akhir":"Kunjungan "+s.sequenceNo}</p></div></div>
        {i<preview.legs.length&&<p className="route-leg">{preview.legs[i].durationSeconds===null?"Waktu tempuh belum diketahui":"Durasi fixture: "+duration(preview.legs[i].durationSeconds!)}</p>}
      </li>)}</ol>
      <p className="text-muted">{preview.legs.every(l=>l.durationSeconds!==null)?"Total durasi perjalanan fixture: "+duration(preview.legs.reduce((sum,l)=>sum+(l.durationSeconds??0),0)):"Total waktu tempuh belum diketahui."}</p>
      </div>:<ol className="result-list" aria-label="Urutan kunjungan dari jadwal">{active.items.map(i=><li key={i.destinationId}>{names.get(i.destinationId)} — waktu tempuh belum diketahui</li>)}</ol>}
    <p className="text-muted">Navigasi Google Maps tidak tersedia untuk data fixture. Tidak ada peta eksternal atau lokasi pribadi yang dikirim.</p>
  </Card>;
}
