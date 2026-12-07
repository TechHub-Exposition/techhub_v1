import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { buildEventJsonLd, serializeJsonLd } from "@/lib/json-ld";
import { validateEventJsonLd } from "@/lib/json-ld-validation";
import { parseEventCsv, validateEventRow, type SeedImportLookups } from "./seed-import";

/**
 * NFR-SEO-1 / FR-SEO-4 acceptance: every seed event produces JSON-LD with every Google-required
 * property and no errors. Runs on the real events in seed-data/dev, so a new row that would
 * generate invalid markup fails CI before it is imported.
 */
const anything = { has: () => true } as unknown as ReadonlySet<string>;
const lookups: SeedImportLookups = {
  typeSlugs: anything,
  subtypeKeys: anything,
  topicSlugs: anything,
  citySlugs: anything,
  institutionSlugs: anything,
};

// Mirrors event_types.schema_org_type in the lookup seed.
const SCHEMA_TYPE: Record<string, string> = {
  workshops: "EducationEvent",
  "career-fairs": "BusinessEvent",
  exhibitions: "ExhibitionEvent",
};

const csv = readFileSync(join(process.cwd(), "seed-data/dev/real-events.csv"), "utf8");
const rows = parseEventCsv(csv).map((raw) => validateEventRow(raw, lookups));

describe("seed events produce valid Event JSON-LD (NFR-SEO-1)", () => {
  it("has seed events to check", () => {
    expect(rows.length).toBeGreaterThanOrEqual(5);
  });

  it.each(rows.map((r, i) => [i + 1, r] as const))("row %i", (i, r) => {
    const ld = buildEventJsonLd({
      slug: `seed-${i}`,
      title: r.title,
      summary: r.summary,
      schemaOrgType: SCHEMA_TYPE[r.type] ?? "Event",
      startsAt: r.startsAt,
      endsAt: r.endsAt,
      mode: r.mode,
      venueName: r.venueName,
      address: r.address,
      city: r.city,
      onlineUrl: r.onlineUrl,
      priceLkr: r.priceLkr,
      capacity: r.capacity,
      cancelledAt: null,
      registrationUrl: r.registrationUrl,
      hostName: "Seed Host",
      siteUrl: "https://techhub.exposition.lk",
    });
    const { errors } = validateEventJsonLd(ld, r.mode);
    expect(errors, `${r.title}: ${errors.join("; ")}`).toEqual([]);
    expect(serializeJsonLd(ld)).not.toContain("<");
  });
});
