/**
 * FR-ADM-13: admin management of cities, event subtypes, topics and landing-page copy. The
 * tables themselves already enforce admin-only writes via RLS (20261201020000_lookups.sql) -
 * these are thin, validated wrappers, not a new authorization layer.
 */
import { z } from "zod";

const SLUG_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const slugField = z.string().trim().toLowerCase().regex(SLUG_RE).max(40);

export const addCitySchema = z.object({
  slug: slugField,
  name: z.string().trim().min(2).max(60),
  district: z.string().trim().max(40).optional().or(z.literal("")),
  sort: z.coerce.number().int().default(0),
});
export type AddCityInput = z.output<typeof addCitySchema>;

export const updateCitySchema = z.object({
  slug: slugField,
  name: z.string().trim().min(2).max(60),
  district: z.string().trim().max(40).optional().or(z.literal("")),
  sort: z.coerce.number().int(),
});
export type UpdateCityInput = z.output<typeof updateCitySchema>;

export const addTopicSchema = z.object({
  slug: slugField,
  name: z.string().trim().min(2).max(60),
  sort: z.coerce.number().int().default(0),
});
export type AddTopicInput = z.output<typeof addTopicSchema>;

export const updateTopicSchema = z.object({
  slug: slugField,
  name: z.string().trim().min(2).max(60),
  sort: z.coerce.number().int(),
});
export type UpdateTopicInput = z.output<typeof updateTopicSchema>;

export const addSubtypeSchema = z.object({
  type: slugField,
  slug: slugField,
  name: z.string().trim().min(2).max(60),
  sort: z.coerce.number().int().default(0),
});
export type AddSubtypeInput = z.output<typeof addSubtypeSchema>;

export const updateSubtypeSchema = z.object({
  type: slugField,
  slug: slugField,
  name: z.string().trim().min(2).max(60),
  sort: z.coerce.number().int(),
});
export type UpdateSubtypeInput = z.output<typeof updateSubtypeSchema>;

export const deleteLookupSchema = z.object({ slug: slugField });
export type DeleteLookupInput = z.output<typeof deleteLookupSchema>;

export const deleteSubtypeSchema = z.object({ type: slugField, slug: slugField });
export type DeleteSubtypeInput = z.output<typeof deleteSubtypeSchema>;

export const LANDING_COPY_FACETS = ["type", "subtype", "city", "topic", "institution"] as const;
export type LandingCopyFacet = (typeof LANDING_COPY_FACETS)[number];

export const upsertLandingCopySchema = z.object({
  facet: z.enum(LANDING_COPY_FACETS),
  key: z.string().trim().regex(/^[a-z0-9]+([/-][a-z0-9]+)*$/).max(100),
  introMd: z.string().trim().min(1).max(10000),
});
export type UpsertLandingCopyInput = z.output<typeof upsertLandingCopySchema>;

export const deleteLandingCopySchema = z.object({
  facet: z.enum(LANDING_COPY_FACETS),
  key: z.string().trim().max(100),
});
export type DeleteLandingCopyInput = z.output<typeof deleteLandingCopySchema>;

export type CityRow = { slug: string; name: string; district: string | null; sort: number };
export type TopicRow = { slug: string; name: string; sort: number };
export type SubtypeRow = { type: string; slug: string; name: string; sort: number };
export type EventTypeRow = { slug: string; name: string };
export type LandingCopyRow = {
  facet: LandingCopyFacet;
  key: string;
  introMd: string;
  updatedAt: string;
};
