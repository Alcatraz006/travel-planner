import {trips} from "@/server/trips/handler";
export const runtime="nodejs";export const dynamic="force-dynamic";
type Context={params:Promise<{tripId:string}>};
export async function GET(r:Request,c:Context){return trips(r,"revisions",(await c.params).tripId);}
export async function POST(r:Request,c:Context){return trips(r,"accept",(await c.params).tripId);}
