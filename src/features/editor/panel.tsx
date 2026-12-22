"use client";
import {useEffect,useRef,useState} from "react";
import {Button,Card,StatusLabel} from "@/components/ui/primitives";
import type {EditorChoice} from "@/shared/contracts/edit-fixture";
import type {Generation,GenerationRequest,Proposal} from "@/shared/contracts/generated";
import {cancel,generationMessage,pending,poll,pollDelay,submit,type Tracking} from "../generation/client";
import {canAcceptEdit,editDifferences,initialDraft,makeEditRequest,type EditorRow} from "./model";
const format=(m:number)=>String(Math.floor(m/60)).padStart(2,"0")+":"+String(m%60).padStart(2,"0");
function Snapshot({proposal:p}:{proposal:Proposal}){
  const names=new Map(p.candidates.map(c=>[c.destinationId,c.name]));
  return <div className="stack">{p.days.map(d=><div key={d.dayIndex}><h4>Hari {d.dayIndex}</h4>{d.items.length?<ol className="result-list">{d.items.map(i=><li key={i.destinationId}>{names.get(i.destinationId)} · {format(i.startMinute)} · {i.visitMinutes} menit{i.locked?" · Terkunci":""}</li>)}</ol>:<p>Hari fleksibel</p>}</div>)}<p>Belum terjadwal: {p.unplaced.length}</p>{p.unplaced.map(u=><p key={u.destinationId}>{names.get(u.destinationId)} — {u.reasonCodes.join(", ")}</p>)}</div>;
}
export function EditorPanel({baseId,proposal,catalog,onClose,onAccept}:{baseId:string;proposal:Proposal;catalog:readonly EditorChoice[];onClose:()=>void;onAccept:(job:Generation)=>void}){
  const [draft,setDraft]=useState(()=>initialDraft(proposal)),[job,setJob]=useState<Generation|null>(null),[request,setRequest]=useState<GenerationRequest|null>(null),[track,setTrack]=useState<Tracking|null>(null);
  const [busy,setBusy]=useState(false),[error,setError]=useState(""),[ack,setAck]=useState(false),[confirmRemove,setConfirmRemove]=useState<string|null>(null),[addId,setAddId]=useState("");
  const op=useRef<AbortController|null>(null),locked=useRef(false);
  useEffect(()=>()=>op.current?.abort(),[]);
  useEffect(()=>{
    if(!track?.id||!request||!job||!pending(job)||busy||error)return;
    const c=new AbortController();
    const timer=setTimeout(()=>{void poll(track,request,c.signal).then(g=>{if(!c.signal.aborted&&!locked.current)setJob(g);},e=>{if(!c.signal.aborted)setError(generationMessage(e));});},pollDelay(job));
    return()=>{clearTimeout(timer);c.abort();};
  },[track,request,job,busy,error]);
  const names=new Map(catalog.map(c=>[c.destinationId,c])),editing=!!track||busy;
  function change(id:string,patch:Partial<EditorRow>){setDraft(d=>({...d,rows:d.rows.map(r=>r.destinationId===id?{...r,...patch}:r)}));}
  function move(id:string,direction:-1|1){
    setDraft(d=>{const i=d.rows.findIndex(r=>r.destinationId===id),r=d.rows[i];if(r.locked||r.dayIndex===null)return d;
      const peer=d.rows.map((v,index)=>({v,index})).filter(x=>x.v.dayIndex===r.dayIndex),pos=peer.findIndex(x=>x.index===i),other=peer[pos+direction];
      if(!other||other.v.locked)return d;
      const rows=[...d.rows];[rows[i],rows[other.index]]=[rows[other.index],rows[i]];
      return {...d,rows};});
  }
  async function preview(retry=false){
    if(locked.current)return;
    let q=request,t=track;
    try{if(!retry){q=makeEditRequest(baseId,proposal,draft,catalog);t={id:null,key:crypto.randomUUID(),scenario:"bali"};setRequest(q);setTrack(t);setJob(null);setAck(false);}}
    catch(e){setError(e instanceof Error?e.message:"Edit tidak valid.");return;}
    if(!q||!t)return;locked.current=true;setBusy(true);setError("");const c=new AbortController();op.current=c;
    try{const g=await submit(t,q,c.signal);if(!c.signal.aborted){setTrack({...t,id:g.id});setJob(g);}}
    catch(e){if(!c.signal.aborted)setError(generationMessage(e));}
    finally{if(!c.signal.aborted){locked.current=false;setBusy(false);}}
  }
  async function discard(){
    if(locked.current)return;
    if(job&&pending(job)&&track&&request){locked.current=true;setBusy(true);setError("");const c=new AbortController();op.current=c;
      try{const g=await cancel(track,request,c.signal);if(!c.signal.aborted)setJob(g);}
      catch(e){if(!c.signal.aborted)setError(generationMessage(e));}
      finally{if(!c.signal.aborted){locked.current=false;setBusy(false);}}
      return;
    }
    onClose();
  }
  const available=catalog.filter(c=>!draft.rows.some(r=>r.destinationId===c.destinationId));
  return <Card className="editor-panel"><h2>Edit itinerary fixture</h2><p>Jadwal awal tidak berubah sebelum Anda memilih “Gunakan pratinjau”. Perubahan hanya untuk sesi demo, bukan penyimpanan permanen.</p>
    {proposal.input.mode==="auto"&&<StatusLabel>Pratinjau edit menggunakan daftar kandidat rekomendasi yang sudah ditinjau sebagai pilihan manual, tanpa menambah rekomendasi otomatis.</StatusLabel>}
    <fieldset disabled={editing} className="stack"><legend>Ubah aktivitas</legend>
      {draft.rows.map(r=>{
        const c=names.get(r.destinationId)!,original=proposal.candidates.find(x=>x.destinationId===r.destinationId),id=r.destinationId;
        return <div className="editor-row stack" key={id}><h3>{c.name}{original?.required?" · Wajib":""}</h3>
          <div className="editor-fields"><label className="field">Hari {c.name}<select value={r.dayIndex??""} disabled={r.locked} onChange={e=>change(id,{dayIndex:e.target.value?Number(e.target.value):null})}>
            {proposal.unplaced.some(u=>u.destinationId===id)&&<option value="">Belum terjadwal</option>}{proposal.days.map(d=><option key={d.dayIndex} value={d.dayIndex}>Hari {d.dayIndex}</option>)}</select></label>
            <label className="field">Mulai {c.name}<input type="time" value={format(r.startMinute)} disabled={r.locked||r.dayIndex===null} onChange={e=>{const [h,m]=e.target.value.split(":").map(Number);if(Number.isFinite(h)&&Number.isFinite(m))change(id,{startMinute:h*60+m});}}/></label>
            <label className="field">Durasi {c.name} (menit)<input type="number" min={c.kind==="event"?c.visitMinutes:15} max={c.kind==="event"?c.visitMinutes:240} value={r.visitMinutes} disabled={r.locked||c.kind==="event"||r.dayIndex===null} onChange={e=>change(id,{visitMinutes:Number(e.target.value)})}/></label></div>
          {c.kind==="event"?<p className="text-muted">Durasi acara fixture tetap.</p>:<p className="text-muted">Durasi pilihan 15–240 menit, bukan fakta katalog atau jadwal nyata.</p>}
          <label className="option"><input type="checkbox" checked={r.locked} disabled={r.dayIndex===null&&!r.locked} onChange={e=>change(id,{locked:e.target.checked,preserveLock:false})}/>Kunci {c.name}</label>
          <div className="button-row"><Button variant="secondary" disabled={r.locked||r.dayIndex===null} onClick={()=>move(id,-1)}>Naikkan {c.name}</Button><Button variant="secondary" disabled={r.locked||r.dayIndex===null} onClick={()=>move(id,1)}>Turunkan {c.name}</Button>
          <Button variant="secondary" onClick={()=>{if(original?.required||r.locked){setConfirmRemove(id);return;}setDraft(d=>({...d,rows:d.rows.filter(v=>v.destinationId!==id)}));}}>Hapus {c.name}</Button></div>
          {confirmRemove===id&&<div className="stack"><StatusLabel tone="warning">Destinasi wajib atau terkunci. Konfirmasi penghapusan, termasuk melepas syarat dan kunci.</StatusLabel><div className="button-row"><Button onClick={()=>{setDraft(d=>({...d,rows:d.rows.filter(v=>v.destinationId!==id)}));setConfirmRemove(null);}}>Konfirmasi hapus {c.name}</Button><Button variant="secondary" onClick={()=>setConfirmRemove(null)}>Pertahankan</Button></div></div>}
        </div>;
      })}
      <label className="field">Tambah destinasi fixture<select value={addId} onChange={e=>setAddId(e.target.value)}><option value="">Pilih destinasi</option>{available.map(c=><option key={c.destinationId} value={c.destinationId}>{c.name}</option>)}</select></label>
      <Button disabled={!available.some(c=>c.destinationId===addId)} onClick={()=>{const c=available.find(c=>c.destinationId===addId);if(c){setDraft(d=>({...d,rows:[...d.rows,{destinationId:c.destinationId,dayIndex:1,startMinute:proposal.input.dailyStartMinute,visitMinutes:c.visitMinutes,locked:false}]}));setAddId("");}}}>Tambah destinasi</Button>
      <label className="option"><input type="checkbox" checked={draft.allowReschedule} onChange={e=>setDraft(d=>({...d,allowReschedule:e.target.checked}))}/>Izinkan pengaturan ulang jadwal jika diperlukan (kunci tetap dihormati)</label>
      <Button disabled={confirmRemove!==null} onClick={()=>void preview()}>Buat pratinjau perubahan</Button>
    </fieldset>
    {busy&&<p role="status">Memproses permintaan edit…</p>}
    {error&&<p role="alert">{error}</p>}
    {track&&!job&&error&&<Button onClick={()=>void preview(true)}>Lanjutkan permintaan edit yang sama</Button>}
    {job&&pending(job)&&<><p role="status">{job.cancelRequested?"Menunggu konfirmasi pembatalan":"Menunggu worker fixture"}</p>{error&&<Button onClick={()=>setError("")}>Periksa status edit lagi</Button>}</>}
    {job?.status==="failed"&&<StatusLabel tone="error">Pratinjau ditolak — {job.errorCode==="CONFLICT_REQUIRES_REVIEW"?"Konflik waktu atau kunci. Jadwal awal tetap.":"Input edit tidak valid. Jadwal awal tetap."}</StatusLabel>}
    {job?.status==="cancelled"&&<p role="status">Pratinjau dibatalkan. Jadwal awal tetap.</p>}
    {job?.result&&request&&<div className="stack"><h2>Review perubahan</h2><div className="editor-compare"><section><h3>Sebelum</h3><Snapshot proposal={proposal}/></section><section><h3>Sesudah</h3><Snapshot proposal={job.result}/></section></div>
      <h3>Ringkasan perubahan</h3>{editDifferences(proposal,job.result).length?<ul className="result-list">{editDifferences(proposal,job.result).map(d=><li key={d.id}>{d.name}: {d.changes.join("; ")}</li>)}</ul>:<p>Tidak ada perubahan jadwal.</p>}
      {job.result.warnings.map((w,i)=><StatusLabel key={i} tone={w.severity==="blocking"?"error":"warning"}>{w.code} — {w.message}</StatusLabel>)}
      {job.result.status==="partial"&&<label className="option"><input type="checkbox" checked={ack} onChange={e=>setAck(e.target.checked)}/>Saya memahami destinasi yang belum terjadwal dan peringatan.</label>}
      <Button disabled={!canAcceptEdit(job.result,request,ack)} onClick={()=>onAccept(job)}>Gunakan pratinjau</Button>
    </div>}
    {track&&job&&!pending(job)&&<Button variant="secondary" onClick={()=>{setJob(null);setTrack(null);setRequest(null);setError("");setAck(false);}}>Ubah lagi</Button>}
    <Button variant="secondary" disabled={busy||!!job?.cancelRequested&&pending(job)} onClick={()=>void discard()}>{job&&pending(job)?"Batalkan proses edit":"Batalkan edit"}</Button>
  </Card>;
}
