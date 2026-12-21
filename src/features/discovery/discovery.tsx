"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { RegionSelection } from "@/features/drafts/selection-ui";
import { StartDraft } from "@/features/drafts/draft-ui";
import { ActionLink, Button, Card, TextField } from "@/components/ui/primitives";
import type { Category, DestinationCard, Region } from "@/shared/contracts/generated";
import { categories, destinationDetail, destinations, DiscoveryError, type Filters, queryString, regionDetail, regions } from "./catalog-client";

type Resource<T> = { status:"loading" } | { status:"ready"; value:T } | { status:"error"; error:unknown };
function useResource<T>(load:(signal:AbortSignal)=>Promise<T>) {
  const [attempt,setAttempt] = useState(0);
  const [state,setState] = useState<Resource<T>>({status:"loading"});
  useEffect(()=>{
    const controller = new AbortController();
    load(controller.signal).then(value=>{ if(!controller.signal.aborted)setState({status:"ready",value}); },
      error=>{if(!controller.signal.aborted)setState({status:"error",error});});
    return ()=>controller.abort();
  },[load,attempt]);
  return { state, retry:()=>{setState({status:"loading"});setAttempt(n=>n+1);} };
}
function Loading() { return <div className="discovery-state" role="status" aria-live="polite"><span className="loading-line" aria-hidden="true"/>Memuat katalog…</div>; }
function Failure({error,retry,reset}:{error:unknown;retry:()=>void;reset:string}) {
  const code=error instanceof DiscoveryError?error.code:"NETWORK";
  const status=error instanceof DiscoveryError?error.status:0;
  const message=status===404?"Data tidak ditemukan atau tidak lagi tersedia.":code==="INVALID_CURSOR"?"Halaman pencarian kedaluwarsa. Mulai pencarian kembali.":status===400?"Parameter pencarian tidak valid.":status===429?"Terlalu banyak permintaan. Coba kembali nanti.":status===503?"Katalog belum tersedia pada mode ini.":status===0?"Koneksi tidak tersedia. Periksa jaringan dan coba lagi.":"Katalog tidak dapat dimuat. Coba kembali.";
  return <Card><p role="alert">{message}</p><div className="button-row"><Button onClick={retry}>Coba lagi</Button><ActionLink variant="secondary" href={reset}>Mulai ulang</ActionLink></div></Card>;
}
function SearchForm({ action, q, label, categories:choices, categoryId, home=false }:{ action:string;q:string;label:string;categories?:Category[];categoryId?:string;home?:boolean }) {
  return <form className={home?"discovery-search hero-search":"discovery-search"} action={action} method="get">
    <TextField id={home?"home-query":"catalog-query"} label={label} name="q" defaultValue={q} maxLength={100} placeholder={home?"Contoh: Bali":"Cari berdasarkan nama"}/>
    {choices&&<div className="field"><label htmlFor="catalog-category">Kategori</label><select id="catalog-category" name="categoryId" defaultValue={categoryId||""}><option value="">Semua kategori</option>{choices.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></div>}
    <Button type="submit">{home?"Cari wilayah":"Cari"}</Button>
  </form>;
}
function ImageStatus({type}:{type:"region"|"place"}) {
  return <div className={`catalog-cover catalog-cover-${type}`}><span>Foto belum tersedia</span></div>;
}
function RegionTile({item}:{item:Region}) {
  return <article className="catalog-tile">
    <ImageStatus type="region"/>
    <div className="catalog-tile-body"><h3>{item.name}</h3><p className="text-muted">{item.disambiguation}</p><p>{item.supported?"Wilayah pilot":"Belum didukung"}</p>
    {item.supported&&<Link className="tile-link" href={`/regions/${item.id}`}>Jelajahi {item.name} <span aria-hidden="true">→</span></Link>}</div>
  </article>;
}
function PageLinks({href,filters,nextCursor}:{href:string;filters:Filters;nextCursor:string|null}) {
  return <div className="button-row">{filters.cursor&&<ActionLink variant="secondary" href={href+queryString({...filters,cursor:""})}>Halaman awal</ActionLink>}{nextCursor&&<ActionLink variant="secondary" href={href+queryString({...filters,cursor:nextCursor})}>Halaman berikutnya</ActionLink>}</div>;
}
export function RegionListing({filters,home=false}:{filters:Filters;home?:boolean}) {
  const {q,categoryId,cursor}=filters;
  const load=useCallback((signal:AbortSignal)=>regions({q,categoryId,cursor},signal),[q,categoryId,cursor]);
  const {state,retry}=useResource(load);
  return <section className="stack" aria-labelledby="region-list-title">
    <h2 id="region-list-title">{home?"Wilayah pilot":"Wilayah yang tersedia"}</h2>
    {state.status==="loading"?<Loading/>:state.status==="error"?<Failure error={state.error} retry={retry} reset="/explore"/>:state.value.items.length===0?<Card><p role="status">Tidak ada wilayah yang cocok. Coba nama wilayah lain.</p><ActionLink variant="secondary" href="/explore">Lihat semua wilayah</ActionLink></Card>:
    <><div className="catalog-grid">{state.value.items.map(item=><RegionTile key={item.id} item={item}/>)}</div><PageLinks href="/explore" filters={filters} nextCursor={state.value.nextCursor}/></>}
  </section>;
}
export function HomeDiscovery() {
  return <div className="responsive-grid discovery-home">
    <section className="hero-panel stack grid-full discovery-hero">
      <h1>Travel Planner</h1><h2 className="display-heading">Jelajahi Indonesia.<br/>Rencanakan perjalananmu.</h2>
      <p className="text-muted">Temukan tempat yang ingin kamu kunjungi, lalu siapkan perjalanan sesuai caramu.</p>
      <SearchForm action="/explore" q="" label="Ke mana kamu ingin pergi?" home/>
      <div className="button-row"><ActionLink href="/planning-preview" variant="secondary">Lihat alur perencanaan</ActionLink></div>
      <p className="text-muted pilot-caption">Mode pengembangan: mock</p>
    </section>
    <div className="grid-full"><RegionListing filters={{q:"",categoryId:"",cursor:""}} home/></div>
    <Card className="grid-half"><h2>Pilih sendiri</h2><p className="text-muted">Jelajahi tempat yang kamu inginkan. Simpan pilihan ke draf lokal.</p><div><ActionLink href="/explore" variant="secondary">Jelajahi wilayah</ActionLink></div></Card>
    <Card className="grid-half"><h2>Buatkan untuk saya</h2><p className="text-muted">Pilih metode rekomendasi di draf lokal. Pembuatan itinerary belum aktif.</p><div><ActionLink href="/explore" variant="secondary">Pilih wilayah</ActionLink></div></Card>
  </div>;
}
export function ExploreDiscovery({filters}:{filters:Filters}) {
  return <div className="stack"><div className="stack"><h1>Jelajahi</h1><p className="text-muted">Katalog pilot Indonesia. Wilayah lain akan ditambahkan setelah kurasi.</p></div><SearchForm action="/explore" q={filters.q} label="Cari wilayah"/><RegionListing filters={filters}/></div>;
}
function DestinationTile({item,filters,save}:{item:DestinationCard;filters:Filters;save?:React.ReactNode}) {
  return <article className="catalog-tile"><ImageStatus type="place"/><div className="catalog-tile-body">
    <p className="category-label">{item.categories.map(c=>c.name).join(" · ")||"Destinasi"}</p><h3>{item.name}</h3>
    <p className="text-muted">{item.defaultVisitMinutes===null?"Durasi belum terverifikasi":`Estimasi ${item.defaultVisitMinutes} menit`}</p>
    {save}<Link className="tile-link" href={`/regions/${item.regionId}/places/${item.id}`+queryString(filters)}>Detail {item.name} <span aria-hidden="true">→</span></Link>
  </div></article>;
}
export function RegionDiscovery({id,filters}:{id:string;filters:Filters}) {
  const {q,categoryId,cursor}=filters;
  const href="/regions/"+encodeURIComponent(id);
  const load=useCallback(async(signal:AbortSignal)=>{
    const [area,choices,list]=await Promise.all([regionDetail(id,signal),categories(signal),destinations(id,{q,categoryId,cursor},signal)]);
    if(list.items.some(item=>item.regionId!==area.id))throw new DiscoveryError(502,"INVALID_RESPONSE");
    return {area,choices:choices.items,list};
  },[id,q,categoryId,cursor]);
  const {state,retry}=useResource(load);
  return <div className="stack"><div><ActionLink href="/explore" variant="secondary">← Kembali ke Jelajahi</ActionLink></div>
    {state.status==="loading"?<><h1>Detail wilayah</h1><Loading/></>:state.status==="error"?<><h1>Detail wilayah</h1><Failure error={state.error} retry={retry} reset={href}/></>:<>
      <section className="region-heading"><div className="stack"><h1 className="display-heading">{state.value.area.name}</h1><p className="text-muted">{state.value.area.disambiguation}</p><p>Zona waktu: {state.value.area.timeZone}</p><p className="text-muted">Mulai draf perjalanan tanpa akun.</p><div className="button-row"><StartDraft region={state.value.area}/></div></div><ImageStatus type="region"/></section>
      <h2>Destinasi di {state.value.area.name}</h2><SearchForm action={href} q={q} label="Cari destinasi" categories={state.value.choices} categoryId={categoryId}/>
      <div className="button-row"><ActionLink href={href} variant="secondary">Reset filter</ActionLink><p role="status" className="text-muted">{state.value.list.items.length} destinasi pada halaman ini</p></div>
      {state.value.list.items.length===0?<Card><p>Tidak ada destinasi yang cocok. Ubah pencarian atau kategori.</p></Card>:<RegionSelection region={state.value.area} items={state.value.list.items}>{render=><div className="catalog-grid">{state.value.list.items.map(item=><DestinationTile key={item.id} item={item} filters={filters} save={render(item)}/>)}</div>}</RegionSelection>}
      <PageLinks href={href} filters={filters} nextCursor={state.value.list.nextCursor}/>
    </>}
  </div>;
}
export function DestinationDiscovery({regionId,id,filters,returnDraftId}:{regionId:string;id:string;filters:Filters;returnDraftId?:string}) {
  const back=(returnDraftId?"/trips/"+returnDraftId+"/places":"/regions/"+encodeURIComponent(regionId))+queryString(filters);
  const load=useCallback((signal:AbortSignal)=>destinationDetail(regionId,id,signal),[regionId,id]);
  const {state,retry}=useResource(load);
  return <div className="stack"><div><ActionLink href={back} variant="secondary">← Kembali ke destinasi</ActionLink></div>
    {state.status==="loading"?<><h1>Detail destinasi</h1><Loading/></>:state.status==="error"?<><h1>Detail destinasi</h1><Failure error={state.error} retry={retry} reset={back}/></>:<>
      <header className="region-heading"><div className="stack"><p className="category-label">{state.value.place.categories.map(c=>c.name).join(" · ")}</p><h1 className="display-heading">{state.value.place.name}</h1><p className="text-muted">{state.value.area.name}, Indonesia</p></div><ImageStatus type="place"/></header>
      <Card><h2>Informasi kunjungan</h2><dl className="visit-details"><div><dt>Lokasi</dt><dd>{state.value.place.locationLabel||"Lokasi detail belum terverifikasi"}</dd></div><div><dt>Jam kunjungan</dt><dd>Belum terverifikasi</dd></div><div><dt>Durasi kunjungan</dt><dd>{state.value.place.defaultVisitMinutes===null?"Belum terverifikasi":`Estimasi ${state.value.place.defaultVisitMinutes} menit`}</dd></div><div><dt>Sumber informasi</dt><dd>{state.value.place.source.label}</dd></div></dl>
      <p className="text-muted">Periksa informasi terkini sebelum berkunjung. Foto dan jadwal belum tersedia dalam katalog ini.</p></Card><Card><h2>Rencanakan kunjungan</h2><RegionSelection region={state.value.area} items={[state.value.place]}/><StartDraft region={state.value.area}/></Card>
    </>}
  </div>;
}
