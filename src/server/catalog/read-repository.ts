import type { Category, DestinationCard, DestinationDetail, Region } from "../../shared/contracts/generated";
import { eligibleDestination, rowAllowed, type Manifest, type Register, type Destination } from "./governance.mts";

export interface CatalogReadRepository {
  regions(): Region[];
  categories(): Category[];
  destinations(regionId: string): DestinationCard[];
  destination(id: string): DestinationDetail | undefined;
}
const dtoCategory = (c: Manifest["categories"][number]): Category => ({ id:c.id,slug:c.slug,name:c.name });
/** An explicit reviewed ID set is a local-only stand-in for the database publication state.
 * Never infer publication from source approval; recheck field and parent rights for each read.
 */
export class LocalCatalogRepository implements CatalogReadRepository {
  constructor(private readonly manifest:Manifest,private readonly register:Register,
    private readonly published:ReadonlySet<string>,private readonly today=()=>new Date().toISOString().slice(0,10)) {}
  private regionAllowed(r:Manifest["regions"][number],on:string) {
    return this.published.has(r.id) && rowAllowed(r,"region",this.register.sources,"display",on) &&
      rowAllowed(r,"region",this.register.sources,"durable_storage",on);
  }
  regions():Region[] {
    const on=this.today();
    return this.manifest.regions.filter(r=>this.regionAllowed(r,on)).map(r=>({
      id:r.id,name:r.name,slug:r.slug,parentId:null,timeZone:r.time_zone,countryCode:r.country_code,
      supported:r.supported,disambiguation:"Provinsi, Indonesia ("+r.slug+")"
    }));
  }
  categories():Category[] {
    return this.manifest.categories.filter(c=>c.active).sort((a,b)=>a.sort_order-b.sort_order||(a.id<b.id?-1:1)).map(dtoCategory);
  }
  private allowed(d:Destination,on:string) {
    return this.published.has(d.id)&&this.published.has(d.region_id)&&this.published.has(d.venue_id)&&
      eligibleDestination(d,this.manifest,this.register,"display",on)&&eligibleDestination(d,this.manifest,this.register,"durable_storage",on);
  }
  private card(d:Destination):DestinationCard {
    return {id:d.id,regionId:d.region_id,name:d.name,slug:d.slug,kind:d.kind,
      categories:this.categories().filter(c=>d.category_ids.includes(c.id)),asset:null,
      defaultVisitMinutes:null,availability:"unknown"};
  }
  venues(regionId:string):{id:string;name:string}[] {
    const on=this.today();
    if(!this.regions().some(r=>r.id===regionId&&r.supported))return [];
    return this.manifest.venues.filter(v=>v.region_id===regionId&&this.published.has(v.id)&&
      rowAllowed(v,"venue",this.register.sources,"display",on)&&rowAllowed(v,"venue",this.register.sources,"durable_storage",on))
      .map(v=>({id:v.id,name:v.name}));
  }
  destinations(regionId:string):DestinationCard[] {
    const on=this.today();
    return this.manifest.destinations.filter(d=>d.region_id===regionId&&this.allowed(d,on)).map(d=>this.card(d));
  }
  destination(id:string):DestinationDetail|undefined {
    const d=this.manifest.destinations.find(x=>x.id===id),on=this.today();
    if(!d||!this.allowed(d,on))return undefined;
    // Data is minimal. Never imply a verified opening window or show a private source record.
    return {...this.card(d),description:null,venueId:d.venue_id,locationLabel:null,scheduleWindows:[],
      source:{label:"Katalog kurasi — jadwal belum terverifikasi",verifiedAt:null,status:"unknown"},assets:[]};
  }
}
