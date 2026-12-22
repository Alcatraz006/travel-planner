import type {Actor,GuestStore} from "../security/identity";
import type {Generation,GenerationRequest,Proposal} from "../../shared/contracts/generated";
import type {SolverOutcome} from "./solver";
export type Lookup={kind:"missing"|"expired"}|{kind:"found";generation:Generation};
export type Admission={kind:"missing"|"expired"|"conflict"|"limited"}|{kind:"created"|"replay";generation:Generation};
export type Claim={id:string;fence:string;request:GenerationRequest;base?:Proposal|null};
export interface GenerationStore{
  admit(actor:Actor,key:string,hash:string,request:GenerationRequest):Admission;
  read(actor:Actor,id:string):Lookup;
  cancel(actor:Actor,id:string):Lookup;
}
export interface WorkerStore{
  claim():Claim|null;
  reap():number;
  purge():number;
  renew(claim:Claim):boolean;
  stage(claim:Claim,stage:NonNullable<Generation["stage"]>):boolean;
  finish(claim:Claim,result:Proposal|null,error:SolverOutcome["error"]):boolean;
  retry(claim:Claim):boolean;
}
export type LocalApiStore=GenerationStore&GuestStore;
