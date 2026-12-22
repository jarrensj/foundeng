/**
 * POST /api/alerts/unsubscribe: stop one sign-up from the link in its texts. Body: { token }.
 * A POST, not a GET, so link previews in Messages can't unsubscribe anyone by fetching the link.
 */
import { alertsConfig } from "@/lib/alerts/config";
import { alertsError } from "@/lib/alerts/http";
import { AlertsError, unsubscribe } from "@/lib/alerts/signup";
import { supabaseStore } from "@/lib/alerts/store";

/**
 * Handle one unsubscribe.
 * @param request incoming HTTP request with a JSON body
 * @returns 200 { status: "unsubscribed" | "not_found" }, or a JSON error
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
    return Response.json(await unsubscribe((body as { token?: unknown } | null)?.token, supabaseStore(config)));
  } catch (e) {
    if (e instanceof AlertsError) return alertsError(e.code);
    console.error("alert unsubscribe failed", e instanceof Error ? e.name : typeof e);
    return alertsError("INTERNAL_ERROR");
  }
}
