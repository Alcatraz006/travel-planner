"use client";
import { useEffect,useState,useCallback } from "react";
import { ActionLink,Button,Card } from "@/components/ui/primitives";
import { WizardShell } from "@/components/layout/wizard-shell";
import { categories,destinations,destinationDetail,type Filters,queryString } from "@/features/discovery/catalog-client";
import type { Category,DestinationCard } from "@/shared/contracts/generated";
import { DraftError,readDraft,readRegionDraft,setSelection,startDraft } from "./repository";
import { MAX_SELECTIONS,selectionReady,type SelectionAction } from "./selection";
import type { LocalDraft } from "./schema";

export const methodPath=(id:string)=>"/trips/"+id+"/method";
export const placesPath=(id:string)=>"/trips/"+id+"/places";
export const reviewPath=(id:string)=>"/trips/"+id+"/selection";
function message(e:unknown){
  const code=e instanceof DraftError?e.code:"STORAGE_UNAVAILABLE";
  return code==="LIMIT"?"Maksimal 20 destinasi. Hapus satu pilihan dahulu.":code==="CONFLICT"?"Draf berubah di tab lain. Muat ulang pilihan.":code==="MISSING"?"Draf tidak ditemukan.":code==="WRONG_REGION"?"Destinasi tidak termasuk wilayah draf.":"Draf tidak dapat diakses. Coba muat ulang.";
}
type State={loading:true}|{loading:false;draft:LocalDraft|null};
function useSelection(regionId:string,id?:string,regionName?:string){
  const [state,setState]=useState<State>({loading:true});const [busy,setBusy]=useState(false);const [error,setError]=useState("");const [attempt,setAttempt]=useState(0);
  useEffect(()=>{
    let active=true;
    (id?readDraft(id):readRegionDraft(regionId)).then(draft=>{if(active)setState({loading:false,draft});},e=>{if(active){setError(message(e));setState({loading:false,draft:null});}});
    return()=>{active=false;};
  },[regionId,id,attempt]);
  const reload=()=>{setError("");setState({loading:true});setAttempt(n=>n+1);};
  async function update(action:SelectionAction){
    if(state.loading||busy||error)return;
    setBusy(true);
    try{
      const draft=state.draft??(!id&&regionName&&action.type==="add"?await startDraft({id:regionId,name:regionName}):null);
      if(!draft)throw new DraftError("MISSING");
      const next=await setSelection(draft.draftId,draft.localVersion,id?draft.regionId:regionId,action);
      setState({loading:false,draft:next});
    }catch(e){setError(message(e));}finally{setBusy(false);}
  }
  return {state,busy,error,reload,update};
}
type SelectionState=ReturnType<typeof useSelection>;
function ErrorPanel({selection:s}:{selection:SelectionState}){return s.error?<Card><p role="alert">{s.error}</p><Button onClick={s.reload}>Muat ulang pilihan</Button></Card>:null;}
export function SaveButton({item,selection:s}:{item:DestinationCard;selection:SelectionState}){
  const selected=!s.state.loading&&!!s.state.draft?.selectedIds.includes(item.id);
  return <Button variant={selected?"secondary":"primary"} aria-pressed={selected} disabled={s.state.loading||s.busy||Boolean(s.error)} onClick={()=>void s.update({type:selected?"remove":"add",id:item.id})}>{selected?"Hapus ":"Simpan "}{item.name}</Button>;
}
export function RegionSelection({region,items,children}:{region:{id:string;name:string};items:DestinationCard[];children?:(render:(item:DestinationCard)=>React.ReactNode)=>React.ReactNode}){
  const s=useSelection(region.id,undefined,region.name);
  const draft=s.state.loading?null:s.state.draft;
  return <div className="stack">
    <ErrorPanel selection={s}/>
    {children?children(item=><SaveButton item={item} selection={s}/>):items.map(item=><SaveButton key={item.id} item={item} selection={s}/>)}
    {draft&&<div className="button-row"><p role="status">{draft.selectedIds.length} / 20 destinasi dipilih</p><ActionLink href={reviewPath(draft.draftId)}>Tinjau pilihan</ActionLink></div>}
  </div>;
}
function useCatalog(draft:LocalDraft|null,filters:Filters){
  const [data,setData]=useState<{items:DestinationCard[];categories:Category[];cursor:string|null}|null>(null);
  const [error,setError]=useState(false);
  const [attempt,setAttempt]=useState(0);
  const region=draft?.regionId;
  useEffect(()=>{if(!region)return;const c=new AbortController();
    Promise.all([destinations(region,filters,c.signal),categories(c.signal)]).then(([p,cat])=>{
      if(c.signal.aborted)return;
      if(p.items.some(x=>x.regionId!==region)){setError(true);return;}
      setData({items:p.items,categories:cat.items,cursor:p.nextCursor});
    },()=>{if(!c.signal.aborted)setError(true);});
    return()=>c.abort();
  },[region,filters,attempt]);
  return {data,error,retry:()=>{setError(false);setData(null);setAttempt(n=>n+1);}};
}
export function PlacesScreen({id,filters}:{id:string;filters:Filters}){
  const s=useSelection("",id);const draft=s.state.loading?null:s.state.draft;
  const {data,error,retry}=useCatalog(draft,filters);
  return <WizardShell step={2} total={4} backHref={methodPath(id)} actions={<>{draft&&<p role="status">{draft.selectedIds.length} / {MAX_SELECTIONS} dipilih</p>}{draft&&selectionReady(draft)?<ActionLink href={reviewPath(id)}>Tinjau pilihan</ActionLink>:<Button disabled>Tinjau pilihan</Button>}</>}>
    <div className="stack"><h1>Pilih destinasi</h1><ErrorPanel selection={s}/>
      {s.state.loading?<p role="status">Memuat draf…</p>:!draft?<p>Draf tidak ditemukan.</p>:!draft.mode?<Card><p>Pilih metode terlebih dahulu.</p><ActionLink href={methodPath(id)}>Pilih metode</ActionLink></Card>:<>
        <p>{draft.regionName} · {draft.mode==="manual"?"Pilih sendiri":"Buatkan untuk saya"}</p>
        {error?<Card><p role="alert">Katalog belum tersedia. Pilihan yang tersimpan tidak dihapus.</p><Button onClick={retry}>Coba lagi</Button><ActionLink href={reviewPath(id)}>Lihat shortlist lokal</ActionLink></Card>:!data?<p role="status">Memuat katalog…</p>:<>
          <form action={placesPath(id)} className="discovery-search"><label className="field">Cari destinasi<input name="q" defaultValue={filters.q} maxLength={100}/></label><label className="field">Kategori<select name="categoryId" defaultValue={filters.categoryId}><option value="">Semua kategori</option>{data.categories.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></label><Button type="submit">Cari</Button></form>
          <div><ActionLink variant="secondary" href={placesPath(id)}>Reset filter</ActionLink></div>
          {data.items.length===0?<p>Tidak ada destinasi yang cocok.</p>:<div className="stack">{data.items.map(item=><Card key={item.id}><h2>{item.name}</h2><p>{item.categories.map(c=>c.name).join(" · ")}</p><div className="button-row"><SaveButton item={item} selection={s}/><ActionLink variant="secondary" href={"/regions/"+draft.regionId+"/places/"+item.id+"?"+new URLSearchParams({...Object.fromEntries(new URLSearchParams(queryString(filters))),draftId:id})}>Detail {item.name}</ActionLink></div></Card>)}</div>}
          {data.cursor&&<ActionLink href={placesPath(id)+queryString({...filters,cursor:data.cursor})}>Halaman berikutnya</ActionLink>}
        </>}
        {draft.mode==="manual"&&draft.selectedIds.length===0&&<p>Pilih minimal satu destinasi untuk melanjutkan.</p>}
      </>}
    </div>
  </WizardShell>;
}
export function ReviewScreen({id}:{id:string}){
  const s=useSelection("",id);const draft=s.state.loading?null:s.state.draft;
  const [names,setNames]=useState<Record<string,string>>({});const [loaded,setLoaded]=useState(false);
  const ids=draft?.selectedIds.join(",")??"",region=draft?.regionId;
  const readNames=useCallback(async(signal:AbortSignal)=>{
    if(!region)return {};
    const rows=await Promise.all(ids.split(",").filter(Boolean).map(async id=>{try{const {place}=await destinationDetail(region,id,signal);return [id,place.name] as const;}catch{return [id,""] as const;}}));
    return Object.fromEntries(rows);
  },[ids,region]);
  useEffect(()=>{const c=new AbortController();void readNames(c.signal).then(rows=>{if(!c.signal.aborted){setNames(rows);setLoaded(true);}});return()=>c.abort();},[readNames]);
  const ready=!!draft&&selectionReady(draft);
  return <WizardShell step={3} total={4} backHref={placesPath(id)} actions={<><ActionLink variant="secondary" href={placesPath(id)}>Tambah destinasi</ActionLink>{ready&&!s.busy&&!s.error?<ActionLink href={"/trips/"+id+"/setup"}>Lanjut ke preferensi</ActionLink>:<Button disabled>Lanjut ke preferensi</Button>}</>}>
    <div className="stack"><h1>Pilihan destinasi</h1><ErrorPanel selection={s}/>
      {s.state.loading?<p>Memuat draf…</p>:!draft?<p>Draf tidak ditemukan.</p>:<>
        <p role="status">{draft.selectedIds.length} / 20 destinasi dipilih</p>
        <p>{draft.regionName} · <ActionLink variant="secondary" href={methodPath(id)}>Ubah metode</ActionLink></p>
        <p className="text-muted">Prioritas 1 paling tinggi, 0 tidak ditentukan. Wajib berarti diprioritaskan; bukan jaminan dapat dijadwalkan.</p>
        {draft.selectedIds.length===0?<Card><p>Belum ada pilihan.</p></Card>:draft.selectedIds.map((id,index)=><Card key={id}>
          <h2>{names[id]||(!loaded?"Memuat nama…":"Destinasi belum tersedia "+(index+1))}</h2>
          {!names[id]&&loaded&&<p className="text-muted">Pilihan tetap disimpan; nama belum dapat diverifikasi saat ini.</p>}
          <label className="option"><input type="checkbox" checked={draft.requiredIds.includes(id)} disabled={s.busy||!!s.error} onChange={e=>void s.update({type:"required",id,value:e.target.checked})}/>Wajib dikunjungi</label>
          <label className="field">Prioritas<select value={draft.priorities[id]??0} disabled={s.busy||!!s.error} onChange={e=>void s.update({type:"priority",id,value:Number(e.target.value)})}><option value="0">0 — Tidak ditentukan</option>{Array.from({length:20},(_,i)=><option key={i+1} value={i+1}>{i+1}</option>)}</select></label>
          <Button variant="secondary" disabled={s.busy||!!s.error} onClick={()=>void s.update({type:"remove",id})}>Hapus pilihan</Button>
        </Card>)}
        <p role="status">{s.busy?"Menyimpan…":ready?"Pilihan siap ditinjau. Lanjutkan ke pengaturan perjalanan.":draft.mode===null?"Pilih metode terlebih dahulu.":"Pilih minimal satu destinasi untuk metode manual."}</p>
      </>}
    </div>
  </WizardShell>;
}
