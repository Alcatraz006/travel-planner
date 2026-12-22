import {editableInput,visitDurationAllowed,type EditorChoice} from "../../shared/contracts/edit-fixture";
import type {EditItem,GenerationRequest,Lock,Proposal} from "../../shared/contracts/generated";
export type EditorRow={destinationId:string;dayIndex:number|null;startMinute:number;visitMinutes:number;locked:boolean;preserveLock?:boolean};
export type EditDraft={rows:EditorRow[];allowReschedule:boolean};
export function initialDraft(p:Proposal):EditDraft{
  return {allowReschedule:false,rows:[...p.days.flatMap(d=>d.items.map(i=>({destinationId:i.destinationId,dayIndex:d.dayIndex,startMinute:i.startMinute,visitMinutes:i.visitMinutes,locked:i.locked,preserveLock:i.locked}))),
    ...p.unplaced.map(u=>({destinationId:u.destinationId,dayIndex:null,startMinute:p.input.dailyStartMinute,visitMinutes:p.candidates.find(c=>c.destinationId===u.destinationId)?.visitMinutes??60,locked:p.input.locks.some(l=>l.destinationId===u.destinationId),preserveLock:true}))]};
}
export function desiredItems(draft:EditDraft):EditItem[]{
  const counters=new Map<number,number>();
  return draft.rows.flatMap(r=>{
    if(r.dayIndex===null)return [];
    const sequenceNo=(counters.get(r.dayIndex)??0)+1;counters.set(r.dayIndex,sequenceNo);
    return [{destinationId:r.destinationId,dayIndex:r.dayIndex,startMinute:r.startMinute,visitMinutes:r.visitMinutes,sequenceNo}];
  });
}
export function makeEditRequest(baseId:string,p:Proposal,draft:EditDraft,catalog:readonly EditorChoice[]):GenerationRequest{
  const old=editableInput(p),ids=draft.rows.map(r=>r.destinationId),desired=desiredItems(draft);
  if(!ids.length||new Set(ids).size!==ids.length)throw Error("Pertahankan minimal satu destinasi.");
  if(draft.rows.some(r=>{const c=catalog.find(c=>c.destinationId===r.destinationId);
    return !c||!visitDurationAllowed(c.kind,c.visitMinutes,r.visitMinutes)||r.dayIndex!==null&&(!Number.isInteger(r.dayIndex)||r.dayIndex<1||r.dayIndex>p.input.days||!Number.isInteger(r.startMinute)||r.startMinute<p.input.dailyStartMinute||r.startMinute+r.visitMinutes>p.input.dailyEndMinute)||r.dayIndex===null&&r.locked&&!old.locks.some(l=>l.destinationId===r.destinationId);}))throw Error("Hari, durasi, waktu atau penguncian tidak valid.");
  const selections=ids.map(id=>old.selections.find(s=>s.destinationId===id)??{destinationId:id,required:false,priority:0});
  const removeIds=old.selections.filter(s=>!ids.includes(s.destinationId)).map(s=>s.destinationId).sort();
  const locks:Lock[]=draft.rows.flatMap(r=>{
    if(!r.locked)return [];
    const prior=old.locks.find(l=>l.destinationId===r.destinationId),item=desired.find(i=>i.destinationId===r.destinationId);
    // Preserve all prior lock dimensions unless user explicitly unlocks.
    if(prior&&r.preserveLock)return [prior];
    if(!item)throw Error("Jadwalkan destinasi sebelum mengunci.");
    return [{destinationId:r.destinationId,dayIndex:item.dayIndex,sequenceNo:item.sequenceNo,startMinute:item.startMinute}];
  }).sort((a,b)=>a.destinationId.localeCompare(b.destinationId));
  return {intent:"edit",cloudContext:null,input:{...old,selections,requiredIds:selections.filter(s=>s.required).map(s=>s.destinationId).sort(),locks,
    excludedIds:[...new Set([...old.excludedIds,...removeIds])].filter(id=>!ids.includes(id)).sort()},edit:{baseGenerationId:baseId,desiredItems:desired,removeIds,allowReschedule:draft.allowReschedule}};
}
export function canAcceptEdit(p:Proposal,request:GenerationRequest,ack:boolean){
  if(!request.edit||p.warnings.some(w=>w.severity==="blocking")||p.status==="partial"&&!ack)return false;
  const scheduled=p.days.flatMap(d=>d.items.map(i=>({...i,dayIndex:d.dayIndex})));
  if(request.input.locks.some(l=>!scheduled.some(i=>i.destinationId===l.destinationId&&i.locked&&(l.dayIndex===undefined||l.dayIndex===i.dayIndex)&&(l.startMinute===undefined||l.startMinute===i.startMinute)&&(l.sequenceNo===undefined||l.sequenceNo===i.sequenceNo))))return false;
  if(!request.edit.allowReschedule){
    if(request.edit.desiredItems.some(item=>!p.days.find(d=>d.dayIndex===item.dayIndex)?.items.some(i=>i.destinationId===item.destinationId&&i.startMinute===item.startMinute&&i.visitMinutes===item.visitMinutes&&i.sequenceNo===item.sequenceNo)))return false;
  }
  return true;
}

export function editDifferences(before:Proposal,after:Proposal){
  const position=(p:Proposal,id:string)=>p.days.flatMap(d=>d.items.map(i=>({...i,dayIndex:d.dayIndex}))).find(i=>i.destinationId===id);
  const ids=[...new Set([...before.candidates,...after.candidates].map(c=>c.destinationId))];
  return ids.flatMap(id=>{
    const a=before.candidates.find(c=>c.destinationId===id),b=after.candidates.find(c=>c.destinationId===id),x=position(before,id),y=position(after,id);
    const name=(a??b)!.name,changes:string[]=[];
    if(!a)changes.push("Ditambahkan");else if(!b)changes.push("Dihapus");
    else{
      if(!x&&y)changes.push("Masuk jadwal");if(x&&!y)changes.push("Belum terjadwal");
      if(x&&y){if(x.dayIndex!==y.dayIndex)changes.push("Hari "+x.dayIndex+" → "+y.dayIndex);if(x.sequenceNo!==y.sequenceNo)changes.push("Urutan "+x.sequenceNo+" → "+y.sequenceNo);if(x.startMinute!==y.startMinute)changes.push("Waktu mulai berubah");if(x.visitMinutes!==y.visitMinutes)changes.push("Durasi "+x.visitMinutes+" → "+y.visitMinutes+" menit");if(x.locked!==y.locked)changes.push(y.locked?"Dikunci":"Kunci dilepas");}
    }
    return changes.length?[{id,name,changes}]:[];
  });
}
