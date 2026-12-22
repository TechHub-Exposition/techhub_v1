import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  ALERT_THROTTLE_MS,
  buildAlertBody,
  describeError,
  resetAlertThrottle,
  sendServerErrorAlert,
  type ServerErrorInfo,
} from "./ops-alert";

const info: ServerErrorInfo = {
  method: "GET",
  routePath: "/events/[slug]",
  routeType: "render",
  errorName: "TypeError",
  digest: "1234567890",
};
const URL_ = "https://ntfy.sh/techhub-test-topic";

describe("ops-alert", () => {
  beforeEach(() => resetAlertThrottle());

  it("does nothing without an https ALERT_NTFY_URL", async () => {
    const f = vi.fn();
    expect(await sendServerErrorAlert(info, undefined, 0, f)).toBe(false);
    expect(await sendServerErrorAlert(info, "http://ntfy.sh/x", 0, f)).toBe(false);
    expect(f).not.toHaveBeenCalled();
  });

  it("posts the route pattern, never a real path or message", async () => {
    const f = vi.fn().mockResolvedValue(new Response("ok"));
    expect(await sendServerErrorAlert(info, URL_, 0, f)).toBe(true);
    const [url, init] = f.mock.calls[0];
    expect(url).toBe(URL_);
    expect(init.method).toBe("POST");
    expect(init.body).toContain("GET /events/[slug] (render) threw TypeError.");
    expect(init.body).toContain("Digest: 1234567890");
  });

  it("sends at most one alert per 15 minutes and counts the rest", async () => {
    const f = vi.fn().mockResolvedValue(new Response("ok"));
    await sendServerErrorAlert(info, URL_, 1000, f);
    expect(await sendServerErrorAlert(info, URL_, 2000, f)).toBe(false);
    expect(await sendServerErrorAlert(info, URL_, 3000, f)).toBe(false);
    expect(f).toHaveBeenCalledTimes(1);
    await sendServerErrorAlert(info, URL_, 1000 + ALERT_THROTTLE_MS, f);
    expect(f).toHaveBeenCalledTimes(2);
    expect(f.mock.calls[1][1].body).toContain("2 more error(s)");
  });

  it("swallows a failed send", async () => {
    const f = vi.fn().mockRejectedValue(new Error("network"));
    expect(await sendServerErrorAlert(info, URL_, 0, f)).toBe(false);
  });

  it("keeps only a safe error name and digest", () => {
    const e = Object.assign(new RangeError("user@example.com not found"), { digest: "abc123" });
    expect(describeError(e)).toEqual({ errorName: "RangeError", digest: "abc123" });
    expect(describeError(Object.assign(new Error("x"), { digest: "has spaces and <html>" })).digest).toBeUndefined();
    expect(describeError("boom").errorName).toBe("string");
  });

  it("mentions no message text", () => {
    expect(buildAlertBody({ ...info, digest: undefined }, 0)).not.toMatch(/@|not found/);
  });
});
