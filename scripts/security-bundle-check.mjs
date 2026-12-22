// Run only against a locally built production client bundle with synthetic canary env values.
// No reads from .env files, no real credential discovery, no external transmission.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
const variables=["GENERATION_CSRF_KEY","SUPABASE_SECRET_KEY","GOOGLE_MAPS_SERVER_CREDENTIAL"];
for(const name of variables){
 if(!process.env[name]?.startsWith("TP_WP0903_SYNTHETIC_"))throw Error("Expected synthetic build canaries only");
}
const markers=variables.map(name=>process.env[name]);
const privateSymbols=["private.fixture_trip_command","private.fixture_guest_find","private.fixture_share_command","tp-local-account-v1","Local generation store unavailable"];
let count=0,bytes=0,violations=0;
function scan(dir){
 for(const name of readdirSync(dir)){
  const path=join(dir,name),st=statSync(path);
  if(st.isDirectory()){scan(path);continue;}
  if(!/\.(js|css|map|json)$/.test(name))continue;
  const content=readFileSync(path);count++;bytes+=content.length;
  for(const marker of [...markers,...privateSymbols])if(content.includes(marker))violations++;
 }
}
scan(".next/static");
if(count===0||bytes===0)throw Error("No client assets found");
if(violations)throw Error("Client bundle audit failed: "+violations+" marker matches (values withheld)");
console.log("Production client bundle: "+count+" assets / "+bytes+" bytes, zero synthetic secret or private server marker matches");
