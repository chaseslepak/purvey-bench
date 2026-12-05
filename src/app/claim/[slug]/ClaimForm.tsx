"use client";

import { useActionState } from "react";
import { submitClaim, type ClaimState } from "./actions";
import { Turnstile, useTurnstileReady } from "@/components/ui/Turnstile";

export function ClaimForm({ slug, kind, org, domain, turnstileSiteKey }: { slug: string; kind: "claim" | "remove"; org: string; domain: string | null; turnstileSiteKey: string }) {
  const [state, action, pending] = useActionState<ClaimState, FormData>(submitClaim, undefined);
  const ts = useTurnstileReady(turnstileSiteKey);
  if (state?.ok === "emailed") {
    return <p className="bench-notice" role="status" style={{ margin: 0 }}>Check <strong>{state.email}</strong>. We sent a link to {kind === "remove" ? `confirm removing ${org}` : `confirm your claim and sign in`}. It works for 3 days.</p>;
  }
  if (state?.ok === "review") {
    return <p className="bench-notice" role="status" style={{ margin: 0 }}>Thanks. Your email isn&rsquo;t at {domain ?? "the brokerage's website domain"}, so Purvey will check with {org} and email <strong>{state.email}</strong> within one business day.</p>;
  }
  return (
    <form action={action} className="bench-form" noValidate>
      <input type="hidden" name="slug" value={slug} />
      <input type="hidden" name="kind" value={kind} />
      <div className="bench-field">
        <label htmlFor="c-name" className="bench-label">Your name</label>
        <input id="c-name" name="name" autoComplete="name" className="bench-input" required={kind === "claim"} />
      </div>
      <div className="bench-field">
        <label htmlFor="c-email" className="bench-label">Work email</label>
        <input id="c-email" name="email" type="email" autoComplete="email" required className="bench-input" aria-describedby="c-email-hint" />
        <p id="c-email-hint" className="bench-hint" style={{ margin: 0 }}>
          {domain ? <>An address at <strong>{domain}</strong> is confirmed by email right away. Any other address is checked by Purvey first.</> : "Purvey checks requests before approving them."}
        </p>
      </div>
      <Turnstile siteKey={turnstileSiteKey} onToken={ts.onToken} />
      {state?.error && <p className="bench-notice is-error" role="alert" style={{ margin: 0 }}>{state.error}</p>}
      <button type="submit" className="button bench-btn-block w-button" disabled={pending || !ts.ready}>
        {pending ? "Sending…" : kind === "remove" ? "Request removal" : "Claim this profile free"}
      </button>
    </form>
  );
}
