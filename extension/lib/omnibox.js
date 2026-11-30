// The address-bar keyword: type "gh", then Tab, then a number or a name.
//
// A number goes where the popup's number field would send it, in the same
// order. Anything else is matched against the names of the user's repos and
// organizations. Nothing here makes a request: like the popup, it only builds
// github.com URLs from what the user has already listed or visited.
//
// The suggestions carry no words of their own, only names, numbers and URLs,
// so the address bar adds nothing for a translator to review.

import { ORG_DESTINATIONS, isPersonalAccount } from "./org-destinations.js";
import { parseJumpInput } from "./parse-repo-url.js";
import { jumpTargets } from "./jump-targets.js";

// Chrome shows only a handful of suggestions under the default one.
export const MAX_SUGGESTIONS = 8;

const GITHUB = "https://github.com/";

// Descriptions are XML, so a name containing & or < would otherwise break the
// whole list.
export function escapeXml(text) {
  return String(text).replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[c]
  );
}

const shortUrl = (url) => escapeXml(url.replace(/^https:\/\//, ""));

function numberTargets(parsed, state, translate) {
  return jumpTargets(parsed, state).flatMap((group) =>
    group.items.map((item) => ({
      url: item.url,
      description: item.repo
        ? `${escapeXml(`${item.repo.owner}/${item.repo.repo}`)} <match>#${parsed.number}</match> <dim>${shortUrl(item.url)}</dim>`
        : `${escapeXml(item.org)} <match>${escapeXml(translate("jumpProject", parsed.number))}</match> <dim>${shortUrl(item.url)}</dim>`,
    }))
  );
}

function nameTargets(query, { tabRepo, favorites, recentRepos, orgs, personalAccounts }) {
  const q = query.toLowerCase();
  const seen = new Set();
  const repos = [tabRepo, ...favorites, ...recentRepos]
    .filter((r) => r && r.key.includes(q) && !seen.has(r.key) && seen.add(r.key))
    .map((r) => ({
      url: `${GITHUB}${encodeURIComponent(r.owner)}/${encodeURIComponent(r.repo)}`,
      description: `${escapeXml(`${r.owner}/`)}<match>${escapeXml(r.repo)}</match> <dim>${escapeXml(`github.com/${r.owner}/${r.repo}`)}</dim>`,
    }));
  const accounts = orgs
    .filter((org) => org.toLowerCase().includes(q))
    .map((org) => {
      const url = ORG_DESTINATIONS.repos(org, isPersonalAccount(personalAccounts, org));
      return { url, description: `<match>${escapeXml(org)}</match> <dim>${shortUrl(url)}</dim>` };
    });
  // A repo name is the more specific match, so repos come first.
  return [...repos, ...accounts];
}

// Every target for what has been typed, best first. `translate` is
// chrome.i18n.getMessage, passed in so this can be tested without Chrome.
export function omniboxTargets(text, state, translate) {
  const query = String(text).trim();
  if (!query) return [];
  const parsed = parseJumpInput(query);
  const targets = parsed ? numberTargets(parsed, state, translate) : nameTargets(query, state);
  return targets.slice(0, MAX_SUGGESTIONS + 1);
}

// What Enter opens. Choosing a suggestion hands back its URL, which is opened
// as it is. Pressing Enter on the typed text opens the first target, and text
// that matches nothing becomes a GitHub search rather than a dead end.
export function resolveOmniboxInput(text, state, translate) {
  const query = String(text).trim();
  if (query.startsWith(GITHUB)) return query;
  const [first] = omniboxTargets(query, state, translate);
  if (first) return first.url;
  return `${GITHUB}search?q=${encodeURIComponent(query)}`;
}
