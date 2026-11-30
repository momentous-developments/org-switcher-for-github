import { ORG_DESTINATIONS, isPersonalAccount } from "./org-destinations.js";
import { issueOrPullUrl } from "./parse-repo-url.js";

// How many recent repos the popup lists, and so how many a number is offered
// against. The service worker keeps more than this.
export const MAX_RECENT_SHOWN = 5;

// Where a number can go, in the order it is offered: the repo in the current
// tab, favorites, recents, then each organization's project with that number.
// A repo appears once, in the first group that has it. `parsed` is what
// parseJumpInput returns; owner/repo#number skips the lists entirely.
//
// Shared by the popup and the address bar, so the two always agree.
export function jumpTargets(parsed, { tabRepo, favorites, recentRepos, orgs, personalAccounts }) {
  const { number } = parsed;
  const repoTarget = (repo, from) => ({
    from,
    url: issueOrPullUrl(repo.owner, repo.repo, number),
    repo,
  });

  if (parsed.owner) return [{ kind: "typed", items: [repoTarget(parsed, "typed")] }];

  const seen = new Set(tabRepo ? [tabRepo.key] : []);
  const fresh = (r) => !seen.has(r.key) && seen.add(r.key);

  return [
    { kind: "tab", items: tabRepo ? [repoTarget(tabRepo, "tab")] : [] },
    { kind: "favorites", items: favorites.filter(fresh).map((r) => repoTarget(r, "favorite")) },
    {
      kind: "recent",
      items: recentRepos.filter(fresh).slice(0, MAX_RECENT_SHOWN).map((r) => repoTarget(r, "recent")),
    },
    {
      kind: "orgs",
      items: orgs.map((org) => {
        const personal = isPersonalAccount(personalAccounts, org);
        return {
          from: "project",
          url: ORG_DESTINATIONS.project(org, personal, number),
          org,
          personal,
        };
      }),
    },
  ].filter((g) => g.items.length > 0);
}
