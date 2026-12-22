import {trips} from "@/server/trips/handler";
export const runtime="nodejs";export const dynamic="force-dynamic";
export const GET=(r:Request)=>trips(r,"list");
export const POST=(r:Request)=>trips(r,"create");
