/** Catalog-only policy. Input is operator-controlled JSON; strict shape and field-level rights. */
export const uses = ["display","durable_storage","scheduling","derived_storage","share","export"] as const;
export type Use = typeof uses[number];
export type Rights = Record<Use, boolean>;
export const fields = {
  region:["name","slug","admin_type","country_code","time_zone","supported"],
  venue:["name","region_id"],
  destination:["name","slug","region_id","venue_id","kind","availability_status"]
} as const;
type Group = keyof typeof fields;
export type Source = {
  id:string; source_type:"curated"|"licensed"|"external_reference"; publisher:string;
  source_uri:string|null; license_code:string|null; rights:Rights; permitted_fields:Record<string,Rights>;
  review_status:"pending"|"approved"|"withdrawn"; verified_on:string; reviewed_on:string|null;
  valid_until:string|null; notes:string; verification_references:string[];
};
type Row = {id:string; name:string; publication:"draft"; source_id:string; provenance:Record<string,string>};
export type Region = Row & {slug:string;admin_type:"province";country_code:"ID";time_zone:"Asia/Makassar";supported:boolean};
export type Venue = Row & {region_id:string};
export type Destination = Row & {region_id:string;venue_id:string;slug:string;kind:"attraction"|"event"|"experience";availability_status:"unknown";category_ids:string[]};
export type Category = {id:string;slug:string;name:string;active:boolean;sort_order:number};
export type Manifest = {schema_version:1;pilot:"bali";data_mode:"curated";as_of:string;regions:Region[];categories:Category[];venues:Venue[];destinations:Destination[];schedules:[];assets:[]};
export type Register = {schema_version:1;pilot:"bali";as_of:string;sources:Source[]};
type Obj = Record<string,unknown>;
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const slug=/^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const obj=(v:unknown):v is Obj=>typeof v==="object" && v!==null && !Array.isArray(v);
const string=(v:unknown,max=200):v is string=>typeof v==="string" && v.trim()===v && v.length>0 && v.length<=max;
const id=(v:unknown):v is string=>typeof v==="string" && uuid.test(v);
const date=(v:unknown):v is string=>typeof v==="string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && Number.isFinite(Date.parse(v)) && new Date(v).toISOString().slice(0,10)===v;
const keys=(v:unknown,wanted:readonly string[]):v is Obj=>obj(v) && Object.keys(v).length===wanted.length && wanted.every(k=>Object.hasOwn(v,k));
const canonicalUrl=(v:unknown)=>{if(!string(v,600))return false;try{const u=new URL(v);return u.protocol==="https:"&&!u.username&&!u.password&&!u.search&&!u.hash;}catch{return false;}};
const rights=(v:unknown):v is Rights=>keys(v,uses)&&uses.every(k=>typeof v[k]==="boolean");
const groupFields=new Set(Object.entries(fields).flatMap(([g,fs])=>fs.map(f=>g+"."+f)));
const fail=(message:string):never=>{throw new Error(message);};
const check=(condition:unknown,message:string)=>{if(!condition)fail(message);};
const sourceKeys=["id","source_type","publisher","source_uri","license_code","rights","permitted_fields","review_status","verified_on","reviewed_on","valid_until","notes","verification_references"];
const rowKeys=["id","name","publication","source_id","provenance"];
const rowFields=(g:Group)=>[...rowKeys,...fields[g].filter(f=>f!=="name"),...(g==="destination"?["category_ids"]:[])];
export function readCatalog(rawManifest:unknown,rawRegister:unknown):{manifest:Manifest;register:Register} {
  if(!keys(rawRegister,["schema_version","pilot","as_of","sources"])||rawRegister.schema_version!==1||rawRegister.pilot!=="bali"||!date(rawRegister.as_of)||!Array.isArray(rawRegister.sources))fail("invalid source register");
  if(!keys(rawManifest,["schema_version","pilot","data_mode","as_of","regions","categories","venues","destinations","schedules","assets"])||rawManifest.schema_version!==1||rawManifest.pilot!=="bali"||rawManifest.data_mode!=="curated"||!date(rawManifest.as_of))fail("invalid manifest or fixture mode");
  const m=rawManifest as unknown as Manifest;
  const r=rawRegister as unknown as Register;
  check(m.as_of===r.as_of,"date mismatch");
  check(r.sources.length>0&&r.sources.length<=100,"source size");
  const sourceIds=new Set<string>();
  for(const s of r.sources){
    check(keys(s,sourceKeys)&&id(s.id)&&!sourceIds.has(s.id),"invalid/duplicate source");
    sourceIds.add(s.id);
    check(["curated","licensed","external_reference"].includes(s.source_type),"synthetic or unsupported source");
    check(string(s.publisher)&&string(s.notes,2000)&& (s.source_uri===null||canonicalUrl(s.source_uri)) && (s.license_code===null||string(s.license_code,100)),"invalid source metadata");
    check(rights(s.rights)&&obj(s.permitted_fields),"invalid rights shape");
    for(const [f,v] of Object.entries(s.permitted_fields))check(groupFields.has(f)&&rights(v)&&uses.every(u=>!v[u]||s.rights[u]),"unauthorized field/rights shape");
    check(["pending","approved","withdrawn"].includes(s.review_status)&&date(s.verified_on)&&s.verified_on<=r.as_of&&(s.reviewed_on===null||date(s.reviewed_on))&&(s.valid_until===null||date(s.valid_until)),"invalid review dates");
    check(s.reviewed_on===null||s.reviewed_on>=s.verified_on&&s.reviewed_on<=r.as_of,"invalid review chronology");
    check(s.review_status!=="approved"||(s.reviewed_on!==null&&s.license_code!==null),"missing reviewed rights");
    check(s.source_type!=="licensed"||(s.license_code==="CC0-1.0"&&canonicalUrl(s.source_uri)),"unapproved license type");
    check(s.source_type!=="curated"||s.license_code==="FIRST_PARTY_FACTS","curated license required");
    if(s.source_type==="external_reference")check(s.review_status!=="approved"&&uses.every(u=>!s.rights[u])&&Object.keys(s.permitted_fields).length===0,"reference-only source cannot convey rights");
    check(Array.isArray(s.verification_references)&&s.verification_references.every(canonicalUrl),"invalid verification references");
  }
  check(Array.isArray(m.regions)&&m.regions.length===1&&Array.isArray(m.venues)&&m.venues.length>0&&m.venues.length<=100&&Array.isArray(m.destinations)&&m.destinations.length>0&&m.destinations.length<=100&&Array.isArray(m.categories)&&m.categories.length>0&&m.categories.length<=30,"catalog size");
  check(Array.isArray(m.schedules)&&m.schedules.length===0&&Array.isArray(m.assets)&&m.assets.length===0,"pilot schedules/assets must stay empty until reviewed");
  const allIds=new Set<string>(sourceIds);
  const seen=(value:string)=>{check(id(value)&&!allIds.has(value),"invalid/duplicate row ID");allIds.add(value);};
  const baseRow=(row:Row,g:Group)=>{
    check(keys(row,rowFields(g))&&string(row.name,120)&&row.publication==="draft"&&sourceIds.has(row.source_id),"invalid row or raw publication/payload");
    seen(row.id);
    check(keys(row.provenance,fields[g])&&Object.values(row.provenance).every(v=>id(v)&&sourceIds.has(v)),"invalid provenance field map");
    for(const f of fields[g]){
      const s=r.sources.find(x=>x.id===row.provenance[f])!;
      check(s.source_type!=="external_reference"&&s.permitted_fields[g+"."+f]!==undefined,"unlicensed provenance field");
    }
  };
  const region=m.regions[0];baseRow(region,"region");
  check(region.slug==="bali"&&region.name==="Bali"&&region.admin_type==="province"&&region.country_code==="ID"&&region.time_zone==="Asia/Makassar"&&region.supported===true,"pilot region invalid");
  const categorySlugs=new Set<string>();
  for(const c of m.categories){check(keys(c,["id","slug","name","active","sort_order"])&&string(c.slug)&&slug.test(c.slug)&&!categorySlugs.has(c.slug)&&string(c.name,120)&&c.active===true&&Number.isSafeInteger(c.sort_order)&&c.sort_order>=0,"invalid category");seen(c.id);categorySlugs.add(c.slug);}
  const venues=new Map<string,Venue>();
  for(const v of m.venues){baseRow(v,"venue");check(v.region_id===region.id,"foreign venue region");venues.set(v.id,v);}
  const destSlugs=new Set<string>();
  for(const d of m.destinations){baseRow(d,"destination");check(d.region_id===region.id&&venues.has(d.venue_id)&&string(d.slug)&&slug.test(d.slug)&&!destSlugs.has(d.slug)&&["attraction","event","experience"].includes(d.kind)&&d.availability_status==="unknown","invalid destination scope/availability");destSlugs.add(d.slug);
    check(Array.isArray(d.category_ids)&&d.category_ids.length>0&&new Set(d.category_ids).size===d.category_ids.length&&d.category_ids.every(k=>m.categories.some(c=>c.id===k)),"invalid categories");
  }
  return {manifest:m,register:r};
}
function allowed(s:Source|undefined,key:string,use:Use,on:string):boolean{
  return !!s && ((s.source_type==="curated"&&s.license_code==="FIRST_PARTY_FACTS")||(s.source_type==="licensed"&&s.license_code==="CC0-1.0"))&&s.review_status==="approved"&&s.reviewed_on!==null&&s.reviewed_on<=on&&s.verified_on<=on&&(!s.valid_until||s.valid_until>=on)&&s.rights[use]===true&&s.permitted_fields[key]?.[use]===true;
}
export function rowAllowed(row:Row,group:Group,sources:Source[],use:Use,on:string):boolean{
  if(!date(on)||!keys(row.provenance,fields[group]))return false;
  const primary=sources.find(s=>s.id===row.source_id);
  return !!primary&&primary.review_status==="approved"&&primary.source_type!=="external_reference"&&primary.reviewed_on!==null&&primary.reviewed_on<=on&&primary.verified_on<=on&&(!primary.valid_until||primary.valid_until>=on)&&primary.rights[use]===true&&fields[group].every(f=>allowed(sources.find(s=>s.id===row.provenance[f]),group+"."+f,use,on));
}
export function eligibleDestination(d:Destination,m:Manifest,r:Register,use:Use,on:string):boolean{
  const region=m.regions.find(x=>x.id===d.region_id);
  const venue=m.venues.find(x=>x.id===d.venue_id&&x.region_id===d.region_id);
  return !!region&&region.supported&&!!venue&&rowAllowed(region,"region",r.sources,use,on)&&rowAllowed(venue,"venue",r.sources,use,on)&&rowAllowed(d,"destination",r.sources,use,on)&&d.category_ids.length>0&&d.category_ids.every(x=>m.categories.some(c=>c.id===x&&c.active));
}
export function assertPublishable(m:Manifest,r:Register,on:string) {
  for(const use of ["display","durable_storage"] as const){
    check(m.regions.every(x=>rowAllowed(x,"region",r.sources,use,on)),"region rights blocked: "+use);
    check(m.venues.every(x=>rowAllowed(x,"venue",r.sources,use,on)),"venue rights blocked: "+use);
    check(m.destinations.every(d=>eligibleDestination(d,m,r,use,on)),"destination rights blocked: "+use);
  }
}
