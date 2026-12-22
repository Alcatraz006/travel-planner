import {configuredWorker} from "../server/jobs/runtime";
import {runOne} from "./runner";
import {solveChild} from "./child";
import {setTimeout as delay} from "node:timers/promises";
async function main(){
  const store=configuredWorker();if(!store)throw Error("Local fixture worker disabled");
  const once=process.argv.includes("--once");let stopping=false;
  process.on("SIGINT",()=>{stopping=true;});process.on("SIGTERM",()=>{stopping=true;});
  do{
    const status=await runOne(store,solveChild);
    // Status only, never request payload, guest token or identifiers.
    if(once){process.stdout.write(status+"\n");break;}
    if(status==="idle"||status==="retry"||status==="lost")await delay(1000);
  }while(!stopping);
}
main().catch(()=>{process.stderr.write("Local fixture worker unavailable.\n");process.exitCode=1;});
