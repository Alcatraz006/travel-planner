"use client";
import {useEffect,useRef,useState} from "react";
import {ActionLink,Button,Card} from "@/components/ui/primitives";
import {WizardShell} from "@/components/layout/wizard-shell";
import {categories,regionDetail} from "@/features/discovery/catalog-client";
import type {Category} from "@/shared/contracts/generated";
import {defaultPreferences,localDateForDay,localPointSchema,planInput,preferencesSchema,windows,type LocalPoint,type Preferences} from "@/shared/contracts/setup";
import {readDraft,savePreferences,DraftError} from "./repository";
import {selectionReady} from "./selection";
import type {LocalDraft} from "./schema";
import {lookupPoint} from "./point-client";
const review=(id:string)=>"/trips/"+id+"/selection";
const clock=(minute:number)=>String(Math.floor(minute/60)).padStart(2,"0")+":"+String(minute%60).padStart(2,"0");
function parseClock(text:string){
  if(text==="24:00")return 1440;
  if(!/^([01]\d|2[0-3]):[0-5]\d$/.test(text))return NaN;
  const [h,m]=text.split(":").map(Number);return h*60+m;
}
function PointEditor({label,point,regionId,onChange,disabled}:{label:string;point:LocalPoint|null;regionId:string;onChange:(p:LocalPoint|null)=>void;disabled:boolean}){
  const [query,setQuery]=useState("");const [result,setResult]=useState<Awaited<ReturnType<typeof lookupPoint>>|null>(null);
  const [busy,setBusy]=useState(false);const [error,setError]=useState("");const controller=useRef<AbortController|null>(null);
  useEffect(()=>()=>controller.current?.abort(),[]);
  const local=localPointSchema.safeParse({kind:"area",label:query.trim()});
  async function search(){
    if(!local.success||busy)return;
    const c=new AbortController();controller.current=c;setBusy(true);setError("");setResult(null);
    try{const value=await lookupPoint(regionId,local.data.label,c.signal);if(!c.signal.aborted)setResult(value);}
    catch{if(!c.signal.aborted)setError("Pencarian lokal tidak tersedia. Anda dapat menyimpan label tanpa verifikasi.");}
    finally{if(!c.signal.aborted)setBusy(false);}
  }
  function pick(value:LocalPoint|null){onChange(value);setQuery("");setResult(null);setError("");}
  return <Card>
    <h2>{label} (opsional)</h2>
    <p role="status">{point?point.label+(point.kind==="venue"?" — referensi venue, rute belum diverifikasi":" — titik belum diverifikasi"):"Belum ditentukan"}</p>
    <label className="field">{label} — cari atau tulis label<input value={query} maxLength={160} disabled={busy||disabled} onChange={e=>{setQuery(e.target.value);setResult(null);setError("");}}/></label>
    <div className="button-row">
      <Button variant="secondary" disabled={!local.success||busy||disabled} onClick={()=>void search()}>{busy?"Mencari…":"Cari di katalog lokal"}</Button>
      <Button variant="secondary" disabled={!local.success||busy||disabled} onClick={()=>{if(local.success)pick(local.data);}}>Gunakan label tanpa verifikasi</Button>
      {point&&<Button variant="secondary" disabled={busy||disabled} onClick={()=>pick(null)}>Kosongkan {label.toLowerCase()}</Button>}
    </div>
    {error&&<p role="alert">{error}</p>}
    {result&&<div className="stack">{result.warnings.map(w=><p key={w.code} role="status">{w.message}</p>)}
      {result.matches.map(m=><Button key={m.point.kind==="venue"?m.point.venueId:m.displayLabel} variant="secondary" disabled={disabled} onClick={()=>pick(m.point)}>Pilih {m.displayLabel} — {m.status==="resolved"?"venue lokal":"wilayah belum terverifikasi"}</Button>)}
    </div>}
  </Card>;
}
function SetupForm({initial}:{initial:LocalDraft}){
  const [draft,setDraft]=useState(initial);const [prefs,setPrefs]=useState(initial.preferences??defaultPreferences());
  const [start,setStart]=useState(clock(prefs.dailyStartMinute));const [end,setEnd]=useState(clock(prefs.dailyEndMinute));
  const [days,setDays]=useState(String(prefs.days));const [tz,setTz]=useState<string|null>(null);const [catalog,setCatalog]=useState<Category[]|null>(null);
  const [busy,setBusy]=useState(false);const [status,setStatus]=useState("");const [error,setError]=useState("");
  useEffect(()=>{const c=new AbortController();void regionDetail(initial.regionId,c.signal).then(r=>{if(!c.signal.aborted&&r.supported)setTz(r.timeZone);},()=>{});void categories(c.signal).then(r=>{if(!c.signal.aborted)setCatalog(r.items);},()=>{});return()=>c.abort();},[initial.regionId]);
  function edit(patch:Partial<Preferences>){setPrefs(p=>({...p,...patch}));setStatus("");setError("");}
  function pace(value:Preferences["pace"]){edit({pace:value});setStart(clock(windows[value][0]));setEnd(clock(windows[value][1]));}
  function toggle(id:string){edit({interests:prefs.interests.includes(id)?prefs.interests.filter(x=>x!==id):[...prefs.interests,id]});}
  const proposed={...prefs,days:Number(days),dailyStartMinute:parseClock(start),dailyEndMinute:parseClock(end)};
  const parsed=preferencesSchema.safeParse(proposed);
  const endDate=localDateForDay(prefs.startDate,Number(days));
  async function save(){
    setError("");setStatus("");
    if(!parsed.success||!planInput({...draft,preferences:parsed.data})||(prefs.startDate!==null&&endDate===null)){setError("Periksa durasi 1–7 hari, tanggal, dan jam selesai setelah jam mulai (maksimal 24:00).");return;}
    setBusy(true);
    try{const next=await savePreferences(draft.draftId,draft.localVersion,parsed.data);setDraft(next);setStatus("Preferensi tersimpan di perangkat.");}
    catch(e){setError(e instanceof DraftError&&e.code==="CONFLICT"?"Draf berubah di tab lain. Muat ulang sebelum menyimpan kembali.":"Preferensi tidak dapat disimpan. Draf sebelumnya tetap aman.");}
    finally{setBusy(false);}
  }
  const modifyClock=(set:(v:string)=>void,value:string)=>{set(value);setStatus("");setError("");};
  return <WizardShell step={4} total={4} backHref={review(draft.draftId)} actions={<><Button disabled={busy} type="submit" form="trip-setup">{busy?"Menyimpan…":"Simpan preferensi"}</Button><Button disabled>Buat itinerary</Button></>}>
    <form id="trip-setup" className="stack" noValidate onSubmit={e=>{e.preventDefault();void save();}}>
      <h1>Pengaturan perjalanan</h1>
      <p>{draft.regionName} · {tz??"Zona waktu tujuan belum tersedia"} · {draft.mode==="manual"?"Pilih sendiri":"Buatkan untuk saya"}</p>
      <p className="text-muted">Tanggal dan jam mengikuti kalender wilayah tujuan, bukan zona waktu perangkat. Lokasi disimpan privat di browser ini. Pencarian hanya jika Anda menekan tombol cari; tidak memakai GPS atau penyedia berbayar.</p>
      <Card><h2>Durasi dan tanggal</h2>
        <label className="field">Jumlah hari (1–7)<input type="number" min={1} max={7} step={1} value={days} disabled={busy} onChange={e=>modifyClock(setDays,e.target.value)}/></label>
        <label className="field">Tanggal mulai (opsional)<input type="date" value={prefs.startDate??""} disabled={busy} onChange={e=>edit({startDate:e.target.value||null})}/></label>
        <p>{endDate?"Tanggal terakhir: "+endDate:"Tanpa tanggal, jadwal bersifat fleksibel."}</p>
      </Card>
      <Card><h2>Waktu dan transportasi</h2>
        <div className="field"><label htmlFor="trip-transport">Transportasi</label><select id="trip-transport" value="car" disabled={busy} onChange={()=>{}}><option value="car">Mobil</option></select></div>
        <div className="field"><label htmlFor="trip-pace">Pace</label><select id="trip-pace" value={prefs.pace} disabled={busy} onChange={e=>{const value=e.target.value;if(value==="relaxed"||value==="balanced"||value==="packed")pace(value);}}><option value="relaxed">Santai</option><option value="balanced">Seimbang</option><option value="packed">Padat</option></select></div>
        <p className="text-muted">Mengubah pace menerapkan ulang rentang waktu default; Anda dapat mengeditnya.</p>
        <label className="field">Jam mulai (HH:mm)<input value={start} maxLength={5} disabled={busy} onChange={e=>modifyClock(setStart,e.target.value)}/></label>
        <label className="field">Jam selesai (HH:mm)<input value={end} maxLength={5} disabled={busy} onChange={e=>modifyClock(setEnd,e.target.value)}/></label>
      </Card>
      <PointEditor label="Titik awal" point={prefs.startPoint} regionId={draft.regionId} onChange={p=>edit({startPoint:p})} disabled={busy}/>
      <PointEditor label="Titik akhir" point={prefs.endPoint} regionId={draft.regionId} onChange={p=>edit({endPoint:p})} disabled={busy}/>
      {draft.mode==="auto"&&<Card><h2>Minat (opsional)</h2>
        {catalog===null?<p>Daftar minat belum tersedia; pilihan tersimpan tidak dihapus.</p>:catalog.map(c=><label className="option" key={c.id}><input type="checkbox" checked={prefs.interests.includes(c.id)} disabled={busy||(!prefs.interests.includes(c.id)&&prefs.interests.length>=20)} onChange={()=>toggle(c.id)}/>{c.name}</label>)}
        <p className="text-muted">Jika kosong, rekomendasi umum digunakan saat engine tersedia.</p>
      </Card>}
      <Card><h2>Ringkasan pilihan</h2><p>{draft.selectedIds.length} destinasi · {draft.requiredIds.length} wajib dikunjungi</p><ActionLink href={review(draft.draftId)} variant="secondary">Ubah pilihan dan tempat wajib</ActionLink>
        <p>Pilihan wajib adalah preferensi, bukan jaminan jadwal. Generasi dari katalog belum tersedia.</p>
        {process.env.NODE_ENV==="development"&&draft.mode!==null&&<><p>Uji demo Bali tiga hari dengan fixture terpisah. Draf Anda tidak digunakan atau diubah.</p><ActionLink href={"/trips/"+draft.draftId+"/generating"} variant="secondary">{draft.mode==="auto"?"Buka demo Plan for Me":"Buka demo itinerary Bali"}</ActionLink></>}
      </Card>
      {error&&<p role="alert">{error}</p>}{status&&<p role="status">{status}</p>}
    </form>
  </WizardShell>;
}
export function SetupScreen({id}:{id:string}){
  const [state,setState]=useState<LocalDraft|null|undefined>(undefined);const [error,setError]=useState(false);
  useEffect(()=>{let active=true;void readDraft(id).then(d=>{if(active)setState(d);},()=>{if(active){setError(true);setState(null);}});return()=>{active=false;};},[id]);
  if(state&&selectionReady(state))return <SetupForm initial={state}/>;
  return <WizardShell step={4} total={4} backHref={review(id)} actions={<Button disabled>Simpan preferensi</Button>}>
    <h1>Pengaturan perjalanan</h1>{state===undefined?<p role="status">Memuat draf…</p>:error?<p role="alert">Draf tidak dapat diakses.</p>:!state?<p>Draf tidak ditemukan.</p>:<p>Lengkapi pilihan metode dan destinasi dahulu.</p>}<ActionLink href={review(id)}>Kembali ke pilihan</ActionLink>
  </WizardShell>;
}
