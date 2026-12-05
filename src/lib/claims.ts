import "server-only";
import { z } from "zod";
import { addOwner, sendWelcome } from "@/lib/admin-accounts";
import { resolveNames } from "@/lib/brand-setup";
import { baseDomain, emailMatchesSite, signClaim, signOptout, verifyClaim } from "@/lib/claim-token";
import { sendNow } from "@/lib/email/send";
import { APP_URL } from "@/lib/site";
import { createAdminClient } from "@/lib/supabase/admin";
import { newNonce } from "@/lib/welcome-token";

/**
 * Unclaimed broker profiles. Purvey builds a brokerage's profile from public
 * information (its own website), publishes it marked "unclaimed", and the
 * brokerage claims it free or asks for it to be removed. Service role only,
 * behind requireAdmin() or the public claim pages' own checks.
 */
type Db = ReturnType<typeof createAdminClient>;
type Ref = { id: number; name: string };
/** A to-one embed comes back as an object; be tolerant of either shape. */
const one = <T,>(x: T | T[] | null | undefined): T | null => (Array.isArray(x) ? x[0] ?? null : x ?? null);
const names = z.array(z.string().trim().min(1).max(120).regex(/^[^<>]+$/)).max(150).default([]);
const opt = (n: number) => z.string().trim().max(n).optional().nullable().transform((v) => v || null);
const url = z.string().trim().max(300).transform((v) => (/^https?:\/\//i.test(v) ? v : `https://${v}`)).pipe(z.url());

export const brokerSpecSchema = z.object({
  name: z.string().trim().min(1).max(120),
  website: url,
  source_url: url.optional().nullable(),
  hq_city: opt(80),
  hq_state: z.string().trim().toUpperCase().regex(/^[A-Z]{2}$/).optional().nullable(),
  about: z.string().trim().min(40, "about: write at least 40 characters, in your own words").max(500),
  email: z.union([z.literal(""), z.email()]).optional().nullable().transform((v) => (v ? v.toLowerCase() : null)),
  phone: opt(40),
  logo_url: url.optional().nullable(),
  states: z.array(z.string().trim().toUpperCase().regex(/^[A-Z]{2}$/)).max(60).default([]),
  regions: z.array(z.string().trim().toLowerCase().regex(/^[a-z]{2,20}$/)).max(10).default([]),
  channels: names, categories: names, distributors: names, retailers: names,
});
export type BrokerSpec = z.output<typeof brokerSpecSchema>;
export const importSchema = z.union([z.array(brokerSpecSchema).min(1).max(50), brokerSpecSchema.transform((x) => [x])]);

export type ImportResult = { name: string; status: "created" | "updated" | "skipped" | "error"; note: string; slug?: string };

const slugify = (s: string) => s.toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "broker";
async function uniqueSlug(db: Db, name: string) {
  const base = slugify(name);
  for (let n = 1; n < 200; n++) {
    const slug = n === 1 ? base : `${base}-${n}`;
    const { data } = await db.from("organizations").select("id").eq("slug", slug).maybeSingle();
    if (!data) return slug;
  }
  return `${base}-${Date.now()}`;
}

/** Create or refresh unclaimed broker profiles. Matching is by website domain, so a re-run updates; claimed profiles are never touched. */
export async function importBrokers(specs: BrokerSpec[], adminId: string): Promise<ImportResult[]> {
  const db = createAdminClient();
  const list = (t: string) => db.from(t).select("id, name").eq("active", true);
  const [ret, chan, dist, cat, st] = await Promise.all([list("retailers"), list("channels"), list("distributors"), list("categories"), db.from("states").select("code, region_code")]);
  const R = (ret.data ?? []) as Ref[], C = (chan.data ?? []) as Ref[], D = (dist.data ?? []) as Ref[], K = (cat.data ?? []) as Ref[];
  const allStates = (st.data ?? []) as { code: string; region_code: string }[];
  const { data: brokers } = await db.from("organizations").select("id, name, website, slug, broker_listings(id, claim_status)").eq("type", "broker");
  const byDomain = new Map<string, { id: string; slug: string; listing: { id: string; claim_status: string } | null }>();
  for (const b of brokers ?? []) {
    const d = baseDomain(b.website as string | null);
    const l = one(b.broker_listings as unknown as { id: string; claim_status: string } | null);
    if (d) byDomain.set(d, { id: b.id as string, slug: b.slug as string, listing: l });
  }

  const { data: removedRows } = await db.from("removed_brokers").select("domain");
  const removed = new Set((removedRows ?? []).map((r) => r.domain as string));

  const out: ImportResult[] = [];
  for (const spec of specs) {
    try {
      const domain = baseDomain(spec.website);
      if (!domain) { out.push({ name: spec.name, status: "error", note: "Website isn't a valid domain." }); continue; }
      if (removed.has(domain)) { out.push({ name: spec.name, status: "skipped", note: "This brokerage asked to be removed; not listed again." }); continue; }
      const existing = byDomain.get(domain);
      if (existing?.listing && existing.listing.claim_status !== "unclaimed") { out.push({ name: spec.name, status: "skipped", note: "Already claimed by the brokerage; not changed.", slug: existing.slug }); continue; }

      const Cn = resolveNames(spec.channels, C), Dn = resolveNames(spec.distributors, D), Kn = resolveNames(spec.categories, K);
      const states = [...new Set([...spec.states, ...allStates.filter((s) => spec.regions.includes(s.region_code)).map((s) => s.code)])].filter((c) => allStates.some((s) => s.code === c));
      const listingFields = {
        about: spec.about, claim_status: "unclaimed", source_url: spec.source_url ?? spec.website, imported_at: new Date().toISOString(),
        channels: Cn.ids, other_channels: Cn.other.slice(0, 20), distributors: Dn.ids, other_distributors: Dn.other.slice(0, 20), categories: Kn.ids, other_categories: Kn.other.slice(0, 20),
      };
      const orgFields = { name: spec.name, website: spec.website, hq_city: spec.hq_city, hq_state: spec.hq_state ?? null, ...(spec.logo_url ? { logo_url: spec.logo_url } : {}) };

      let orgId: string, listingId: string, slug: string;
      if (existing?.listing) {
        orgId = existing.id; listingId = existing.listing.id; slug = existing.slug;
        await db.from("organizations").update(orgFields).eq("id", orgId);
        const { error } = await db.from("broker_listings").update(listingFields).eq("id", listingId);
        if (error) throw error;
        await db.from("broker_contacts").update({ email: spec.email, phone: spec.phone }).eq("listing_id", listingId);
        await db.from("broker_states").delete().eq("listing_id", listingId);
        await db.from("broker_retailers").delete().eq("listing_id", listingId);
      } else {
        slug = await uniqueSlug(db, spec.name);
        const { data: org, error } = await db.from("organizations").insert({ type: "broker", slug, created_by: adminId, ...orgFields }).select("id").single();
        if (error || !org) throw error ?? new Error("org insert failed");
        orgId = org.id as string;
        const { data: l, error: le } = await db.from("broker_listings").insert({ org_id: orgId, ...listingFields }).select("id").single();
        if (le || !l) { await db.from("organizations").delete().eq("id", orgId); throw le ?? new Error("listing insert failed"); }
        listingId = l.id as string;
        await db.from("broker_contacts").insert({ listing_id: listingId, email: spec.email, phone: spec.phone });
        await db.from("subscriptions").upsert({ org_id: orgId, comped: true }, { onConflict: "org_id" });
        byDomain.set(domain, { id: orgId, slug, listing: { id: listingId, claim_status: "unclaimed" } });
      }
      if (states.length) await db.from("broker_states").insert(states.map((state_code) => ({ listing_id: listingId, state_code })));
      const seen = new Set<string>();
      const rows = spec.retailers.flatMap((n) => {
        const m = resolveNames([n], R);
        const key = m.ids.length ? `id:${m.ids[0]}` : `n:${n.toLowerCase()}`;
        if (seen.has(key)) return [];
        seen.add(key);
        return [m.ids.length ? { listing_id: listingId, retailer_id: m.ids[0], custom_name: null, call_frequency: "listed" } : { listing_id: listingId, retailer_id: null, custom_name: n.slice(0, 120), call_frequency: "listed" }];
      });
      if (rows.length) { const { error } = await db.from("broker_retailers").insert(rows); if (error) throw error; }

      // Publish when there's something for brands to match on.
      const publish = states.length > 0 || rows.length > 0;
      if (publish) {
        await db.from("broker_listings").update({ status: "submitted", submitted_at: new Date().toISOString() }).eq("id", listingId).eq("status", "draft");
        await db.rpc("sync_listing_status", { p_org: orgId });
      }
      const kept = [...Cn.other, ...Dn.other, ...Kn.other];
      out.push({ name: spec.name, status: existing ? "updated" : "created", slug, note: `${publish ? "Live" : "Draft (add states or retailers to publish)"}; ${states.length} states, ${rows.length} retailers.${kept.length ? ` Kept as typed: ${kept.join(", ")}.` : ""}${spec.email ? "" : " No public email, so no claim invites."}` });
    } catch (e) {
      out.push({ name: spec.name, status: "error", note: (e as { message?: string })?.message ?? "Failed." });
    }
  }
  await db.from("product_events").insert({ name: "admin_brokers_imported", user_id: adminId, props: { count: specs.length, created: out.filter((o) => o.status === "created").length } });
  return out;
}

async function loadUnclaimed(db: Db, slug: string) {
  const { data } = await db.from("organizations").select("id, name, website, slug, broker_listings!inner(id, claim_status)").eq("slug", slug).eq("type", "broker").maybeSingle();
  if (!data) return null;
  const l = one(data.broker_listings as unknown as { id: string; claim_status: string } | null);
  if (!l) return null;
  return { orgId: data.id as string, name: data.name as string, website: data.website as string | null, slug: data.slug as string, listingId: l.id, unclaimed: l.claim_status === "unclaimed" };
}

/** Take an unclaimed profile down and remember its domain so it's never imported again. */
async function removeBroker(db: Db, orgId: string) {
  const { data: o } = await db.from("organizations").select("name, website").eq("id", orgId).single();
  const domain = baseDomain(o?.website as string | null);
  if (domain) await db.from("removed_brokers").upsert({ domain, name: o?.name ?? null }, { onConflict: "domain" });
  await db.from("organizations").delete().eq("id", orgId);
}

async function admins(db: Db) {
  const { data } = await db.from("users").select("email").eq("is_admin", true);
  return (data ?? []).map((a) => a.email as string);
}

/** A public claim or removal request. Work email at the brokerage's domain: verified by email; otherwise Purvey reviews it. */
export async function requestClaim(input: { slug: string; kind: "claim" | "remove"; name: string | null; email: string }): Promise<{ ok: "emailed" | "review" } | { error: string }> {
  const db = createAdminClient();
  const t = await loadUnclaimed(db, input.slug);
  if (!t) return { error: "Profile not found." };
  if (!t.unclaimed) return { error: "This profile has already been claimed. Contact the brokerage, or email bench@purveycpg.com." };
  const since = new Date(Date.now() - 864e5).toISOString();
  const { count } = await db.from("claim_requests").select("id", { count: "exact", head: true }).eq("listing_id", t.listingId).gte("created_at", since);
  if ((count ?? 0) >= 10) return { error: "Too many requests for this profile today. Email bench@purveycpg.com and we'll help." };
  const match = emailMatchesSite(input.email, t.website);
  const nonce = match ? newNonce() : null;
  const { data: req, error } = await db.from("claim_requests").insert({ listing_id: t.listingId, kind: input.kind, name: input.name, email: input.email, domain_match: match, status: match ? "emailed" : "pending", nonce }).select("id").single();
  if (error || !req) return { error: "Couldn't save your request. Please try again." };
  if (match) {
    const link = `${APP_URL}/claim/verify/${signClaim(req.id as string, nonce!)}`;
    const ok = await sendNow(input.email, input.kind === "remove" ? "remove_verify" : "claim_verify", { org: t.name, link });
    if (!ok) return { error: "We couldn't send the email. Please try again in a minute." };
    return { ok: "emailed" };
  }
  for (const a of await admins(db)) await sendNow(a, "admin_claim_request", { org: t.name, kind: input.kind, name: input.name, email: input.email });
  return { ok: "review" };
}

/** Finish a verified claim or removal from its emailed link. Returns where to send the person next. */
export async function confirmClaim(token: string): Promise<{ redirect: string } | { error: "invalid" | "expired" | "used" | "taken" | "member" }> {
  const v = verifyClaim(token);
  if (!v.ok) return { error: v.reason };
  const db = createAdminClient();
  const { data: req } = await db.from("claim_requests").select("id, listing_id, kind, name, email, status, nonce").eq("id", v.requestId).maybeSingle();
  if (!req || req.status !== "emailed" || req.nonce !== v.nonce) return { error: "used" };
  const { data: l } = await db.from("broker_listings").select("id, org_id, claim_status").eq("id", req.listing_id).single();
  if (!l || l.claim_status !== "unclaimed") return { error: "taken" };
  await db.from("claim_requests").update({ status: "done", nonce: null, decided_at: new Date().toISOString() }).eq("id", req.id);
  if (req.kind === "remove") {
    await removeBroker(db, l.org_id as string);
    return { redirect: "/claim/removed" };
  }
  const o = await addOwner(db, l.org_id as string, "broker", req.email as string, (req.name as string | null) ?? null, null);
  if ("error" in o) return { error: "member" };
  await db.from("broker_listings").update({ claim_status: "claimed" }).eq("id", l.id);
  await db.from("broker_contacts").update({ name: req.name }).eq("listing_id", l.id).is("name", null);
  await db.from("product_events").insert({ name: "profile_claimed", org_id: l.org_id, user_id: o.userId, props: { via: "domain" } });
  const { data: link } = await db.auth.admin.generateLink({ type: "magiclink", email: req.email as string });
  if (!link?.properties?.hashed_token) return { redirect: "/sign-in?next=%2Fapp%2Flisting" };
  return { redirect: `/auth/confirm?token_hash=${encodeURIComponent(link.properties.hashed_token)}&type=email&next=${encodeURIComponent("/app/listing?claimed=1")}` };
}

/** Purvey approves or rejects a claim or removal that couldn't be verified by email domain. */
export async function decideRequest(requestId: string, approve: boolean, adminId: string): Promise<{ ok: string } | { error: string }> {
  const db = createAdminClient();
  const { data: req } = await db.from("claim_requests").select("id, listing_id, kind, name, email, status").eq("id", requestId).maybeSingle();
  if (!req || !["pending", "emailed"].includes(req.status as string)) return { error: "That request was already handled." };
  const { data: l } = await db.from("broker_listings").select("id, org_id, claim_status, organizations(name)").eq("id", req.listing_id).maybeSingle();
  const decided = { decided_by: adminId, decided_at: new Date().toISOString(), nonce: null };
  if (!approve) { await db.from("claim_requests").update({ status: "rejected", ...decided }).eq("id", req.id); return { ok: "Request rejected. Nothing was sent." }; }
  if (!l || l.claim_status !== "unclaimed") return { error: "That profile isn't unclaimed any more." };
  const name = (l.organizations as unknown as { name: string } | null)?.name ?? "the profile";
  await db.from("claim_requests").update({ status: "done", ...decided }).eq("id", req.id);
  if (req.kind === "remove") { await removeBroker(db, l.org_id as string); return { ok: `${name} was removed and won't be re-imported.` }; }
  const o = await addOwner(db, l.org_id as string, "broker", req.email as string, (req.name as string | null) ?? null, null);
  if ("error" in o) return o;
  await db.from("broker_listings").update({ claim_status: "claimed" }).eq("id", l.id);
  await db.from("broker_contacts").update({ name: req.name }).eq("listing_id", l.id).is("name", null);
  await db.from("product_events").insert({ name: "profile_claimed", org_id: l.org_id, user_id: o.userId, props: { via: "admin" } });
  const w = await sendWelcome(l.org_id as string, { note: "Your claim of this profile is approved. It's yours now: check what we wrote and add how often you call on each retailer." });
  return "error" in w ? { ok: `${name} is claimed, but ${w.error}` } : { ok: `${name} is claimed. ${w.ok}` };
}

/**
 * Invite an unclaimed brokerage to claim its profile, at the public email on
 * its website. "outreach": at most two, a week apart. "brand_message": a brand
 * wrote to them; at most once every 3 days. Never after an opt-out.
 */
export async function sendClaimInvite(listingId: string, reason: "outreach" | "brand_message"): Promise<{ ok: true } | { skipped: string }> {
  const address = process.env.PURVEY_POSTAL_ADDRESS?.trim();
  if (!address) return { skipped: "PURVEY_POSTAL_ADDRESS isn't set (marketing email law requires a postal address)." };
  const db = createAdminClient();
  const { data: l } = await db.from("broker_listings").select("id, claim_status, claim_invited_at, claim_invites, claim_optout_at, status, organizations(name, slug), broker_contacts(email)").eq("id", listingId).maybeSingle();
  if (!l || l.claim_status !== "unclaimed" || l.status !== "live") return { skipped: "not an unclaimed live profile" };
  if (l.claim_optout_at) return { skipped: "opted out" };
  const email = one(l.broker_contacts as unknown as { email: string | null } | null)?.email ?? null;
  if (!email) return { skipped: "no public email" };
  const last = l.claim_invited_at ? Date.parse(l.claim_invited_at as string) : 0;
  if (reason === "outreach" && ((l.claim_invites as number) >= 2 || Date.now() - last < 7 * 864e5)) return { skipped: "already invited" };
  if (reason === "brand_message" && Date.now() - last < 3 * 864e5) return { skipped: "invited recently" };
  const org = l.organizations as unknown as { name: string; slug: string };
  const ok = await sendNow(email, "claim_invite", {
    org: org.name, reason, address,
    link: `${APP_URL}/claim/${org.slug}`,
    optout: `${APP_URL}/api/claim-optout?l=${l.id}&s=${signOptout(l.id as string)}`,
  });
  if (!ok) return { skipped: "email failed" };
  await db.from("broker_listings").update({ claim_invited_at: new Date().toISOString(), claim_invites: (l.claim_invites as number) + 1 }).eq("id", l.id);
  return { ok: true };
}
