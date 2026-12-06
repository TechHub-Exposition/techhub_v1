/**
 * SEC-8 / FR-EVT-2: Enforces https://-only external URLs and extracts clean hostnames
 * for registration buttons ("Register on eventbrite.com").
 */
export function isSafeHttpsUrl(value: string | null | undefined): value is string {
  if (!value) return false;
  try {
    const parsed = new URL(value.trim());
    return parsed.protocol === "https:" && Boolean(parsed.hostname);
  } catch {
    return false;
  }
}

export function getHostname(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./i, "");
  } catch {
    return "";
  }
}

export function buildMapUrl(
  venueName: string | null,
  address: string | null,
  city: string | null,
): string | null {
  const parts = [venueName, address, city, "Sri Lanka"]
    .map((p) => p?.trim())
    .filter((p): p is string => Boolean(p));
  if (parts.length <= 1) return null;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(parts.join(", "))}`;
}
