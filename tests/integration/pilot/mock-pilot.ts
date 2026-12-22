// Offline test harness only. No runtime imports, credentials, telemetry, or network.
// Strict aggregate-safe schema for synthetic scenarios; never ingest participant records.
import {z} from "zod";

const count=z.number().int().min(0).max(20);
const duration=z.number().int().min(0).max(3600);
const attempt=z.discriminatedUnion("outcome",[
  z.strictObject({outcome:z.literal("failed")}),
  z.strictObject({outcome:z.literal("ready"),integrity:z.boolean(),elapsedSec:duration}),
]);
const session=z.strictObject({
  id:z.string().regex(/^SYN-0[1-8]$/),
  mode:z.enum(["manual","auto"]),
  regionSelected:z.boolean(),
  attempts:z.array(attempt).max(3),
  saved:z.boolean(),shared:z.boolean(),
  satisfaction:z.number().int().min(1).max(5).nullable(),
  recommendations:z.strictObject({scheduled:count,retained:count}).nullable(),
  baselineSec:duration.nullable(),
}).superRefine((s,ctx)=>{
  const ready=s.attempts.filter(a=>a.outcome==="ready");
  const reject=(message:string)=>ctx.addIssue({code:"custom",message});
  if(!s.regionSelected && s.attempts.length)reject("Region required before generation");
  if(ready.length>1 || (ready.length===1 && s.attempts.at(-1)?.outcome!=="ready"))reject("Only first successful result per scripted session");
  if(!ready.length && (s.saved||s.shared||s.satisfaction!==null))reject("Result required for adoption and post-task score");
  if(s.saved && s.mode==="auto" && !s.recommendations)reject("Saved auto session requires candidate counts");
  if(s.recommendations && (s.mode!=="auto"||!s.saved||s.recommendations.retained>s.recommendations.scheduled))reject("Recommendation counts restricted to saved auto plan");
});
const pilot=z.strictObject({
  kind:z.literal("synthetic-only"),
  actualParticipants:z.literal(0),
  permissions:z.strictObject({recruit:z.literal(false),rollout:z.literal(false),deploy:z.literal(false),liveApi:z.literal(false),billing:z.literal(false),maxSpendIdr:z.literal(0)}),
  sessions:z.array(session).min(5).max(8),
  incidents:z.array(z.enum(["privacy","critical","budget","unauthorized-access","data-rights"])).max(5),
  simulatedQuotaUsed:z.number().int().min(0).max(256),
  simulatedApiSpendIdr:z.number().int().nonnegative().max(1_000_000),
}).superRefine((p,ctx)=>{
  if(new Set(p.sessions.map(s=>s.id)).size!==p.sessions.length ||
    !p.sessions.some(s=>s.mode==="manual") || !p.sessions.some(s=>s.mode==="auto"))
    ctx.addIssue({code:"custom",message:"Require unique synthetic IDs and both methods"});
});
type Session=z.infer<typeof session>;
const ratio=(n:number,d:number)=>({numerator:n,denominator:d,value:d?n/d:null});
function median(values:number[]){
  if(!values.length)return null;
  const sorted=[...values].sort((a,b)=>a-b),mid=Math.floor(sorted.length/2);
  return sorted.length%2?sorted[mid]:(sorted[mid-1]+sorted[mid])/2;
}
function metrics(sessions:Session[]){
  const attempts=sessions.flatMap(s=>s.attempts);
  const ready=attempts.filter(a=>a.outcome==="ready");
  const scores=sessions.flatMap(s=>s.satisfaction===null?[]:[s.satisfaction]);
  const candidates=sessions.flatMap(s=>s.recommendations?[s.recommendations]:[]);
  const paired=sessions.flatMap(s=>{
    const result=s.attempts.find(a=>a.outcome==="ready");
    return result&&s.baselineSec!==null?[s.baselineSec-result.elapsedSec]:[];
  });
  return {
    activation:ratio(ready.length,sessions.length),
    medianTimeToValueSec:median(ready.map(a=>a.elapsedSec)),
    technicalSuccess:ratio(ready.length,attempts.length),
    integrity:ratio(ready.filter(a=>a.integrity).length,ready.length),
    saveShare:ratio(sessions.filter(s=>s.saved||s.shared).length,ready.length),
    satisfaction:ratio(scores.reduce((a,b)=>a+b,0),scores.length),
    recommendationAcceptance:ratio(candidates.reduce((n,s)=>n+s.retained,0),candidates.reduce((n,s)=>n+s.scheduled,0)),
    pairedBaseline:{count:paired.length,medianSecondsSaved:median(paired)},
  };
}
export function evaluateMockPilot(input:unknown){
  const p=pilot.parse(input);
  const overall=metrics(p.sessions);
  const byMode={manual:metrics(p.sessions.filter(s=>s.mode==="manual")),auto:metrics(p.sessions.filter(s=>s.mode==="auto"))};
  const stops=[...p.incidents.map(x=>`incident:${x}`)];
  if(p.simulatedApiSpendIdr>0)stops.push("nonzero-spend");
  if(p.simulatedQuotaUsed>=256)stops.push("quota-exhausted");
  if(overall.integrity.numerator!==overall.integrity.denominator)stops.push("schedule-integrity");
  const checks=(m:ReturnType<typeof metrics>)=>({
    activation:m.activation.value!==null&&m.activation.value>=0.4,
    timeToValue:m.medianTimeToValueSec!==null&&m.medianTimeToValueSec<=300,
    technicalSuccess:m.technicalSuccess.value!==null&&m.technicalSuccess.value>=0.95,
    integrity:m.integrity.value===1,
    saveShare:m.saveShare.value!==null&&m.saveShare.value>=0.3,
    satisfaction:m.satisfaction.value!==null&&m.satisfaction.value>=4,
  });
  const targets={overall:checks(overall),manual:checks(byMode.manual),auto:checks(byMode.auto)};
  return {
    evidence:"synthetic-only" as const,realParticipants:0,rolloutAuthorized:false,
    overall,byMode,targets,
    costPerSuccessfulIdr:ratio(p.simulatedApiSpendIdr,overall.technicalSuccess.numerator),
    quota:{used:p.simulatedQuotaUsed,limit:256,warning:p.simulatedQuotaUsed/256>=0.8},
    stops,
    outcome:stops.length?"STOP":Object.values(targets).every(t=>Object.values(t).every(Boolean))?"REHEARSAL_PASS":"REVIEW_REQUIRED",
  };
}
