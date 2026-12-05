/**
 * The personal claim invite Chase sends from his own Purvey inbox (via a
 * mailto: link in Admin → Accounts), written in his voice. His Mail
 * signature carries Purvey's postal address; the body offers an easy opt-out.
 */
export function personalInvite(b: { name: string; profileUrl: string; retailers: string[] }): { subject: string; body: string } {
  const r = b.retailers.slice(0, 2);
  // Only what we know: the retailers they name on their own site, and that brands search Bench weekly.
  const proof = r.length === 2 ? `I saw you call on ${r[0]} and ${r[1]}. Brands search Bench for that coverage every week.` : r.length === 1 ? `I saw you call on ${r[0]}. Brands search Bench for that kind of coverage every week.` : "Brands are searching Bench for broker coverage every week.";
  const body = [
    `Hi ${b.name} team,`,
    "",
    "Hope you've been well!",
    "I run Purvey CPG. We built Purvey Bench, a free directory where emerging food and beverage brands find brokers by the retailers they call on.",
    proof,
    `We set up a profile for ${b.name} from your website: ${b.profileUrl}`,
    "Claiming it is free. You can fix anything we got wrong, add how often you call on each account, and reply to brands from one inbox.",
    "Would you be open to taking a look?",
    "Not a fit? Just reply and I'll take you off my list.",
    "",
    "Best,",
  ].join("\n");
  return { subject: `${b.name} on Purvey Bench`, body };
}

/** mailto: link that opens the email in the sender's own mail app, with Ashley cc'd. */
export function mailtoLink(to: string, cc: string | null, subject: string, body: string): string {
  const q = new URLSearchParams({ ...(cc ? { cc } : {}), subject, body }).toString().replace(/\+/g, "%20");
  return `mailto:${encodeURIComponent(to)}?${q}`;
}
