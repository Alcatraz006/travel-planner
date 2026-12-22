import {publicShare} from "@/server/shares/handler";
export const runtime="nodejs";export const dynamic="force-dynamic";
export async function GET(_:Request,c:{params:Promise<{shareToken:string}>}){return publicShare((await c.params).shareToken);}
