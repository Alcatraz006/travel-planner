import {z} from "zod";
import {generationRequestSchema,proposalSchema} from "../server/jobs/contracts";
import {solveFixture,solveFixtureEdit} from "../server/jobs/solver";
async function main(){
  const chunks:Buffer[]=[];let bytes=0;
  for await(const chunk of process.stdin){const b=Buffer.from(chunk);bytes+=b.length;if(bytes>98304)throw Error("Input exceeds local limit");chunks.push(b);}
  const {request,base}=z.strictObject({request:generationRequestSchema,base:proposalSchema.nullable()}).parse(JSON.parse(Buffer.concat(chunks).toString("utf8")));
  process.stdout.write(JSON.stringify(request.intent==="edit"?solveFixtureEdit(request,base):solveFixture({...request,cloudContext:null})));
}
main().catch(()=>{process.exitCode=1;});
