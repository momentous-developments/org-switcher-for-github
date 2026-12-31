import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  MAX_SUGGESTIONS,
  escapeXml,
  omniboxTargets,
  resolveOmniboxInput,
} from "../extension/lib/omnibox.js";

const repo = (owner, name) => ({ owner, repo: name, key: `${owner}/${name}`.toLowerCase() });
const translate = (key, n) => (key === "jumpProject" ? `Project ${n}` : key);

const state = {
  tabRepo: repo("octo-org", "api"),
  favorites: [repo("octo-org", "web"), repo("octo-org", "api")],
  recentRepos: [repo("mona", "dotfiles"), repo("octo-org", "web")],
  orgs: ["octo-org", "mona"],
  personalAccounts: ["mona"],
};

const urls = (text, s = state) => omniboxTargets(text, s, translate).map((t) => t.url);

test("a number goes to the tab's repo first, then favorites, recents and projects, once each", () => {
  assert.deepEqual(urls("42"), [
    "https://github.com/octo-org/api/issues/42",
    "https://github.com/octo-org/web/issues/42",
    "https://github.com/mona/dotfiles/issues/42",
    "https://github.com/orgs/octo-org/projects/42",
    "https://github.com/users/mona/projects/42",
  ]);
  assert.deepEqual(urls("#42"), urls("42"));
});

test("owner/repo#number goes to that repo alone, listed or not", () => {
  assert.deepEqual(urls("someone/else#7"), ["https://github.com/someone/else/issues/7"]);
});

test("a name matches repos before organizations, ignoring case", () => {
  assert.deepEqual(urls("WEB"), ["https://github.com/octo-org/web"]);
  assert.deepEqual(urls("mona"), [
    "https://github.com/mona/dotfiles",
    "https://github.com/mona?tab=repositories",
  ]);
  assert.deepEqual(urls("octo"), [
    "https://github.com/octo-org/api",
    "https://github.com/octo-org/web",
    "https://github.com/orgs/octo-org/repositories",
  ]);
});

test("nothing typed, or nothing matching, offers nothing", () => {
  assert.deepEqual(urls(""), []);
  assert.deepEqual(urls("   "), []);
  assert.deepEqual(urls("zzz"), []);
});

test("works with empty lists and no GitHub tab", () => {
  const empty = { tabRepo: null, favorites: [], recentRepos: [], orgs: [], personalAccounts: [] };
  assert.deepEqual(urls("42", empty), []);
  assert.deepEqual(urls("api", empty), []);
});

test("never offers more than Chrome shows, plus the default line", () => {
  const many = { ...state, tabRepo: null, recentRepos: [] };
  many.favorites = Array.from({ length: 20 }, (_, i) => repo("o", `r${i}`));
  assert.equal(urls("r", many).length, MAX_SUGGESTIONS + 1);
});

test("descriptions escape names so the XML stays valid", () => {
  assert.equal(escapeXml(`a&b<c>"d'`), "a&amp;b&lt;c&gt;&quot;d&apos;");
  for (const { description } of omniboxTargets("42", state, translate)) {
    assert.doesNotMatch(description.replace(/<\/?(match|dim|url)>/g, ""), /[<>]/);
  }
});

test("a project suggestion uses the translated project label", () => {
  const project = omniboxTargets("42", state, translate).find((t) => t.url.includes("/projects/"));
  assert.match(project.description, /Project 42/);
});

test("Enter opens a chosen suggestion as it is, else the best match, else a search", () => {
  assert.equal(
    resolveOmniboxInput("https://github.com/x/y/issues/1", state, translate),
    "https://github.com/x/y/issues/1"
  );
  assert.equal(resolveOmniboxInput("42", state, translate), "https://github.com/octo-org/api/issues/42");
  assert.equal(resolveOmniboxInput("web", state, translate), "https://github.com/octo-org/web");
  assert.equal(
    resolveOmniboxInput("react hooks", state, translate),
    "https://github.com/search?q=react%20hooks"
  );
});

test("a full repo name ending in digits opens that repo", () => {
  const listed = { ...state, favorites: [repo("openai", "gpt-2")] };
  assert.equal(resolveOmniboxInput("openai/gpt-2", listed, translate), "https://github.com/openai/gpt-2");
  assert.equal(
    resolveOmniboxInput("openai/gpt-2", state, translate),
    "https://github.com/search?q=openai%2Fgpt-2"
  );
});

test("the manifest declares the keyword and the popup shortcut", () => {
  const manifest = JSON.parse(readFileSync(new URL("../extension/manifest.json", import.meta.url)));
  assert.equal(manifest.omnibox.keyword, "gh");
  assert.ok(manifest.commands._execute_action.suggested_key.default);
});
