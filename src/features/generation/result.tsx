"use client";
import {useEffect,useRef,useState} from "react";
import {Button,Card,StatusLabel} from "@/components/ui/primitives";
import {RoutePanel} from "../routes/panel";
import type {Proposal} from "@/shared/contracts/generated";

const labels:Record<string,string>={
  INTEREST_MATCH:"Sesuai minat fixture",GENERAL_DEFAULT:"Rekomendasi umum",CATEGORY_DIVERSITY:"Menambah keragaman kategori",VERIFIED_CATALOG:"Data fixture terverifikasi untuk pengujian",SAME_AREA:"Area fixture sama",NEARBY_AFFINITY:"Kedekatan fixture",INSUFFICIENT_CANDIDATES:"Kandidat sesuai belum mencukupi",NO_FEASIBLE_ACTIVITIES:"Belum ada aktivitas layak",USER_LOCKED:"Jadwal terkunci",
  FIXTURE_ONLY:"Data sintetis, bukan jadwal nyata",USER_SELECTED:"Pilihan eksplisit",USER_REQUIRED:"Destinasi wajib",
  WINDOW_MATCH:"Sesuai jendela waktu fixture",SAME_VENUE:"Venue sama",GROUPED_NEARBY:"Dikelompokkan berdasarkan fixture",
  FLEXIBLE_DAY:"Hari fleksibel",DATE_UNSPECIFIED:"Tanggal belum ditetapkan",ORIGIN_UNRESOLVED:"Titik awal belum terverifikasi",
  ROUTE_UNKNOWN:"Waktu perjalanan tidak diketahui",ROUTE_UNREACHABLE:"Rute tidak tersedia",TIME_CONFLICT:"Konflik waktu",
  CLOSED_WINDOW:"Jendela kunjungan tidak cocok",WINDOW_TOO_SHORT:"Jendela terlalu singkat",DAY_CAPACITY:"Kapasitas hari terbatas",
  SEARCH_LIMIT:"Batas pencarian tercapai; bukan bukti mustahil",CONFLICT_REQUIRES_REVIEW:"Konflik perlu ditinjau",
  DURATION_UNKNOWN:"Durasi kunjungan tidak diketahui",LOCK_CONFLICT:"Konflik jadwal terkunci",REVIEW_DATA:"Tinjau data fixture",
  REVIEW_LOCK:"Tinjau penguncian jadwal",AVAILABILITY_UNVERIFIED:"Ketersediaan belum terverifikasi",
};
const reason=(s:string)=>labels[s]??"Perlu ditinjau ("+s+")";
const time=(m:number)=>String(Math.floor(m/60)).padStart(2,"0")+":"+String(m%60).padStart(2,"0");
export function Result({proposal:p,generationId,onRemove}:{proposal:Proposal;generationId:string;onRemove?:(id:string)=>void}){
  const title=useRef<HTMLHeadingElement>(null);
  useEffect(()=>{title.current?.focus();},[]);
  const [view,setView]=useState<"overview"|"timeline"|"route">("overview");
  const scheduled=p.days.flatMap(d=>d.items);
  const names=new Map(p.candidates.map(c=>[c.destinationId,c.name]));
  return <div className="stack">
    <StatusLabel tone={p.status==="ready"?"success":"warning"}>{p.status==="ready"?"Demo selesai":"Hasil demo sebagian"} — fixture sintetis, bukan jadwal nyata.</StatusLabel>
    <h1 ref={title} tabIndex={-1}>Itinerary Bali · {p.days.length} hari</h1><p className="text-muted">Zona waktu {p.timeZone}. Belum disimpan sebagai perjalanan.</p>
    <nav aria-label="Tampilan hasil" className="button-row"><Button variant={view==="overview"?"primary":"secondary"} aria-pressed={view==="overview"} onClick={()=>setView("overview")}>Ringkasan</Button><Button variant={view==="timeline"?"primary":"secondary"} aria-pressed={view==="timeline"} onClick={()=>setView("timeline")}>Jadwal harian</Button><Button variant={view==="route"?"primary":"secondary"} aria-pressed={view==="route"} onClick={()=>setView("route")}>Rute</Button></nav>
    {view==="overview"?<>
      <Card><h2>Ringkasan perjalanan</h2><dl className="result-stats"><div><dt>Terjadwal</dt><dd>{scheduled.length} / {p.candidates.length}</dd></div><div><dt>Belum terjadwal</dt><dd>{p.unplaced.length}</dd></div><div><dt>Durasi kunjungan</dt><dd>{scheduled.reduce((n,i)=>n+i.visitMinutes,0)} menit</dd></div><div><dt>Waktu tempuh</dt><dd>Belum diketahui</dd></div></dl>
      <p>Durasi kunjungan bukan waktu tempuh. API generasi tidak mengirim ETA per segmen; jeda jadwal bukan estimasi perjalanan.</p></Card>
      <Card><h2>Destinasi terjadwal</h2>{scheduled.length===0?<p>Belum ada destinasi terjadwal.</p>:<ul className="result-list">{scheduled.map(i=><li key={i.destinationId}>{names.get(i.destinationId)}</li>)}</ul>}<Button onClick={()=>setView("timeline")}>Lihat jadwal harian</Button></Card>
    </>:view==="route"?<RoutePanel key={generationId} proposal={p} generationId={generationId}/>:p.days.map(d=><Card key={d.dayIndex}><h2>Hari {d.dayIndex}{d.localDate?" · "+d.localDate:""}</h2><p className="text-muted">{time(d.startMinute)} – {time(d.endMinute)} · {d.localDate?"Tanggal fixture":"Tanggal fleksibel"}</p>
      {d.items.length===0?<p>Hari fleksibel — tidak ada aktivitas terjadwal.</p>:<ol className="result-timeline">{d.items.map(i=><li key={i.destinationId}><div className="stack"><strong>{time(i.startMinute)} – {time(i.startMinute+i.visitMinutes)} · {names.get(i.destinationId)}</strong><p>Durasi kunjungan: {i.visitMinutes} menit</p><p className="text-muted">{i.scheduleStatus==="confirmed_window"?"Jendela waktu fixture (bukan konfirmasi nyata)":i.scheduleStatus==="unknown_availability"?"Ketersediaan belum diketahui":"Waktu fixture, belum terverifikasi nyata"}{i.locked?" · Terkunci":""}</p><p className="text-muted">Waktu tempuh: belum diketahui</p></div></li>)}</ol>}</Card>)}
    {p.input.mode==="auto"&&<Card><h2>Review rekomendasi</h2><p>Belum diterima atau disimpan. Hapus rekomendasi opsional untuk meminta jadwal fixture baru; pilihan wajib tetap dipertahankan.</p>{p.candidates.length===0?<p>Tidak ada kandidat yang sesuai.</p>:<ul className="result-list">{p.candidates.map(c=><li key={c.destinationId}><strong>{c.name}{c.required?" · Wajib":""}</strong><p>{c.origin==="recommended"?"Rekomendasi":"Pilihan eksplisit"} · {scheduled.some(i=>i.destinationId===c.destinationId)?"Terjadwal":"Belum terjadwal"}</p><p>{c.reasonCodes.map(reason).join("; ")}</p>{c.origin==="recommended"&&onRemove&&<Button variant="secondary" onClick={()=>onRemove(c.destinationId)}>Hapus {c.name} dan buat ulang</Button>}</li>)}</ul>}</Card>}
    <Card><h2>Destinasi belum terjadwal ({p.unplaced.length})</h2>{p.unplaced.length===0?<p>{p.candidates.length?(p.input.mode==="auto"?"Semua kandidat telah masuk jadwal fixture.":"Semua pilihan telah masuk jadwal fixture."):"Tidak ada kandidat untuk dijadwalkan."}</p>:<ul className="result-list">{p.unplaced.map(u=><li key={u.destinationId}><strong>{names.get(u.destinationId)}{p.candidates.find(c=>c.destinationId===u.destinationId)?.required?" · Wajib":""}</strong><p>{u.reasonCodes.map(reason).join("; ")||"Alasan belum tersedia"}</p><p>{u.suggestedActions.map(reason).join("; ")}</p></li>)}</ul>}</Card>
    <Card><h2>Insight dan peringatan</h2>{p.days.some(d=>!d.items.length)&&<p>Hari kosong dipertahankan sebagai hari fleksibel, tanpa menambahkan destinasi.</p>}{p.warnings.length===0?<p>Tidak ada peringatan tambahan.</p>:<ul className="result-list">{p.warnings.map((w,n)=><li key={w.code+n}><StatusLabel tone={w.severity==="blocking"?"error":w.severity==="warning"?"warning":"info"}>{reason(w.code)}</StatusLabel><p>{w.message}</p>{w.affectedIds.length>0&&<p>Destinasi: {w.affectedIds.map(id=>names.get(id)??"Tidak diketahui").join(", ")}</p>}{w.suggestedAction&&<p>{reason(w.suggestedAction)}</p>}</li>)}</ul>}</Card>
  </div>;
}
