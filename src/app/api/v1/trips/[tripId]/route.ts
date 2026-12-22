import {trips} from "@/server/trips/handler";
export const runtime="nodejs";export const dynamic="force-dynamic";
type Context={params:Promise<{tripId:string}>};
export async function GET(r:Request,c:Context){return trips(r,"read",(await c.params).tripId);}
export async function PATCH(r:Request,c:Context){return trips(r,"patch",(await c.params).tripId);}
export async function DELETE(r:Request,c:Context){return trips(r,"delete",(await c.params).tripId);}
