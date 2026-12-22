import {spawn} from "node:child_process";
import {resolve} from "node:path";
import {z} from "zod";
import {proposalSchema} from "../server/jobs/contracts";
import type {Solve} from "./runner";
const schema=z.union([z.strictObject({result:proposalSchema,error:z.null()}),z.strictObject({result:z.null(),error:z.enum(["VALIDATION_FAILED","CONFLICT_REQUIRES_REVIEW","DATA_RIGHTS_BLOCKED","WORKER_FAILURE"])})]);
export const solveChild:Solve=(request,signal,base)=>new Promise((done,fail)=>{
  if(signal.aborted){fail(Error("Lease lost"));return;}
  // Existing lockfile-pinned dev runner; child inherits no DB configuration or credentials.
  const child=spawn(resolve("node_modules/.bin/jiti"),["src/worker/solve-child.ts"],{stdio:["pipe","pipe","ignore"],env:{PATH:process.env.PATH??"/usr/bin:/bin",NODE_ENV:"development",JITI_FS_CACHE:"false"}});
  const chunks:Buffer[]=[];let size=0;
  const abort=()=>child.kill("SIGKILL");
  signal.addEventListener("abort",abort,{once:true});
  const timeout=setTimeout(abort,15000);
  const cleanup=()=>{clearTimeout(timeout);signal.removeEventListener("abort",abort);};
  child.stdout.on("data",(b:Buffer)=>{size+=b.length;if(size>65536)abort();else chunks.push(b);});
  child.stdin.on("error",()=>{abort();});
  child.on("error",()=>{cleanup();fail(Error("Solver process unavailable"));});
  child.on("close",code=>{cleanup();if(code!==0||signal.aborted||size>65536){fail(Error("Solver interrupted"));return;}
    try{done(schema.parse(JSON.parse(Buffer.concat(chunks).toString("utf8"))));}catch{fail(Error("Invalid fixture result"));}
  });
  child.stdin.end(JSON.stringify({request,base:base??null}));
});
