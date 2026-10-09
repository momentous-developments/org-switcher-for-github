// A missing or misspelled message key is invisible until someone switches
// their browser to that language, which nobody on this project does by
// accident. These tests are the substitute for that: they hold the three
// catalogues to the same shape, and hold the code to keys that exist.

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";

const EXT = new URL("../extension/", import.meta.url);
const read = (p) => readFileSync(new URL(p, EXT), "utf8");
const locale = (code) => JSON.parse(read(`_locales/${code}/messages.json`));

const LOCALES = readdirSync(new URL("_locales/", EXT)).sort();
const en = locale("en");
const DEFAULT_LOCALE = JSON.parse(read("manifest.json")).default_locale;

test("the manifest names a default locale that is actually shipped", () => {
  assert.ok(DEFAULT_LOCALE, "default_locale is required once _locales exists");
  assert.ok(
    LOCALES.includes(DEFAULT_LOCALE),
    `default_locale is ${DEFAULT_LOCALE}, which has no _locales directory`
  );
});

test("every locale carries exactly the keys the default locale has", () => {
  const expected = Object.keys(en).sort();
  for (const code of LOCALES) {
    const got = Object.keys(locale(code)).sort();
    const missing = expected.filter((k) => !got.includes(k));
    const extra = got.filter((k) => !expected.includes(k));
    assert.deepEqual(missing, [], `${code} is missing: ${missing.join(", ")}`);
    assert.deepEqual(extra, [], `${code} has keys en does not: ${extra.join(", ")}`);
  }
});

test("a message is never left empty, which Chrome reports as a missing key", () => {
  for (const code of LOCALES) {
    for (const [key, entry] of Object.entries(locale(code))) {
      assert.ok(
        typeof entry.message === "string" && entry.message.trim().length > 0,
        `${code}/${key} has no message`
      );
    }
  }
});

test("placeholders survive translation, in both directions", () => {
  for (const code of LOCALES) {
    for (const [key, entry] of Object.entries(locale(code))) {
      const names = Object.keys(entry.placeholders ?? {});
      assert.deepEqual(
        names.sort(),
        Object.keys(en[key].placeholders ?? {}).sort(),
        `${code}/${key} declares different placeholders from en`
      );
      // Declared but never used means the value silently vanishes.
      for (const name of names) {
        assert.ok(
          entry.message.includes(`$${name.toUpperCase()}$`),
          `${code}/${key} declares ${name} but the message never uses $${name.toUpperCase()}$`
        );
      }
      // Used but never declared means Chrome prints the literal "$ORG$".
      for (const token of entry.message.match(/\$([A-Z_][A-Z0-9_]*)\$/g) ?? []) {
        const name = token.slice(1, -1).toLowerCase();
        assert.ok(
          names.includes(name),
          `${code}/${key} uses ${token} with no matching placeholder`
        );
      }
    }
  }
});

// The Store rejects an upload over these, and the rejection names a byte count
// rather than a locale, so it is cheaper to catch here. German ran one over.
test("the name and description fit what the Store accepts, in every locale", () => {
  for (const code of LOCALES) {
    const m = locale(code);
    assert.ok(
      m.appName.message.length <= 45,
      `${code}: name is ${m.appName.message.length} characters, limit is 45`
    );
    assert.ok(
      m.appDescription.message.length <= 132,
      `${code}: description is ${m.appDescription.message.length} characters, limit is 132`
    );
  }
});

// ------------------------------------------------------------- code vs keys

const HTML = ["popup.html", "options.html"];
const JS = ["popup.js", "options.js"];

function keysUsedInMarkup() {
  const found = new Set();
  for (const file of HTML) {
    for (const m of read(file).matchAll(/data-i18n(?:-title|-label|-placeholder)?="([^"]+)"/g)) {
      found.add(m[1]);
    }
  }
  return found;
}

// Reads the whole call rather than its first token, because a key is often
// chosen inline: t(paused ? "trackingPaused" : "trackingActive").
function keysUsedInScripts() {
  const found = new Set();
  for (const file of JS) {
    for (const call of read(file).matchAll(/\bt\(([^)]*)\)/g)) {
      for (const str of call[1].matchAll(/"([^"]+)"/g)) found.add(str[1]);
    }
  }
  return found;
}

function keysUsedInManifest() {
  const found = new Set();
  for (const m of read("manifest.json").matchAll(/__MSG_([A-Za-z0-9_@]+)__/g)) found.add(m[1]);
  return found;
}

test("every key the pages and scripts ask for exists", () => {
  const used = [
    ...keysUsedInMarkup(),
    ...keysUsedInScripts(),
    ...keysUsedInManifest(),
  ];
  const unknown = [...new Set(used)].filter((k) => !(k in en)).sort();
  assert.deepEqual(unknown, [], `asked for keys that do not exist: ${unknown.join(", ")}`);
});

test("every key in the catalogue is actually used somewhere", () => {
  const used = new Set([
    ...keysUsedInMarkup(),
    ...keysUsedInScripts(),
    ...keysUsedInManifest(),
  ]);
  const orphans = Object.keys(en).filter((k) => !used.has(k)).sort();
  assert.deepEqual(orphans, [], `translated but never shown: ${orphans.join(", ")}`);
});

test("no user-facing English is left hard-coded in the markup", () => {
  // Any element holding text must say which message it holds. Catches a new
  // string added to the page and not to the catalogue.
  for (const file of HTML) {
    const html = read(file);
    for (const m of html.matchAll(/<(h1|h2|li|title)(\s[^>]*)?>([^<]+)</g)) {
      const [, tag, attrs, text] = m;
      if (!text.trim()) continue;
      assert.ok(
        (attrs ?? "").includes("data-i18n"),
        `${file}: <${tag}> says "${text.trim()}" with no data-i18n key`
      );
    }
  }
});

test("en_GB differs from en only where British spelling differs", () => {
  const gb = locale("en_GB");
  const differing = Object.keys(en).filter((k) => gb[k].message !== en[k].message);
  assert.ok(differing.length > 0, "en_GB is identical to en, so it is pointless");
  for (const key of differing) {
    const normalised = gb[key].message
      .replaceAll("Favourite", "Favorite")
      .replaceAll("favourite", "favorite");
    assert.equal(
      normalised,
      en[key].message,
      `en_GB/${key} changes more than spelling, which is a second place to maintain the copy`
    );
  }
});

test("GitHub's own nouns keep GitHub's spelling in every English locale", () => {
  // github.com says "Organization" to a reader in the UK, so the extension
  // that shortcuts to it should not disagree.
  for (const code of LOCALES.filter((c) => c.startsWith("en"))) {
    for (const [key, entry] of Object.entries(locale(code))) {
      assert.ok(
        !/organis/i.test(entry.message),
        `${code}/${key} spells GitHub's noun as "organisation"`
      );
    }
  }
});
