import { readDiscovery } from "@/server/catalog/runtime";
export const runtime="nodejs";
export const dynamic="force-dynamic";
export async function GET(request:Request,{params}:{params:Promise<{destinationId:string}>}){return readDiscovery("destination",request,(await params).destinationId);}
