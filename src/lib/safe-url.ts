/**
 * SEC-8 / FR-EVT-2: Enforces https://-only external URLs and extracts clean hostnames
 * for outbound buttons ("Visit eventbrite.com").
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

/** Hosts that only serve sign-up forms: once an event is over there is nothing to visit there. */
const FORM_ONLY_HOSTS = ["forms.gle", "forms.office.com", "forms.cloud.microsoft", "tally.so", "typeform.com", "jotform.com"];
const REGISTER_PATH = /^\/(register|registration|sign-?up)(\.html?)?\/?$/i;

/**
 * FR-EVT-7: the website to show for an event that is over, from its registration link. Null for
 * plain sign-up forms; a site's own /register page becomes the site's home page.
 */
export function endedEventWebsite(registrationUrl: string | null | undefined): string | null {
  if (!isSafeHttpsUrl(registrationUrl)) return null;
  const url = new URL(registrationUrl.trim());
  const host = url.hostname.toLowerCase();
  if (FORM_ONLY_HOSTS.some((form) => host === form || host.endsWith(`.${form}`))) return null;
  if (host === "docs.google.com" && url.pathname.startsWith("/forms/")) return null;
  return REGISTER_PATH.test(url.pathname) ? `${url.origin}/` : url.href;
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
