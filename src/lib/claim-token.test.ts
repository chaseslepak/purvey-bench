import { beforeAll, describe, expect, it } from "vitest";
import { baseDomain, CLAIM_DAYS, emailMatchesSite, signClaim, signOptout, verifyClaim, verifyOptout } from "./claim-token";

beforeAll(() => { process.env.EMAIL_LINK_SECRET = "test-secret"; });

describe("claim links", () => {
  it("round-trip, expire and reject tampering", () => {
    const t = signClaim("req-1", "nonce", 0);
    expect(verifyClaim(t, 1)).toEqual({ ok: true, requestId: "req-1", nonce: "nonce" });
    expect(verifyClaim(t, CLAIM_DAYS * 864e5 + 1)).toEqual({ ok: false, reason: "expired" });
    const [, sig] = t.split(".");
    const forged = Buffer.from(JSON.stringify({ r: "req-2", n: "nonce", e: 9e15 })).toString("base64url");
    expect(verifyClaim(`${forged}.${sig}`).ok).toBe(false);
    expect(verifyClaim("x").ok).toBe(false);
  });
  it("opt-out signatures are per listing", () => {
    expect(verifyOptout("a", signOptout("a"))).toBe(true);
    expect(verifyOptout("b", signOptout("a"))).toBe(false);
  });
});

describe("domain matching", () => {
  it("compares registrable domains", () => {
    expect(baseDomain("https://www.Acme-Sales.com/about")).toBe("acme-sales.com");
    expect(baseDomain("jo@team.acme-sales.com")).toBe("acme-sales.com");
    expect(baseDomain("acme.co.uk")).toBe("acme.co.uk");
    expect(emailMatchesSite("jo@acme-sales.com", "www.acme-sales.com")).toBe(true);
    expect(emailMatchesSite("jo@gmail.com", "acme-sales.com")).toBe(false);
    expect(emailMatchesSite("jo@acme-sales.com.evil.io", "acme-sales.com")).toBe(false);
    expect(emailMatchesSite("jo@acme-sales.com", null)).toBe(false);
  });
});
