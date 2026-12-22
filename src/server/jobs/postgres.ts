import type {PreviewAdmission} from "../routes/preview";
import {mockBatchSchema,reservationSchema,type MockBatch,type MockOutcome,type MockQuotaLedger} from "../quota/mock-ledger";
import {execFileSync} from "node:child_process";
import {statSync,realpathSync} from "node:fs";
import {userInfo} from "node:os";
import {join,basename} from "node:path";
import {z} from "zod";
import type {Actor,GuestRecord} from "../security/identity";
import type {Generation,GenerationRequest,Proposal} from "../../shared/contracts/generated";
import {generationRequestSchema,generationSchema,proposalSchema,stageSchema,uuid} from "./contracts";
import type {Admission,Claim,LocalApiStore,Lookup,WorkerStore} from "./store";
import type {SolverOutcome} from "./solver";
const hex=(v:string)=>Buffer.from(v,"utf8").toString("hex");
// SQL templates are constant; values are encoded as hex then decoded server-side.
// No shell, no arbitrary SQL supplied by callers, no inherited PG* environment.
const txt=(v:string)=>"convert_from(decode('"+hex(v)+"','hex'),'UTF8')";
const cast=(v:string,type:"uuid"|"bigint"|"timestamptz"|"jsonb")=>txt(v)+"::"+type;
const bytes=(v:string)=>{if(!/^[a-f0-9]{64}$/.test(v))throw Error("Invalid digest");return "decode('"+v+"','hex')";};
const actorArgs=(a:Actor)=>a.scope==="guest"?"NULL::uuid,"+cast(uuid.parse(a.guestId),"uuid"):cast(uuid.parse(a.ownerId),"uuid")+",NULL::uuid";
const claimArgs=(c:Claim)=>cast(uuid.parse(c.id),"uuid")+","+cast(z.string().regex(/^\d{1,19}$/).parse(c.fence),"bigint");
const lookupSchema=z.union([z.strictObject({kind:z.enum(["missing","expired"])}),z.strictObject({kind:z.literal("found"),generation:generationSchema})]);
const admissionSchema=z.union([z.strictObject({kind:z.enum(["missing","expired","conflict","limited"])}),z.strictObject({kind:z.enum(["created","replay"]),generation:generationSchema})]);
export type SocketConfig={socket:string;port:number};
/** Only a user-owned, private disposable cluster, no network or production database URL. */
export function localSocket(socket:string,port:number):SocketConfig{
  if(!socket.startsWith("/")||!/^travel-planner-db\.[A-Za-z0-9]+$/.test(basename(socket))||realpathSync(socket)!==socket||!Number.isInteger(port)||port<1024||port>65535)throw Error("Local database disabled");
  const dir=statSync(socket),sock=statSync(join(socket,".s.PGSQL."+port));
  if(!dir.isDirectory()||!sock.isSocket()||dir.uid!==process.getuid?.()||(dir.mode&0o077)!==0||sock.uid!==dir.uid)throw Error("Local database disabled");
  return {socket,port};
}
class Client{
  constructor(private config:SocketConfig,private role:"travel_planner_api"|"travel_planner_worker"){}
  query(sql:string):unknown{
    try{
      const c=localSocket(this.config.socket,this.config.port);
      const out=execFileSync("psql",["-X","-qAt","-w","-v","ON_ERROR_STOP=1","--host",c.socket,"--port",String(c.port),"--username",userInfo().username,"--dbname","travel_planner_test"],
        {encoding:"utf8",input:"SET statement_timeout='4s'; SET lock_timeout='3s'; SET ROLE "+this.role+"; "+sql+";\n",timeout:6000,maxBuffer:262144,
        env:{PATH:process.env.PATH??"/usr/bin:/bin",LC_ALL:"C",PGCONNECT_TIMEOUT:"2",PGCLIENTENCODING:"UTF8",NODE_ENV:"development"},stdio:["pipe","pipe","pipe"]});
      const value=out.trim();return value?JSON.parse(value):null;
    }catch{throw Error("Local generation store unavailable");}
  }
}
export class PostgresApiStore implements LocalApiStore{
  private client:Client;
  constructor(config:SocketConfig){this.client=new Client(config,"travel_planner_api");}
  find(digest:string):GuestRecord|undefined{
    const row=this.client.query("SELECT private.fixture_guest_find("+bytes(digest)+")");
    return row===null?undefined:z.strictObject({id:uuid,digest:z.string().regex(/^[a-f0-9]{64}$/),expiresAt:z.number().int(),revoked:z.boolean()}).parse(row);
  }
  create(record:GuestRecord):boolean{
    return z.boolean().parse(this.client.query("SELECT to_jsonb(private.fixture_guest_create("+cast(record.id,"uuid")+","+bytes(record.digest)+","+cast(new Date(record.expiresAt).toISOString(),"timestamptz")+"))"));
  }
  admit(actor:Actor,key:string,hash:string,request:GenerationRequest):Admission{
    if(request.cloudContext){if(actor.scope!=="account")return {kind:"missing"};return admissionSchema.parse(this.client.query("SELECT private.admit_fixture_cloud_generation("+cast(actor.ownerId,"uuid")+","+txt(key)+","+bytes(hash)+","+cast(JSON.stringify(request),"jsonb")+")"));}
    return admissionSchema.parse(this.client.query("SELECT private.admit_fixture_generation("+actorArgs(actor)+","+txt(key)+","+bytes(hash)+","+cast(JSON.stringify(request),"jsonb")+")"));
  }
  read(actor:Actor,id:string):Lookup{return lookupSchema.parse(this.client.query("SELECT private.read_fixture_generation("+actorArgs(actor)+","+cast(uuid.parse(id),"uuid")+")"));}
  admitPreview(actor:Actor,key:string,id:string,day:number):PreviewAdmission{
    const schema=z.union([z.strictObject({kind:z.enum(["missing","expired","invalid_day","replay","limited"])}),z.strictObject({kind:z.literal("admitted"),proposal:proposalSchema})]);
    return schema.parse(this.client.query("SELECT private.admit_fixture_preview("+actorArgs(actor)+","+txt(key)+","+cast(uuid.parse(id),"uuid")+","+z.number().int().min(1).max(7).parse(day)+")"));
  }
  accountSession(owner:string,hash:string,op:"create"|"verify"|"logout"|"reauth",expiry?:string){
    return z.boolean().parse(this.client.query("SELECT to_jsonb(private.fixture_account_session("+cast(uuid.parse(owner),"uuid")+","+bytes(hash)+","+txt(op)+","+(expiry?cast(expiry,"timestamptz"):"NULL::timestamptz")+"))"));
  }
  eraseAccount(owner:string,hash:string,op:"status"|"begin"|"finish"){
    return z.enum(["missing","pending","done","reauth"]).parse(this.client.query("SELECT to_jsonb(private.fixture_erase_account("+cast(uuid.parse(owner),"uuid")+","+bytes(hash)+","+txt(op)+"))"));
  }
  tripCommand(owner:string,guest:string|null,op:string,trip:string|null,revision:string|null,key:string|null,hash:string|null,body:unknown,cursor:string|null,limit:number){
    const uid=(v:string|null)=>v===null?"NULL::uuid":cast(uuid.parse(v),"uuid");
    return this.client.query("SELECT private.fixture_trip_command("+[uid(owner),uid(guest),txt(z.enum(["list","read","create","patch","delete","revisions","revision","accept"]).parse(op)),uid(trip),uid(revision),key===null?"NULL::text":txt(key),hash===null?"NULL::bytea":bytes(hash),cast(JSON.stringify(body),"jsonb"),uid(cursor),z.number().int().min(1).max(50).parse(limit)].join(",")+")");
  }
  shareCommand(owner:string,op:"list"|"create"|"revoke",trip:string,share:string|null,key:string|null,hash:string|null,tokenHash:string|null,body:unknown,cursor:string|null,limit:number){
    const uid=(v:string|null)=>v===null?"NULL::uuid":cast(uuid.parse(v),"uuid");
    return this.client.query("SELECT private.fixture_share_command("+[uid(owner),txt(op),uid(trip),uid(share),key===null?"NULL::text":txt(key),hash===null?"NULL::bytea":bytes(hash),tokenHash===null?"NULL::bytea":bytes(tokenHash),cast(JSON.stringify(body),"jsonb"),uid(cursor),z.number().int().min(1).max(50).parse(limit)].join(",")+")");
  }
  readShare(hash:string){return this.client.query("SELECT private.fixture_share_read("+bytes(hash)+")");}
  cancel(actor:Actor,id:string):Lookup{return lookupSchema.parse(this.client.query("SELECT private.cancel_fixture_generation("+actorArgs(actor)+","+cast(uuid.parse(id),"uuid")+")"));}
}
export class PostgresWorkerStore implements WorkerStore{
  private client:Client;
  constructor(config:SocketConfig){this.client=new Client(config,"travel_planner_worker");}
  sweepErase(){return z.number().int().nonnegative().parse(this.client.query("SELECT to_jsonb(private.fixture_erase_sweep())"));}
  claim():Claim|null{
    const row=this.client.query("SELECT jsonb_build_object('id',id,'fence',fencing_token::text,'request',input_snapshot) FROM private.claim_job(1::smallint,'fixture-v0.1',2,interval '20 seconds')");
    if(row===null)return null;
    const claim=z.strictObject({id:uuid,fence:z.string().regex(/^\d{1,19}$/),request:generationRequestSchema}).parse(row);
    return claim.request.intent==="edit"?{...claim,base:proposalSchema.nullable().parse(this.client.query("SELECT private.fixture_edit_base("+claimArgs(claim)+")"))}:claim;
  }
  reap(){return z.number().int().parse(this.client.query("SELECT to_jsonb(private.reap_fixture_jobs(2,100,interval '1 second'))"));}
  purge(){return z.number().int().parse(this.client.query("SELECT to_jsonb(private.purge_fixture_generations())"));}
  renew(c:Claim){return z.boolean().parse(this.client.query("SELECT to_jsonb(private.renew_job("+claimArgs(c)+",interval '20 seconds'))"));}
  stage(c:Claim,stage:NonNullable<Generation["stage"]>){return z.boolean().parse(this.client.query("SELECT to_jsonb(private.fixture_job_stage("+claimArgs(c)+","+txt(stageSchema.parse(stage))+"))"));}
  finish(c:Claim,result:Proposal|null,error:SolverOutcome["error"]){return z.boolean().parse(this.client.query("SELECT to_jsonb(private.finish_fixture_generation("+claimArgs(c)+","+(result?cast(JSON.stringify(result),"jsonb"):"NULL::jsonb")+","+(error?txt(error):"NULL::text")+"))"));}
  retry(c:Claim){return z.boolean().parse(this.client.query("SELECT to_jsonb(private.retry_fixture_generation("+claimArgs(c)+"))"));}
}

export class PostgresMockQuotaLedger implements MockQuotaLedger{
  private client:Client;
  constructor(config:SocketConfig,private readonly requestDigest?:string){this.client=new Client(config,"travel_planner_worker");}
  private scope(batch:MockBatch){
    const b=mockBatchSchema.parse(batch);
    return cast(b.jobId,"uuid")+","+cast(b.fence,"bigint");
  }
  reserve(batch:MockBatch,retry:0|1){
    const b=mockBatchSchema.parse(batch),r=z.union([z.literal(0),z.literal(1)]).parse(retry);
    const args=this.scope(b)+","+b.batch+","+r+","+b.origins+","+b.destinations;
    return reservationSchema.parse(this.client.query(this.requestDigest===undefined?"SELECT private.mock_quota_reserve("+args+")":"SELECT private.mock_quota_reserve_bound("+args+","+bytes(this.requestDigest)+")"));
  }
  dispatch(batch:MockBatch,id:string){
    return z.boolean().parse(this.client.query("SELECT to_jsonb(private.mock_quota_dispatch("+this.scope(batch)+","+cast(uuid.parse(id),"uuid")+"))"));
  }
  finish(batch:MockBatch,id:string,outcome:MockOutcome|"reconcile_full"){
    return z.boolean().parse(this.client.query("SELECT to_jsonb(private.mock_quota_finish("+this.scope(batch)+","+cast(uuid.parse(id),"uuid")+","+txt(z.enum(["ok","timeout","429","reconcile_full"]).parse(outcome))+"))"));
  }
  reap(){return z.number().int().nonnegative().parse(this.client.query("SELECT to_jsonb(private.mock_quota_reap())"));}
}
