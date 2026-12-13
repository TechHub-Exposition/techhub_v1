import type { DirectoryPage } from "./queries";

/** Most-followed approved pages first, verified before unverified on ties, then by name. */
export function topPages(pages: DirectoryPage[], limit = 5): DirectoryPage[] {
  return [...pages]
    .sort((a, b) => b.followers - a.followers || Number(b.verified) - Number(a.verified) || a.name.localeCompare(b.name))
    .slice(0, limit);
}
