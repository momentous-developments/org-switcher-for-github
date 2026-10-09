// Chrome substitutes __MSG_key__ inside manifest.json and CSS files, but not
// inside HTML. So each element names its message in a data- attribute and this
// walks the document once on load.
//
// The English text stays in the markup rather than being replaced by empty
// elements. A lookup that fails then leaves the English in place, which makes a
// missing key a wrong-language word instead of a blank page. getMessage returns
// an empty string for a key it does not know and gives no other signal, so an
// empty result is taken as "leave this one alone" and reported together at the
// end rather than one warning per element.

const TARGETS = [
  ["data-i18n", (el, text) => { el.textContent = text; }],
  ["data-i18n-title", (el, text) => el.setAttribute("title", text)],
  ["data-i18n-label", (el, text) => el.setAttribute("aria-label", text)],
  ["data-i18n-placeholder", (el, text) => el.setAttribute("placeholder", text)],
];

export function localizeDocument(root = document) {
  const missing = [];

  for (const [attr, apply] of TARGETS) {
    for (const el of root.querySelectorAll(`[${attr}]`)) {
      const key = el.getAttribute(attr);
      const text = chrome.i18n.getMessage(key);
      if (text) apply(el, text);
      else missing.push(key);
    }
  }

  // Screen readers and the browser's own spellchecker both read this, and it
  // is wrong on every page the moment a second locale exists.
  if (root === document) {
    document.documentElement.lang = chrome.i18n.getUILanguage();
  }

  if (missing.length) {
    console.warn(`No translation for: ${missing.join(", ")}`);
  }
  return missing;
}

// Strings built in JavaScript rather than sitting in the markup. Substitutions
// are positional, matching the $1, $2 in a message's placeholders, and Chrome
// requires them to be strings.
export function t(key, ...substitutions) {
  return chrome.i18n.getMessage(key, substitutions.map(String));
}
