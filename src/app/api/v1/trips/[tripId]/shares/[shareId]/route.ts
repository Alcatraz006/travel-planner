import {ownerShares} from "@/server/shares/handler";
export const runtime="nodejs";export const dynamic="force-dynamic";
export async function DELETE(r:Request,c:{params:Promise<{tripId:string;shareId:string}>}){const p=await c.params;return ownerShares(r,"revoke",p.tripId,p.shareId);}
