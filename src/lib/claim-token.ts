import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Signed links for claiming or removing an unclaimed broker profile, and for
 * opting a profile out of claim emails. Signed with EMAIL_LINK_SECRET.
 */
export const CLAIM_DAYS = 3;
type Claims = { r: string; n: string; e: number };

function secret(): string {
  const s = process.env.EMAIL_LINK_SECRET;
  if (!s) throw new Error("EMAIL_LINK_SECRET is not set");
  return s;
}
const mac = (scope: string, body: string) => createHmac("sha256", secret()).update(`${scope}:${body}`).digest("base64url");
const same = (a: string, b: string) => { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && timingSafeEqual(x, y); };

export function signClaim(requestId: string, nonce: string, now = Date.now()): string {
  const body = Buffer.from(JSON.stringify({ r: requestId, n: nonce, e: now + CLAIM_DAYS * 864e5 } satisfies Claims)).toString("base64url");
  return `${body}.${mac("claim", body)}`;
}

export function verifyClaim(token: string, now = Date.now()): { ok: true; requestId: string; nonce: string } | { ok: false; reason: "invalid" | "expired" } {
  const [body, sig] = token.split(".");
  if (!body || !sig || !same(mac("claim", body), sig)) return { ok: false, reason: "invalid" };
  let c: Claims;
  try { c = JSON.parse(Buffer.from(body, "base64url").toString("utf8")); } catch { return { ok: false, reason: "invalid" }; }
  if (typeof c?.r !== "string" || typeof c?.n !== "string" || typeof c?.e !== "number") return { ok: false, reason: "invalid" };
  if (c.e < now) return { ok: false, reason: "expired" };
  return { ok: true, requestId: c.r, nonce: c.n };
}

/** "Stop emailing us" link for a listing's claim emails. */
export const signOptout = (listingId: string) => mac("optout", listingId);
export const verifyOptout = (listingId: string, sig: string) => same(signOptout(listingId), sig);

/** The registrable part of a website or email domain: "www.acme-sales.com" / "jo@acme-sales.com" → "acme-sales.com". */
export function baseDomain(urlOrEmail: string | null | undefined): string | null {
  if (!urlOrEmail) return null;
  let host = urlOrEmail.trim().toLowerCase();
  if (host.includes("@")) host = host.split("@").pop()!;
  else { try { host = new URL(/^https?:\/\//.test(host) ? host : `https://${host}`).hostname; } catch { return null; } }
  host = host.replace(/^www\./, "").replace(/\.$/, "");
  const parts = host.split(".").filter(Boolean);
  if (parts.length < 2) return null;
  // Two-label public suffixes (acme.co.uk, acme.com.au) keep three labels.
  const twoLabel = /^(co|com|net|org|ac|gov)\.[a-z]{2}$/.test(parts.slice(-2).join("."));
  return parts.slice(twoLabel ? -3 : -2).join(".");
}

/** True when the email is at the brokerage's own website domain. */
export function emailMatchesSite(email: string, website: string | null | undefined): boolean {
  const a = baseDomain(email), b = baseDomain(website);
  return !!a && !!b && a === b;
}
