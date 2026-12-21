import { createHash, createHmac, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import type { Session } from "../../shared/contracts/generated";

export const GUEST_TTL_MS = 24 * 60 * 60 * 1000;
const TOKEN = /^[A-Za-z0-9_-]{43}$/;
export const digestToken = (token: string) => createHash("sha256").update(token).digest("hex");
export interface GuestRecord { id: string; digest: string; expiresAt: number; revoked: boolean }
export interface GuestStore {
  find(digest: string): GuestRecord | undefined;
  create(record: GuestRecord, now: number): boolean;
}
export class MemoryGuestStore implements GuestStore {
  private entries = new Map<string, GuestRecord>();
  constructor(private readonly limit = 256) {}
  find(digest: string) { return this.entries.get(digest); }
  create(record: GuestRecord, now: number) {
    for (const [key, row] of this.entries) if (row.expiresAt <= now || row.revoked) this.entries.delete(key);
    if (this.entries.size >= this.limit || this.entries.has(record.digest)) return false;
    this.entries.set(record.digest, record);
    return true;
  }
  revoke(digest: string) { const row = this.entries.get(digest); if (row) row.revoked = true; }
}
export class BootstrapLimit {
  private started = -1;
  private count = 0;
  constructor(private readonly maximum = 60, private readonly windowMs = 60_000) {}
  allow(now: number) {
    if (this.started < 0 || now >= this.started + this.windowMs) { this.started = now; this.count = 0; }
    if (this.count >= this.maximum) return false;
    this.count++;
    return true;
  }
}
export class IdentityError extends Error {
  constructor(readonly status: 400|401|403|429|503, readonly code: string, message: string) { super(message); }
}
const invalid = () => new IdentityError(401, "AUTH_REQUIRED", "Sesi tidak tersedia. Silakan mulai kembali.");
const expired = () => new IdentityError(401, "SESSION_EXPIRED", "Sesi telah berakhir. Silakan mulai kembali.");
export function guestCookie(headers: Headers): string | undefined {
  const matches = (headers.get("cookie") ?? "").split(";").map(v=>v.trim()).filter(v=>v.startsWith("tp_guest="));
  if (matches.length !== 1) return undefined;
  const token=matches[0].slice("tp_guest=".length);
  return TOKEN.test(token) ? token : undefined;
}
export function requireOrigin(headers: Headers, origin: string, required = true) {
  const supplied = headers.get("origin");
  if ((required || supplied !== null) && supplied !== origin) throw new IdentityError(403,"ORIGIN_DENIED","Asal permintaan tidak diizinkan.");
}
export interface VerifiedAccount { subject: string; expiresAt: number }
export interface AccountVerifier { verify(accessToken: string): Promise<VerifiedAccount | null> }
export const disabledAccountVerifier: AccountVerifier = { async verify() { return null; } };
export type Actor = { scope:"guest"; guestId: string } | { scope:"account"; ownerId: string };
export class GuestIdentity {
  constructor(private readonly store: GuestStore, private readonly limiter: BootstrapLimit,
    private readonly origin: string, private readonly csrfKey = randomBytes(32),
    private readonly now: () => number = Date.now) {}
  private csrf(row: GuestRecord) {
    return createHmac("sha256",this.csrfKey).update("tp-guest-csrf-v1\0"+row.digest+"\0"+row.expiresAt).digest("base64url");
  }
  private active(headers: Headers) {
    const token = guestCookie(headers);
    if (!token) throw invalid();
    const row = this.store.find(digestToken(token));
    if (!row || row.revoked) throw invalid();
    if (row.expiresAt <= this.now()) throw expired();
    return row;
  }
  validateBootstrapHeaders(headers: Headers) {
    requireOrigin(headers,this.origin);
    if (headers.has("authorization")) throw new IdentityError(400,"MALFORMED_REQUEST","Bootstrap tamu tidak menerima kredensial akun.");
  }
  bootstrap(headers: Headers) {
    this.validateBootstrapHeaders(headers);
    const now=this.now();
    if (!this.limiter.allow(now)) throw new IdentityError(429,"RATE_LIMITED","Terlalu banyak permintaan. Silakan coba lagi.");
    let row: GuestRecord | undefined;
    try { row=this.active(headers); } catch (error) { if (!(error instanceof IdentityError)) throw error; }
    let cookie: string | undefined;
    if (!row) {
      const token=randomBytes(32).toString("base64url");
      row={id:randomUUID(),digest:digestToken(token),expiresAt:now+GUEST_TTL_MS,revoked:false};
      if (!this.store.create(row,now)) throw new IdentityError(503,"SERVICE_UNAVAILABLE","Sesi tamu sementara tidak tersedia.");
      cookie="tp_guest="+token+"; Path=/api/v1; Max-Age="+GUEST_TTL_MS/1000+"; HttpOnly; Secure; SameSite=Lax";
    }
    const body: Session={scope:"guest",expiresAt:new Date(row.expiresAt).toISOString(),csrfToken:this.csrf(row)};
    return { status: cookie ? 201 : 200, body, cookie };
  }
  guest(headers: Headers, mutation: boolean): Actor {
    if (mutation) requireOrigin(headers,this.origin);
    const row=this.active(headers);
    if (mutation) {
      const token=headers.get("x-csrf-token") ?? "";
      const expected=this.csrf(row);
      if (!TOKEN.test(token) || !timingSafeEqual(Buffer.from(token),Buffer.from(expected)))
        throw new IdentityError(403,"CSRF_INVALID","Permintaan tidak dapat diverifikasi.");
    }
    return {scope:"guest",guestId:row.id};
  }
  async resolve(headers: Headers, verifier: AccountVerifier, mutation: boolean): Promise<Actor> {
    if (headers.has("authorization")) {
      if (mutation) requireOrigin(headers,this.origin,false);
      const match=/^Bearer ([A-Za-z0-9._~-]{1,4096})$/i.exec(headers.get("authorization") ?? "");
      if (!match) throw invalid();
      let account: VerifiedAccount | null;
      try { account=await verifier.verify(match[1]); } catch { throw new IdentityError(503,"SERVICE_UNAVAILABLE","Verifikasi akun sementara tidak tersedia."); }
      if (!account || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(account.subject)) throw invalid();
      if (!Number.isFinite(account.expiresAt) || account.expiresAt <= this.now()) throw expired();
      return {scope:"account",ownerId:account.subject};
    }
    return this.guest(headers,mutation);
  }
}
