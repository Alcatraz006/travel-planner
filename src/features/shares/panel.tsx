"use client";
import {useCallback,useEffect,useRef,useState} from "react";
import {Button,Card} from "../../components/ui/primitives";
import {createShare,listShares,revokeShare} from "../trips/client";
import {previewShare} from "../../shared/contracts/share-fixture";
import type {Revision,ShareCreate,ShareSummary} from "../../shared/contracts/generated";
const time=(m:number)=>String(Math.floor(m/60)).padStart(2,"0")+":"+String(m%60).padStart(2,"0");
export function SharePanel({tripId,revision,disabled}:{tripId:string;revision:Revision;disabled:boolean}){
  const [open,setOpen]=useState(false),[times,setTimes]=useState(false),[days,setDays]=useState(1),[confirmed,setConfirmed]=useState(false),[busy,setBusy]=useState(false),[message,setMessage]=useState(""),[links,setLinks]=useState<ShareSummary[]>([]),[cursor,setCursor]=useState<string|null>(null),[url,setUrl]=useState<string|null>(null),[revokeId,setRevokeId]=useState<string|null>(null);
  const pending=useRef<{key:string;body:ShareCreate}|null>(null),serial=useRef(false),epoch=useRef(0);
  const preview=previewShare(revision,times);
  const invalidate=useCallback(()=>{epoch.current++;},[]);
  useEffect(()=>invalidate,[invalidate]);
  async function act(fn:(current:()=>boolean)=>Promise<void>){
    if(serial.current)return;serial.current=true;const ticket=++epoch.current;setBusy(true);setMessage("");
    const current=()=>ticket===epoch.current;
    try{await fn(current);}catch{if(current()){setUrl(null);setLinks([]);setMessage("Permintaan tidak berhasil. Periksa sesi dan coba lagi.");}}finally{if(current()){setBusy(false);serial.current=false;}}
  }
  async function refresh(current:()=>boolean,next?:string){
    const page=await listShares(tripId,next);if(!current())return;
    setLinks(v=>next?[...v,...page.items]:page.items);setCursor(page.nextCursor);
  }
  function reset(){setConfirmed(false);setUrl(null);pending.current=null;}
  return <Card className="stack share-panel">
    <h3>Bagikan revisi tetap</h3>
    {!open?<Button variant="secondary" disabled={disabled} onClick={()=>{setOpen(true);void act(c=>refresh(c));}}>Kelola tautan berbagi</Button>:<>
      <p>Revisi {revision.version} · mock lokal. Perubahan perjalanan tidak mengubah tautan yang sudah dibuat.</p>
      {message&&<p role="status">{message}</p>}
      <Button variant="secondary" disabled={busy||disabled} onClick={()=>{reset();setOpen(false);setLinks([]);setCursor(null);}}>Tutup berbagi</Button>
      {preview&&<>
        <h4>Pratinjau yang akan dilihat penerima</h4>
        <label className="option"><input type="checkbox" checked={times} disabled={busy||disabled} onChange={e=>{setTimes(e.target.checked);reset();}}/> Sertakan perkiraan waktu dan durasi (WITA)</label>
        <label className="field">Masa berlaku<select value={days} disabled={busy||disabled} onChange={e=>{setDays(Number(e.target.value));reset();}}><option value={1}>24 jam</option><option value={3}>3 hari</option><option value={7}>7 hari</option></select></label>
        <section className="stack share-preview"><h4>{preview.title}</h4><p>{preview.regionName} · {preview.days.length} hari</p><p>{preview.notice}</p>{preview.isPartial&&<p>Itinerary sebagian; tidak semua destinasi terjadwal.</p>}{preview.days.map(d=><section key={d.dayIndex}><h5>Hari {d.dayIndex}</h5>{d.flexible?<p>Hari fleksibel</p>:<ol>{d.items.map(i=><li key={i.sequenceNo}>{i.name}{i.startMinute!==null&&i.visitMinutes!==null?" · "+time(i.startMinute)+" WITA · "+i.visitMinutes+" menit":""}</li>)}</ol>}</section>)}</section>
        <p>Judul revisi dapat mengandung informasi pribadi. Tanggal perjalanan, alamat, lokasi privat, informasi akun dan data rute tidak ditampilkan. Siapa pun yang memiliki tautan dapat membacanya selama masih aktif; pencabutan tidak menghapus salinan yang sudah dibuat.</p>
        <label className="option"><input type="checkbox" checked={confirmed} disabled={busy||disabled} onChange={e=>setConfirmed(e.target.checked)}/> Saya telah memeriksa pratinjau dan mengizinkan berbagi revisi ini.</label>
        <Button disabled={!confirmed||busy||disabled} onClick={()=>void act(async current=>{
          // Same request/key retained on transport failure; explicit success consumes it.
          pending.current??={key:crypto.randomUUID(),body:{revisionId:revision.id,includeTimes:times,expiresAt:new Date(Date.now()+days*86400000).toISOString()}};
          const {key,body}=pending.current,result=await createShare(tripId,body,key);if(!current())return;
          pending.current=null;setConfirmed(false);
          const safe=result.url&&new URL(result.url).origin===location.origin&&/^\/share\/[A-Za-z0-9_-]{43}$/.test(new URL(result.url).pathname)?result.url:null;
          setUrl(safe);setMessage(result.replayed?"Tautan sudah dibuat; URL tidak dapat ditampilkan ulang. Cabut lalu buat tautan baru jika diperlukan.":safe?"Tautan dibuat. Salin sekarang.":"Tautan dibuat; URL tidak tersedia. Cabut lalu buat tautan baru.");
          await refresh(current);
        })}>Buat tautan fixture</Button>
        {url&&<div className="stack"><label className="field">Tautan sekali tampil<input readOnly value={url}/></label><Button variant="secondary" onClick={()=>void navigator.clipboard.writeText(url).then(()=>setMessage("Tautan disalin."),()=>setMessage("Salin tautan secara manual."))}>Salin tautan</Button><Button variant="secondary" onClick={()=>setUrl(null)}>Sembunyikan URL</Button></div>}
      </>}
      {!preview&&<p>Revisi ini tidak dapat dibagikan.</p>}
      <h4>Riwayat tautan</h4>
      <Button variant="secondary" disabled={busy||disabled} onClick={()=>{setUrl(null);void act(c=>refresh(c));}}>Muat ulang tautan</Button>
      {links.length===0&&<p>Belum ada tautan yang ditampilkan.</p>}
      {links.map(l=><section key={l.id} className="stack share-link"><p>{l.revisionId===revision.id?"Revisi "+revision.version:"Revisi lain"} · {l.status==="active"?"Aktif":l.status==="revoked"?"Dicabut":"Kedaluwarsa"}</p><p>Berlaku sampai {l.expiresAt?new Date(l.expiresAt).toLocaleString("id-ID",{timeZone:"Asia/Makassar"})+" WITA":"—"}</p>{l.status==="active"&&(revokeId===l.id?<><p>Cabut akses tautan ini?</p><Button disabled={busy||disabled} onClick={()=>void act(async current=>{await revokeShare(tripId,l.id,crypto.randomUUID());if(current()){setUrl(null);setRevokeId(null);setMessage("Tautan dicabut.");await refresh(current);}})}>Ya, cabut tautan</Button><Button variant="secondary" disabled={busy} onClick={()=>setRevokeId(null)}>Batal</Button></>:<Button variant="secondary" disabled={busy||disabled} onClick={()=>setRevokeId(l.id)}>Cabut tautan</Button>)}</section>)}
      {cursor&&<Button variant="secondary" disabled={busy||disabled} onClick={()=>void act(c=>refresh(c,cursor))}>Muat tautan lainnya</Button>}
    </>}
  </Card>;
}
