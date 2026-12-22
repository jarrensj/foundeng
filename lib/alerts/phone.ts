/**
 * Phone numbers for iMessage alerts, normalized to E.164 (+15555550123).
 * US numbers may be typed without a country code; every other country needs its "+" code.
 */

/**
 * Normalize a typed phone number.
 * @param raw what the person typed
 * @returns E.164, or null when it isn't a phone number we can text
 */
export function normalizePhone(raw: string): string | null {
  const t = raw.trim();
  if (!t || t.length > 32 || !/^\+?[\d\s().-]+$/.test(t)) return null;
  const digits = t.replace(/\D/g, "");
  if (t.startsWith("+")) return /^[1-9]\d{6,14}$/.test(digits) ? `+${digits}` : null;
  // US and Canada: area codes start with 2-9.
  if (/^[2-9]\d{9}$/.test(digits)) return `+1${digits}`;
  if (/^1[2-9]\d{9}$/.test(digits)) return `+${digits}`;
  return null;
}
