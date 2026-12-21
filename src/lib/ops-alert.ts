/**
 * Server-error alerts to the lead's phone through ntfy (docs/runbooks/alerts-and-keys.md).
 * Called from `onRequestError` in src/instrumentation.ts, so it runs only when a page, route
 * handler or Server Action throws: no cost on healthy requests.
 *
 * Off unless the Worker secret ALERT_NTFY_URL is set, which is on prod (`techhub`) only, never on
 * techhub-dev or previews.
 *
 * Privacy: the alert carries the route pattern (`/events/[slug]`), the method, the error's class
 * name and Next's digest. Never the real path or query (a `/preview?key=` would leak the gate key),
 * the error message (it can quote user input or row values) or any header. The digest matches the
 * line in Workers Logs, where the details are.
 *
 * Throttled to one alert per 15 minutes per isolate. Isolates are short-lived and several run at
 * once, so a burst can still send a handful; ntfy.sh's own rate limit caps the rest.
 */

export const ALERT_THROTTLE_MS = 15 * 60 * 1000;

export type ServerErrorInfo = {
  method: string;
  routePath: string;
  routeType: string;
  errorName: string;
  digest?: string;
};

type State = { lastSentAt: number; suppressed: number };
const state: State = { lastSentAt: -Infinity, suppressed: 0 };

/** For tests. */
export function resetAlertThrottle(): void {
  state.lastSentAt = -Infinity;
  state.suppressed = 0;
}

export function describeError(err: unknown): { errorName: string; digest?: string } {
  const errorName = err instanceof Error ? err.name : typeof err;
  const raw =
    typeof err === "object" && err !== null && "digest" in err ? String((err as { digest: unknown }).digest) : undefined;
  // Next's digests are short tokens; anything else is not ours to forward.
  const digest = raw && /^[A-Za-z0-9_:;.-]{1,64}$/.test(raw) ? raw : undefined;
  return { errorName: /^[A-Za-z][A-Za-z0-9_]{0,40}$/.test(errorName) ? errorName : "Error", digest };
}

export function buildAlertBody(info: ServerErrorInfo, suppressed: number): string {
  const lines = [
    `${info.method} ${info.routePath} (${info.routeType}) threw ${info.errorName}.`,
    info.digest ? `Digest: ${info.digest}` : "No digest.",
    "Details: Cloudflare > Workers & Pages > techhub > Logs.",
  ];
  if (suppressed > 0) lines.push(`${suppressed} more error(s) in this isolate since the last alert.`);
  return lines.join("\n");
}

export async function sendServerErrorAlert(
  info: ServerErrorInfo,
  url: string | undefined,
  now: number = Date.now(),
  fetchImpl: typeof fetch = fetch,
): Promise<boolean> {
  if (!url || !url.startsWith("https://")) return false;
  if (now - state.lastSentAt < ALERT_THROTTLE_MS) {
    state.suppressed += 1;
    return false;
  }
  const suppressed = state.suppressed;
  state.lastSentAt = now;
  state.suppressed = 0;
  try {
    await fetchImpl(url, {
      method: "POST",
      body: buildAlertBody(info, suppressed),
      headers: { Title: "Techhub: server error", Priority: "4", Tags: "rotating_light" },
      signal: AbortSignal.timeout(3000),
    });
    return true;
  } catch {
    // Reporting must never turn one error into two.
    return false;
  }
}
