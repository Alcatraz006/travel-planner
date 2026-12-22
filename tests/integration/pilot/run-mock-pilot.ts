// Fixed fixture only. No arguments, file ingestion, or output of session IDs.
import cohort from "./mock-cohort.json";
import {evaluateMockPilot} from "./mock-pilot";
if(process.argv.length!==2)throw new Error("Fixed synthetic fixture only");
console.log(JSON.stringify(evaluateMockPilot(cohort),null,2));
