"use client";
import {useEffect,useRef,useState} from "react";
import {ActionLink,Button,Card,StatusLabel} from "@/components/ui/primitives";
import {WizardShell} from "@/components/layout/wizard-shell";
import {readDraft} from "@/features/drafts/repository";
import type {Generation,GenerationRequest} from "@/shared/contracts/generated";
import {cancel,canStartAgain,generationMessage,parseTracking,pending,poll,pollDelay,requestFor,submit,isAutoScenario,type Scenario,type Tracking} from "./client";
import {EditorPanel} from "../editor/panel";
import type {EditorChoice} from "@/shared/contracts/edit-fixture";
import {ImportPanel} from "../trips/import-panel";
import {Result} from "./result";
const stages={validate:"Memvalidasi input",candidates:"Meninjau kandidat",routing:"Memeriksa rute fixture",schedule:"Menyusun jadwal",validate_result:"Memvalidasi hasil"} as const;
export function GenerationScreen({draftId,baseline,editorCatalog}:{draftId:string;baseline:GenerationRequest;editorCatalog:EditorChoice[]}){
  const [mode,setMode]=useState<"manual"|"auto"|"missing"|null>(null);
  useEffect(()=>{let active=true;void readDraft(draftId).then(d=>{if(active)setMode(d?.mode??"missing");},()=>{if(active)setMode("missing");});return()=>{active=false;};},[draftId]);
  if(mode===null)return <p role="status">Memuat draf…</p>;
  if(mode==="missing")return <Card><h1>Demo tidak tersedia</h1><ActionLink href={"/trips/"+draftId+"/method"}>Kembali ke metode</ActionLink></Card>;
  return <FixtureScreen key={mode} draftId={draftId} baseline={baseline} mode={mode} editorCatalog={editorCatalog}/>;
}
function FixtureScreen({draftId,baseline,mode,editorCatalog}:{draftId:string;baseline:GenerationRequest;mode:"manual"|"auto";editorCatalog:EditorChoice[]}){
  const back="/trips/"+draftId+"/setup",key="tp-fixture-job:"+draftId+(mode==="auto"?":auto":"");
  const [access,setAccess]=useState<"loading"|"ready"|"unavailable">("loading");
  const [scenario,setScenario]=useState<Scenario>(mode==="auto"?"auto-interest":"bali");
  const [tracking,setTracking]=useState<Tracking|null>(null);
  const [job,setJob]=useState<Generation|null>(null);
  const [activeEdit,setActiveEdit]=useState<Generation|null>(null),[editorOpen,setEditorOpen]=useState(false);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [restart,setRestart]=useState(false);
  const [storageError,setStorageError]=useState(false);
  const operation=useRef<AbortController|null>(null);
  const busyRef=useRef(false);
  const heading=useRef<HTMLHeadingElement>(null);
  useEffect(()=>{
    let active=true;
    void readDraft(draftId).then(draft=>{
      if(!active)return;
      if(!draft||draft.mode!==mode){setAccess("unavailable");return;}
      try{
        const t=parseTracking(sessionStorage.getItem(key));
        if(t){if(isAutoScenario(t.scenario)!==(mode==="auto"))throw Error("INVALID_MODE");setTracking(t);setScenario(t.scenario);}
        setAccess("ready");
      }catch{setStorageError(true);setAccess("ready");}
    },()=>{if(active)setAccess("unavailable");});
    return()=>{active=false;operation.current?.abort();};
  },[draftId,key,mode]);
  // Poll only a known admitted job. Unmount, mutation and failure cancel the pending read.
  useEffect(()=>{
    if(!tracking?.id||busy||error||storageError||job&&!pending(job))return;
    const c=new AbortController();
    const timer=setTimeout(()=>{
      void poll(tracking,requestFor(baseline,tracking.scenario,tracking.excludedIds),c.signal).then(g=>{
        if(!c.signal.aborted&&!busyRef.current)setJob(g);
      },e=>{if(!c.signal.aborted&&!busyRef.current){setError(generationMessage(e));setRestart(canStartAgain(e));}});
    },job?pollDelay(job):0);
    return()=>{clearTimeout(timer);c.abort();};
  },[tracking,job,busy,error,baseline,storageError]);
  useEffect(()=>{if(job&&!pending(job))heading.current?.focus();},[job]);
  function save(t:Tracking){
    sessionStorage.setItem(key,JSON.stringify(t));setTracking(t);
  }
  async function act(kind:"start"|"resume"|"cancel"|"new",removeId?:string){
    if(busyRef.current||storageError||access!=="ready")return;
    if(kind==="resume"&&tracking?.id){setError("");setRestart(false);return;}
    busyRef.current=true;setBusy(true);setError("");setRestart(false);
    const c=new AbortController();operation.current=c;
    try{
      let t=tracking;
      if(kind==="start"||kind==="new"){
        const excludedIds=mode==="auto"?[...new Set([...(tracking?.excludedIds??[]),...(removeId?[removeId]:[])])].sort():undefined;
        t={key:crypto.randomUUID(),id:null,scenario,...(excludedIds?{excludedIds}:{})};save(t);setJob(null);setActiveEdit(null);setEditorOpen(false);
      }
      if(!t)throw Error("UNKNOWN_TRACKING");
      const request=requestFor(baseline,t.scenario,t.excludedIds);
      const g=kind==="cancel"?await cancel(t,request,c.signal):await submit(t,request,c.signal);
      if(c.signal.aborted)return;
      save({...t,id:g.id});setJob(g);
    }catch(e){if(!c.signal.aborted){setError(generationMessage(e));setRestart(canStartAgain(e));}}
    finally{if(!c.signal.aborted){busyRef.current=false;setBusy(false);}}
  }
  // Deliberately never auto-submit on mount, reload or retry of an unknown admission.
  const isPending=job&&pending(job),active=activeEdit??job;
  return <WizardShell step={4} total={4} backHref={back} actions={<ActionLink href={back} variant="secondary">Kembali ke draf</ActionLink>}>
    <div className="stack">
      <StatusLabel>Mode pengujian lokal — fixture Bali terpisah, bukan pilihan atau lokasi pribadi dari draf Anda.</StatusLabel>
      {access==="loading"?<p role="status">Memuat draf…</p>:access==="unavailable"?<Card><h1>Demo tidak tersedia</h1><p>Lengkapi draf terlebih dahulu.</p></Card>:<>
        {storageError?<Card><h1>Demo tidak dapat dilanjutkan</h1><p role="alert">Penyimpanan sesi browser tidak dapat dibaca. Draf tidak diubah; tidak ada permintaan baru.</p></Card>:<>
          {active?.result?<><Result key={"result-"+active.id} generationId={active.id} proposal={active.result} onRemove={mode==="auto"&&!busy&&!activeEdit&&!editorOpen?(id)=>void act("new",id):undefined}/>{editorOpen?<EditorPanel key={"editor-"+active.id} baseId={active.id} proposal={active.result} catalog={editorCatalog} onClose={()=>setEditorOpen(false)} onAccept={g=>{if(g.result){setActiveEdit(g);setEditorOpen(false);}}}/>:<Button variant="secondary" onClick={()=>setEditorOpen(true)}>Edit itinerary</Button>}{!editorOpen&&<ImportPanel key={"import-"+active.id} job={active} draftId={draftId}/>}{activeEdit&&<StatusLabel>Pratinjau digunakan pada sesi demo ini saja. Muat ulang mengembalikan proposal awal.</StatusLabel>}</>:<h1 ref={heading} tabIndex={-1}>{mode==="auto"?"Plan for Me — demo Bali":"Generasi itinerary Bali"}</h1>}
          {!tracking&&<Card><h2>Pilih skenario pengujian</h2><p>Tanah Lot, Pura Uluwatu dan Tari Kecak Uluwatu. Tiga hari, tanpa tanggal, jadwal sintetis.</p>
            {mode==="auto"&&<p>Pilih preferensi fixture, bukan data pribadi dari draf.</p>}
            <fieldset className="stack" disabled={busy}><legend>Skenario</legend>
              {mode==="manual"?<><label className="option"><input type="radio" name="fixture" checked={scenario==="bali"} onChange={()=>setScenario("bali")}/>Bali tiga hari</label>
              <label className="option"><input type="radio" name="fixture" checked={scenario==="unresolved"} onChange={()=>setScenario("unresolved")}/>Titik awal tidak diketahui (hasil sebagian)</label></>:<>
              {([["auto-interest","Minat budaya (tanpa pilihan awal)"],["auto-general","Rekomendasi umum"],["auto-required","Tanah Lot wajib + minat budaya"],["auto-no-match","Minat tanpa destinasi cocok"]] as const).map(([value,label])=><label className="option" key={value}><input type="radio" name="fixture" checked={scenario===value} onChange={()=>setScenario(value)}/>{label}</label>)}
            </>}
            </fieldset><Button disabled={busy} onClick={()=>void act("start")}>Jalankan demo fixture</Button></Card>}
          {tracking&&!job&&!error&&<Card><p role="status">{busy?"Mengirim permintaan…":tracking.id?"Memeriksa status job…":"Permintaan sebelumnya belum terkonfirmasi."}</p>
            {!tracking.id&&!busy&&<Button onClick={()=>void act("resume")}>Lanjutkan permintaan yang sama</Button>}</Card>}
          {isPending&&<Card><h2>Proses generasi</h2><p role="status">{job.cancelRequested?"Pembatalan diminta; menunggu konfirmasi worker.":job.status==="queued"?"Menunggu antrean worker":job.stage?stages[job.stage]:"Worker sedang memproses"}</p><p>Proses dapat membutuhkan waktu. Tidak ada persentase perkiraan. Keluar halaman tidak membatalkan job.</p>
            <Button variant="secondary" disabled={busy||job.cancelRequested||Boolean(error)} onClick={()=>void act("cancel")}>{busy?"Mengirim…":"Batalkan generasi"}</Button></Card>}
          {job?.status==="failed"&&<Card><StatusLabel tone="error">Generasi gagal</StatusLabel><p role="alert">{job.errorCode==="CONFLICT_REQUIRES_REVIEW"?"Konflik jadwal perlu ditinjau.":"Worker tidak dapat menghasilkan itinerary fixture."}</p></Card>}
          {job?.status==="cancelled"&&<Card><p role="status">Generasi dibatalkan. Draf tetap tersimpan.</p></Card>}
          {error&&<Card><p role="alert">{error}</p>{tracking&&!restart&&<Button disabled={busy} onClick={()=>void act("resume")}>{tracking.id?"Periksa status lagi":"Coba lagi permintaan yang sama"}</Button>}</Card>}
          {(restart||job&&!pending(job))&&<Card><p>Demo baru menggunakan skenario dan pengecualian fixture yang sama, kunci baru, tanpa mengubah draf.</p><Button variant="secondary" disabled={busy||editorOpen} onClick={()=>void act("new")}>Jalankan ulang demo</Button>{mode==="auto"&&<Button variant="secondary" disabled={busy||editorOpen} onClick={()=>{try{sessionStorage.removeItem(key);setTracking(null);setJob(null);setActiveEdit(null);setError("");setRestart(false);}catch{setStorageError(true);}}}>Pilih skenario baru</Button>}</Card>}
        </>}
      </>}
    </div>
  </WizardShell>;
}
