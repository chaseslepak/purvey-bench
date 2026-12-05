"use server";

import { headers } from "next/headers";
import { z } from "zod";
import { requestClaim } from "@/lib/claims";
import { verifyTurnstile } from "@/lib/turnstile";

export type ClaimState = { ok?: "emailed" | "review"; error?: string; email?: string } | undefined;

/** Claim or ask to remove an unclaimed profile. */
export async function submitClaim(_: ClaimState, f: FormData): Promise<ClaimState> {
  const p = z.object({
    slug: z.string().regex(/^[a-z0-9-]{1,80}$/),
    kind: z.enum(["claim", "remove"]),
    name: z.string().trim().max(120).optional().transform((v) => v || null),
    email: z.email("Enter your work email.").transform((v) => v.toLowerCase()),
  }).safeParse({ slug: f.get("slug"), kind: f.get("kind"), name: f.get("name") ?? undefined, email: String(f.get("email") ?? "").trim() });
  if (!p.success) return { error: p.error.issues[0].message };
  const ip = (await headers()).get("x-forwarded-for")?.split(",")[0]?.trim();
  if (!(await verifyTurnstile(f.get("cf-turnstile-response") as string | null, ip))) return { error: "Please complete the verification check and try again." };
  const r = await requestClaim(p.data);
  return "error" in r ? { error: r.error } : { ok: r.ok, email: p.data.email };
}
