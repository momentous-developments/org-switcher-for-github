// A wrong URL shape is invisible until someone clicks it, and both of the
// available shapes look fine from here. The ?tab= form always resolves, but for
// an organization GitHub drops the tab and redirects to the bare profile, so
// the Repositories and Projects shortcuts quietly landed on the overview page.
// The /orgs/ form keeps the tab, and 404s for a personal account. Each kind of
// account therefore gets its own form, and these tests pin which is which.

import test from "node:test";
import assert from "node:assert/strict";
import {
  ORG_DESTINATIONS,
  isPersonalAccount,
} from "../extension/lib/org-destinations.js";

test("an organization names the tab in the path, the only form it keeps", () => {
  assert.equal(
    ORG_DESTINATIONS.repos("nasa", false),
    "https://github.com/orgs/nasa/repositories"
  );
  assert.equal(
    ORG_DESTINATIONS.projects("nasa", false),
    "https://github.com/orgs/nasa/projects"
  );
});

test("a personal account uses ?tab=, the only form that reaches its pages", () => {
  assert.equal(
    ORG_DESTINATIONS.repos("sindresorhus", true),
    "https://github.com/sindresorhus?tab=repositories"
  );
  assert.equal(
    ORG_DESTINATIONS.projects("sindresorhus", true),
    "https://github.com/sindresorhus?tab=projects"
  );
});

test("an unmarked account is treated as an organization", () => {
  assert.equal(
    ORG_DESTINATIONS.repos("nasa"),
    ORG_DESTINATIONS.repos("nasa", false)
  );
  assert.equal(
    ORG_DESTINATIONS.projects("nasa"),
    ORG_DESTINATIONS.projects("nasa", false)
  );
});

test("overview is the profile page, which is the same for both kinds", () => {
  assert.equal(ORG_DESTINATIONS.overview("nasa"), "https://github.com/nasa");
});

test("the two forms never cross over, which is how each one 404s or misses", () => {
  for (const build of [ORG_DESTINATIONS.repos, ORG_DESTINATIONS.projects]) {
    assert.ok(
      !build("nasa", false).includes("?tab="),
      "an organization got the form that loses the tab"
    );
    assert.ok(
      !build("sindresorhus", true).includes("/orgs/"),
      "a personal account got the organization-only path, which 404s"
    );
  }
});

test("escapes the account name in both forms", () => {
  assert.equal(
    ORG_DESTINATIONS.repos("a b&c", false),
    "https://github.com/orgs/a%20b%26c/repositories"
  );
  assert.equal(
    ORG_DESTINATIONS.repos("a b&c", true),
    "https://github.com/a%20b%26c?tab=repositories"
  );
});

test("the personal list is matched without regard to case", () => {
  assert.ok(isPersonalAccount(["SindreSorhus"], "sindresorhus"));
  assert.ok(isPersonalAccount(["sindresorhus"], "SINDRESORHUS"));
  assert.ok(!isPersonalAccount(["sindresorhus"], "nasa"));
});

test("an empty personal list leaves every account an organization", () => {
  assert.ok(!isPersonalAccount([], "nasa"));
  assert.equal(
    ORG_DESTINATIONS.repos("nasa", isPersonalAccount([], "nasa")),
    "https://github.com/orgs/nasa/repositories"
  );
});

test("a project by number uses /orgs/ or /users/, by account kind", () => {
  assert.equal(
    ORG_DESTINATIONS.project("github", false, 4247),
    "https://github.com/orgs/github/projects/4247"
  );
  assert.equal(
    ORG_DESTINATIONS.project("noodles", true, 3),
    "https://github.com/users/noodles/projects/3"
  );
});
