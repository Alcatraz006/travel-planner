import type {GenerationRequest,Proposal} from "../shared/contracts/generated";
import type {WorkerStore} from "../server/jobs/store";
import type {SolverOutcome} from "../server/jobs/solver";
export type Solve=(request:GenerationRequest,signal:AbortSignal,base?:Proposal|null)=>Promise<SolverOutcome>;
/** Independent polling process, not a browser request hook. DB lease is the authority. */
export async function runOne(store:WorkerStore,solve:Solve):Promise<"idle"|"finished"|"lost"|"retry">{
  store.reap();store.purge();
  const claim=store.claim();if(!claim)return "idle";
  const cancel=new AbortController();
  const active=()=>{try{return store.renew(claim);}catch{return false;}};
  if(!store.stage(claim,"validate")||!active())return "lost";
  if(!store.stage(claim,"candidates")||!store.stage(claim,"routing")||!store.stage(claim,"schedule"))return "lost";
  const beat=setInterval(()=>{if(!active())cancel.abort();},5000);
  try{
    const result=await solve(claim.request,cancel.signal,claim.base);
    if(cancel.signal.aborted||!active()||!store.stage(claim,"validate_result"))return "lost";
    return store.finish(claim,result.result,result.error)?"finished":"lost";
  }catch{
    if(cancel.signal.aborted||!active())return "lost";
    if(store.retry(claim))return "retry";
    return store.finish(claim,null,"WORKER_FAILURE")?"finished":"lost";
  }finally{clearInterval(beat);}
}
