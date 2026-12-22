import {configuredWorker} from "../server/jobs/runtime";
if(process.argv.slice(2).join(" ")!=="--once")throw Error("Use --once for local fixture recovery");
const worker=configuredWorker();
if(!worker)throw Error("Local fixture only");
console.log("Fixture erasure completed:",worker.sweepErase());
