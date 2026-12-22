import type {MetadataRoute} from "next";
// Working title only; no final brand or production publication implied.
export default function manifest():MetadataRoute.Manifest {
  return {
    id:"/",name:"Travel Planner",short_name:"Travel Planner",description:"Rencanakan perjalanan dan pulihkan draf lokal.",
    lang:"id",start_url:"/",scope:"/",display:"standalone",background_color:"#F5F8F6",theme_color:"#165D54",
    icons:[
      {src:"/pwa/icon-192-v1.png",sizes:"192x192",type:"image/png",purpose:"any"},
      {src:"/pwa/icon-512-v1.png",sizes:"512x512",type:"image/png",purpose:"any"},
      {src:"/pwa/icon-maskable-512-v1.png",sizes:"512x512",type:"image/png",purpose:"maskable"},
    ],
  };
}
