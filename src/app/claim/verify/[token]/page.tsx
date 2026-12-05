import type { Metadata } from "next";
import Link from "next/link";
import { confirm } from "./actions";
import { verifyClaim } from "@/lib/claim-token";

export const metadata: Metadata = { title: "Confirm", robots: { index: false } };

const PROBLEM: Record<string, string> = {
  expired: "This link has expired. Links work for 3 days; start again from the profile.",
  used: "This link has already been used.",
  taken: "This profile has already been claimed or removed.",
  member: "Your email already belongs to another team on Purvey Bench. Email bench@purveycpg.com and we'll sort it out.",
  invalid: "This link isn't valid.",
};

/** Confirms a claim or removal. The action is a button (POST) so email scanners can't trigger it. */
export default async function Verify({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ e?: string }> }) {
  const { token } = await params;
  const { e } = await searchParams;
  const v = verifyClaim(token);
  const problem = e ? PROBLEM[e] ?? PROBLEM.invalid : !v.ok ? PROBLEM[v.reason] : null;
  return (
    <section className="bench-section is-cream bench-stack" style={{ maxWidth: 640 }}>
      <div className="text_title">Purvey Bench</div>
      <h1 className="bench-h-section">{problem ? "That didn’t work" : "Confirm"}</h1>
      {problem ? (
        <>
          <p className="bench-notice is-warn" role="alert" style={{ margin: 0 }}>{problem}</p>
          <div><Link href="/find" className="button w-button">Go to Purvey Bench</Link></div>
        </>
      ) : (
        <>
          <p className="bench-lede" style={{ margin: 0 }}>One click finishes your request. If you&rsquo;re claiming, you&rsquo;ll be signed in as the profile&rsquo;s owner.</p>
          <form action={confirm}>
            <input type="hidden" name="token" value={token} />
            <button type="submit" className="button w-button">Confirm</button>
          </form>
        </>
      )}
    </section>
  );
}
