import type { Metadata } from "next";
import Link from "next/link";
import { ImportForm } from "./ImportForm";
import { requireAdmin } from "@/lib/admin";

export const metadata: Metadata = { title: "Import brokers" };

const EXAMPLE = `[
  {
    "name": "Example Sales & Marketing",
    "website": "examplesales.com",
    "source_url": "https://examplesales.com/about",
    "hq_city": "Chicago", "hq_state": "IL",
    "about": "Midwest food broker covering conventional and natural grocery for emerging snack and beverage brands. (Your own words, 40-500 characters.)",
    "email": "info@examplesales.com", "phone": "312-555-0100",
    "states": ["IL", "WI", "IN"], "regions": ["midwest"],
    "channels": ["Conventional Grocery", "Natural & Specialty"],
    "categories": ["Salty Snacks", "Beverages"],
    "distributors": ["KeHE", "UNFI"],
    "retailers": ["Kroger", "Meijer", "Jewel-Osco"]
  }
]`;

/** Purvey builds broker profiles from public information; they go live as "unclaimed" until the brokerage claims them. */
export default async function ImportBrokers() {
  await requireAdmin();
  return (
    <section className="bench-section bench-stack">
      <h1 className="bench-h-section" style={{ fontSize: "1.75rem" }}>Import unclaimed broker profiles</h1>
      <p className="bench-muted" style={{ margin: 0 }}>
        Each profile goes live marked <strong>Unclaimed</strong>, ranked after claimed brokers and hidden from search engines, with links for the brokerage to claim it free or have it removed.
        Use only what the brokerage publishes, and write the description in your own words. Retailers show as &ldquo;named on their website&rdquo; (no call frequency).
        Re-importing the same website updates the profile; claimed profiles and brokerages that asked to be removed are never touched.
        Claim invites go out from <Link className="bench-link" href="/admin/accounts#claims">Accounts</Link>.
      </p>
      <ImportForm example={EXAMPLE} />
    </section>
  );
}
