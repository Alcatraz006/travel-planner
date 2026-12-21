import { BootstrapLimit, GuestIdentity, MemoryGuestStore } from "../../../../server/security/identity";
import { guestHandler } from "../../../../server/security/guest-handler";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// Explicit development-only, loopback origin. Production always fails closed.
const origin=process.env.APP_BASE_URL ?? "";
let service: GuestIdentity | null=null;
if (process.env.NODE_ENV === "development" && process.env.AUTH_MODE === "local-mock") {
  try {
    const parsed=new URL(origin);
    if (["http:","https:"].includes(parsed.protocol) && ["localhost","127.0.0.1","[::1]"].includes(parsed.hostname) && parsed.origin===origin) {
      service=new GuestIdentity(new MemoryGuestStore(),new BootstrapLimit(),origin);
    }
  } catch { /* Invalid configuration leaves endpoint disabled. */ }
}
export const POST=guestHandler(service);
