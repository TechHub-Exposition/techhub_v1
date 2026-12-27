import { describe, expect, it } from "vitest";
import {
  parseCsv,
  parseEventCsv,
  RowValidationError,
  type SeedImportLookups,
  validateEventRow,
} from "./seed-import";

const lookups: SeedImportLookups = {
  typeSlugs: new Set(["meetups", "hackathons"]),
  subtypeKeys: new Set(["meetups:tech-talk", "hackathons:ctf"]),
  topicSlugs: new Set(["web", "security", "ai-ml"]),
  citySlugs: new Set(["colombo", "kandy"]),
  institutionSlugs: new Set(["university-of-moratuwa"]),
};

function validRow(overrides: Partial<Record<string, string>> = {}) {
  return {
    type: "meetups",
    subtype: "tech-talk",
    topics: "web",
    title: "Colombo Web Dev Night",
    summary: "A short talk night for Colombo's web developers, with networking after.",
    description_md: "",
    starts_at: "2027-01-10T18:00:00Z",
    ends_at: "2027-01-10T20:00:00Z",
    mode: "in_person",
    venue_name: "Hatch Works",
    address: "",
    city: "colombo",
    online_url: "",
    registration_mode: "url",
    registration_url: "https://example.com/register",
    price_lkr: "0",
    capacity: "100",
    tags: "javascript|web",
    host_institution: "",
    ...overrides,
  };
}

describe("parseCsv (FR-SEED-2)", () => {
  it("splits plain rows", () => {
    expect(parseCsv("a,b,c\n1,2,3\n")).toEqual([
      ["a", "b", "c"],
      ["1", "2", "3"],
    ]);
  });

  it("handles quoted fields with embedded commas and escaped quotes", () => {
    expect(parseCsv('title,note\n"Hello, world","She said ""hi"""\n')).toEqual([
      ["title", "note"],
      ["Hello, world", 'She said "hi"'],
    ]);
  });

  it("handles CRLF line endings", () => {
    expect(parseCsv("a,b\r\n1,2\r\n")).toEqual([
      ["a", "b"],
      ["1", "2"],
    ]);
  });
});

describe("parseEventCsv header check", () => {
  it("rejects a CSV missing required columns", () => {
    expect(() => parseEventCsv("type,title\nmeetups,X\n")).toThrow(RowValidationError);
  });

  it("does not require the optional photo_album_url column", () => {
    const header = Object.keys(validRow()).join(",");
    const values = Object.values(validRow()).map((v) => `"${v}"`).join(",");
    const [row] = parseEventCsv(`${header}\n${values}\n`);
    expect(validateEventRow(row, lookups).photoAlbumUrl).toBeNull();
  });

  it("drops trailing comma-only rows from a spreadsheet export", () => {
    const header = Object.keys(validRow()).join(",");
    const values = Object.values(validRow()).map((v) => `"${v}"`).join(",");
    const blank = ",".repeat(Object.keys(validRow()).length - 1);
    const rows = parseEventCsv(`${header}\n${values}\n${blank}\n${blank}\r\n`);
    expect(rows).toHaveLength(1);
    expect(validateEventRow(rows[0], lookups).title).toBe("Colombo Web Dev Night");
  });

  it("rejects a blank row between events, naming its row", () => {
    const header = Object.keys(validRow()).join(",");
    const values = Object.values(validRow()).map((v) => `"${v}"`).join(",");
    const blank = ",".repeat(Object.keys(validRow()).length - 1);
    expect(() => parseEventCsv(`${header}\n${values}\n${blank}\n${values}\n`)).toThrow(
      "row 3: blank row between events; delete it",
    );
  });
});

describe("validateEventRow (FR-SEED-2)", () => {
  it("accepts a well-formed row", () => {
    const result = validateEventRow(validRow(), lookups);
    expect(result.title).toBe("Colombo Web Dev Night");
    expect(result.topics).toEqual(["web"]);
    expect(result.registrationUrl).toBe("https://example.com/register");
  });

  it("imports an https photo album link and rejects an http one", () => {
    expect(
      validateEventRow(validRow({ photo_album_url: "https://flickr.com/photos/x/albums/1" }), lookups)
        .photoAlbumUrl,
    ).toBe("https://flickr.com/photos/x/albums/1");
    expect(() =>
      validateEventRow(validRow({ photo_album_url: "http://flickr.com/x" }), lookups),
    ).toThrow(/photo_album_url/);
  });

  it("imports the optional event website and rejects an http one", () => {
    expect(validateEventRow(validRow(), lookups).websiteUrl).toBeNull();
    expect(validateEventRow(validRow({ website_url: "https://hackx.lk" }), lookups).websiteUrl).toBe("https://hackx.lk");
    expect(() => validateEventRow(validRow({ website_url: "http://hackx.lk" }), lookups)).toThrow(/website_url/);
  });

  it("reads the optional host page handle and name", () => {
    const none = validateEventRow(validRow(), lookups);
    expect(none.hostPageHandle).toBeNull();
    expect(none.hostPageName).toBeNull();
    const row = validateEventRow(
      validRow({ host_page: "ieee_wie_ruhuna", host_page_name: "IEEE WIE Ruhuna" }),
      lookups,
    );
    expect(row.hostPageHandle).toBe("ieee_wie_ruhuna");
    expect(row.hostPageName).toBe("IEEE WIE Ruhuna");
  });

  it("rejects a malformed host page handle, or a name without a handle", () => {
    expect(() => validateEventRow(validRow({ host_page: "IEEE WIE" }), lookups)).toThrow(
      /host_page/,
    );
    expect(() => validateEventRow(validRow({ host_page_name: "IEEE WIE" }), lookups)).toThrow(
      /host_page_name/,
    );
  });

  it("rejects an http:// registration URL (acceptance criterion)", () => {
    expect(() =>
      validateEventRow(validRow({ registration_url: "http://example.com/register" }), lookups),
    ).toThrow(/https/i);
  });

  it("rejects an unknown event type", () => {
    expect(() => validateEventRow(validRow({ type: "webinars" }), lookups)).toThrow(RowValidationError);
  });

  it("rejects a subtype that does not belong to the type", () => {
    expect(() => validateEventRow(validRow({ subtype: "ctf" }), lookups)).toThrow(/subtype/);
  });

  it("rejects an unknown topic", () => {
    expect(() => validateEventRow(validRow({ topics: "web|not-a-topic" }), lookups)).toThrow(/topic/);
  });

  it("rejects more than 3 topics", () => {
    expect(() => validateEventRow(validRow({ topics: "web|security|ai-ml|web" }), lookups)).toThrow();
  });

  it("rejects ends_at before starts_at", () => {
    expect(() =>
      validateEventRow(validRow({ ends_at: "2027-01-10T10:00:00Z" }), lookups),
    ).toThrow(/ends_at/);
  });

  it("requires venue_name and city unless mode is online", () => {
    expect(() => validateEventRow(validRow({ venue_name: "" }), lookups)).toThrow(/venue_name/);
  });

  it("allows a missing venue_name and city when mode is online, given an online_url", () => {
    const result = validateEventRow(
      validRow({ mode: "online", venue_name: "", city: "", online_url: "https://example.com/stream" }),
      lookups,
    );
    expect(result.mode).toBe("online");
    expect(result.city).toBeNull();
  });

  it("requires online_url when mode is online", () => {
    expect(() =>
      validateEventRow(validRow({ mode: "online", venue_name: "", city: "" }), lookups),
    ).toThrow(/online_url/);
  });

  it("rejects a registration_url when registration_mode is none", () => {
    expect(() =>
      validateEventRow(
        validRow({ registration_mode: "none", registration_url: "https://example.com/x" }),
        lookups,
      ),
    ).toThrow(/registration_url/);
  });

  it("requires a registration_url when registration_mode is url", () => {
    expect(() =>
      validateEventRow(validRow({ registration_mode: "url", registration_url: "" }), lookups),
    ).toThrow(/registration_url/);
  });

  it("rejects a negative price", () => {
    expect(() => validateEventRow(validRow({ price_lkr: "-5" }), lookups)).toThrow(/price_lkr/);
  });

  it("rejects capacity out of range", () => {
    expect(() => validateEventRow(validRow({ capacity: "0" }), lookups)).toThrow(/capacity/);
  });

  it("rejects more than 5 tags", () => {
    expect(() => validateEventRow(validRow({ tags: "a|b|c|d|e|f" }), lookups)).toThrow(/tags/);
  });

  it("rejects an unknown host institution", () => {
    expect(() =>
      validateEventRow(validRow({ host_institution: "not-a-school" }), lookups),
    ).toThrow(/institution/);
  });

  it("accepts a known host institution", () => {
    const result = validateEventRow(
      validRow({ host_institution: "university-of-moratuwa" }),
      lookups,
    );
    expect(result.hostInstitutionSlug).toBe("university-of-moratuwa");
  });
});
