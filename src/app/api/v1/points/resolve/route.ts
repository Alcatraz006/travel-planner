import {configuredRepository} from "../../../../../server/catalog/runtime";
import {configuredIdentity} from "../../../../../server/security/runtime";
import {BootstrapLimit} from "../../../../../server/security/identity";
import {pointHandler} from "../../../../../server/points/resolve";
export const runtime="nodejs";
export const dynamic="force-dynamic";
const shared=globalThis as typeof globalThis & {tpPointLimit?:BootstrapLimit};
const limiter=shared.tpPointLimit??=new BootstrapLimit(120,60_000);
export async function POST(request:Request){
  return pointHandler(configuredRepository(),configuredIdentity(),limiter)(request);
}
