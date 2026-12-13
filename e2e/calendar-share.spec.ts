import { messages } from "../src/lib/messages/en";
import { expect, test } from "./fixtures";

const CANONICAL_HOST = "https://techhub.exposition.lk";

test.describe("event calendar and share (#18)", () => {
  test("event detail exposes Add to calendar, Share fallback menu, and downloadable /e/[slug]/ics", async ({
    page,
    request,
  }) => {
    test.setTimeout(90_000);
    const home = await (await request.get("/")).text();
    const slug = home.match(/href="\/e\/([a-z0-9-]+)"/)?.[1];
    test.skip(!slug, "no published events to inspect on this environment");

    const canonical = `${CANONICAL_HOST}/e/${slug}`;
    const icsRes = await request.get(`/e/${slug}/ics`);
    expect(icsRes.status()).toBe(200);
    expect(icsRes.headers()["content-type"]).toContain("text/calendar");
    expect(icsRes.headers()["x-robots-tag"]).toBe("noindex");
    expect(icsRes.headers()["content-disposition"]).toContain(`${slug}.ics`);
    const icsBody = await icsRes.text();
    expect(icsBody).toContain("BEGIN:VEVENT");
    expect(icsBody.replace(/\r\n /g, "")).toContain(`UID:${canonical}`);
    expect(icsBody).toMatch(/DTSTART:\d{8}T\d{6}Z/);
    expect(icsBody).toMatch(/DTEND:\d{8}T\d{6}Z/);

    const legacyCalRes = await request.get(`/e/${slug}/calendar`, { maxRedirects: 0 });
    expect(legacyCalRes.status()).toBe(308);
    // NextResponse.redirect sends an absolute Location; compare the path only.
    const location = legacyCalRes.headers()["location"] ?? "";
    expect(new URL(location, icsRes.url()).pathname).toBe(`/e/${slug}/ics`);

    await page.goto(`/e/${slug}`, { waitUntil: "domcontentloaded" });
    const title = ((await page.getByRole("heading", { level: 1 }).textContent()) ?? "").trim();
    // Detail actions are icon buttons over the poster (#141); their names come from aria-label.
    // On a pointer device, hovering the button slides its tray over it (site-shell.css), so the
    // test hovers the action (button + tray) like a mouse user; touch and keyboard use the button.
    await page.getByRole("button", { name: messages.eventCard.calendarLabel(title) }).first().locator("..").hover();
    await expect(page.getByRole("link", { name: messages.eventCard.downloadCalendar }).first()).toBeVisible();
    await expect(
      page.getByRole("link", { name: messages.eventCard.downloadCalendar }).first(),
    ).toHaveAttribute("href", `/e/${slug}/ics`);
    await expect(
      page.getByRole("link", { name: messages.eventCard.googleCalendar }).first(),
    ).toHaveAttribute("href", /^https:\/\/calendar\.google\.com\/calendar\/render\?/);

    await page.getByRole("button", { name: messages.eventCard.shareLabel(title) }).first().locator("..").hover();
    await expect(page.getByRole("button", { name: messages.eventCard.copyLink }).first()).toBeVisible();
    await expect(page.getByRole("link", { name: messages.eventCard.shareWhatsapp, exact: true }).first())
      .toHaveAttribute("href", new RegExp(`^https://wa\\.me/.*${encodeURIComponent(canonical)}`));
    await expect(page.getByRole("link", { name: messages.eventCard.shareLinkedin, exact: true }).first())
      .toHaveAttribute("href", new RegExp(`^https://www\\.linkedin\\.com/sharing/share-offsite/.*${encodeURIComponent(canonical)}`));
    await expect(page.getByRole("link", { name: messages.eventCard.shareX, exact: true }).first())
      .toHaveAttribute("href", new RegExp(`^https://x\\.com/intent/tweet.*${encodeURIComponent(canonical)}`));
  });
});
