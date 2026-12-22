import {generationHandler} from "../../../../../server/jobs/handler";
import {configuredGenerationStore} from "../../../../../server/jobs/runtime";
import {configuredIdentity} from "../../../../../server/security/runtime";
export const runtime="nodejs";
export const dynamic="force-dynamic";
export async function GET(request:Request,{params}:{params:Promise<{generationId:string}>}){return generationHandler(configuredGenerationStore(),configuredIdentity())(request,"read",(await params).generationId);}
