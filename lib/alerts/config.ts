/**
 * Server-only settings for iMessage alerts. Alerts are off unless every value is set.
 * Never import this from client components: it reads secrets.
 */
import { normalizePhone } from "./phone";

export interface AlertsConfig {
  /** Supabase project URL, e.g. https://xyz.supabase.co, without a trailing slash. */
  supabaseUrl: string;
  /** Supabase service role (secret) key. Bypasses row level security, so server only. */
  supabaseKey: string;
  /** msgbubbles API key (sk_live_… or sk_test_…). */
  msgbubblesKey: string;
  /** The pooled, send-only msgbubbles number alerts come from, in E.164. */
  fromHandle: string;
}

/**
 * Read the alert settings from the environment.
 * @param env environment to read, process.env by default
 * @returns the settings, or null when any is missing or malformed
 */
export function alertsConfig(env: Record<string, string | undefined> = process.env): AlertsConfig | null {
  const supabaseUrl = env.SUPABASE_URL?.trim().replace(/\/+$/, "");
  const supabaseKey = env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  const msgbubblesKey = env.MSGBUBBLES_API_KEY?.trim();
  const fromHandle = normalizePhone(env.MSGBUBBLES_PHONE_NUMBER ?? "");
  if (!supabaseUrl || !supabaseKey || !msgbubblesKey || !fromHandle) return null;
  try {
    if (new URL(supabaseUrl).protocol !== "https:") return null;
  } catch {
    return null;
  }
  return { supabaseUrl, supabaseKey, msgbubblesKey, fromHandle };
}

/**
 * The site's public origin for links in texts: the production domain on Vercel, else the request's own.
 * @param requestUrl the incoming request URL
 * @param env environment to read
 * @returns an origin such as https://antiresume.vercel.app
 */
export function siteOrigin(requestUrl: string, env: Record<string, string | undefined> = process.env): string {
  const prod = env.VERCEL_PROJECT_PRODUCTION_URL?.trim();
  return prod ? `https://${prod}` : new URL(requestUrl).origin;
}
