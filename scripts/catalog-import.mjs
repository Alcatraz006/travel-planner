// Offline generator. Never connects to a DB or downloads data.
import { readFileSync } from "node:fs";
import { readCatalog,assertPublishable } from "../src/server/catalog/governance.mts";
const root=new URL("../",import.meta.url);
const raw=(path)=>JSON.parse(readFileSync(new URL(path,root),"utf8"));
const {manifest:m,register:r}=readCatalog(raw("catalog/bali/manifest.json"),raw("catalog/bali/source-rights.json"));
const mode=process.argv[2]??"--check";
if(!["--check","--draft-local","--publish-local"].includes(mode)||process.argv.length>3)throw Error("Use --check, --draft-local or --publish-local; no remote target allowed");
const on=new Date().toISOString().slice(0,10);
if(mode==="--check"){console.log(`Bali catalog check: ${m.regions.length} region, ${m.venues.length} venues, ${m.destinations.length} destinations, ${m.categories.length} categories, ${r.sources.length} sources; schedules/assets empty; draft OK`);assertPublishable(m,r,on);console.log("Reviewed minimal fields eligible for isolated local publication test; no live publication");process.exit(0);}
if(mode==="--publish-local")assertPublishable(m,r,on);
const q=v=>v===null?"NULL":typeof v==="boolean"?String(v):typeof v==="number"?String(v):"'"+String(v).replaceAll("'","''")+"'";
const j=v=>q(JSON.stringify(v))+"::jsonb";
const insert=(table,cols,vals)=>"INSERT INTO "+table+"("+cols.join(",")+") VALUES ("+vals.join(",")+");";
const line=s=>console.log(s);
line("-- Generated offline; one-shot import into isolated test database only. No provider calls.");
line("BEGIN; SET LOCAL standard_conforming_strings=on;");
line("DO $$ BEGIN IF current_database()<>'travel_planner_test' OR inet_server_addr() IS NOT NULL OR current_setting('travel_planner.catalog_mode',true) IS DISTINCT FROM 'local_review' THEN RAISE EXCEPTION 'Catalog import requires disposable local_review database'; END IF; END $$;");
for(const s of r.sources)line(insert("private.data_sources",["id","source_type","publisher","source_uri","license_code","rights","permitted_fields","review_status","verified_at","reviewed_at","valid_until","notes"],[q(s.id),q(s.source_type),q(s.publisher),q(s.source_uri),q(s.license_code),j(s.rights),j(s.permitted_fields),q(s.review_status),q(s.verified_on+"T00:00:00Z"),q(s.reviewed_on?s.reviewed_on+"T00:00:00Z":null),s.valid_until?q(s.valid_until)+"::date + interval '1 day'": "NULL",q(s.notes+" References: "+s.verification_references.join(" "))]));
for(const v of m.regions)line(insert("public.regions",["id","name","slug","admin_type","country_code","time_zone","supported","publication","source_id","provenance"],[q(v.id),q(v.name),q(v.slug),q(v.admin_type),q(v.country_code),q(v.time_zone),q(v.supported),q(v.publication),q(v.source_id),j(v.provenance)]));
for(const c of m.categories)line(insert("public.categories",["id","slug","name","active","sort_order"],[q(c.id),q(c.slug),q(c.name),q(c.active),q(c.sort_order)]));
for(const v of m.venues)line(insert("public.venues",["id","region_id","name","publication","source_id","provenance"],[q(v.id),q(v.region_id),q(v.name),q(v.publication),q(v.source_id),j(v.provenance)]));
for(const d of m.destinations){
 line(insert("public.destinations",["id","region_id","venue_id","name","slug","kind","availability_status","publication","source_id","provenance"],[q(d.id),q(d.region_id),q(d.venue_id),q(d.name),q(d.slug),q(d.kind),q(d.availability_status),q(d.publication),q(d.source_id),j(d.provenance)]));
 for(const category of d.category_ids)line(insert("public.destination_categories",["destination_id","category_id"],[q(d.id),q(category)]));
}
if(mode==="--publish-local"){
 for(const v of m.regions)line("UPDATE public.regions SET publication='published' WHERE id="+q(v.id)+";");
 for(const v of m.venues)line("UPDATE public.venues SET publication='published' WHERE id="+q(v.id)+";");
 for(const d of m.destinations)line("UPDATE public.destinations SET publication='published' WHERE id="+q(d.id)+";");
}
line("COMMIT;");
