import { randomUUID } from "node:crypto";
import type { Page } from "@playwright/test";
import type postgres from "postgres";
import { expect, test } from "./fixtures";
import { connectLocalDb, createLocalUser, localSupabaseEnabled, localSupabaseSkipReason, signInLocal, type LocalUser } from "./local-supabase";

const MARK = "WWWWWWWWWW";
/** One unbroken word in the widest letter, that fills a text column of `max` characters. */
const word = (max: number) => "W".repeat(max);

/** Typed text that sticks out of any box around it. Text a box cuts short on purpose is fine. */
function escapedText(page: Page) {
  return page.evaluate((mark) => {
    const found = new Set<string>();
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const parent = node.parentElement;
      if (!parent || !node.textContent?.includes(mark) || parent.closest("script, style, option, .sr-only") || !parent.checkVisibility()) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      const right = Math.max(...[...range.getClientRects()].map((rect) => rect.right));
      const name = `${parent.tagName.toLowerCase()}.${parent.className} in .${parent.parentElement?.className}`;
      if (right > document.documentElement.clientWidth + 1) found.add(name);
      for (let box: HTMLElement | null = parent; box && box !== document.body; box = box.parentElement) {
        const style = getComputedStyle(box);
        if (style.clipPath === "inset(50%)") {
          found.delete(name); // For screen readers only.
          break;
        }
        if (style.textOverflow === "ellipsis" || style.overflowX === "auto" || style.overflowX === "scroll") {
          found.delete(name);
          break;
        }
        if (style.display !== "inline" && style.display !== "contents" && right > box.getBoundingClientRect().right + 1) found.add(name);
      }
    }
    return [...found];
  }, MARK);
}

/** NFR-UX: one long word anywhere people type must wrap inside its box. LOCAL SUPABASE ONLY, see local-supabase.ts. */
test.describe("long unbroken text", () => {
  test.skip(!localSupabaseEnabled, localSupabaseSkipReason);

  let sql: postgres.Sql;
  let owner: LocalUser;
  let handle: string;
  let pageId: string;
  let slugs: { approved: string; pending: string };

  test.beforeAll(async () => {
    sql = connectLocalDb();
    owner = await createLocalUser(sql, { prefix: "longtext" });
    handle = `long_${randomUUID().slice(0, 8)}`;
    await sql`insert into public.user_roles (user_id, role) values (${owner.id}, 'admin')`;
    await sql`update public.profiles set display_name = ${word(80)}, bio = ${word(160)}, organisation = ${word(80)} where id = ${owner.id}`;
    [{ id: pageId }] = await sql<{ id: string }[]>`
      insert into public.pages (handle, name, type, description, status, created_by, approved_at)
      values (${handle}, ${word(80)}, 'community', ${word(300)}, 'approved', ${owner.id}, now()) returning id`;
    await sql`insert into public.page_members (page_id, user_id, role) values (${pageId}, ${owner.id}, 'owner') on conflict do nothing`;
    const add = async (status: string) => {
      const [event] = await sql<{ id: string; slug: string }[]>`
        insert into public.events (type, topics, title, summary, description_md, starts_at, ends_at, mode, venue_name, address, city,
          registration_mode, tags, host_page_id, status, submitted_by, created_by, approved_at)
        select 'hackathons', '{web}', ${`${randomUUID().slice(0, 8)}${word(112)}`}, ${word(300)}, ${`${word(900)}\n\n- ${word(200)}\n\n## ${word(200)}`},
          now() + interval '1 day', now() + interval '2 days', 'in_person', ${word(120)}, ${word(300)}, (select slug from public.cities order by slug limit 1),
          'none', ${[word(24)]}, ${pageId}, ${status}, ${owner.id}, ${owner.id}, ${status === "approved" ? new Date() : null}
        returning id, slug`;
      await sql`insert into public.event_people (event_id, name, role, title) values (${event.id}, ${word(80)}, 'speaker', ${word(80)})`;
      await sql`insert into public.event_schedule (event_id, starts_at, title, description, track)
        values (${event.id}, now() + interval '1 day', ${word(120)}, ${word(500)}, ${word(40)})`;
      await sql`insert into public.event_orgs (event_id, name, kind, tier_label, booth) values
        (${event.id}, ${word(80)}, 'sponsor', ${word(24)}, null), (${event.id}, ${word(80)}, 'exhibitor', null, ${word(40)})`;
      await sql`insert into public.event_prizes (event_id, place_label, amount_lkr, description) values (${event.id}, ${word(40)}, 1000, ${word(300)})`;
      await sql`insert into public.event_faq (event_id, kind, question, answer) values
        (${event.id}, 'faq', ${word(200)}, ${word(1000)}), (${event.id}, 'rule', ${word(200)}, ${word(1000)})`;
      await sql`insert into public.event_key_dates (event_id, kind, title, at) values
        (${event.id}, 'deadline', ${word(60)}, now()), (${event.id}, 'other', ${word(60)}, now() + interval '12 hours'), (${event.id}, 'main_event', ${word(60)}, now())`;
      if (status === "approved") {
        await sql.begin(async (tx) => {
          await tx`select set_config('request.jwt.claims', ${JSON.stringify({ sub: owner.id, role: "authenticated" })}, true)`;
          await tx`insert into public.comments (event_id, author_id, body) values (${event.id}, ${owner.id}, ${word(2000)})`;
        });
      }
      return event.slug;
    };
    slugs = { approved: await add("approved"), pending: await add("pending") };
  });

  test.afterAll(async () => {
    await sql`delete from public.events where host_page_id = ${pageId}`;
    await sql`delete from public.pages where id = ${pageId}`;
    await sql`delete from auth.users where id = ${owner.id}`;
    await sql.end();
  });

  for (const [device, width] of [["phone", 390], ["desktop", 1280]] as const) {
    test(`stays inside its box on a ${device}`, async ({ page, context }, testInfo) => {
      test.setTimeout(240_000);
      await signInLocal(context, testInfo, owner);
      await page.setViewportSize({ width, height: 900 });
      for (const path of [
        `/e/${slugs.approved}`, `/me/events/${slugs.pending}`, `/p/${handle}`, `/u/${owner.handle}`,
        "/", "/explore", "/calendar", "/pages", `/search?q=${word(112)}`, "/events/hackathons",
        "/me", "/me/submissions", "/me/pages", `/me/pages/${handle}/members`, "/admin", "/admin/pages",
      ]) {
        await page.goto(path);
        if (path.startsWith("/e/")) await expect(page.locator("#comments").getByText(word(2000))).toBeVisible();
        expect.soft(await escapedText(page), path).toEqual([]);
      }
    });
  }
});
