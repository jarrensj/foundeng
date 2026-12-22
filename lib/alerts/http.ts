/**
 * HTTP errors for the alert routes, in the same { error: { code, message } } shape as /api/match.
 */
import type { AlertsErrorCode } from "./signup";

const STATUS: Record<AlertsErrorCode, number> = {
  INVALID_REQUEST: 400,
  INVALID_PHONE: 400,
  TOO_MANY_ALERTS: 409,
  CANNOT_TEXT: 409,
  OPTED_OUT: 409,
  TRY_LATER: 429,
  SEND_FAILED: 502,
  ALERTS_UNAVAILABLE: 503,
  INTERNAL_ERROR: 500,
};

const MESSAGE: Record<AlertsErrorCode, string> = {
  INVALID_REQUEST: "Invalid alert request",
  INVALID_PHONE: "Invalid phone number",
  TOO_MANY_ALERTS: "Too many alerts for this number",
  CANNOT_TEXT: "This number can't be texted right now",
  OPTED_OUT: "This number opted out of texts",
  TRY_LATER: "Too many sign-ups, try again later",
  SEND_FAILED: "The text couldn't be sent",
  ALERTS_UNAVAILABLE: "Alerts aren't set up on this server",
  INTERNAL_ERROR: "Alert service failed",
};

/**
 * Build a JSON error response with a fixed safe message.
 * @param code wire error code
 * @returns JSON error response with the mapped HTTP status
 */
export function alertsError(code: AlertsErrorCode): Response {
  return Response.json({ error: { code, message: MESSAGE[code] } }, { status: STATUS[code] });
}
