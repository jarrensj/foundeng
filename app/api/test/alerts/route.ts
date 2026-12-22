/**
 * POST /api/test/alerts: send one test iMessage from the pooled number. Body: { password, phone, text }.
 * Exists only when SITE_PASSWORD is set; otherwise it answers 404 like any unknown route.
 */
import { createHash, timingSafeEqual } from "node:crypto";
import { alertsConfig } from "@/lib/alerts/config";
import { alertsError } from "@/lib/alerts/http";
import { msgbubblesSender, SendError } from "@/lib/alerts/msgbubbles";
import { normalizePhone } from "@/lib/alerts/phone";

const digest = (s: string) => createHash("sha256").update(s).digest();

/**
 * Whether the given password matches SITE_PASSWORD, in constant time.
 * @param given password from the request
 * @param expected SITE_PASSWORD
 * @returns true on a match
 */
function passwordOk(given: unknown, expected: string): boolean {
  return typeof given === "string" && timingSafeEqual(digest(given), digest(expected));
}

export async function POST(request: Request): Promise<Response> {
  const expected = process.env.SITE_PASSWORD;
  if (!expected) return new Response("Not Found", { status: 404 });
  let body: { password?: unknown; phone?: unknown; text?: unknown };
  try {
    body = await request.json();
  } catch {
    return alertsError("INVALID_REQUEST");
  }
  if (!passwordOk(body.password, expected)) return Response.json({ error: { code: "UNAUTHORIZED", message: "Wrong password" } }, { status: 401 });
  const config = alertsConfig();
  if (!config) return alertsError("ALERTS_UNAVAILABLE");
  const phone = typeof body.phone === "string" ? normalizePhone(body.phone) : null;
  if (!phone) return alertsError("INVALID_PHONE");
  const text = typeof body.text === "string" && body.text.trim() ? body.text.trim().slice(0, 500) : "founding engineer: test alert. Reply STOP to opt out.";
  try {
    const sent = await msgbubblesSender(config)({ to: phone, text, idempotencyKey: crypto.randomUUID() });
    return Response.json({ status: "sent", id: sent.id });
  } catch (e) {
    if (e instanceof SendError) return Response.json({ error: { code: e.code, message: "msgbubbles did not accept the message" } }, { status: 502 });
    return alertsError("INTERNAL_ERROR");
  }
}
