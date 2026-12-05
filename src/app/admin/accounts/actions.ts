"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireAdmin } from "@/lib/admin";
import { accountSchema, addOwner, createAccount, sendWelcome, setOwnerPassword } from "@/lib/admin-accounts";
import { decideRequest, sendClaimInvite } from "@/lib/claims";
import { createAdminClient } from "@/lib/supabase/admin";

function back(msg: { ok?: string; err?: string }, path = "/admin/accounts"): never {
  revalidatePath("/admin/accounts"); revalidatePath("/admin/brands"); revalidatePath("/admin/listings");
  redirect(`${path}${path.includes("?") ? "&" : "?"}${new URLSearchParams(msg as Record<string, string>)}`);
}
const field = (f: FormData, k: string) => (f.get(k) == null ? undefined : String(f.get(k)));

/** Set up a brand or brokerage; optionally email the owner their sign-in link right away. */
export async function setUpAccount(f: FormData) {
  const { s } = await requireAdmin();
  const keys = ["type", "name", "website", "hqCity", "hqState", "ownerName", "ownerEmail", "ownerPhone", "about", "states", "retailers", "channels", "distributors", "categories", "publish", "send", "note"];
  const parsed = accountSchema.safeParse(Object.fromEntries(keys.map((k) => [k, field(f, k)])));
  if (!parsed.success) back({ err: parsed.error.issues[0].message });
  const input = parsed.data!;
  if (input.send && !input.ownerEmail) back({ err: "Add the owner's email to send them a sign-in link." });
  const r = await createAccount(input, s.userId);
  if ("error" in r) back({ err: r.error });
  let msg = `${input.name} is set up${input.ownerEmail ? ` with ${input.ownerEmail} as owner` : " (no owner yet)"}.`;
  if (input.send) {
    const w = await sendWelcome(r.orgId, { note: input.note, from: s.name });
    msg += "error" in w ? ` ${w.error}` : ` ${w.ok}`;
  } else if (input.ownerEmail) msg += " Nothing was sent yet.";
  if (r.notes.length) msg += ` ${r.notes.join(" ")}`;
  back({ ok: msg });
}

/** Email (or re-email) the owner their sign-in link. A new link replaces the old one. */
export async function sendLoginLink(f: FormData) {
  const { s } = await requireAdmin();
  const orgId = z.uuid().parse(String(f.get("orgId")));
  const r = await sendWelcome(orgId, { note: String(f.get("note") ?? "").trim().slice(0, 600) || null, from: s.name });
  back("error" in r ? { err: r.error } : { ok: r.ok }, String(f.get("back") || "/admin/accounts"));
}

/** Give an organization set up without an owner its owner, and optionally send the link. */
export async function setOwner(f: FormData) {
  const { s } = await requireAdmin();
  const orgId = z.uuid().parse(String(f.get("orgId")));
  const email = z.email("Enter a valid email.").safeParse(String(f.get("email") ?? "").trim().toLowerCase());
  if (!email.success) back({ err: email.error.issues[0].message });
  const name = String(f.get("name") ?? "").trim().slice(0, 120) || null;
  const db = createAdminClient();
  const { data: org } = await db.from("organizations").select("type, name").eq("id", orgId).single();
  if (!org) back({ err: "Organization not found." });
  const r = await addOwner(db, orgId, org!.type as "brand" | "broker", email.data!, name, null);
  if ("error" in r) back({ err: r.error });
  if (org!.type === "broker") {
    const { data: l } = await db.from("broker_listings").select("id").eq("org_id", orgId).single();
    if (l) await db.from("broker_contacts").update({ name, email: email.data }).eq("listing_id", l.id).is("email", null);
  }
  if (f.get("send") === "1") {
    const w = await sendWelcome(orgId, { from: s.name });
    back("error" in w ? { err: `Owner added, but ${w.error}` } : { ok: `Owner added. ${w.ok}` });
  }
  back({ ok: `${email.data} is now the owner of ${org!.name}. Nothing was sent yet.` });
}

/** Give the owner a temporary password to share directly. */
export async function setTempPassword(f: FormData) {
  await requireAdmin();
  const orgId = z.uuid().parse(String(f.get("orgId")));
  const r = await setOwnerPassword(orgId, String(f.get("password") ?? ""));
  back("error" in r ? { err: r.error } : { ok: r.ok });
}

/** Approve or reject a claim or removal request that wasn't verified by email domain. */
export async function decideClaim(f: FormData) {
  const { s } = await requireAdmin();
  const id = z.uuid().parse(String(f.get("requestId")));
  const r = await decideRequest(id, f.get("approve") === "1", s.userId);
  back("error" in r ? { err: r.error } : { ok: r.ok }, "/admin/accounts#claims");
}

/** Email claim invites to unclaimed profiles with a public email: first invite, then one follow-up a week later. Up to 50 per click. */
export async function sendClaimInvites() {
  await requireAdmin();
  if (!process.env.PURVEY_POSTAL_ADDRESS?.trim()) back({ err: "Set PURVEY_POSTAL_ADDRESS (Purvey's mailing address) in Vercel first. Marketing email law requires it in every invite." }, "/admin/accounts#claims");
  const db = createAdminClient();
  const { data } = await db.from("broker_listings").select("id").eq("claim_status", "unclaimed").eq("status", "live").is("claim_optout_at", null).lt("claim_invites", 2).order("claim_invited_at", { ascending: true, nullsFirst: true }).limit(80);
  let sent = 0; const skipped: Record<string, number> = {};
  for (const l of data ?? []) {
    if (sent >= 50) break;
    const r = await sendClaimInvite(l.id as string, "outreach");
    if ("ok" in r) sent++; else skipped[r.skipped] = (skipped[r.skipped] ?? 0) + 1;
  }
  const why = Object.entries(skipped).map(([k, n]) => `${n} ${k}`).join(", ");
  back({ ok: `Sent ${sent} claim invite${sent === 1 ? "" : "s"}.${why ? ` Skipped: ${why}.` : ""}` }, "/admin/accounts#claims");
}

/** Record that Chase emailed this brokerage from his own inbox (counts toward the two-touch limit). */
export async function markInviteSent(f: FormData) {
  await requireAdmin();
  const id = z.uuid().parse(String(f.get("listingId")));
  const db = createAdminClient();
  const { data: l } = await db.from("broker_listings").select("claim_invites, organizations(name)").eq("id", id).single();
  await db.from("broker_listings").update({ claim_invites: ((l?.claim_invites as number) ?? 0) + 1, claim_invited_at: new Date().toISOString() }).eq("id", id);
  back({ ok: `Marked ${(l?.organizations as unknown as { name: string } | null)?.name ?? "it"} as emailed.` }, "/admin/accounts#personal");
}
