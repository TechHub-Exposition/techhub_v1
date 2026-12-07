/**
 * NFR-SEO-1 / FR-SEO-4: a local stand-in for Google's Rich Results Test, used by CI on the seed
 * set. It checks the properties Google lists as required and recommended for Event markup, so a
 * regression fails a unit test instead of showing up weeks later in Search Console.
 */
const EVENT_TYPES = new Set([
  "Event",
  "EducationEvent",
  "BusinessEvent",
  "SocialEvent",
  "ExhibitionEvent",
]);
const STATUSES = new Set(
  ["EventScheduled", "EventCancelled", "EventRescheduled", "EventMovedOnline", "EventPostponed"].map(
    (s) => `https://schema.org/${s}`,
  ),
);
const MODES = new Set(
  ["OfflineEventAttendanceMode", "OnlineEventAttendanceMode", "MixedEventAttendanceMode"].map(
    (s) => `https://schema.org/${s}`,
  ),
);
const SLT_DATE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\+05:30$/;

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const nonEmpty = (v: unknown) => typeof v === "string" && v.trim().length > 0;

export type JsonLdReport = { errors: string[]; warnings: string[] };

function checkPlace(p: Obj, errors: string[]): void {
  if (!nonEmpty(p.name)) errors.push("location.name missing");
  const a = p.address;
  if (!isObj(a)) return void errors.push("location.address missing");
  if (a["@type"] !== "PostalAddress") errors.push("location.address is not a PostalAddress");
  if (!nonEmpty(a.addressLocality)) errors.push("location.address.addressLocality missing");
  if (a.addressCountry !== "LK") errors.push("location.address.addressCountry is not LK");
}

export function validateEventJsonLd(ld: Obj, mode: "in_person" | "online" | "hybrid"): JsonLdReport {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (ld["@context"] !== "https://schema.org") errors.push("@context is not https://schema.org");
  if (typeof ld["@type"] !== "string" || !EVENT_TYPES.has(ld["@type"])) errors.push("@type is not an Event type");
  if (!nonEmpty(ld.name)) errors.push("name missing");
  if (!nonEmpty(ld.startDate) || !SLT_DATE.test(String(ld.startDate))) errors.push("startDate missing or without +05:30");
  if (!nonEmpty(ld.endDate) || !SLT_DATE.test(String(ld.endDate))) errors.push("endDate missing or without +05:30");
  if (!STATUSES.has(String(ld.eventStatus))) errors.push("eventStatus invalid");
  if (!MODES.has(String(ld.eventAttendanceMode))) errors.push("eventAttendanceMode invalid");

  const locations = (Array.isArray(ld.location) ? ld.location : [ld.location]).filter(isObj);
  if (locations.length === 0) errors.push("location missing");
  const places = locations.filter((l) => l["@type"] === "Place");
  const virtuals = locations.filter((l) => l["@type"] === "VirtualLocation");
  if (mode !== "online" && places.length !== 1) errors.push("in-person and hybrid events need one Place");
  if (mode !== "in_person" && virtuals.length !== 1) errors.push("online and hybrid events need one VirtualLocation");
  if (mode === "in_person" && virtuals.length > 0) errors.push("in-person events must not have a VirtualLocation");
  for (const p of places) checkPlace(p, errors);
  for (const v of virtuals) if (!/^https:\/\//.test(String(v.url))) errors.push("VirtualLocation.url is not https");

  const offers = ld.offers;
  if (!isObj(offers)) errors.push("offers missing");
  else {
    if (typeof offers.price !== "number" || offers.price < 0) errors.push("offers.price must be a number >= 0");
    if (offers.priceCurrency !== "LKR") errors.push("offers.priceCurrency is not LKR");
    if (!/^https:\/\//.test(String(offers.url))) errors.push("offers.url is not https");
    if (!nonEmpty(offers.availability)) errors.push("offers.availability missing");
  }

  if (!nonEmpty(ld.description)) errors.push("description missing");
  if (!isObj(ld.organizer)) warnings.push("organizer missing");
  if (!ld.image) warnings.push("image missing");
  return { errors, warnings };
}
