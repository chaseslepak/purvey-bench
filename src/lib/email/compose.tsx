import { render, toPlainText } from "@react-email/render";
import { EmailLayout } from "./Layout";
import { KIND_LABEL, UNSUBSCRIBABLE, type Kind } from "./kinds";
import { unsubscribeUrl } from "./links";

export type Composed = { subject: string; html: string; text: string; headers: Record<string, string> };
type P = Record<string, unknown>;
const s = (v: unknown) => (v == null ? "" : String(v));

const STAGE: Record<string, string> = { targeted: "Targeted", pitched: "Pitched", samples_sent: "Samples sent", category_review: "Category review", authorized: "Authorized", on_shelf: "On shelf" };
const DECLINE: Record<string, string> = { not_a_fit: "Not a fit", category_conflict: "Category conflict", not_taking_new_lines: "Not taking new lines", other: "Other" };

/** Turn an outbox row into a finished email (subject, HTML, plain text, List-Unsubscribe). */
export async function composeEmail(kind: Kind, payload: P, ctx: { appUrl: string; userId: string | null; items?: P[] }): Promise<Composed> {
  const thread = (id: unknown) => `${ctx.appUrl}/app/inbox/${s(id)}`;
  let subject: string, heading: string, paragraphs: string[], cta: { label: string; href: string } | undefined;
  let footer: string | undefined;
  switch (kind) {
    case "new_conversation":
      subject = `${s(payload.from_org)} wants to talk`;
      heading = `${s(payload.from_org)} sent you a message`;
      paragraphs = [`“${s(payload.excerpt)}”`, ...(payload.brief_title ? [`They attached a brief: ${s(payload.brief_title)}.`] : []), "Reply on Purvey Bench. Email replies aren't accepted."];
      cta = { label: "Open the conversation", href: thread(payload.conversation_id) };
      break;
    case "new_message":
      subject = `New message from ${s(payload.from_org)}`;
      heading = `${s(payload.from_org)} replied`;
      paragraphs = [`“${s(payload.excerpt)}”`];
      cta = { label: "Reply", href: thread(payload.conversation_id) };
      break;
    case "broker_declined":
      subject = `${s(payload.from_org)} closed your conversation`;
      heading = `${s(payload.from_org)} isn't taking this on`;
      paragraphs = [`Reason: ${DECLINE[s(payload.reason)] ?? "Other"}.`, ...(payload.note ? [`“${s(payload.note)}”`] : []), "Search for other brokers that fit your brief."];
      cta = { label: "Find brokers", href: `${ctx.appUrl}/find` };
      break;
    case "placement_received":
      subject = "Purvey received your placement request";
      heading = "We've got your placement request";
      paragraphs = [`Thanks. The Purvey team will be in touch within one business day about ${s(payload.broker)}.`];
      break;
    case "listing_submitted":
      subject = "Your listing is submitted"; heading = "Listing submitted";
      paragraphs = ["It isn't visible to brands yet. Open your listing and publish it to go live."]; cta = { label: "Open your listing", href: `${ctx.appUrl}/app/listing` };
      break;
    case "listing_live":
      subject = "Your Purvey Bench listing is live"; heading = "You're live";
      paragraphs = [`${s(payload.broker)} is now visible to brands searching Purvey Bench.`]; cta = { label: "See your listing", href: `${ctx.appUrl}/app/listing` };
      break;
    case "listing_paused":
      subject = "Your listing is paused"; heading = "Your listing is paused";
      paragraphs = [payload.by_admin ? "Purvey has paused your listing. Reply to this email to resolve it." : "Your subscription isn't active, so brands can't see your listing. Your data is saved; resubscribe or update your card to go live again."];
      cta = payload.by_admin ? undefined : { label: "Open billing", href: `${ctx.appUrl}/app/billing` };
      break;
    case "payment_failed":
      subject = "Your payment didn't go through"; heading = "Update your card";
      paragraphs = ["Your last payment for your Bench Listing failed. Your listing stays live for 7 days; update your card to keep it live."];
      cta = { label: "Update your card", href: `${ctx.appUrl}/app/billing` };
      break;
    case "verification_verified":
      subject = "You're verified on Purvey Bench"; heading = "Verified";
      paragraphs = ["Purvey checked your references and retailer relationships. Your profile now shows the Verified badge."];
      break;
    case "verification_rejected":
    case "verification_revoked":
      subject = kind === "verification_rejected" ? "About your verification request" : "Your verified badge was removed";
      heading = kind === "verification_rejected" ? "We couldn't verify your listing yet" : "Verification removed";
      paragraphs = [s(payload.reason) || "Reply to this email for details.", "You can request verification again once this is resolved."];
      cta = { label: "Open your listing", href: `${ctx.appUrl}/app/listing` };
      break;
    case "digest":
    case "admin_digest": {
      const items = ctx.items ?? (Array.isArray(payload.items) ? (payload.items as Record<string, unknown>[]) : []);
      subject = kind === "digest" ? `${items.length} new message${items.length === 1 ? "" : "s"} on Purvey Bench` : `Purvey Bench admin digest: ${items.length} item${items.length === 1 ? "" : "s"}`;
      heading = kind === "digest" ? "Your daily summary" : "Admin digest";
      paragraphs = items.slice(0, 20).map((i) => `${s(i.from_org ?? i.broker ?? i.brand ?? "")}: ${s(i.excerpt ?? i.note ?? i.reason ?? "")}`.trim());
      cta = { label: kind === "digest" ? "Open your inbox" : "Open admin", href: `${ctx.appUrl}${kind === "digest" ? "/app/inbox" : "/admin"}` };
      break;
    }
    case "deal_update":
      subject = `${s(payload.from_org)}: ${s(payload.account)} update`;
      heading = `${s(payload.account)} moved to ${STAGE[s(payload.to_stage)] ?? s(payload.to_stage)}`;
      paragraphs = [`“${s(payload.excerpt)}”`];
      cta = { label: "See progress", href: `${thread(payload.conversation_id)}/progress` };
      break;
    case "true_up_report":
      subject = `${s(payload.from_org)} uploaded ${s(payload.period)} sales`;
      heading = `${s(payload.period)} sales are in`;
      paragraphs = ["Review the accounts, add any adjustments and send your invoice. Payment happens outside Bench."];
      cta = { label: "Review and invoice", href: `${thread(payload.conversation_id)}/commissions` };
      break;
    case "true_up_invoiced":
      subject = `Invoice ${s(payload.invoice_no)} from ${s(payload.from_org)}`;
      heading = `Commission invoice for ${s(payload.period)}`;
      paragraphs = [`Total due: $${Number(payload.total ?? 0).toLocaleString("en-US", { minimumFractionDigits: 2 })}.`, "Pay outside Bench (ACH or check), then mark it paid so both sides have the same record."];
      cta = { label: "View the invoice", href: `${thread(payload.conversation_id)}/commissions` };
      break;
    case "true_up_questioned":
      subject = `${s(payload.from_org)} has a question about invoice ${s(payload.invoice_no)}`;
      heading = "A question about your invoice";
      paragraphs = [`“${s(payload.note)}”`, "Revise the invoice or reply in Messages."];
      cta = { label: "Open commissions", href: `${thread(payload.conversation_id)}/commissions` };
      break;
    case "true_up_paid":
      subject = `${s(payload.from_org)} marked invoice ${s(payload.invoice_no)} paid`;
      heading = "Invoice marked paid";
      paragraphs = [`${s(payload.from_org)} recorded payment for ${s(payload.period)}. Check your bank for the deposit.`];
      cta = { label: "Open commissions", href: `${thread(payload.conversation_id)}/commissions` };
      break;
    case "conversation_assigned":
      subject = `${s(payload.by) || "A teammate"} assigned you the ${s(payload.other)} conversation`;
      heading = "A conversation is yours";
      paragraphs = [`${s(payload.by) || "A teammate"} assigned you the conversation with ${s(payload.other)} on Purvey Bench.`];
      cta = { label: "Open the conversation", href: thread(payload.conversation_id) };
      break;
    case "review_received":
      subject = `A brand left you a ${s(payload.rating)}-star review on Purvey Bench`;
      heading = "You have a new review";
      paragraphs = [payload.title ? `“${s(payload.title)}”` : "A brand you worked with on Bench reviewed you.", "You can reply publicly, or flag it for Purvey if something's wrong."];
      cta = { label: "See your reviews", href: `${ctx.appUrl}/app/reviews` };
      break;
    case "account_ready": {
      const broker = s(payload.org_type) === "broker";
      subject = `Your Purvey Bench account for ${s(payload.org)} is ready`;
      heading = `Welcome to Purvey Bench, ${s(payload.name) || "there"}`;
      paragraphs = [
        `Purvey set up ${s(payload.org)} on Purvey Bench for you${broker ? ": your broker listing is started, so brands can find you once it's published." : ", with your brand profile filled in from what you've shared with us."}`,
        ...(payload.note ? [`“${s(payload.note)}” — ${s(payload.from) || "Purvey"}`] : []),
        `The button below signs you in and confirms your email in one step. It's just for ${s(payload.email)} and works for 14 days. Next time, sign in at bench.purveycpg.com with an emailed link, or add a password in Settings.`,
        broker ? "Listing on Bench is free. Check your listing, add anything missing and publish it." : "Bench is free for brands. Check your profile, then search brokers who already call on the retailers you want.",
      ];
      cta = { label: "Sign in to Purvey Bench", href: s(payload.link) };
      break;
    }
    case "claim_verify":
      subject = `Confirm your claim of ${s(payload.org)} on Purvey Bench`;
      heading = `Claim ${s(payload.org)}`;
      paragraphs = [
        `You asked to claim ${s(payload.org)}'s profile on Purvey Bench. Confirm below and you'll be signed in as its owner, free, so you can edit the profile and reply to brands.`,
        "The link works once, for 3 days. If you didn't ask for this, ignore this email and nothing changes.",
      ];
      cta = { label: "Confirm and sign in", href: s(payload.link) };
      break;
    case "remove_verify":
      subject = `Confirm removing ${s(payload.org)} from Purvey Bench`;
      heading = `Remove ${s(payload.org)}?`;
      paragraphs = [
        `You asked us to remove ${s(payload.org)}'s profile from Purvey Bench. Confirm below and it comes down right away.`,
        "The link works once, for 3 days. If you didn't ask for this, ignore this email and nothing changes.",
      ];
      cta = { label: "Remove the profile", href: s(payload.link) };
      break;
    case "claim_invite": {
      const brand = s(payload.reason) === "brand_message";
      subject = brand ? `A brand wants to talk to ${s(payload.org)} on Purvey Bench` : `${s(payload.org)} has a free profile on Purvey Bench`;
      heading = brand ? "A brand wants to work with you" : `Your free profile on Purvey Bench`;
      paragraphs = [
        brand
          ? `A food and beverage brand messaged ${s(payload.org)} on Purvey Bench, Purvey CPG's directory where emerging brands find brokers. Claim your free profile to read the message and reply.`
          : `Purvey Bench is Purvey CPG's free directory where emerging food and beverage brands find brokers by the retailers, regions and channels they cover. We started a profile for ${s(payload.org)} from your website so brands can find you.`,
        "Claiming is free and takes a minute: check what we wrote, add the retailers you call on and how often, and reply to brands from one inbox. There are no fees, tiers or paid placement.",
        "Rather not be listed? Use the removal link on the profile and we'll take it down.",
      ];
      cta = { label: brand ? "Claim your profile and reply" : "Review and claim your profile", href: s(payload.link) };
      footer = `You're receiving this because ${s(payload.org)} lists this address publicly. ${s(payload.address)}. Don't want these emails? Opt out: ${s(payload.optout)}`;
      break;
    }
    case "admin_claim_request":
      subject = `${s(payload.kind) === "remove" ? "Removal" : "Claim"} request: ${s(payload.org)}`;
      heading = `${s(payload.kind) === "remove" ? "Someone asked to remove" : "Someone wants to claim"} ${s(payload.org)}`;
      paragraphs = [`${s(payload.name) || "Someone"} (${s(payload.email)}) asked to ${s(payload.kind) === "remove" ? "remove" : "claim"} this unclaimed profile. Their email isn't at the brokerage's website domain, so it needs a check before you approve.`];
      cta = { label: "Review in Admin", href: `${ctx.appUrl}/admin/accounts#claims` };
      break;
    case "team_invite":
      subject = `${s(payload.inviter) || "A teammate"} invited you to ${s(payload.org)} on Purvey Bench`;
      heading = `Join ${s(payload.org)} on Purvey Bench`;
      paragraphs = [`${s(payload.inviter) || "A teammate"} invited you to join ${s(payload.org)} as ${s(payload.role) === "owner" ? "an owner" : "a member"}. The link works for 14 days and only for this email address.`];
      cta = { label: "Accept the invite", href: s(payload.link) };
      break;
    case "admin_warning":
      subject = "A message from Purvey about your Bench account"; heading = "About your account";
      paragraphs = [s(payload.message), "Reply to this email if you have questions. Repeated reports can lead to your account being paused."];
      break;
    case "weekly_summary":
      subject = "Your week on Purvey Bench"; heading = "Your week";
      paragraphs = [`Shown in search ${s(payload.impressions)} times · ${s(payload.views)} profile views · ${s(payload.reveals)} contact reveals · ${s(payload.conversations)} new conversations.`];
      cta = { label: "See analytics", href: `${ctx.appUrl}/app/analytics` };
      break;
    case "saved_search_matches": {
      const names = Array.isArray(payload.brokers) ? (payload.brokers as unknown[]).map(s) : [];
      const n = Number(payload.count ?? names.length);
      subject = `${n} new broker${n === 1 ? "" : "s"} for “${s(payload.name)}”`;
      heading = `New brokers match “${s(payload.name)}”`;
      paragraphs = [
        `${n === 1 ? "A broker" : `${n} brokers`} matching ${s(payload.description)} went live on Purvey Bench this week${names.length ? `: ${names.join(", ")}${n > names.length ? ` and ${n - names.length} more` : ""}` : ""}.`,
        "Ranking is by fit only. No broker pays for position.",
      ];
      cta = { label: "See the brokers", href: `${ctx.appUrl}${s(payload.href) || "/find"}` };
      break;
    }
    default: {
      // admin_* notifications
      const what: Record<string, string> = {
        admin_listing_submitted: `Listing submitted: ${s(payload.broker)}`,
        admin_verification_requested: `Verification requested: ${s(payload.broker)}`,
        admin_placement_requested: `Placement requested: ${s(payload.brand)} → ${s(payload.broker)}`,
        admin_report_filed: "A report was filed",
        admin_review_flagged: `Review flagged by ${s(payload.broker)}`,
        admin_reference_offered: `${s(payload.brand)} offered to be a reference for ${s(payload.broker)}`,
        admin_audit_requested: `Commission audit requested: ${s(payload.brand)} / ${s(payload.broker)}`,
      };
      subject = what[kind] ?? "Purvey Bench notification";
      heading = subject;
      paragraphs = [s(payload.note ?? payload.reason ?? "")].filter(Boolean);
      cta = { label: "Open admin", href: `${ctx.appUrl}/admin` };
    }
  }

  const unsub = UNSUBSCRIBABLE[kind] && ctx.userId ? unsubscribeUrl(ctx.appUrl, ctx.userId, kind) : null;
  const element = (
    <EmailLayout preview={subject} heading={heading} paragraphs={paragraphs} cta={cta}
      footerNote={footer ?? (kind === "new_conversation" || kind === "new_message" ? "You're getting this because a brand or broker messaged your team on Purvey Bench." : undefined)}
      unsubscribe={unsub ? { href: unsub, label: `Unsubscribe from ${KIND_LABEL[kind]}` } : undefined} />
  );
  const html = await render(element);
  const text = toPlainText(html);
  const optout = kind === "claim_invite" && payload.optout ? s(payload.optout) : null;
  const headers: Record<string, string> = unsub || optout ? { "List-Unsubscribe": `<${unsub ?? optout}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" } : {};
  return { subject, html, text, headers };
}
