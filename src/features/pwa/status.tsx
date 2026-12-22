"use client";
import {useEffect,useState} from "react";
import {Button} from "../../components/ui/primitives";
interface InstallPrompt extends Event {prompt():Promise<void>;userChoice:Promise<{outcome:"accepted"|"dismissed"}>}
export function PwaStatus({enabled}:{enabled:boolean}){
  const [online,setOnline]=useState(true),[ready,setReady]=useState(false),[waiting,setWaiting]=useState(false),[failure,setFailure]=useState(false),[install,setInstall]=useState<InstallPrompt|null>(null),[installed,setInstalled]=useState(false),[installMessage,setInstallMessage]=useState("");
  useEffect(()=>{
    let active=true;let registration:ServiceWorkerRegistration|undefined,worker:ServiceWorker|null=null;
    const connection=()=>setOnline(navigator.onLine);
    const updateState=()=>{if(active){setReady(!!registration?.active);setWaiting(!!registration?.waiting);if(worker?.state==="redundant"&&!registration?.active)setFailure(true);}};
    const update=()=>{worker?.removeEventListener("statechange",updateState);worker=registration?.installing??null;worker?.addEventListener("statechange",updateState);updateState();};
    const promptEvent=(e:Event)=>{e.preventDefault();setInstall(e as InstallPrompt);};
    const installedEvent=()=>{setInstalled(true);setInstall(null);setInstallMessage("Aplikasi telah dipasang oleh browser.");};
    const loopback=["localhost","127.0.0.1","[::1]"].includes(location.hostname);
    window.addEventListener("online",connection);window.addEventListener("offline",connection);if(enabled&&loopback){window.addEventListener("beforeinstallprompt",promptEvent);window.addEventListener("appinstalled",installedEvent);}
    void Promise.resolve().then(()=>{if(active){connection();setInstalled(window.matchMedia("(display-mode: standalone)").matches);}});
    // Register only on localhost development/test; no production or public installation activation.
    if(enabled&&loopback&&window.isSecureContext&&"serviceWorker" in navigator){
      void navigator.serviceWorker.register("/sw.js",{scope:"/",updateViaCache:"none"}).then(r=>{
        if(!active)return;registration=r;r.addEventListener("updatefound",update);update();
        void navigator.serviceWorker.ready.then(()=>{if(active)updateState();});
      }).catch(()=>{if(active)setFailure(true);});
    }
    return()=>{active=false;worker?.removeEventListener("statechange",updateState);registration?.removeEventListener("updatefound",update);window.removeEventListener("online",connection);window.removeEventListener("offline",connection);window.removeEventListener("beforeinstallprompt",promptEvent);window.removeEventListener("appinstalled",installedEvent);};
  },[enabled]);
  async function requestInstall(){
    if(!install)return;
    try{await install.prompt();const choice=await install.userChoice;setInstallMessage(choice.outcome==="accepted"?"Permintaan pemasangan diterima browser.":"Pemasangan dibatalkan.");}catch{setInstallMessage("Pemasangan tidak tersedia. Gunakan menu browser jika didukung.");}finally{setInstall(null);}
  }
  if(!ready&&!failure&&online&&!install&&!waiting&&!installed&&!installMessage)return null;
  return <aside className="pwa-status" aria-label="Status aplikasi"><div className="page-container">
    {!online&&<><p role="status">Anda sedang offline. Katalog, generasi, navigasi, akun, ekspor akun, dan berbagi memerlukan jaringan.</p>{ready&&<a className="button button-secondary" href="/pwa/offline-v1.html">Buka draf offline</a>}</>}
    {online&&ready&&<p role="status">Pemulihan draf offline siap pada perangkat ini.</p>}
    {failure&&<p role="status">Pemulihan offline belum siap. Draf lokal tidak diubah; coba muat ulang saat online.</p>}
    {waiting&&<p role="status">Pembaruan aplikasi tersedia. Simpan perubahan draf lalu tutup seluruh tab Travel Planner sebelum membuka kembali. Tidak ada muat ulang otomatis.</p>}
    {online&&install&&!installed&&<Button variant="secondary" onClick={()=>void requestInstall()}>Pasang aplikasi</Button>}
    {online&&ready&&!install&&!installed&&<p>Pasang melalui menu browser jika didukung.</p>}
    {installMessage&&<p role="status">{installMessage}</p>}
  </div></aside>;
}
