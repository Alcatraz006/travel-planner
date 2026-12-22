import {ownerShares} from "@/server/shares/handler";
export const runtime="nodejs";export const dynamic="force-dynamic";
type Context={params:Promise<{tripId:string}>};
export async function GET(r:Request,c:Context){return ownerShares(r,"list",(await c.params).tripId);}
export async function POST(r:Request,c:Context){return ownerShares(r,"create",(await c.params).tripId);}
