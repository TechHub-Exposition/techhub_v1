#!/usr/bin/env -S pnpm exec tsx
/**
 * `make seed-import FILE=events.csv BY=<admin-profile-uuid>` (FR-SEED-2). Validates every row
 * against the same rules the DB enforces (src/modules/events/seed-import.ts), then inserts the
 * whole file as one transaction: any invalid row rolls back everything and prints
 * "row N: field: message". Rows whose (title, starts_at) already exists in the DB are skipped,
 * so re-running the same file (or a file with new rows appended) is safe.
 *
 * Connects with SUPABASE_DB_URL, exactly like the `supabase link` + `db push` flow in
 * docs/setup-accounts.md. Rows are inserted "trusted" (no auth.uid(), see events_before_insert
 * in supabase/migrations/20261201050000_events.sql), so submitted_by/status/approved_* are set
 * explicitly here rather than left to the app's own defaults. BY must already hold the admin
 * role (checked against public.user_roles, the table private.is_admin() reads) before anything
 * is inserted, so a typo'd or non-admin uuid can't approve events in someone else's name.
 *
 * Optional `host_page` / `host_page_name` columns attach each event to a page by handle, creating
 * an approved page owned by BY when the handle is new (see resolveHostPages).
 *
 * AGENTS.md rule 10: coding agents use the dev project read-only. This script is for a human to
 * run, against the local Dockerized Supabase (`make db-start`) or, for prod, only through the
 * "Seed import" GitHub Actions workflow (workflow_dispatch, production environment) — never
 * from an agent, and never against prod from a laptop.
 */
import { readFileSync } from "node:fs";
import postgres from "postgres";
import {
  parseEventCsv,
  RowValidationError,
  type SeedImportLookups,
  type ValidatedEventRow,
  validateEventRow,
} from "../src/modules/events/seed-import";

function usageError(message: string): never {
  console.error(`seed-import: ${message}`);
  console.error("Usage: make seed-import FILE=path/to/events.csv BY=<admin-profile-uuid>");
  process.exit(1);
}

async function main() {
  const file = process.env.FILE;
  const by = process.env.BY;
  if (!file) usageError("FILE is required.");
  if (!by) usageError("BY (the importing admin's profile id) is required.");

  const dbUrl = process.env.SUPABASE_DB_URL;
  if (!dbUrl) usageError("SUPABASE_DB_URL is not set. See docs/setup-accounts.md.");

  let text: string;
  try {
    text = readFileSync(file, "utf8");
  } catch (err) {
    usageError(`cannot read ${file}: ${(err as Error).message}`);
  }

  let rawRows: ReturnType<typeof parseEventCsv>;
  try {
    rawRows = parseEventCsv(text);
  } catch (err) {
    if (err instanceof RowValidationError) usageError(err.message);
    throw err;
  }
  if (rawRows.length === 0) {
    console.log("seed-import: no rows to import.");
    return;
  }

  const sql = postgres(dbUrl, { max: 1 });
  try {
    const [isAdmin] = await sql<{ ok: boolean }[]>`
      select exists (
        select 1 from public.user_roles where user_id = ${by} and role = 'admin'
      ) as ok
    `;
    if (!isAdmin?.ok) {
      throw new Error(`BY (${by}) is not an admin in public.user_roles.`);
    }

    const lookups = await loadLookups(sql);

    const validated = rawRows.map((raw, idx) => {
      try {
        return validateEventRow(raw, lookups);
      } catch (err) {
        if (err instanceof RowValidationError) {
          throw new Error(`row ${idx + 2}: ${err.message}`); // +2: header line + 1-based
        }
        throw err;
      }
    });

    const existing = await sql<{ title: string; starts_at: string }[]>`
      select title, starts_at from public.events
      where title in ${sql(validated.map((r) => r.title))}
    `;
    const existingKeys = new Set(
      existing.map((r) => `${r.title}\u0000${new Date(r.starts_at).toISOString()}`),
    );
    const toInsert = validated.filter(
      (r) => !existingKeys.has(`${r.title}\u0000${new Date(r.startsAt).toISOString()}`),
    );
    const skipped = validated.length - toInsert.length;

    let imported = 0;
    let pagesCreated = 0;
    const importedSlugs: string[] = [];
    await sql.begin(async (tx) => {
      const pageIds = await resolveHostPages(tx, toInsert, validated, by);
      pagesCreated = pageIds.created;
      for (const row of toInsert) {
        const rowNumber = validated.indexOf(row) + 2; // +2: header line + 1-based
        try {
          const [inserted] = await tx<{ slug: string }[]>`
            insert into public.events (
              type, subtype, topics, title, summary, description_md, starts_at, ends_at, mode,
              venue_name, address, city, online_url, registration_mode, registration_url,
              price_lkr, capacity, tags, host_institution_id, photo_album_url, social_links, host_page_id,
              status, submitted_by,
              created_by, approved_by, approved_at
            ) values (
              ${row.type}, ${row.subtype}, ${row.topics}, ${row.title}, ${row.summary},
              ${row.descriptionMd}, ${row.startsAt}, ${row.endsAt}, ${row.mode}, ${row.venueName},
              ${row.address}, ${row.city}, ${row.onlineUrl}, ${row.registrationMode},
              ${row.registrationUrl}, ${row.priceLkr}, ${row.capacity}, ${row.tags},
              ${row.hostInstitutionSlug ? sql`(select id from public.institutions where slug = ${row.hostInstitutionSlug})` : null},
              ${row.photoAlbumUrl}, ${sql.json(row.websiteUrl ? { website: row.websiteUrl } : {})},
              ${row.hostPageHandle ? pageIds.byHandle.get(row.hostPageHandle)! : null},
              'approved', ${by}, ${by}, ${by}, now()
            )
            returning slug
          `;
          importedSlugs.push(inserted!.slug);
          imported += 1;
        } catch (err) {
          throw new Error(`row ${rowNumber}: ${(err as Error).message}`);
        }
      }
    });

    console.log(
      `seed-import: imported ${imported} event(s) from ${file}` +
        (skipped > 0 ? ` (${skipped} already present, skipped)` : "") +
        (pagesCreated > 0 ? `; created ${pagesCreated} host page(s).` : "."),
    );
    if (imported > 0) {
      const pageHandles = [...new Set(toInsert.flatMap((r) => (r.hostPageHandle ? [r.hostPageHandle] : [])))];
      await refreshPublicCaches(importedSlugs, pageHandles);
    }
  } catch (err) {
    console.error(`seed-import: ${(err as Error).message}`);
    process.exitCode = 1;
  } finally {
    await sql.end();
  }
}

/**
 * Maps every `host_page` handle in the rows to a page id. An existing page must be approved. A
 * missing one is created approved, with BY as its owner (pages_after_insert adds created_by to
 * page_members), as an admin creates organiser pages (FR-PAGE-6), and marked added_by_techhub so
 * its events show "Added by Techhub" until an admin hands the page to the organiser. It is created only if some row
 * gives `host_page_name`; otherwise the import fails, so a typo'd handle can't silently create a
 * stray page. Runs inside the import transaction.
 */
async function resolveHostPages(
  tx: postgres.TransactionSql,
  toInsert: ValidatedEventRow[],
  validated: ValidatedEventRow[],
  by: string,
): Promise<{ byHandle: Map<string, string>; created: number }> {
  const byHandle = new Map<string, string>();
  const handles = [...new Set(toInsert.flatMap((r) => (r.hostPageHandle ? [r.hostPageHandle] : [])))];
  if (handles.length === 0) return { byHandle, created: 0 };

  const existing = await tx<{ id: string; handle: string; status: string }[]>`
    select id, handle, status from public.pages where handle in ${tx(handles)}
  `;
  for (const page of existing) {
    if (page.status !== "approved") {
      throw new Error(`host_page "${page.handle}" exists but is ${page.status}, not approved.`);
    }
    byHandle.set(page.handle, page.id);
  }

  let created = 0;
  for (const handle of handles) {
    if (byHandle.has(handle)) continue;
    const first = toInsert.find((r) => r.hostPageHandle === handle && r.hostPageName);
    if (!first) {
      const rowNumber = validated.findIndex((r) => r.hostPageHandle === handle) + 2;
      throw new Error(
        `row ${rowNumber}: host_page: no page "${handle}"; add host_page_name to create it.`,
      );
    }
    const name = first.hostPageName!;
    const [page] = await tx<{ id: string }[]>`
      insert into public.pages (
        handle, name, type, description, city, institution_id, status, created_by, approved_by,
        approved_at, added_by_techhub
      ) values (
        ${handle}, ${name}, 'university_club', ${name}, ${first.city},
        ${first.hostInstitutionSlug ? tx`(select id from public.institutions where slug = ${first.hostInstitutionSlug})` : null},
        'approved', ${by}, ${by}, now(), true
      )
      returning id
    `;
    byHandle.set(handle, page.id);
    created += 1;
  }
  return { byHandle, created };
}

/**
 * Asks the deployed app to revalidate home, calendar, landing, event and page routes
 * (POST /api/revalidate), because rows inserted here skip the app's own revalidatePath calls.
 * Optional: needs REVALIDATE_URL and REVALIDATE_SECRET (the Seed import workflow sets both). A
 * failure only warns: the events are already committed and show up within the hourly ISR window.
 */
async function refreshPublicCaches(slugs: string[], pageHandles: string[]) {
  const url = process.env.REVALIDATE_URL;
  const secret = process.env.REVALIDATE_SECRET;
  if (!url || !secret) {
    console.log("seed-import: REVALIDATE_URL/REVALIDATE_SECRET not set; cached pages refresh within an hour.");
    return;
  }
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { authorization: `Bearer ${secret}`, "content-type": "application/json" },
      body: JSON.stringify({ slugs, pageHandles }),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    console.log(`seed-import: refreshed cached pages for ${slugs.length} event(s) and ${pageHandles.length} page(s).`);
  } catch (err) {
    console.warn(`seed-import: warning: cache refresh failed (${(err as Error).message}); pages refresh within an hour.`);
  }
}

async function loadLookups(sql: postgres.Sql): Promise<SeedImportLookups> {
  const [types, subtypes, topics, cities, institutions] = await Promise.all([
    sql<{ slug: string }[]>`select slug from public.event_types`,
    sql<{ type: string; slug: string }[]>`select type, slug from public.event_subtypes`,
    sql<{ slug: string }[]>`select slug from public.topics`,
    sql<{ slug: string }[]>`select slug from public.cities`,
    sql<{ slug: string }[]>`select slug from public.institutions`,
  ]);
  return {
    typeSlugs: new Set(types.map((t) => t.slug)),
    subtypeKeys: new Set(subtypes.map((s) => `${s.type}:${s.slug}`)),
    topicSlugs: new Set(topics.map((t) => t.slug)),
    citySlugs: new Set(cities.map((c) => c.slug)),
    institutionSlugs: new Set(institutions.map((i) => i.slug)),
  };
}

main();
