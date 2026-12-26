import type { DirectoryPage } from "./queries";

/** FR-PAGE-10: most-followed pages first, verified before unverified on ties, then by name. */
export function rankPages(pages: DirectoryPage[]): DirectoryPage[] {
  return [...pages].sort((a, b) =>
    b.followers - a.followers || Number(b.verified) - Number(a.verified) || a.name.localeCompare(b.name));
}
