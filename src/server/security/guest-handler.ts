import { randomUUID } from "node:crypto";
import { GuestIdentity, IdentityError } from "./identity";
import type { Error as ApiError } from "../../shared/contracts/generated";
import { isSession } from "../../shared/contracts/guards";

export function errorResponse(status: number, code: string, message: string, requestId = randomUUID()) {
  const body: ApiError = { error: {code,message,requestId,details:[]} };
  const headers = new Headers({"Cache-Control":"no-store","X-Request-ID":requestId});
  if (status === 429) headers.set("Retry-After","60");
  return Response.json(body,{status,headers});
}
export function guestHandler(identity: GuestIdentity | null) {
  return async (request: Request): Promise<Response> => {
    const requestId=randomUUID();
    if (!identity) return errorResponse(503,"SERVICE_UNAVAILABLE","Sesi tamu belum diaktifkan.",requestId);
    try {
      identity.validateBootstrapHeaders(request.headers);
      // Next can expose an empty POST as a non-null stream. Do not buffer arbitrary payloads.
      const length=request.headers.get("content-length");
      if (length !== null && length !== "0") throw new IdentityError(400,"MALFORMED_REQUEST","Bootstrap tidak membutuhkan payload.");
      if (request.body) {
        const reader=request.body.getReader();
        const chunk=await reader.read();
        if (!chunk.done) {
          void reader.cancel().catch(()=>{});
          throw new IdentityError(400,"MALFORMED_REQUEST","Bootstrap tidak membutuhkan payload.");
        }
      }
      const {status,body,cookie}=identity.bootstrap(request.headers);
      if (!isSession(body)) throw new Error("Invalid session DTO");
      const headers=new Headers({"Cache-Control":"no-store","X-Request-ID":requestId});
      if (cookie) headers.append("Set-Cookie",cookie);
      return Response.json(body,{status,headers});
    } catch (error) {
      if (error instanceof IdentityError) return errorResponse(error.status,error.code,error.message,requestId);
      return errorResponse(500,"INTERNAL_ERROR","Terjadi kesalahan. Silakan coba lagi.",requestId);
    }
  };
}
