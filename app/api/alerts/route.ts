/**
 * POST /api/alerts: sign a phone number up for iMessage alerts about new matches for one search.
 * Body: { phone, role, intent, interests, consent: true }. Answers { status: "subscribed" | "already_subscribed" }.
 */
import { alertsConfig, siteOrigin } from "@/lib/alerts/config";
import { alertsError } from "@/lib/alerts/http";
import { msgbubblesSender } from "@/lib/alerts/msgbubbles";
import { AlertsError, parseSignup, signUp } from "@/lib/alerts/signup";
import { supabaseStore } from "@/lib/alerts/store";

/**
 * Handle one sign-up.
 * @param request incoming HTTP request with a JSON body
 * @returns 200 with the status, or a JSON error
 */
export async function POST(request: Request): Promise<Response> {
  const config = alertsConfig();
  if (!config) return alertsError("ALERTS_UNAVAILABLE");
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return alertsError("INVALID_REQUEST");
  }
  try {
    const res = await signUp(parseSignup(body), {
      store: supabaseStore(config),
      send: msgbubblesSender(config),
      fromHandle: config.fromHandle,
      origin: siteOrigin(request.url),
    });
    return Response.json(res);
  } catch (e) {
    if (e instanceof AlertsError) return alertsError(e.code);
    // Name only: errors from the store or sender never carry the number, but don't risk logging one.
    console.error("alert sign-up failed", e instanceof Error ? e.name : typeof e);
    return alertsError("INTERNAL_ERROR");
  }
}
