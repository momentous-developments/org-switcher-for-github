import { ORG_SLUG_PATTERN } from "./org-slug.js";
import { parseRepoFromUrl } from "./parse-repo-url.js";

// Chrome scopes storage.sync to the signed-in Google account, so a setup
// follows a profile between computers but never reaches a second profile on
// the same computer. This is the hand-carried version of that: one string to
// copy out of Settings in one profile and paste into Settings in another.
//
// It is a single line on purpose. A setup gets selected with a mouse and
// pasted into a textarea, and a multi-line payload invites a half-selection
// that is still valid base64 and decodes to something plausible. One token
// either arrives whole or obviously does not.
//
// The prefix carries the format version and does the error reporting. Without
// it, anything that happened to be valid base64 would reach JSON.parse and the
// user would get a message about syntax rather than about what they pasted.
export const SETUP_PREFIX = "osg1:";

// Everything in a setup is ASCII by construction: org names come from
// ORG_SLUG_PATTERN and repo names from the recent-repo parser, neither of
// which admits a non-ASCII character. That is what makes btoa safe here.
export function encodeSetup({ orgs = [], personalAccounts = [], favorites = [] }) {
  const json = JSON.stringify({
    orgs,
    personalAccounts,
    favorites: favorites.map(({ owner, repo }) => ({ owner, repo })),
  });
  return SETUP_PREFIX + btoa(json);
}

// Returns { ok: true, setup } or { ok: false, code }, where code is "format"
// for something that is not one of our strings at all and "empty" for one that
// decoded but held nothing usable. The caller turns a code into a message, so
// no user-facing copy lives in here.
export function decodeSetup(text) {
  const trimmed = (text ?? "").trim();
  if (!trimmed.startsWith(SETUP_PREFIX)) return { ok: false, code: "format" };

  let parsed;
  try {
    parsed = JSON.parse(atob(trimmed.slice(SETUP_PREFIX.length)));
  } catch {
    return { ok: false, code: "format" };
  }
  // Array included deliberately: it is an object to typeof, and letting one
  // through reports "nothing in it" for a payload that was never the right
  // shape to begin with.
  if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
    return { ok: false, code: "format" };
  }

  // Every field is re-validated rather than trusted. A setup string is typed
  // or pasted by a person and there is no signature on it, so this is the
  // same gate the settings form applies to anything hand-entered.
  const orgs = asArray(parsed.orgs).filter(
    (o) => typeof o === "string" && ORG_SLUG_PATTERN.test(o)
  );
  const personalAccounts = asArray(parsed.personalAccounts)
    .filter((n) => typeof n === "string" && ORG_SLUG_PATTERN.test(n))
    .map((n) => n.toLowerCase());
  const favorites = asArray(parsed.favorites)
    .map(reviveFavorite)
    .filter(Boolean);

  if (orgs.length === 0 && favorites.length === 0) {
    return { ok: false, code: "empty" };
  }
  return { ok: true, setup: { orgs, personalAccounts, favorites } };
}

function asArray(value) {
  return Array.isArray(value) ? value : [];
}

// Validated by round-tripping through the recent-repo parser, so an imported
// favorite is held to exactly the rules one recorded from a real tab was. The
// key is rebuilt rather than read, and the parser taking only the first two
// path segments is why the result is compared back: an owner or repo carrying
// a slash would otherwise be silently truncated into a different repo.
function reviveFavorite(entry) {
  if (entry === null || typeof entry !== "object") return null;
  const { owner, repo } = entry;
  if (typeof owner !== "string" || typeof repo !== "string") return null;

  const parsed = parseRepoFromUrl(`https://github.com/${owner}/${repo}`);
  if (!parsed) return null;
  if (parsed.key !== `${owner}/${repo}`.toLowerCase()) return null;
  return parsed;
}

// Adds to what is already here rather than replacing it. Replacing would be
// fewer lines, but pasting a setup into a profile that already has orgs in it
// is the one case where a quiet overwrite costs real work, and the user has no
// way to get it back.
//
// Returns the merged setup alongside what it did, because "nothing happened"
// and "three things were added" look identical in the UI otherwise.
export function mergeSetup(current, incoming, maxFavorites) {
  const have = new Set(current.orgs.map((o) => o.toLowerCase()));
  const newOrgs = [];
  for (const org of incoming.orgs) {
    if (have.has(org.toLowerCase())) continue;
    have.add(org.toLowerCase());
    newOrgs.push(org);
  }

  const favoriteKeys = new Set(current.favorites.map((f) => f.key));
  const newFavorites = [];
  let skippedFavorites = 0;
  for (const favorite of incoming.favorites) {
    if (favoriteKeys.has(favorite.key)) continue;
    // The popup renders whatever is stored, so going over the limit here would
    // show more rows than the star is willing to add.
    if (current.favorites.length + newFavorites.length >= maxFavorites) {
      skippedFavorites += 1;
      continue;
    }
    favoriteKeys.add(favorite.key);
    newFavorites.push(favorite);
  }

  return {
    setup: {
      orgs: [...current.orgs, ...newOrgs],
      // An account type is only ever stored for a row marked Personal, so a
      // union is right: a name missing from both lists is an Organization,
      // which is the default either way.
      personalAccounts: [
        ...new Set([...current.personalAccounts, ...incoming.personalAccounts]),
      ],
      favorites: [...current.favorites, ...newFavorites],
    },
    addedOrgs: newOrgs.length,
    addedFavorites: newFavorites.length,
    skippedFavorites,
  };
}
