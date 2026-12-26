/** FR-SEO-10: how an upcoming event relates to the one being viewed, closest first. */
export const SIMILAR_LIMIT = 6;

export type SimilarSource = { slug: string; type: string; subtype: string | null; city: string | null; hostPageId: string | null };
export type SimilarCandidate = SimilarSource & { startsAt: string };

function tier(event: SimilarSource, other: SimilarSource): number | null {
  if (other.type === event.type) return event.subtype && other.subtype === event.subtype ? 0 : 1;
  if (event.city && other.city === event.city) return 2;
  if (event.hostPageId && other.hostPageId === event.hostPageId) return 3;
  return null;
}

/** Same subtype, then same type, then same city, then same host; soonest first within each. */
export function rankSimilarEvents<T extends SimilarCandidate>(event: SimilarSource, candidates: T[], limit = SIMILAR_LIMIT): T[] {
  return candidates
    .flatMap((candidate) => {
      const rank = candidate.slug === event.slug ? null : tier(event, candidate);
      return rank === null ? [] : [{ candidate, rank }];
    })
    .sort((a, b) =>
      a.rank - b.rank ||
      Date.parse(a.candidate.startsAt) - Date.parse(b.candidate.startsAt) ||
      a.candidate.slug.localeCompare(b.candidate.slug))
    .slice(0, limit)
    .map(({ candidate }) => candidate);
}
