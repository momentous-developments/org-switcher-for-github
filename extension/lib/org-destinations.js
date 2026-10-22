// Where an organization row points.
//
// There is no single URL form that reaches the Repositories and Projects tabs
// for both kinds of account, and the two forms fail in opposite directions:
//
//   /orgs/{name}/repositories    the tab, for an organization
//                                404, for a personal account
//   /{name}?tab=repositories     the tab, for a personal account
//                                302 to /{name}, for an organization
//
// This file once used the ?tab= form for both, on the basis that it resolved
// either way. It does resolve, but for an organization GitHub drops the tab and
// redirects to the bare profile, so every Repositories and Projects shortcut
// landed on the overview page instead of the page it named.
//
// So the account kind has to be known. Nothing in a name reveals it, and asking
// github.com would mean a network request this extension does not make, which
// leaves the one party who already knows: the user. Each row carries a type,
// set on the settings page, defaulting to organization because that is what
// this extension is for.
export const ORG_DESTINATIONS = {
  overview: (name) => `https://github.com/${encodeURIComponent(name)}`,

  repos: (name, personal) =>
    personal
      ? `https://github.com/${encodeURIComponent(name)}?tab=repositories`
      : `https://github.com/orgs/${encodeURIComponent(name)}/repositories`,

  projects: (name, personal) =>
    personal
      ? `https://github.com/${encodeURIComponent(name)}?tab=projects`
      : `https://github.com/orgs/${encodeURIComponent(name)}/projects`,

  // A single project, by number. Unlike the tab pages above, both kinds have a
  // path form here: /users/ for a personal account, confirmed against a real
  // project on 2026-10-22, and /orgs/ for an organization.
  project: (name, personal, number) =>
    `https://github.com/${personal ? "users" : "orgs"}/${encodeURIComponent(name)}/projects/${number}`,
};

// Which accounts are personal is kept as its own list of names rather than by
// giving each entry in `orgs` a shape, because version 1.0.0 is live and shares
// the same synced storage. It reads `orgs` as an array of strings and would
// render an object as "[object Object]". A key it has never heard of it simply
// ignores, so the two versions can sit on one account without either corrupting
// the other's view of the list.
export function isPersonalAccount(personalAccounts, name) {
  const wanted = String(name).toLowerCase();
  return personalAccounts.some((entry) => String(entry).toLowerCase() === wanted);
}
