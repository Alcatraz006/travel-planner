/* Read-only offline recovery, independent of Next hydration/RSC and external assets. */
(() => {
  "use strict";
  const connection=document.getElementById("connection"),status=document.getElementById("draft-status"),list=document.getElementById("drafts"),refresh=document.getElementById("refresh");
  const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const validId=value=>typeof value==="string"&&uuid.test(value);
  const ids=value=>Array.isArray(value)&&value.length<=20&&value.every(validId)&&new Set(value).size===value.length;
  // Display-only projection, never certifies full draft validity or mutates/migrates it.
  function summary(row){
    if(!row||typeof row!=="object"||row.schemaVersion!==3||!validId(row.draftId)||!validId(row.regionId)||
      !Number.isSafeInteger(row.localVersion)||row.localVersion<1||row.dirty!==true||
      typeof row.regionName!=="string"||!row.regionName.trim()||row.regionName.length>120||
      ![null,"manual","auto"].includes(row.mode)||!ids(row.selectedIds)||!ids(row.requiredIds)||
      !row.requiredIds.every(id=>row.selectedIds.includes(id))||!Array.isArray(row.locks)||row.locks.length!==0||
      typeof row.updatedAt!=="string"||!Number.isFinite(Date.parse(row.updatedAt)))return null;
    return {id:row.draftId,name:row.regionName,mode:row.mode,count:row.selectedIds.length,days:Number.isInteger(row.preferences?.days)&&row.preferences.days>=1&&row.preferences.days<=7?row.preferences.days:null};
  }
  function read(){
    return new Promise((resolve,reject)=>{
      let request;
      try{request=indexedDB.open("travel-planner-local",1);}catch{reject();return;}
      // If no existing store, abort creation; recovery never changes the device database.
      request.onupgradeneeded=()=>request.transaction.abort();
      request.onblocked=()=>reject();
      request.onerror=()=>{if(request.error?.name==="AbortError")resolve([]);else reject();};
      request.onsuccess=()=>{
        const db=request.result;
        try{
          const tx=db.transaction("drafts","readonly"),get=tx.objectStore("drafts").getAll();
          tx.oncomplete=()=>{db.close();resolve(get.result);};
          tx.onabort=()=>{db.close();reject();};
          tx.onerror=()=>{db.close();reject();};
        }catch{db.close();reject();}
      };
    });
  }
  let loading=false;
  function connectionState(){
    const online=navigator.onLine;
    connection.textContent=online?"Jaringan perangkat terdeteksi. Coba sambungkan kembali untuk membuka aplikasi.":"Tidak ada koneksi internet. Mode pemulihan lokal aktif.";
    for(const link of list.querySelectorAll("a.resume")){
      if(online){link.href=link.dataset.target;link.removeAttribute("aria-disabled");link.removeAttribute("tabindex");}
      else{link.removeAttribute("href");link.setAttribute("aria-disabled","true");link.setAttribute("tabindex","-1");}
    }
  }
  async function render(){
    if(loading)return;loading=true;refresh.disabled=true;status.textContent="Memeriksa penyimpanan lokal…";list.replaceChildren();
    try{
      const rows=await read();let unreadable=0,visible=0;
      for(const row of rows){
        const d=summary(row);if(!d){unreadable++;continue;}visible++;
        const card=document.createElement("article"),title=document.createElement("h3"),detail=document.createElement("p"),link=document.createElement("a");
        title.textContent=d.name;
        detail.textContent=(d.mode==="manual"?"Pilih sendiri":d.mode==="auto"?"Buatkan untuk saya":"Belum memilih metode")+" · "+d.count+" destinasi dipilih"+(d.days!==null?" · "+d.days+" hari":"");
        link.className="resume";link.dataset.target="/trips/"+d.id+"/method";link.textContent="Lanjutkan saat online";
        card.append(title,detail,link);list.append(card);
      }
      status.textContent=(visible?visible+" ringkasan draf tersedia.":"Belum ada ringkasan draf yang dapat dibuka.")+(unreadable?" "+unreadable+" draf perlu diperiksa saat online; data tidak diubah.":"");
    }catch{status.textContent="Penyimpanan perangkat tidak dapat dibuka. Data tidak diubah. Coba lagi saat online.";}
    finally{loading=false;refresh.disabled=false;connectionState();}
  }
  refresh.addEventListener("click",()=>void render());
  window.addEventListener("online",connectionState);window.addEventListener("offline",connectionState);
  connectionState();void render();
})();
