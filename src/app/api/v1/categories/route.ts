import { readDiscovery } from "@/server/catalog/runtime";
export const runtime="nodejs";
export const dynamic="force-dynamic";
export function GET(request:Request){return readDiscovery("categories",request);}
