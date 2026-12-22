import {localDateForDay} from "../../shared/contracts/setup";
import type {DayContext,IndonesianTimeZone,Interval,PlanInput,ScheduleWindow} from "./types";
import type {ReasonCode} from "./reasons";
export type WindowResult=Readonly<{status:"known"|"closed"|"unknown";intervals:readonly Interval[];reasons:readonly ReasonCode[];dateConditional:boolean}>;
const MAX_ROWS=256,MAX_INTERVALS=16;
const minute=(n:unknown):n is number=>typeof n==="number"&&Number.isInteger(n)&&n>=0&&n<=1440;
function validDate(value:string){return !value.startsWith("0000")&&localDateForDay(value,1)===value;}
export function dayContexts(input:PlanInput,timeZone:IndonesianTimeZone):readonly DayContext[]{
  if(!Number.isInteger(input.days)||input.days<1||input.days>7||
    !minute(input.dailyStartMinute)||!minute(input.dailyEndMinute)||input.dailyEndMinute<=input.dailyStartMinute)throw Error("VALIDATION_FAILED");
  return Array.from({length:input.days},(_,i)=>{
    const localDate=localDateForDay(input.startDate,i+1);
    if(input.startDate!==null&&localDate===null)throw Error("VALIDATION_FAILED");
    const weekday=localDate===null?null:((new Date(localDate+"T00:00:00Z").getUTCDay()+6)%7)+1;
    return {dayIndex:i+1,localDate,weekday,timeZone,window:{start:input.dailyStartMinute,end:input.dailyEndMinute}};
  });
}
export function validScheduleWindow(row:ScheduleWindow){
  return ["open_window","event_slot","closed"].includes(row.kind)&&["verified","estimated","unknown"].includes(row.confirmation)&&
    ((row.weekday!==null&&Number.isInteger(row.weekday)&&row.weekday>=1&&row.weekday<=7&&row.localDate===null)||
    (row.weekday===null&&typeof row.localDate==="string"&&validDate(row.localDate)))&&
    ((row.kind==="closed"&&row.startMinute===null&&row.endMinute===null)||
     (minute(row.startMinute)&&minute(row.endMinute)&&row.startMinute<row.endMinute));
}
const interval=(row:ScheduleWindow):Interval=>({start:row.startMinute??0,end:row.endMinute??1440});
function merge(rows:readonly Interval[]):Interval[]{
  const sorted=[...rows].sort((a,b)=>a.start-b.start||a.end-b.end),result:Interval[]=[];
  for(const row of sorted){
    const last=result.at(-1);
    if(last&&last.end>=row.start)result[result.length-1]={start:last.start,end:Math.max(last.end,row.end)};
    else result.push({...row});
  }
  return result;
}
function subtract(open:readonly Interval[],closed:readonly Interval[]):Interval[]{
  let result=[...open];
  for(const c of merge(closed)) result=result.flatMap(o=>{
    if(c.end<=o.start||c.start>=o.end)return [o];
    return [...(c.start>o.start?[{start:o.start,end:c.start}]:[]),...(c.end<o.end?[{start:c.end,end:o.end}]:[])];
  });
  return result;
}
function intersect(a:readonly Interval[],b:readonly Interval[]):Interval[]{
  return merge(a.flatMap(x=>b.flatMap(y=>{
    const start=Math.max(x.start,y.start),end=Math.min(x.end,y.end);
    return start<end?[{start,end}]:[];
  })));
}
const unknown=(event:boolean,dateConditional=false,more:ReasonCode[]=[]):WindowResult=>({status:"unknown",intervals:[],reasons:[event?"EVENT_SLOT_UNKNOWN":"AVAILABILITY_UNVERIFIED",...more],dateConditional});
const closed=(dateConditional=false,reason:ReasonCode="CLOSED_WINDOW"):WindowResult=>({status:"closed",intervals:[],reasons:[reason],dateConditional});
function weekdayWindows(rows:readonly ScheduleWindow[],event:boolean,dateConditional:boolean):WindowResult{
  if(rows.length>MAX_INTERVALS)return unknown(event,dateConditional,["SEARCH_LIMIT"]);
  const closures=rows.filter(r=>r.kind==="closed");
  if(closures.some(c=>c.confirmation==="verified"&&c.startMinute===null))return closed(dateConditional);
  // Estimated or unknown exceptions may conceal closure; do not treat as confirmed.
  if(rows.some(r=>r.confirmation!=="verified"))return unknown(event,dateConditional);
  const positive=rows.filter(r=>r.kind===(event?"event_slot":"open_window")).map(interval);
  if(!positive.length)return unknown(event,dateConditional);
  const blocked=closures.map(interval);
  if(event){
    // Fixed start is immutable. Overlapping or conflicting slots are ambiguous.
    const slots=[...new Map(positive.map(p=>[p.start+":"+p.end,p])).values()].sort((a,b)=>a.start-b.start||a.end-b.end);
    if(slots.some((s,i)=>i>0&&slots[i-1].end>s.start))return unknown(event,dateConditional);
    const available=slots.flatMap(s=>{
      const parts=subtract([s],blocked);
      return parts.filter(p=>p.start===s.start); // never move start past a closure
    });
    return available.length?{status:"known",intervals:available,reasons:[],dateConditional}:closed(dateConditional);
  }
  const available=subtract(merge(positive),blocked);
  if(available.length>MAX_INTERVALS)return unknown(event,dateConditional,["SEARCH_LIMIT"]);
  return available.length?{status:"known",intervals:available,reasons:[],dateConditional}:closed(dateConditional);
}
/** ISO weekdays; date-specific positives replace recurring positives. Dated closures subtract, full-day dominates. */
export function normalizeWindows(rows:readonly ScheduleWindow[],event:boolean,day:DayContext):WindowResult{
  if(rows.length>MAX_ROWS||rows.some(r=>!validScheduleWindow(r)))return unknown(event,day.localDate===null,["AVAILABILITY_UNVERIFIED"]);
  let result:WindowResult;
  if(day.localDate!==null){
    const dated=rows.filter(r=>r.localDate===day.localDate);
    const recurring=rows.filter(r=>r.localDate===null&&r.weekday===day.weekday);
    const applicable=dated.some(r=>r.kind!=="closed")?dated:[...recurring,...dated];
    result=weekdayWindows(applicable,event,false);
  }else{
    // No browser weekday; only a common verified recurring intersection across all 7 weekdays.
    // Actual dated exceptions cannot be resolved until date chosen; signal conditional.
    const weekdays=Array.from({length:7},(_,i)=>weekdayWindows(rows.filter(r=>r.localDate===null&&r.weekday===i+1),event,true));
    if(weekdays.every(w=>w.status==="closed"))return closed(true);
    if(weekdays.some(w=>w.status!=="known"))return unknown(event,true,["DATE_UNSPECIFIED"]);
    let common=[...weekdays[0].intervals];
    for(const w of weekdays.slice(1)){
      common=event?common.flatMap(a=>w.intervals.filter(b=>a.start===b.start).map(b=>({start:a.start,end:Math.min(a.end,b.end)}))):intersect(common,w.intervals);
    }
    if(!common.length)return unknown(event,true,["DATE_UNSPECIFIED"]);
    if(common.length>MAX_INTERVALS)return unknown(event,true,["SEARCH_LIMIT"]);
    result={status:"known",intervals:common,reasons:["DATE_UNSPECIFIED"],dateConditional:true};
  }
  if(result.status!=="known")return result;
  const usable=result.intervals.flatMap(w=>{
    if(event&&w.start<day.window.start)return [];
    const start=Math.max(w.start,day.window.start),end=Math.min(w.end,day.window.end);
    return start<end?[{start,end}]:[];
  });
  return usable.length?{...result,intervals:usable}:closed(result.dateConditional,"WINDOW_TOO_SHORT");
}
/** Full duration must fit. Fixed events start exactly at a verified slot start. */
export function fitsVisit(result:WindowResult,event:boolean,start:number,duration:number):boolean{
  return result.status==="known"&&minute(start)&&Number.isInteger(duration)&&duration>0&&result.intervals.some(w=>(event?start===w.start:start>=w.start)&&start+duration<=w.end);
}
