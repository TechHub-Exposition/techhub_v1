const TURNSTILE_VERIFY_ENDPOINT = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

export type TurnstileVerifyRequest = {
  url: string;
  init: { method: "POST"; headers: Record<string, string>; body: string };
};

/** Builds the siteverify POST. Pure so it is unit-testable without a network call. */
export function buildTurnstileVerifyRequest(
  secret: string,
  token: string,
  remoteIp?: string,
): TurnstileVerifyRequest {
  const body = new URLSearchParams({ secret, response: token });
  if (remoteIp) body.set("remoteip", remoteIp);
  return {
    url: TURNSTILE_VERIFY_ENDPOINT,
    init: {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: body.toString(),
    },
  };
}

/**
 * FR-SUB-4: verifies a Turnstile token server-side, before the Server Action it guards does
 * anything else. Never throws - a network error, a missing secret or an empty token all fail
 * closed (the token is treated as invalid), since submission is the thing being gated.
 */
export async function verifyTurnstileToken(token: string, remoteIp?: string): Promise<boolean> {
  const secret = process.env.TURNSTILE_SECRET;
  if (!secret || !token) return false;
  try {
    const req = buildTurnstileVerifyRequest(secret, token, remoteIp);
    const res = await fetch(req.url, req.init);
    if (!res.ok) return false;
    const data = (await res.json()) as { success?: boolean };
    return data.success === true;
  } catch (err) {
    console.error("[turnstile] verification failed", err);
    return false;
  }
}
