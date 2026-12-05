/**
 * Every email the app sends. `unsubscribable: false` = sign-in and billing
 * (spec: every email has an unsubscribe for its type except those).
 */
export type Kind =
  | "new_conversation" | "new_message" | "broker_declined" | "placement_received"
  | "listing_submitted" | "listing_live" | "listing_paused" | "payment_failed"
  | "verification_verified" | "verification_rejected" | "verification_revoked"
  | "weekly_summary" | "digest"
  | "deal_update" | "true_up_report" | "true_up_invoiced" | "true_up_questioned" | "true_up_paid"
  | "saved_search_matches"
  | "admin_listing_submitted" | "admin_verification_requested" | "admin_placement_requested" | "admin_report_filed" | "admin_audit_requested" | "admin_digest" | "admin_warning" | "conversation_assigned" | "team_invite" | "account_ready" | "claim_verify" | "remove_verify" | "claim_invite" | "admin_claim_request" | "review_received" | "admin_review_flagged" | "admin_reference_offered";

export const UNSUBSCRIBABLE: Record<Kind, boolean> = {
  new_conversation: true, new_message: true, broker_declined: true, placement_received: true,
  listing_submitted: true, listing_live: true, listing_paused: false, payment_failed: false,
  verification_verified: true, verification_rejected: true, verification_revoked: true,
  weekly_summary: true, digest: true, saved_search_matches: true,
  deal_update: true, true_up_report: true, true_up_invoiced: false, true_up_questioned: true, true_up_paid: true,
  admin_listing_submitted: true, admin_verification_requested: true, admin_placement_requested: true, admin_report_filed: true, admin_audit_requested: true, admin_digest: true, admin_warning: false,
  conversation_assigned: true, team_invite: false, account_ready: false, claim_verify: false, remove_verify: false, claim_invite: false, admin_claim_request: true, review_received: true, admin_review_flagged: true, admin_reference_offered: true,
};

export const KIND_LABEL: Record<Kind, string> = {
  new_conversation: "new conversations", new_message: "new messages", broker_declined: "decline notices", placement_received: "placement receipts",
  listing_submitted: "listing submitted", listing_live: "listing live", listing_paused: "listing paused", payment_failed: "payment failed",
  verification_verified: "verification results", verification_rejected: "verification results", verification_revoked: "verification results",
  weekly_summary: "weekly summaries", digest: "daily digests", saved_search_matches: "saved search alerts",
  deal_update: "progress updates", true_up_report: "sales report notices", true_up_invoiced: "invoices", true_up_questioned: "invoice questions", true_up_paid: "payment notices",
  admin_listing_submitted: "admin: listings submitted", admin_verification_requested: "admin: verification requests",
  admin_placement_requested: "admin: placement requests", admin_report_filed: "admin: reports", admin_audit_requested: "admin: commission audit requests", admin_digest: "admin: daily digest", admin_warning: "account notices", conversation_assigned: "assignment notices", team_invite: "team invites", account_ready: "account set-up", claim_verify: "profile claims", remove_verify: "profile removals", claim_invite: "claim invitations", admin_claim_request: "admin: claim and removal requests", review_received: "new reviews", admin_review_flagged: "admin: flagged reviews", admin_reference_offered: "admin: brand references",
};
