import {generationRequestSchema} from "../server/jobs/contracts";
import {solveFixture} from "../server/jobs/solver";
async function main(){
  const chunks:Buffer[]=[];let bytes=0;
  for await(const chunk of process.stdin){const b=Buffer.from(chunk);bytes+=b.length;if(bytes>32768)throw Error("Input exceeds local limit");chunks.push(b);}
  const request=generationRequestSchema.parse(JSON.parse(Buffer.concat(chunks).toString("utf8")));
  process.stdout.write(JSON.stringify(solveFixture(request)));
}
main().catch(()=>{process.exitCode=1;});
