import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ClaimForm } from "./ClaimForm";
import { baseDomain } from "@/lib/claim-token";
import { env } from "@/lib/env";
import { loadListingBySlug } from "@/lib/search-data";

export const metadata: Metadata = { title: "Claim your profile", robots: { index: false } };

/** Where unclaimed brokerages claim their free profile, or ask for it to be removed. */
export default async function Claim({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ remove?: string }> }) {
  const { slug } = await params;
  const remove = (await searchParams).remove === "1";
  if (!/^[a-z0-9-]{1,80}$/.test(slug)) notFound();
  const l = await loadListingBySlug(slug);
  if (!l) notFound();
  const domain = baseDomain(l.website ?? null);
  return (
    <section className="bench-section is-cream">
      <div className="bench-grid-2" style={{ alignItems: "start" }}>
        <div className="bench-stack">
          <div className="text_title">Purvey Bench</div>
          <h1 className="bench-h-section">{remove ? `Remove ${l.name}` : `Claim ${l.name}`}</h1>
          {l.claimed !== false ? (
            <p className="bench-lede">This profile is already managed by {l.name}. Questions? Email bench@purveycpg.com.</p>
          ) : remove ? (
            <p className="bench-lede">Purvey built this profile from your public website so brands can find you. If you&rsquo;d rather not be listed, confirm with your work email and we&rsquo;ll take it down.</p>
          ) : (
            <>
              <p className="bench-lede">Purvey Bench is Purvey CPG&rsquo;s free directory where emerging food and beverage brands find brokers by the retailers, regions and channels they cover. We started {l.name}&rsquo;s profile from your website.</p>
              <ul className="bench-checklist">
                <li>Free: no fees, tiers or paid placement, ever</li>
                <li>Fix anything we got wrong and add how often you call on each retailer</li>
                <li>Reply to brands from one inbox, with your whole team</li>
              </ul>
            </>
          )}
          <p className="bench-small" style={{ margin: 0 }}><Link className="bench-link" href={`/brokers/${l.slug}`}>See the profile</Link>{!remove && l.claimed === false ? <> · <Link className="bench-link" href={`/claim/${l.slug}?remove=1`}>Ask us to remove it instead</Link></> : null}</p>
        </div>
        {l.claimed === false && (
          <div className="bench-card is-white bench-stack">
            <ClaimForm slug={l.slug} kind={remove ? "remove" : "claim"} org={l.name} domain={domain} turnstileSiteKey={env.turnstileSiteKey} />
          </div>
        )}
      </div>
    </section>
  );
}
