import {generationHandler} from "../../../../server/jobs/handler";
import {configuredGenerationStore} from "../../../../server/jobs/runtime";
import {configuredIdentity} from "../../../../server/security/runtime";
export const runtime="nodejs";
export const dynamic="force-dynamic";
export function POST(request:Request){return generationHandler(configuredGenerationStore(),configuredIdentity())(request,"create");}
