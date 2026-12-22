"use client";
import {useCallback,useEffect,useRef,useState} from "react";
import {ActionLink,Button,Card,StatusLabel} from "../../components/ui/primitives";
import {getTrip} from "../trips/client";
import {projectActivePoster,type Poster,type Template} from "./projection";
import {renderPoster} from "./layout";

type Source={revisionId:string;standard:Poster;custom:Poster|null};
async function fetchSource(id:string):Promise<Source|null>{
  const t=await getTrip(id);
  if(t.id!==id)throw Error("Perjalanan tidak sesuai");
  const standard=projectActivePoster(t);
  return standard&&t.activeRevisionId?{revisionId:t.activeRevisionId,standard,custom:projectActivePoster(t,true)}:null;
}
const toPng=(canvas:HTMLCanvasElement)=>new Promise<Blob>((resolve,reject)=>{
  canvas.toBlob(blob=>blob?.type==="image/png"&&blob.size>0?resolve(blob):reject(Error("PNG tidak tersedia")),"image/png");
});
export function VisualPage({tripId}:{tripId:string}){
  const [source,setSource]=useState<Source|null>(null),[loading,setLoading]=useState(true),[template,setTemplate]=useState<Template>("journal"),[includeTitle,setIncludeTitle]=useState(false);
  const [message,setMessage]=useState(""),[readyKey,setReadyKey]=useState(""),[renderError,setRenderError]=useState(""),[busy,setBusy]=useState(false);
  const canvas=useRef<HTMLCanvasElement>(null),epoch=useRef(0),downloading=useRef(false);
  const invalidate=useCallback(()=>{epoch.current++;},[]);
  const refresh=useCallback(async()=>{
    const ticket=++epoch.current;setLoading(true);setSource(null);setMessage("");setReadyKey("");setRenderError("");
    try{const next=await fetchSource(tripId);if(epoch.current===ticket){setSource(next);if(!next?.custom)setIncludeTitle(false);if(!next)setMessage("Belum ada revisi aktif yang dapat diekspor.");}}
    catch{if(epoch.current===ticket)setMessage("Perjalanan atau sesi tidak tersedia. Muat ulang untuk mencoba lagi.");}
    finally{if(epoch.current===ticket)setLoading(false);}
  },[tripId]);
  useEffect(()=>{
    let mounted=true;void Promise.resolve().then(()=>{if(mounted)void refresh();});
    const focus=()=>{if(!downloading.current)void refresh();};window.addEventListener("focus",focus);
    return()=>{mounted=false;invalidate();window.removeEventListener("focus",focus);};
  },[refresh,invalidate]);
  const poster=includeTitle?source?.custom??null:source?.standard??null;
  const renderKey=poster&&source?JSON.stringify([source.revisionId,template,poster]):"";
  const ready=!!renderKey&&readyKey===renderKey&&!loading;
  useEffect(()=>{
    let current=true;
    if(!poster||!renderKey)return;
    void (async()=>{
      try{
        await document.fonts.ready;
        if(!current||!canvas.current)return;
        renderPoster(canvas.current,poster,template);
        setReadyKey(renderKey);setRenderError("");
      }catch{if(current){setReadyKey("");setRenderError("Pratinjau tidak dapat dirender. Coba template lain atau muat ulang.");}}
    })();
    return()=>{current=false;};
  },[poster,template,renderKey]);
  async function download(){
    if(!source||!poster||!ready||!canvas.current||downloading.current)return;
    const ticket=++epoch.current,target=canvas.current;downloading.current=true;setBusy(true);setMessage("");
    try{
      // Reauthorize and compare the exact current accepted projection before sending a file to the device.
      const next=await fetchSource(tripId);
      if(epoch.current!==ticket)return;
      const nextPoster=includeTitle?next?.custom:next?.standard;
      if(!nextPoster||next?.revisionId!==source.revisionId||JSON.stringify(nextPoster)!==JSON.stringify(poster)){
        setSource(next);setIncludeTitle(false);setReadyKey("");setMessage("Revisi aktif berubah atau tidak tersedia. Tinjau kembali pratinjau sebelum mengunduh.");return;
      }
      const blob=await toPng(target);
      if(epoch.current!==ticket||target!==canvas.current)return;
      const url=URL.createObjectURL(blob);
      try{
        const link=document.createElement("a");link.href=url;link.download="itinerary-revisi-"+poster.version+"-"+template+".png";
        document.body.append(link);link.click();link.remove();setMessage("PNG disiapkan untuk diunduh.");
      }finally{window.setTimeout(()=>URL.revokeObjectURL(url),1000);}
    }catch{if(epoch.current===ticket){setSource(null);setReadyKey("");setMessage("Unduhan tidak tersedia. Periksa sesi atau muat ulang perjalanan.");}}
    finally{downloading.current=false;setBusy(false);}
  }
  return <div className="stack visual-page"><div className="button-row"><ActionLink href="/trips" variant="secondary">Kembali ke perjalanan</ActionLink></div>
    <h1>Visual itinerary</h1><p>Poster ilustrasi dari revisi aktif yang telah disimpan. Bukan peta navigasi dan bukan jadwal perjalanan nyata.</p>
    {loading?<p role="status">Memeriksa revisi aktif…</p>:null}
    {message&&<p role="status">{message}</p>}
    {!source&&!loading&&<Button variant="secondary" onClick={()=>void refresh()}>Muat ulang revisi aktif</Button>}
    {source&&<Card className="visual-card">
      <h2>Revisi aktif {source.standard.version}</h2>
      <div role="group" aria-label="Pilih template" className="button-row">
        <Button variant={template==="journal"?"primary":"secondary"} aria-pressed={template==="journal"} disabled={busy} onClick={()=>{if(template!=="journal"){setReadyKey("");setRenderError("");setTemplate("journal");}}}>Journal</Button>
        <Button variant={template==="minimal"?"primary":"secondary"} aria-pressed={template==="minimal"} disabled={busy} onClick={()=>{if(template!=="minimal"){setReadyKey("");setRenderError("");setTemplate("minimal");}}}>Minimal</Button>
      </div>
      <label className="option"><input type="checkbox" checked={includeTitle} disabled={busy||!source.custom} onChange={e=>{setReadyKey("");setRenderError("");setIncludeTitle(e.target.checked);}}/> Sertakan judul revisi (judul dapat berisi informasi pribadi)</label>
      <p className="field-help">Lokasi privat, alamat penginapan, tanggal perjalanan, dan data peta tidak disertakan. Periksa judul sebelum membagikan file.</p>
      {poster&&<>
        {renderError&&<StatusLabel tone="warning">{renderError}</StatusLabel>}
        {!ready&&!renderError&&<p role="status">Menyiapkan pratinjau…</p>}
        <canvas key={renderKey} ref={canvas} className="poster-canvas" hidden={!ready} aria-label={"Poster "+template+" revisi "+poster.version+" — "+poster.days.length+" hari"} role="img"/>
        <details className="poster-summary"><summary>Ringkasan poster dalam teks</summary><div className="stack"><h3>{poster.title}</h3><p>{poster.region} · {poster.zone}{poster.partial?" · Itinerary sebagian":""}</p>{poster.days.map(d=><section key={d.dayIndex}><h4>Hari {d.dayIndex}</h4>{d.items.length?<ul>{d.items.map((i,j)=><li key={j}>{i.start} · {i.name} · {i.duration}</li>)}</ul>:<p>Hari fleksibel</p>}</section>)}{poster.unplaced.length>0&&<section><h4>Belum terjadwal</h4><ul>{poster.unplaced.map((name,i)=><li key={i}>{name}</li>)}</ul></section>}</div></details>
        <Button disabled={!ready||busy} onClick={()=>void download()}>{busy?"Memeriksa revisi…":"Unduh PNG"}</Button>
        <Button variant="secondary" disabled={busy} onClick={()=>void refresh()}>Muat ulang revisi aktif</Button>
      </>}
    </Card>}
  </div>;
}
