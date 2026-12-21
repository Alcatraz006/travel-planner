import { guestHandler } from "../../../../server/security/guest-handler";
import { configuredIdentity } from "../../../../server/security/runtime";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const POST=guestHandler(configuredIdentity());
