# Changelog

## Unreleased

- A repo name that ends in digits, such as `openai/gpt-2`, is read as that repo
  and no longer as issue 2 in a repo called `gpt-`. An issue number after a repo
  name needs a `#` or a space before it.

## 1.3.0

- A light theme, matching GitHub's own, for the popup and the settings page. It
  follows the browser: light when Chrome is in light mode, dark otherwise, as
  before. There is no setting for it.
- The settings page ends with "Built by Momentous", linking to momentous.dev.
  It is a brand credit, so it stays in English in every language.
- Alt+Shift+G (Option+Shift+G on a Mac) opens the popup, with the cursor
  already in the number field, so the shortcut, a number and Enter reach an
  issue without the mouse. It can be changed at `chrome://extensions/shortcuts`.
- The address bar answers to `gh`. Type `gh`, Tab, then a number to get the
  same choices the popup's number field offers, in the same order, or part of
  a name to match your favorites, recent repos and organizations. Enter takes
  the first, and text that matches nothing becomes a GitHub search. The
  suggestions are names, numbers and URLs only, so there is nothing new to
  translate.
- While a number is typed, the line at the foot of the popup says what Enter
  will open, such as "Open #42 in cli/cli", and follows the arrow keys. A list
  of identical #42 rows read as a puzzle without it. The line is the selected
  row's existing label, so it adds nothing to translate.
- Neither adds a permission. Chrome reports the same single install warning as
  before, "Read and change your data on github.com".
- German, read by a native speaker. It says "Organisation", as GitHub's own
  German pages do, and "Repositories" for the plural, the loanword German
  developers use, where GitHub's pages write "Repositorys".

## 1.2.0

- A number field at the top of the popup goes straight to an issue, pull
  request or project. Type a number and every repo in your favorites and
  recents offers it, with the repo in the current tab first and selected, so
  the number and Enter covers the usual case. The arrow keys pick another.
  Organizations offer their project with that number, using the `/orgs/` or
  `/users/` address according to the account type set in Settings.
- `owner/repo#123`, GitHub's own way of writing a reference, reaches a repo
  that is in none of your lists.
- Numbers open `/issues/{n}`, which GitHub redirects to the pull request or
  discussion when that is what the number is. The extension still makes no
  request to GitHub of its own.
- Settings can now move your setup to another Chrome profile. Chrome keeps
  extension settings separately for each profile, so a second profile starts
  out empty. The new section copies your organizations and favorites to the
  clipboard as a single line of text, and merges them in when you paste it
  into Settings in the other profile. The line never leaves your clipboard,
  and the extension still makes no network requests of its own.
- A pasted setup adds to the profile rather than replacing it. Organizations
  already there are left alone, matched without regard to case, and favorites
  stop at the usual limit of five, with anything that did not fit reported
  rather than dropped quietly.
- The extension now speaks British English as well as US English, picked up
  from the language Chrome is set to. Every visible string moved into
  `_locales`, and the manifest names `en` as the default, so an unrecognised
  language still gets English rather than nothing.
- British English differs from US English only in spelling "favourite".
  "Organization" is left alone in both, since that is GitHub's own term and
  github.com spells it that way for a reader in the UK.
- Spanish, Romanian and Hungarian, each read by a native speaker. Spanish
  says "Organización", as GitHub's own Spanish pages do. GitHub is not
  translated into Romanian or Hungarian, so those use the ordinary word.

## 1.1.0

- Fix the Repositories and Projects shortcuts, which opened an organization's
  overview page instead of the page they named. They used the `?tab=` form,
  which GitHub resolves for a personal account but redirects away from for an
  organization, dropping the tab. They now use `/orgs/{name}/repositories` and
  `/orgs/{name}/projects`, which is the form an organization keeps.
- Each row in Settings now carries an account type, Organization or Personal
  account, which is what picks between those two URL forms. Organization is the
  default, so existing lists are unaffected. Set a row to Personal and it goes
  back to the `?tab=` form, which is the one that works for a person, and the
  popup marks it with a person icon instead of the organization one.
- The description now says "favorite" rather than "favourite", so the
  wording matches the Favorites section it describes.

## 1.0.0

First public release.

- Add your GitHub organizations, or your own username, on the settings page,
  then open any of them from the toolbar. Hovering an organization reveals shortcuts to its Overview,
  Repositories and Projects pages.
- Recently visited repos are listed automatically, worked out from the addresses
  of GitHub tabs you open. Nothing is sent anywhere and no GitHub API is called.
- Pin up to five repos as favorites, which follow your Chrome profile between
  computers.
- Tracking can be paused and resumed from the popup itself, which shows whether
  it is currently tracking. History can be cleared from the settings page.
- Optional anonymous usage stats, off unless you turn them on from the settings
  page. They count which features get used and never carry an organization name,
  a repo name or an address. Turning them on is what asks Chrome for permission
  to reach the analytics endpoint, so the install prompt still mentions only
  github.com.
