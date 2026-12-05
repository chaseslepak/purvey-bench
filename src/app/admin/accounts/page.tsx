import type { Metadata } from "next";
import Link from "next/link";
import { decideClaim, markInviteSent, sendClaimInvites, sendLoginLink, setOwner, setTempPassword, setUpAccount } from "./actions";
import { Flash, type FlashParams } from "../Flash";
import { fmtDate, fmtDateTime, requireAdmin } from "@/lib/admin";
import { mailtoLink, personalInvite } from "@/lib/claim-email";
import { APP_URL } from "@/lib/site";
import { createAdminClient } from "@/lib/supabase/admin";

export const metadata: Metadata = { title: "Accounts" };

/** A follow-up is due a week after the last email. */
const isoDaysAgo = (d: number) => new Date(Date.now() - d * 864e5).toISOString();

type Member = { role: string; user_id: string; users: { name: string | null; email: string } | null };

/** Purvey sets up brands and brokers by hand and emails the owner a link to sign in and verify. */
export default async function Accounts({ searchParams }: { searchParams: FlashParams }) {
  const sp = await searchParams;
  const { db } = await requireAdmin();
  const admin = createAdminClient();
  const [{ data: orgs }, { data: au }, { data: claims }, { data: unclaimed }] = await Promise.all([
    db.from("organizations").select("id, type, name, slug, created_at, org_members(role, user_id, users!org_members_user_id_fkey(name, email)), broker_listings(claim_status)").order("created_at", { ascending: false }).limit(300),
    admin.auth.admin.listUsers({ perPage: 1000 }),
    admin.from("claim_requests").select("id, kind, name, email, domain_match, status, created_at, broker_listings(organizations(name, slug, website))").in("status", ["pending", "emailed"]).order("created_at", { ascending: false }).limit(100),
    admin.from("broker_listings").select("id, claim_invites, claim_invited_at, claim_optout_at, status, broker_contacts(email), organizations(name, slug), broker_retailers(custom_name, retailers(name))").eq("claim_status", "unclaimed"),
  ]);
  const uc = (unclaimed ?? []) as unknown as {
    id: string; claim_invites: number; claim_invited_at: string | null; claim_optout_at: string | null; status: string;
    broker_contacts: { email: string | null } | { email: string | null }[] | null; organizations: { name: string; slug: string } | null;
    broker_retailers: { custom_name: string | null; retailers: { name: string } | null }[];
  }[];
  const emailOf = (r: (typeof uc)[number]) => (Array.isArray(r.broker_contacts) ? r.broker_contacts[0]?.email : r.broker_contacts?.email) ?? null;
  const hasEmail = (r: (typeof uc)[number]) => !!emailOf(r);
  const weekAgo = isoDaysAgo(7);
  const toEmail = uc.filter((r) => r.status === "live" && hasEmail(r) && !r.claim_optout_at && r.claim_invites < 2 && (!r.claim_invited_at || r.claim_invited_at < weekAgo)).slice(0, 50);
  const stats = { total: uc.length, live: uc.filter((r) => r.status === "live").length, invited: uc.filter((r) => r.claim_invites > 0).length, noEmail: uc.filter((r) => !hasEmail(r)).length, optedOut: uc.filter((r) => r.claim_optout_at).length };
  const postal = Boolean(process.env.PURVEY_POSTAL_ADDRESS?.trim());
  const authOf = new Map((au?.users ?? []).map((u) => [u.id, u]));

  return (
    <div className="bench-stack">
      <section className="bench-section bench-stack">
        <Flash sp={sp} />
        <h1 className="bench-h-section" style={{ fontSize: "1.75rem" }}>Set up an account</h1>
        <p className="bench-muted" style={{ margin: 0 }}>
          Create a brand or brokerage for someone, then email them a link that signs them in and verifies their email in one click. Owners can also sign in with a password: set a temporary one on their row, or they can add their own in Settings.
          Leave the owner&rsquo;s email blank to build the profile first and add them later. For a brand&rsquo;s full profile and products in one go, use the{" "}
          <Link className="bench-link" href="/admin/brands/setup">brand spec importer</Link>.
        </p>
        <form action={setUpAccount} className="bench-stack">
          <fieldset className="bench-field" style={{ border: 0, padding: 0, margin: 0 }}>
            <legend className="bench-label" style={{ marginBottom: 8 }}>Type</legend>
            <div className="bench-row">
              <label className="bench-row" style={{ gap: 6 }}><input type="radio" name="type" value="brand" defaultChecked /> Brand</label>
              <label className="bench-row" style={{ gap: 6 }}><input type="radio" name="type" value="broker" /> Brokerage</label>
            </div>
          </fieldset>
          <div className="bench-grid-2">
            <div className="bench-field"><label className="bench-label" htmlFor="a-name">Company name</label><input id="a-name" name="name" className="bench-input" required maxLength={120} /></div>
            <div className="bench-field"><label className="bench-label" htmlFor="a-web">Website</label><input id="a-web" name="website" className="bench-input" placeholder="example.com" /></div>
            <div className="bench-field"><label className="bench-label" htmlFor="a-city">HQ city</label><input id="a-city" name="hqCity" className="bench-input" /></div>
            <div className="bench-field"><label className="bench-label" htmlFor="a-state">HQ state</label><input id="a-state" name="hqState" className="bench-input" maxLength={2} placeholder="IL" /></div>
          </div>
          <h2 className="bench-label" style={{ margin: "8px 0 0" }}>Owner</h2>
          <div className="bench-grid-3">
            <div className="bench-field"><label className="bench-label" htmlFor="a-oname">Name</label><input id="a-oname" name="ownerName" className="bench-input" /></div>
            <div className="bench-field"><label className="bench-label" htmlFor="a-oemail">Email</label><input id="a-oemail" name="ownerEmail" type="email" className="bench-input" /></div>
            <div className="bench-field"><label className="bench-label" htmlFor="a-ophone">Phone</label><input id="a-ophone" name="ownerPhone" className="bench-input" /></div>
          </div>
          <div className="bench-field"><label className="bench-label" htmlFor="a-about">About</label><textarea id="a-about" name="about" className="bench-input" maxLength={2000} placeholder="What they make or sell, where, and to whom." /></div>
          <details className="bench-card bench-stack" style={{ padding: 20 }}>
            <summary className="bench-label" style={{ cursor: "pointer" }}>Brokerage details (optional)</summary>
            <p className="bench-small bench-muted" style={{ margin: "8px 0" }}>Comma-separated. Names not on Bench&rsquo;s lists are kept as typed. Retailers are added as weekly calls; the broker can adjust.</p>
            <div className="bench-grid-2">
              <div className="bench-field"><label className="bench-label" htmlFor="a-states">States</label><input id="a-states" name="states" className="bench-input" placeholder="IL, WI, IN" /></div>
              <div className="bench-field"><label className="bench-label" htmlFor="a-ret">Retailers</label><input id="a-ret" name="retailers" className="bench-input" placeholder="Kroger, Meijer, Jewel-Osco" /></div>
              <div className="bench-field"><label className="bench-label" htmlFor="a-chan">Channels</label><input id="a-chan" name="channels" className="bench-input" placeholder="Conventional grocery, Natural & specialty" /></div>
              <div className="bench-field"><label className="bench-label" htmlFor="a-dist">Distributors</label><input id="a-dist" name="distributors" className="bench-input" placeholder="KeHE, UNFI" /></div>
              <div className="bench-field"><label className="bench-label" htmlFor="a-cat">Categories</label><input id="a-cat" name="categories" className="bench-input" placeholder="Salty snacks" /></div>
            </div>
            <label className="bench-row bench-small" style={{ gap: 8 }}><input type="checkbox" name="publish" value="1" /> Publish the listing now (needs about, owner, a state and 3+ retailers)</label>
          </details>
          <label className="bench-row" style={{ gap: 8 }}><input type="checkbox" name="send" value="1" /> Email the owner their sign-in link now</label>
          <div className="bench-field"><label className="bench-label" htmlFor="a-note">Personal note in the email (optional)</label><input id="a-note" name="note" className="bench-input" maxLength={600} placeholder="Great talking today — here's your Bench account." /></div>
          <div><button type="submit" className="button w-button">Set up account</button></div>
        </form>
      </section>

      <section id="claims" className="bench-section bench-stack" aria-labelledby="claims-h">
        <h2 id="claims-h" className="bench-h-section" style={{ fontSize: "1.5rem" }}>Unclaimed brokers</h2>
        <p className="bench-muted" style={{ margin: 0 }}>
          {stats.total} unclaimed profile{stats.total === 1 ? "" : "s"} ({stats.live} live) · {stats.invited} invited · {stats.noEmail} without a public email · {stats.optedOut} opted out.{" "}
          <Link className="bench-link" href="/admin/listings/import">Import brokers</Link>
        </p>
        <form action={sendClaimInvites} className="bench-row">
          <button type="submit" className="button is-small bench-btn-ghost w-button" disabled={!postal}>Send automated invites from bench@ (up to 50)</button>
          <span className="bench-small bench-muted">{postal ? "First invite, then one follow-up a week later. Never after an opt-out." : "Set PURVEY_POSTAL_ADDRESS in Vercel to enable invites (required in marketing email)."}</span>
        </form>
        <h3 id="personal" className="bench-label" style={{ margin: "8px 0 0" }}>Email from your inbox</h3>
        <p className="bench-small bench-muted" style={{ margin: 0 }}>
          Opens a personal invite in your own mail app, to the brokerage&rsquo;s public email with Ashley cc&rsquo;d. Make sure your Purvey signature includes the office address (15901 Industrial Parkway, Unit D, Cleveland, OH 44135); the law requires it.
          After you send, press &ldquo;Mark sent&rdquo;. A brokerage shows again for one follow-up a week later, then never; skip anyone who asked to be taken off your list.
        </p>
        <div className="bench-table-wrap">
          <table className="bench-table">
            <thead><tr><th scope="col">Brokerage</th><th scope="col">Email</th><th scope="col">Sent</th><th scope="col"><span className="bench-sr-only">Actions</span></th></tr></thead>
            <tbody>
              {toEmail.map((r) => {
                const name = r.organizations?.name ?? "the brokerage";
                const retailers = (r.broker_retailers ?? []).map((x) => x.retailers?.name ?? x.custom_name).filter(Boolean) as string[];
                const e = personalInvite({ name, profileUrl: `${APP_URL}/brokers/${r.organizations?.slug ?? ""}`, retailers });
                const body = r.claim_invites > 0 ? `Hi ${name} team,\n\nJust following up on the below.\nYour free profile on Purvey Bench is here: ${APP_URL}/brokers/${r.organizations?.slug ?? ""}\nNo worries if the timing isn't right.\n\nBest,` : e.body;
                return (
                  <tr key={r.id}>
                    <td>{r.organizations ? <Link className="bench-link" href={`/brokers/${r.organizations.slug}`}>{name}</Link> : name}</td>
                    <td className="bench-small">{emailOf(r)}</td>
                    <td className="bench-small">{r.claim_invites ? `${r.claim_invites} · last ${fmtDate(r.claim_invited_at)}` : "Not yet"}</td>
                    <td className="bench-row" style={{ gap: 12 }}>
                      <a className="button is-small w-button" href={mailtoLink(emailOf(r)!, "ashley@purveycpg.com", r.claim_invites > 0 ? `Re: ${e.subject}` : e.subject, body)}>{r.claim_invites > 0 ? "Write follow-up" : "Write email"}</a>
                      <form action={markInviteSent}><input type="hidden" name="listingId" value={r.id} /><button type="submit" className="bench-link-btn">Mark sent</button></form>
                    </td>
                  </tr>
                );
              })}
              {!toEmail.length && <tr><td colSpan={4} className="bench-muted">Nobody to email right now. Import brokers with a public email, or check back a week after your first emails.</td></tr>}
            </tbody>
          </table>
        </div>
        <h3 className="bench-label" style={{ margin: "8px 0 0" }}>Claim and removal requests</h3>
        <div className="bench-table-wrap">
          <table className="bench-table">
            <thead><tr><th scope="col">Profile</th><th scope="col">Request</th><th scope="col">From</th><th scope="col">Status</th><th scope="col"><span className="bench-sr-only">Actions</span></th></tr></thead>
            <tbody>
              {(claims ?? []).map((c) => {
                const o = (c.broker_listings as unknown as { organizations: { name: string; slug: string; website: string | null } | null } | null)?.organizations;
                return (
                  <tr key={c.id}>
                    <td>{o ? <Link className="bench-link" href={`/brokers/${o.slug}`}>{o.name}</Link> : "—"}{o?.website && <div className="bench-small bench-muted">{o.website.replace(/^https?:\/\//, "")}</div>}</td>
                    <td>{c.kind === "remove" ? "Remove" : "Claim"}</td>
                    <td className="bench-small">{c.name ?? "—"}<br />{c.email}</td>
                    <td className="bench-small">{c.status === "emailed" ? "Confirmation emailed (domain match)" : "Needs your check"} · {fmtDateTime(c.created_at)}</td>
                    <td>
                      <form action={decideClaim} className="bench-row" style={{ gap: 8 }}>
                        <input type="hidden" name="requestId" value={c.id} />
                        <button type="submit" name="approve" value="1" className="bench-link-btn">{c.kind === "remove" ? "Approve removal" : "Approve claim"}</button>
                        <button type="submit" name="approve" value="0" className="bench-link-btn">Reject</button>
                      </form>
                    </td>
                  </tr>
                );
              })}
              {!claims?.length && <tr><td colSpan={5} className="bench-muted">No open requests.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>

      <section className="bench-section bench-stack" aria-labelledby="acc-list">
        <h2 id="acc-list" className="bench-h-section" style={{ fontSize: "1.5rem" }}>Accounts</h2>
        <div className="bench-table-wrap">
          <table className="bench-table">
            <thead><tr><th scope="col">Organization</th><th scope="col">Owner</th><th scope="col">Sign-in link</th><th scope="col">Signed in</th><th scope="col"><span className="bench-sr-only">Actions</span></th></tr></thead>
            <tbody>
              {(orgs ?? []).map((o) => {
                const owner = ((o.org_members ?? []) as unknown as Member[]).find((m) => m.role === "owner");
                const u = owner ? authOf.get(owner.user_id) : undefined;
                const meta = (u?.app_metadata ?? {}) as { welcome_sent_at?: string; welcome_used_at?: string };
                return (
                  <tr key={o.id}>
                    <td>{o.type === "brand" ? <Link className="bench-link" href={`/admin/brands/${o.id}`}>{o.name}</Link> : o.name}<div className="bench-small bench-muted">{o.type === "broker" ? "Brokerage" : "Brand"}{([] as { claim_status: string }[]).concat((o.broker_listings ?? []) as unknown as { claim_status: string })[0]?.claim_status === "unclaimed" ? " · Unclaimed" : ""} · added {fmtDate(o.created_at)}</div></td>
                    <td className="bench-small">
                      {owner?.users ? <>{owner.users.name ?? "—"}<br />{owner.users.email}</> : (
                        <form action={setOwner} className="bench-stack" style={{ gap: 6 }}>
                          <input type="hidden" name="orgId" value={o.id} />
                          <label className="bench-sr-only" htmlFor={`on-${o.id}`}>Owner name</label>
                          <input id={`on-${o.id}`} name="name" className="bench-input" placeholder="Owner name" style={{ minHeight: 36 }} />
                          <label className="bench-sr-only" htmlFor={`oe-${o.id}`}>Owner email</label>
                          <input id={`oe-${o.id}`} name="email" type="email" required className="bench-input" placeholder="owner@company.com" style={{ minHeight: 36 }} />
                          <label className="bench-row" style={{ gap: 6 }}><input type="checkbox" name="send" value="1" /> Send link</label>
                          <button type="submit" className="bench-link-btn" style={{ textAlign: "left" }}>Add owner</button>
                        </form>
                      )}
                    </td>
                    <td className="bench-small">{meta.welcome_used_at ? `Used ${fmtDateTime(meta.welcome_used_at)}` : meta.welcome_sent_at ? `Sent ${fmtDateTime(meta.welcome_sent_at)}` : "Not sent"}</td>
                    <td className="bench-small">{u?.last_sign_in_at ? fmtDateTime(u.last_sign_in_at) : "Never"}</td>
                    <td>
                      {owner?.users && (
                        <form action={sendLoginLink}>
                          <input type="hidden" name="orgId" value={o.id} />
                          <button type="submit" className="bench-link-btn">{meta.welcome_sent_at ? "Resend sign-in link" : "Send sign-in link"}</button>
                        </form>
                      )}
                      {owner?.users && (
                        <details className="bench-small" style={{ marginTop: 6 }}>
                          <summary className="bench-link-btn" style={{ listStyle: "none" }}>Set a password</summary>
                          <form action={setTempPassword} className="bench-stack" style={{ gap: 6, marginTop: 6 }}>
                            <input type="hidden" name="orgId" value={o.id} />
                            <label className="bench-sr-only" htmlFor={`pw-${o.id}`}>Temporary password for {owner.users.email}</label>
                            <input id={`pw-${o.id}`} name="password" type="text" autoComplete="off" minLength={8} required className="bench-input" placeholder="At least 8 characters" style={{ minHeight: 36 }} />
                            <button type="submit" className="bench-link-btn" style={{ textAlign: "left" }}>Save password</button>
                          </form>
                        </details>
                      )}
                      {o.type === "broker" && <Link className="bench-link bench-small" href="/admin/listings">Listing</Link>}
                    </td>
                  </tr>
                );
              })}
              {!orgs?.length && <tr><td colSpan={5} className="bench-muted">No accounts yet.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
