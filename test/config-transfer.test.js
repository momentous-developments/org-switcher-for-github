// A setup string is the one thing in this extension that arrives from outside
// it. Nothing validates it on the way in except this module, and a bad import
// corrupts the org list rather than failing visibly, so the decoding rules and
// the merge arithmetic are worth holding down in tests.

import test from "node:test";
import assert from "node:assert/strict";

import {
  SETUP_PREFIX,
  decodeSetup,
  encodeSetup,
  mergeSetup,
} from "../extension/lib/config-transfer.js";

const favorite = (owner, repo) => ({
  owner,
  repo,
  key: `${owner}/${repo}`.toLowerCase(),
});

const SETUP = {
  orgs: ["nasa", "Octo-Org"],
  personalAccounts: ["noodles"],
  favorites: [favorite("nasa", "openmct"), favorite("Octo-Org", "Hello-World")],
};

// ------------------------------------------------------------- the round trip

test("a setup survives being encoded and decoded", () => {
  const result = decodeSetup(encodeSetup(SETUP));
  assert.equal(result.ok, true);
  assert.deepEqual(result.setup, SETUP);
});

test("surrounding whitespace from a sloppy copy is tolerated", () => {
  const result = decodeSetup(`\n  ${encodeSetup(SETUP)}  \n`);
  assert.equal(result.ok, true);
  assert.deepEqual(result.setup.orgs, SETUP.orgs);
});

test("an empty setup still encodes, so Settings has something to show", () => {
  const encoded = encodeSetup({ orgs: [], personalAccounts: [], favorites: [] });
  assert.ok(encoded.startsWith(SETUP_PREFIX));
  // Nothing to add on the other side, which is reported rather than applied.
  assert.deepEqual(decodeSetup(encoded), { ok: false, code: "empty" });
});

// --------------------------------------------------------- rejecting the rest

test("anything without the prefix is a format error, not a parse failure", () => {
  for (const text of ["", "   ", "hello", "eyJvcmdzIjpbIm5hc2EiXX0=", null]) {
    assert.deepEqual(decodeSetup(text), { ok: false, code: "format" });
  }
});

test("the prefix on something that is not our payload is still a format error", () => {
  for (const tail of ["", "not-base64!!", btoa("[1,2,3]"), btoa("null")]) {
    const result = decodeSetup(SETUP_PREFIX + tail);
    assert.equal(result.ok, false, `accepted ${JSON.stringify(tail)}`);
    assert.equal(result.code, "format");
  }
});

test("a setup holding only junk reports empty rather than importing nothing", () => {
  const encoded =
    SETUP_PREFIX +
    btoa(JSON.stringify({ orgs: ["not a slug", 7], favorites: ["nope"] }));
  assert.deepEqual(decodeSetup(encoded), { ok: false, code: "empty" });
});

test("an invalid org is dropped while the valid ones around it survive", () => {
  const encoded =
    SETUP_PREFIX +
    btoa(JSON.stringify({ orgs: ["nasa", "-bad-", "has space", "octo-org"] }));
  const result = decodeSetup(encoded);
  assert.equal(result.ok, true);
  assert.deepEqual(result.setup.orgs, ["nasa", "octo-org"]);
});

test("a missing or wrongly typed field is treated as absent, not as a failure", () => {
  const encoded = SETUP_PREFIX + btoa(JSON.stringify({ orgs: ["nasa"] }));
  const result = decodeSetup(encoded);
  assert.equal(result.ok, true);
  assert.deepEqual(result.setup.personalAccounts, []);
  assert.deepEqual(result.setup.favorites, []);
});

test("personal accounts are lowercased, which is how the popup looks them up", () => {
  const encoded =
    SETUP_PREFIX +
    btoa(JSON.stringify({ orgs: ["Noodles"], personalAccounts: ["Noodles"] }));
  assert.deepEqual(decodeSetup(encoded).setup.personalAccounts, ["noodles"]);
});

// ------------------------------------------------------- favorites specifically

test("a favorite key is rebuilt rather than trusted", () => {
  const encoded =
    SETUP_PREFIX +
    btoa(
      JSON.stringify({
        orgs: [],
        favorites: [{ owner: "NASA", repo: "openMCT", key: "wrong/key" }],
      })
    );
  const [got] = decodeSetup(encoded).setup.favorites;
  assert.deepEqual(got, { owner: "NASA", repo: "openMCT", key: "nasa/openmct" });
});

test("a favorite is held to the same rules as one recorded from a real tab", () => {
  const rejected = [
    { owner: "settings", repo: "profile" }, // a github.com route, not an account
    { owner: "nasa", repo: ".hidden" }, // repo names may not start with a dot
    { owner: "-bad-", repo: "openmct" }, // not a valid account name
    { owner: "nasa", repo: "" }, // nothing there
    { owner: "nasa" }, // half an entry
    { owner: 1, repo: 2 }, // not even strings
  ];
  for (const entry of rejected) {
    const encoded =
      SETUP_PREFIX + btoa(JSON.stringify({ orgs: ["nasa"], favorites: [entry] }));
    assert.deepEqual(
      decodeSetup(encoded).setup.favorites,
      [],
      `accepted ${JSON.stringify(entry)}`
    );
  }
});

test("a name carrying a slash is rejected rather than truncated into another repo", () => {
  // The parser reads the first two path segments, so "a/b" as a repo name
  // would otherwise come back as a different, perfectly valid repo.
  const encoded =
    SETUP_PREFIX +
    btoa(JSON.stringify({ orgs: ["nasa"], favorites: [{ owner: "nasa", repo: "openmct/issues" }] }));
  assert.deepEqual(decodeSetup(encoded).setup.favorites, []);
});

// --------------------------------------------------------------- merging in

const EMPTY = { orgs: [], personalAccounts: [], favorites: [] };

test("merging into an empty profile takes everything", () => {
  const result = mergeSetup(EMPTY, SETUP, 5);
  assert.deepEqual(result.setup.orgs, ["nasa", "Octo-Org"]);
  assert.equal(result.addedOrgs, 2);
  assert.equal(result.addedFavorites, 2);
  assert.equal(result.skippedFavorites, 0);
});

test("existing rows are kept, in their existing order, and new ones appended", () => {
  const current = { ...EMPTY, orgs: ["kitly-co", "nasa"] };
  const result = mergeSetup(current, { ...EMPTY, orgs: ["octo-org"] }, 5);
  assert.deepEqual(result.setup.orgs, ["kitly-co", "nasa", "octo-org"]);
});

test("an org already present is not added again, whatever its case", () => {
  const current = { ...EMPTY, orgs: ["NASA"] };
  const result = mergeSetup(current, { ...EMPTY, orgs: ["nasa", "nAsA"] }, 5);
  assert.deepEqual(result.setup.orgs, ["NASA"]);
  assert.equal(result.addedOrgs, 0);
});

test("a setup that is already here reports that nothing was added", () => {
  const result = mergeSetup(SETUP, SETUP, 5);
  assert.equal(result.addedOrgs, 0);
  assert.equal(result.addedFavorites, 0);
  assert.equal(result.skippedFavorites, 0);
  assert.deepEqual(result.setup, SETUP);
});

test("favorites fill up to the cap and the rest are reported, not dropped quietly", () => {
  const current = {
    ...EMPTY,
    favorites: [favorite("a", "one"), favorite("b", "two"), favorite("c", "three")],
  };
  const incoming = {
    ...EMPTY,
    favorites: [favorite("d", "four"), favorite("e", "five"), favorite("f", "six")],
  };
  const result = mergeSetup(current, incoming, 5);
  assert.equal(result.setup.favorites.length, 5);
  assert.equal(result.addedFavorites, 2);
  assert.equal(result.skippedFavorites, 1);
});

test("a favorite already pinned does not count against the cap", () => {
  const current = { ...EMPTY, favorites: [favorite("a", "one")] };
  const incoming = { ...EMPTY, favorites: [favorite("A", "One")] };
  const result = mergeSetup(current, incoming, 5);
  assert.equal(result.setup.favorites.length, 1);
  assert.equal(result.addedFavorites, 0);
  assert.equal(result.skippedFavorites, 0);
});

test("account types are unioned, since only Personal is ever stored", () => {
  const current = { ...EMPTY, orgs: ["a", "b"], personalAccounts: ["a"] };
  const incoming = { ...EMPTY, orgs: ["b"], personalAccounts: ["b"] };
  const result = mergeSetup(current, incoming, 5);
  assert.deepEqual(result.setup.personalAccounts, ["a", "b"]);
});

test("merging does not mutate what was passed in", () => {
  const current = { orgs: ["nasa"], personalAccounts: [], favorites: [] };
  mergeSetup(current, SETUP, 5);
  assert.deepEqual(current.orgs, ["nasa"]);
});
