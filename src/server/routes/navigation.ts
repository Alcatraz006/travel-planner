/** Pure URL construction for a future trusted rights-cleared catalog adapter.
 * No fixture/user text, credentials, private anchors, URL resolution or network I/O. */
export type PublicNavigationStop=Readonly<{sequenceNo:number;kind:"start"|"visit"|"end";source:"approved_independent_public"|"fixture"|"private"|"unresolved";publicQuery:string|null}>;
export type NavigationLinks={dayNavigationUrl:string|null;stops:ReadonlyArray<{sequenceNo:number;navigationUrl:string|null}>};
const limit=2048;
function query(s:PublicNavigationStop){
  if(s.kind!=="visit"||s.source!=="approved_independent_public"||typeof s.publicQuery!=="string")return null;
  const v=s.publicQuery.trim();
  // Only a trusted server catalog projection may mark a query approved; no private points.
  return v.length>0&&v.length<=500&&!/[\u0000-\u001f\u007f|]/.test(v)&&!/^\w+:\/\//.test(v)?v:null;
}
function url(path:"search"|"dir",params:Record<string,string>){
  const result="https://www.google.com/maps/"+path+"/?"+new URLSearchParams({api:"1",...params}).toString();
  return result.length<=limit?result:null;
}
export function navigationLinks(stops:readonly PublicNavigationStop[],mode:"fixture"|"approved_independent_public"):NavigationLinks{
  const disabled={dayNavigationUrl:null,stops:stops.map(s=>({sequenceNo:s.sequenceNo,navigationUrl:null}))};
  if(mode!=="approved_independent_public"||stops.length>22||stops.some((s,i)=>s.sequenceNo!==i))return disabled;
  const visits=stops.filter(s=>s.kind==="visit"),values=visits.map(query);
  const links=stops.map(s=>{const q=query(s);return {sequenceNo:s.sequenceNo,navigationUrl:q?url("search",{query:q}):null};});
  // Private start/end are never included. Day link runs between first and last PUBLIC visit;
  // caller must explain this and offer individual first-stop navigation. Never silently drop visits.
  const dayNavigationUrl=values.length>=2&&values.length<=5&&values.every((v):v is string=>v!==null)?
    url("dir",{origin:values[0],destination:values[values.length-1],travelmode:"driving",...(values.length>2?{waypoints:values.slice(1,-1).join("|")}:{})}):null;
  return {dayNavigationUrl,stops:links};
}
