import {previewHandler} from "../../../../../server/routes/preview";
import {configuredGenerationStore} from "../../../../../server/jobs/runtime";
import {configuredIdentity} from "../../../../../server/security/runtime";
export const runtime="nodejs";
export const dynamic="force-dynamic";
export function POST(request:Request){return previewHandler(configuredGenerationStore(),configuredIdentity())(request);}
