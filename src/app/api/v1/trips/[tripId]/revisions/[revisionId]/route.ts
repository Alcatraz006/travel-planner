import {trips} from "@/server/trips/handler";
export const runtime="nodejs";export const dynamic="force-dynamic";
export async function GET(r:Request,c:{params:Promise<{tripId:string;revisionId:string}>}){const p=await c.params;return trips(r,"revision",p.tripId,p.revisionId);}
