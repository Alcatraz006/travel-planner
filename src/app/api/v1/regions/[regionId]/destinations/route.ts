import { readDiscovery } from "@/server/catalog/runtime";
export const runtime="nodejs";
export const dynamic="force-dynamic";
export async function GET(request:Request,{params}:{params:Promise<{regionId:string}>}){return readDiscovery("destinations",request,(await params).regionId);}
