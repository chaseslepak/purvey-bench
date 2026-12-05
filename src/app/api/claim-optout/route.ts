import { NextResponse, type NextRequest } from "next/server";
import { verifyOptout } from "@/lib/claim-token";
import { createAdminClient } from "@/lib/supabase/admin";

/** One-click opt-out from claim emails for an unclaimed profile (GET link or List-Unsubscribe POST). */
async function handle(req: NextRequest) {
  const l = req.nextUrl.searchParams.get("l") ?? "", sig = req.nextUrl.searchParams.get("s") ?? "";
  const ok = /^[0-9a-f-]{36}$/.test(l) && verifyOptout(l, sig);
  if (ok) await createAdminClient().from("broker_listings").update({ claim_optout_at: new Date().toISOString() }).eq("id", l).is("claim_optout_at", null);
  const body = ok
    ? "<h1>You're opted out</h1><p>We won't email you about this profile again. To have the profile removed, use the link on the profile page.</p>"
    : "<h1>That link isn't valid</h1><p>Reply to the email you received and we'll take care of it.</p>";
  return new NextResponse(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Purvey Bench</title><body style="font-family:Inter,system-ui,sans-serif;background:#cbc9c6;padding:32px"><main style="background:#fff;border-radius:24px;padding:32px;max-width:560px">${body}<p><a href="/">Purvey Bench</a></p></main></body></html>`, { status: ok ? 200 : 400, headers: { "content-type": "text/html; charset=utf-8" } });
}
export const GET = handle;
export const POST = handle;
