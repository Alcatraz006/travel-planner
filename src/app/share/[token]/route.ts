import {readPublicShare,shareHeaders} from "@/server/shares/handler";
import {shareHtml} from "@/server/shares/html";
export const runtime="nodejs";export const dynamic="force-dynamic";
// Script-free HTML intentionally avoids hydration, prefetch, external requests and embedding the capability in app data.
export async function GET(_:Request,c:{params:Promise<{token:string}>}){
  const {status,data}=readPublicShare((await c.params).token);
  return new Response(shareHtml(data),{status,headers:{...shareHeaders,"Content-Type":"text/html; charset=utf-8","X-Content-Type-Options":"nosniff","Content-Security-Policy":"default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'",...(status===429?{"Retry-After":"60"}:{})}});
}
