#!/usr/bin/env -S pnpm exec tsx
/**
 * `make seed-import FILE=events.csv` (FR-SEED-2). Validates every row against the same rules
 * the DB enforces (src/modules/events/seed-import.ts), then inserts the whole file as one
 * transaction: any invalid row rolls back everything and prints "row N: field: message".
 *
 * Connects with SUPABASE_DB_URL, exactly like the `supabase link` + `db push` flow in
 * docs/setup-accounts.md. Rows are inserted "trusted" (no auth.uid(), see events_before_insert
 * in supabase/migrations/20261201050000_events.sql), so submitted_by/status/approved_* are set
 * explicitly here rather than left to the app's own defaults.
 *
 * AGENTS.md rule 10: coding agents use the dev project read-only. This script is for a human
 * to run, against the local Dockerized Supabase (`make db-start`) or a project they were given
 * the DB password for — never from an agent, and never against prod from a laptop.
 */
import { readFileSync } from "node:fs";
import postgres from "postgres";
import {
  parseEventCsv,
  RowValidationError,
  type SeedImportLookups,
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

  const rawRows = parseEventCsv(text);
  if (rawRows.length === 0) {
    console.log("seed-import: no rows to import.");
    return;
  }

  const sql = postgres(dbUrl, { max: 1 });
  try {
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

    await sql.begin(async (tx) => {
      for (const row of validated) {
        await tx`
          insert into public.events (
            type, subtype, topics, title, summary, description_md, starts_at, ends_at, mode,
            venue_name, address, city, online_url, registration_mode, registration_url, price_lkr,
            capacity, tags, host_institution_id, status, submitted_by, created_by, approved_by,
            approved_at
          ) values (
            ${row.type}, ${row.subtype}, ${row.topics}, ${row.title}, ${row.summary},
            ${row.descriptionMd}, ${row.startsAt}, ${row.endsAt}, ${row.mode}, ${row.venueName},
            ${row.address}, ${row.city}, ${row.onlineUrl}, ${row.registrationMode},
            ${row.registrationUrl}, ${row.priceLkr}, ${row.capacity}, ${row.tags},
            ${row.hostInstitutionSlug ? sql`(select id from public.institutions where slug = ${row.hostInstitutionSlug})` : null},
            'approved', ${by}, ${by}, ${by}, now()
          )
        `;
      }
    });

    console.log(`seed-import: imported ${validated.length} event(s) from ${file}.`);
  } catch (err) {
    console.error(`seed-import: ${(err as Error).message}`);
    process.exitCode = 1;
  } finally {
    await sql.end();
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
