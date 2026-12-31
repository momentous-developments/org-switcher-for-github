import { ORG_SLUG_PATTERN } from "./org-slug.js";

// Top-level paths on github.com that are site routes rather than accounts, so
// we don't record github.com/settings/profile as a repo called
// "settings/profile". This is a blocklist and blocklists drift, which is why
// parseRepoFromUrl also shape-checks both segments below.
//
// Every name here was checked against the GitHub API. "git" was removed after
// that check: it is a real organization, and git/git is a repo people actually
// visit. "assets", "customer-stories" and "watching" stay, because they are
// github.com routes first and near-empty squatted accounts second.
export const RESERVED_OWNERS = new Set([
  "about", "account", "advisories", "apps", "assets", "blog", "business",
  "codespaces", "collections", "contact", "copilot", "customer-stories",
  "dashboard", "discussions", "education", "enterprise", "events", "explore",
  "features", "home", "issues", "join", "login", "logout",
  "marketplace", "mobile", "new", "newsletter", "nonprofit", "notifications",
  "organizations", "orgs", "partners", "premium-support", "pricing",
  "projects", "pulls", "readme", "resources", "search", "security", "sessions",
  "settings", "signup", "site", "sitemap", "solutions", "sponsors", "stars",
  "support", "team", "teams", "topics", "tos", "trending", "users", "watching",
]);

// GitHub repository names allow letters, digits, dots, hyphens and
// underscores, up to 100 characters.
const REPO_NAME_PATTERN = /^[A-Za-z0-9._-]{1,100}$/;

// Returns { owner, repo, key } for a repository URL, or null for anything
// else. `key` is lowercased so that /Octo-Org/Repo and /octo-org/repo are one
// entry rather than two; owner and repo keep the casing they were seen with,
// because that is what gets displayed.
export function parseRepoFromUrl(urlString) {
  let url;
  try {
    url = new URL(urlString);
  } catch {
    return null;
  }
  if (url.protocol !== "https:") return null;
  if (url.hostname !== "github.com") return null;

  const parts = url.pathname.split("/").filter(Boolean);
  if (parts.length < 2) return null;

  const [owner, repo] = parts;
  if (RESERVED_OWNERS.has(owner.toLowerCase())) return null;
  if (!ORG_SLUG_PATTERN.test(owner)) return null;
  if (!REPO_NAME_PATTERN.test(repo)) return null;
  if (repo.startsWith(".")) return null;

  return { owner, repo, key: `${owner}/${repo}`.toLowerCase() };
}

// GitHub numbers issues, pull requests and discussions from one counter per
// repo, and /issues/{n} redirects to whichever of the three n turns out to be.
// So the popup never has to know which kind a number is, and still makes no
// request to find out.
export function issueOrPullUrl(owner, repo, number) {
  return `https://github.com/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/issues/${number}`;
}

const BARE_JUMP = /^#?(\d{1,9})$/;
// A # or a space has to come before the number. Repo names can end in digits,
// so without one "openai/gpt-2" would read as #2 in a repo called "gpt-".
const REPO_JUMP = /^([^/\s]+)\/([^/#\s]+)(?:\s*#|\s+)(\d{1,9})$/;

// What the popup's number field accepts: a bare number, with or without the
// #, or owner/repo#number for a repo that is not in any of the user's lists.
// Returns { number }, or { owner, repo, key, number }, or null for anything
// else, including a half-typed reference.
export function parseJumpInput(raw) {
  const text = String(raw).trim();

  const bare = text.match(BARE_JUMP);
  if (bare) {
    const number = Number(bare[1]);
    return number > 0 ? { number } : null;
  }

  const full = text.match(REPO_JUMP);
  if (!full) return null;
  const [, owner, repo, digits] = full;
  const number = Number(digits);
  if (number <= 0) return null;
  if (RESERVED_OWNERS.has(owner.toLowerCase())) return null;
  if (!ORG_SLUG_PATTERN.test(owner)) return null;
  if (!REPO_NAME_PATTERN.test(repo) || repo.startsWith(".")) return null;
  return { owner, repo, key: `${owner}/${repo}`.toLowerCase(), number };
}
