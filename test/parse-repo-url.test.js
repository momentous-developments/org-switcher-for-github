import test from "node:test";
import assert from "node:assert/strict";
import {
  issueOrPullUrl,
  parseJumpInput,
  parseRepoFromUrl,
  RESERVED_OWNERS,
} from "../extension/lib/parse-repo-url.js";

test("reads owner and repo from a repository URL", () => {
  assert.deepEqual(parseRepoFromUrl("https://github.com/octo-org/hello-world"), {
    owner: "octo-org",
    repo: "hello-world",
    key: "octo-org/hello-world",
  });
});

test("keeps the repository when the URL points deeper into it", () => {
  for (const path of [
    "/octo-org/hello-world/pull/42",
    "/octo-org/hello-world/blob/main/README.md",
    "/octo-org/hello-world/issues?q=is%3Aopen",
    "/octo-org/hello-world#readme",
  ]) {
    assert.equal(
      parseRepoFromUrl(`https://github.com${path}`)?.repo,
      "hello-world",
      `expected a repo for ${path}`
    );
  }
});

test("lowercases the key but keeps the casing that was seen for display", () => {
  const result = parseRepoFromUrl("https://github.com/Octo-Org/Hello-World");
  assert.equal(result.key, "octo-org/hello-world");
  assert.equal(result.owner, "Octo-Org");
  assert.equal(result.repo, "Hello-World");
});

test("the same repo in different casing produces one key", () => {
  assert.equal(
    parseRepoFromUrl("https://github.com/Octo-Org/Repo").key,
    parseRepoFromUrl("https://github.com/octo-org/repo").key
  );
});

// The failure this guards against is silent: a broken filter does not throw,
// it just quietly records site pages as repositories.
test("ignores github.com site routes rather than treating them as repos", () => {
  for (const path of [
    "/settings/profile",
    "/notifications/subscriptions",
    "/orgs/octo-org/repositories",
    "/orgs/octo-org/projects",
    "/marketplace/actions/checkout",
    "/topics/javascript",
    "/sponsors/octo-org",
    "/search?q=chrome+extension",
    "/codespaces/new",
    "/new/import",
    "/apps/dependabot",
    "/users/octocat",
    "/discussions/12345",
  ]) {
    assert.equal(
      parseRepoFromUrl(`https://github.com${path}`),
      null,
      `expected null for ${path}`
    );
  }
});

// "git" is a real organization, and git/git is a repo people visit. It was on
// the blocklist until every entry was checked against the GitHub API.
test("does not block real accounts whose names look like site routes", () => {
  assert.deepEqual(parseRepoFromUrl("https://github.com/git/git"), {
    owner: "git",
    repo: "git",
    key: "git/git",
  });
});

test("the reserved list has no duplicates and is all lowercase", () => {
  for (const entry of RESERVED_OWNERS) {
    assert.equal(entry, entry.toLowerCase(), `${entry} should be lowercase`);
  }
  assert.ok(RESERVED_OWNERS.size > 40);
});

test("ignores anything that is not an https github.com page", () => {
  for (const url of [
    "https://gist.github.com/octo-org/abc123",
    "https://github.io/octo-org/repo",
    "https://notgithub.com/octo-org/repo",
    "http://github.com/octo-org/repo",
    "chrome://extensions",
    "about:blank",
    "not a url at all",
    "",
  ]) {
    assert.equal(parseRepoFromUrl(url), null, `expected null for ${url}`);
  }
});

test("ignores paths that cannot be a repository", () => {
  for (const path of [
    "/",
    "/octo-org",
    "/octo-org/",
    "/-leading-hyphen/repo",
    "/trailing-hyphen-/repo",
    "/has_underscore/repo",
    "/octo-org/.hidden",
    "/octo-org/..",
  ]) {
    assert.equal(
      parseRepoFromUrl(`https://github.com${path}`),
      null,
      `expected null for ${path}`
    );
  }
});

test("accepts repository names with dots, hyphens and underscores", () => {
  for (const name of ["docs.github.com", "my_repo", "my-repo", "v2.0.1"]) {
    assert.equal(
      parseRepoFromUrl(`https://github.com/octo-org/${name}`)?.repo,
      name
    );
  }
});

// ------------------------------------------------------- the number field

test("a bare number is accepted with or without the #", () => {
  assert.deepEqual(parseJumpInput("1234"), { number: 1234 });
  assert.deepEqual(parseJumpInput("#1234"), { number: 1234 });
  assert.deepEqual(parseJumpInput("  #7 "), { number: 7 });
});

test("owner/repo#number names a repo outside the user's lists", () => {
  assert.deepEqual(parseJumpInput("kitly-co/creator-os#88"), {
    owner: "kitly-co",
    repo: "creator-os",
    key: "kitly-co/creator-os",
    number: 88,
  });
  // GitHub's own cross-repo syntax, and what people paste from Slack.
  assert.equal(parseJumpInput("Octo-Org/Hello.World#3").key, "octo-org/hello.world");
});

test("anything that is not yet a whole reference is refused, not guessed", () => {
  for (const half of ["", "#", "abc", "kitly-co/", "kitly-co/web", "kitly-co/web#", "12a", "1 2"]) {
    assert.equal(parseJumpInput(half), null, `accepted "${half}"`);
  }
});

test("a repo name ending in digits is not a reference to one of its issues", () => {
  for (const name of ["openai/gpt-2", "kitly-co/web3", "kitly-co/2048"]) {
    assert.equal(parseJumpInput(name), null, `accepted "${name}"`);
  }
  assert.deepEqual(parseJumpInput("openai/gpt-2#5"), {
    owner: "openai",
    repo: "gpt-2",
    key: "openai/gpt-2",
    number: 5,
  });
  // A space separates as well as a # does.
  assert.equal(parseJumpInput("openai/gpt-2 5").number, 5);
  assert.equal(parseJumpInput("openai/gpt-2 #5").number, 5);
});

test("zero is not a number GitHub hands out", () => {
  assert.equal(parseJumpInput("0"), null);
  assert.equal(parseJumpInput("nasa/api#0"), null);
});

test("the owner and repo are held to the same shape as a visited URL", () => {
  assert.equal(parseJumpInput("-bad/repo#1"), null);
  assert.equal(parseJumpInput("settings/profile#1"), null);
  assert.equal(parseJumpInput("nasa/.hidden#1"), null);
});

test("a number opens /issues/, which GitHub redirects to a PR or discussion", () => {
  assert.equal(
    issueOrPullUrl("cli", "cli", 9999),
    "https://github.com/cli/cli/issues/9999"
  );
  assert.equal(
    issueOrPullUrl("a b", "c&d", 1),
    "https://github.com/a%20b/c%26d/issues/1"
  );
});
