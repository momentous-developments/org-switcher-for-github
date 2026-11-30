import { ORG_DESTINATIONS, isPersonalAccount } from "./lib/org-destinations.js";
import { localizeDocument, t } from "./lib/i18n.js";
import {
  WEBSITE_ID,
  bucketFavorites,
  bucketOrgs,
  todayStamp,
} from "./lib/analytics.js";
import { recordDay, settle, shouldShowPrompt } from "./lib/prompt-schedule.js";
import { MAX_FAVORITES } from "./lib/favorites.js";
import { parseJumpInput, parseRepoFromUrl } from "./lib/parse-repo-url.js";
import { MAX_RECENT_SHOWN, jumpTargets } from "./lib/jump-targets.js";

// Events are handed to the service worker rather than sent from here. Clicking
// a row opens a tab, which closes the popup and would cancel a fetch started
// in this document. The worker outlives the click.
//
// Nothing is gated here: the worker checks the switch and the permission, so
// there is one place to get that check right rather than several.
function track(name, props) {
  try {
    chrome.runtime.sendMessage({ type: "track", name, props }).catch(() => {});
  } catch (err) {
    // A closed message port is not worth a line in anyone's console.
  }
}


const ORG_ICON = `<svg class="org-icon" width="14" height="14" viewBox="0 0 16 16" fill="currentColor"><path d="M1.5 14.25V2.75A1.75 1.75 0 0 1 3.25 1h9.5a1.75 1.75 0 0 1 1.75 1.75v11.5a.75.75 0 0 1-.75.75h-2.5a.75.75 0 0 1-.75-.75V11h-3v3.25a.75.75 0 0 1-.75.75h-2.5a.75.75 0 0 1-.75-.75Z"/></svg>`;
const PERSON_ICON = `<svg class="org-icon" width="14" height="14" viewBox="0 0 16 16" fill="currentColor"><path d="M10.561 8.073a6.005 6.005 0 0 1 3.432 5.142.75.75 0 1 1-1.498.07 4.5 4.5 0 0 0-8.99 0 .75.75 0 0 1-1.498-.07 6.005 6.005 0 0 1 3.431-5.142A3.999 3.999 0 0 1 8 1a4 4 0 0 1 2.561 7.073ZM10.5 5a2.5 2.5 0 1 0-5 0 2.5 2.5 0 0 0 5 0Z"/></svg>`;
const REPO_ICON = `<svg class="repo-icon" width="14" height="14" viewBox="0 0 16 16" fill="currentColor"><path d="M2 2.5A2.5 2.5 0 0 1 4.5 0h8.75a.75.75 0 0 1 .75.75v12.5a.75.75 0 0 1-.75.75h-2.5a.75.75 0 0 1 0-1.5h1.75v-2h-8a1 1 0 0 0-.714 1.7.75.75 0 1 1-1.072 1.05A2.495 2.495 0 0 1 2 11.5Zm10.5-1h-8a1 1 0 0 0-1 1v6.708A2.486 2.486 0 0 1 4.5 9h8Z"/></svg>`;

// Small 12x12 glyphs for the hover-reveal org actions.
const ACTION_ICONS = {
  overview: `<svg width="12" height="12" viewBox="0 0 16 16" fill="currentColor"><path d="M8 0a8 8 0 1 0 0 16A8 8 0 0 0 8 0Zm0 1.5A6.5 6.5 0 1 1 1.5 8 6.5 6.5 0 0 1 8 1.5Zm0 2.75a1 1 0 1 0 0 2 1 1 0 0 0 0-2ZM6.75 7.5a.75.75 0 0 0 0 1.5h.5v2.25h-.5a.75.75 0 0 0 0 1.5h2.5a.75.75 0 0 0 0-1.5h-.5V8.25a.75.75 0 0 0-.75-.75Z"/></svg>`,
  repos: `<svg width="12" height="12" viewBox="0 0 16 16" fill="currentColor"><path d="M2 2.5A2.5 2.5 0 0 1 4.5 0h8.75a.75.75 0 0 1 .75.75v12.5a.75.75 0 0 1-.75.75h-2.5a.75.75 0 0 1 0-1.5h1.75v-2h-8a1 1 0 0 0-.714 1.7.75.75 0 1 1-1.072 1.05A2.495 2.495 0 0 1 2 11.5Zm10.5-1h-8a1 1 0 0 0-1 1v6.708A2.486 2.486 0 0 1 4.5 9h8Z"/></svg>`,
  projects: `<svg width="12" height="12" viewBox="0 0 16 16" fill="currentColor"><path d="M1.75 2A1.75 1.75 0 0 0 0 3.75v8.5C0 13.216.784 14 1.75 14h12.5A1.75 1.75 0 0 0 16 12.25v-8.5A1.75 1.75 0 0 0 14.25 2ZM1.5 3.75a.25.25 0 0 1 .25-.25H4v9H1.75a.25.25 0 0 1-.25-.25Zm4 8.75v-9h3v9Zm4.5 0v-9h2.75a.25.25 0 0 1 .25.25v8.5a.25.25 0 0 1-.25.25Z"/></svg>`,
};

function openUrl(url) {
  chrome.tabs.create({ url });
}

async function getState() {
  const sync = await chrome.storage.sync.get({
    orgs: [],
    favorites: [],
    personalAccounts: [],
    trackingPaused: false,
  });
  const local = await chrome.storage.local.get({ recentRepos: [] });
  return {
    orgs: sync.orgs,
    favorites: sync.favorites,
    personalAccounts: sync.personalAccounts,
    trackingPaused: sync.trackingPaused,
    recentRepos: local.recentRepos,
  };
}

// chrome.storage.sync enforces a per-item size limit and a write rate limit.
// An unhandled rejection here would look exactly like a click that did not
// register, which is the worst way for a control to fail.
async function saveSync(values) {
  try {
    await chrome.storage.sync.set(values);
    return true;
  } catch (err) {
    console.error("Could not save to Chrome sync storage", err);
    track("sync_write_failed");
    showMessage(t("errorSyncRefused"));
    return false;
  }
}

async function toggleTracking() {
  const { trackingPaused } = await chrome.storage.sync.get({ trackingPaused: false });
  if (await saveSync({ trackingPaused: !trackingPaused })) {
    track("tracking_toggled", { to: trackingPaused ? "active" : "paused" });
    render();
  }
}

function renderTrackingBar(paused, recentList) {
  const bar = document.getElementById("trackingBar");
  const label = document.getElementById("trackingLabel");
  const action = document.getElementById("trackingToggle");

  bar.classList.toggle("paused", paused);
  label.textContent = t(paused ? "trackingPaused" : "trackingActive");
  action.textContent = t(paused ? "resume" : "pause");
  action.setAttribute(
    "aria-label",
    t(paused ? "resumeTrackingLabel" : "pauseTrackingLabel")
  );
  recentList.classList.toggle("paused-list", paused);
}

function makeOrgRow(org, personal) {
  const li = document.createElement("li");
  li.className = "org-row";

  const btn = document.createElement("button");
  btn.className = "row-btn org-name-btn";
  btn.innerHTML = `${personal ? PERSON_ICON : ORG_ICON}<span class="row-label">${escapeHtml(org)}</span>`;
  btn.title = t("openOrgRepositories", org);
  btn.addEventListener("click", () => {
    track("org_opened", { via: "row" });
    openUrl(ORG_DESTINATIONS.repos(org, personal));
  });

  const actions = document.createElement("div");
  actions.className = "org-actions";

  const labels = {
    overview: t("destOverview"),
    repos: t("destRepositories"),
    projects: t("destProjects"),
  };
  ["overview", "repos", "projects"].forEach((dest) => {
    const actionBtn = document.createElement("button");
    actionBtn.className = "icon-only-btn";
    actionBtn.setAttribute("data-tooltip", labels[dest]);
    actionBtn.setAttribute("aria-label", t("orgActionLabel", org, labels[dest]));
    actionBtn.innerHTML = ACTION_ICONS[dest];
    actionBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      track("org_opened", { via: dest });
      openUrl(ORG_DESTINATIONS[dest](org, personal));
    });
    actions.appendChild(actionBtn);
  });

  li.appendChild(btn);
  li.appendChild(actions);
  return li;
}

function makeRepoRow(repo, isFavorite, onToggleStar) {
  const li = document.createElement("li");
  li.className = "repo-row";

  const btn = document.createElement("button");
  btn.className = "row-btn repo-name-btn";
  btn.title = `${repo.owner}/${repo.repo}`;
  btn.innerHTML = `${REPO_ICON}<span class="row-label"><span class="repo-owner">${escapeHtml(repo.owner)}/</span>${escapeHtml(repo.repo)}</span>`;
  btn.addEventListener("click", () => {
    track("repo_opened", { from: isFavorite ? "favorite" : "recent" });
    openUrl(`https://github.com/${encodeURIComponent(repo.owner)}/${encodeURIComponent(repo.repo)}`);
  });

  const star = document.createElement("button");
  star.className = "star-btn" + (isFavorite ? " active" : "");
  // The button's only content is a star glyph, which a screen reader announces
  // as "black star" / "white star", so it needs a name of its own.
  const full = `${repo.owner}/${repo.repo}`;
  const starLabel = isFavorite
    ? t("removeRepoFromFavorites", full)
    : t("addRepoToFavorites", full);
  star.title = t(isFavorite ? "removeFromFavorites" : "addToFavorites");
  star.setAttribute("aria-label", starLabel);
  star.textContent = isFavorite ? "★" : "☆";
  star.addEventListener("click", (e) => {
    e.stopPropagation();
    onToggleStar(repo);
  });

  li.appendChild(btn);
  li.appendChild(star);
  return li;
}

function escapeHtml(str) {
  const div = document.createElement("div");
  div.textContent = str;
  return div.innerHTML;
}

// A blocking alert() is the wrong shape in a 300px popup, and dismissing one
// can take the popup with it. This matches the inline errors on the settings
// page instead.
let messageTimer;
function showMessage(text) {
  const el = document.getElementById("popupMessage");
  el.textContent = text;
  el.hidden = false;
  clearTimeout(messageTimer);
  messageTimer = setTimeout(() => {
    el.hidden = true;
  }, 3000);
}

async function toggleFavorite(repo) {
  const { favorites } = await chrome.storage.sync.get({ favorites: [] });
  const exists = favorites.some((f) => f.key === repo.key);
  let next;
  if (exists) {
    next = favorites.filter((f) => f.key !== repo.key);
  } else {
    if (favorites.length >= MAX_FAVORITES) {
      track("favorite_limit_hit");
      showMessage(t("favoriteLimitReached", MAX_FAVORITES));
      return;
    }
    next = [...favorites, repo];
  }
  if (await saveSync({ favorites: next })) {
    track("favorite_toggled", { action: exists ? "remove" : "add" });
    popupState = await render();
  }
}

async function render() {
  const state = await getState();
  const { orgs, favorites, personalAccounts, recentRepos, trackingPaused } = state;
  const favoriteKeys = new Set(favorites.map((f) => f.key));

  // Organizations
  const orgList = document.getElementById("orgList");
  const orgEmptyState = document.getElementById("orgEmptyState");
  orgList.innerHTML = "";
  if (orgs.length === 0) {
    orgEmptyState.hidden = false;
  } else {
    orgEmptyState.hidden = true;
    orgs.forEach((org) =>
      orgList.appendChild(makeOrgRow(org, isPersonalAccount(personalAccounts, org)))
    );
  }

  // Favorites
  const favoritesSection = document.getElementById("favoritesSection");
  const favoriteList = document.getElementById("favoriteList");
  favoriteList.innerHTML = "";
  if (favorites.length > 0) {
    favoritesSection.hidden = false;
    favorites.forEach((repo) =>
      favoriteList.appendChild(makeRepoRow(repo, true, toggleFavorite))
    );
  } else {
    favoritesSection.hidden = true;
  }

  // Recent (excluding anything already pinned as a favorite, to avoid duplicate rows)
  const recentSection = document.getElementById("recentSection");
  const recentList = document.getElementById("recentList");
  recentList.innerHTML = "";
  const recentToShow = recentRepos
    .filter((r) => !favoriteKeys.has(r.key))
    .slice(0, MAX_RECENT_SHOWN);

  renderTrackingBar(trackingPaused, recentList);

  if (recentToShow.length > 0) {
    recentSection.hidden = false;
    recentToShow.forEach((repo) =>
      recentList.appendChild(makeRepoRow(repo, false, toggleFavorite))
    );
  } else {
    recentSection.hidden = true;
  }

  return state;
}

// ---------------------------------------------------- jump to a number

// An issue or PR number belongs to a repo, never to an organization, so a bare
// number is offered against every repo the popup already knows about, and the
// user picks. The repo in the current tab comes first and is selected, which
// keeps the common case to typing the number and pressing Enter. Organizations
// offer their project with that number, the one thing numbered per account.

const jumpInput = document.getElementById("jumpInput");
const jumpResults = document.getElementById("jumpResults");
const jumpHelp = document.getElementById("jumpHelp");
const listSections = ["orgsSection", "favoritesSection", "recentSection"].map(
  (id) => document.getElementById(id)
);

let popupState = null;
let tabRepo = null;
let jumpRows = [];
let selected = 0;

// The github.com host permission is what lets this read the address of a
// GitHub tab. For any other tab Chrome leaves url undefined, which is the
// right answer here anyway.
async function readTabRepo() {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    return tab?.url ? parseRepoFromUrl(tab.url) : null;
  } catch {
    return null;
  }
}

function jumpGroups(parsed) {
  const { number } = parsed;
  // owner/repo#number is a group of one, and has no heading.
  const headings = {
    tab: t("jumpThisTab"),
    favorites: t("favorites"),
    recent: t("recentRepos"),
    orgs: t("organizations"),
  };
  return jumpTargets(parsed, { ...popupState, tabRepo }).map((group) => ({
    heading: headings[group.kind],
    items: group.items.map((item) => ({
      ...item,
      label: item.repo
        ? t("jumpOpenInRepo", number, `${item.repo.owner}/${item.repo.repo}`)
        : t("jumpOpenProject", number, item.org),
    })),
  }));
}

function makeJumpRow(item, number, index) {
  const btn = document.createElement("button");
  btn.className = "row-btn jump-row";
  btn.id = `jump-${index}`;
  btn.title = item.label;
  btn.setAttribute("aria-label", item.label);
  if (item.repo) {
    btn.innerHTML = `${REPO_ICON}<span class="row-label"><span class="repo-owner">${escapeHtml(item.repo.owner)}/</span>${escapeHtml(item.repo.repo)}</span><span class="num-tag">#${number}</span>`;
  } else {
    btn.innerHTML = `${item.personal ? PERSON_ICON : ORG_ICON}<span class="row-label">${escapeHtml(item.org)}</span><span class="proj-tag">${escapeHtml(t("jumpProject", number))}</span>`;
  }
  btn.addEventListener("click", () => openJump(item));
  const li = document.createElement("li");
  li.appendChild(btn);
  return li;
}

function openJump(item) {
  track("number_jumped", { to: item.from });
  openUrl(item.url);
}

// The footer line is the selected row's own label, which is already
// translated, with the number picked out. The message is asked for again with
// a marker in the number's place, so a repo called repo1 does not get its 1
// picked out too. The marker is a private-use character because Chrome's
// getMessage strips \u0000 from substitutions. Built from text nodes, not
// HTML, because it holds a repo name.
const NUMBER_MARK = "\uE000";

function renderEnterLine(item, number) {
  const marked = item.repo
    ? t("jumpOpenInRepo", NUMBER_MARK, `${item.repo.owner}/${item.repo.repo}`)
    : t("jumpOpenProject", NUMBER_MARK, item.org);
  const label = document.getElementById("jumpEnterLabel");
  label.replaceChildren();
  marked.split(NUMBER_MARK).forEach((part, i) => {
    if (i > 0) {
      const b = document.createElement("b");
      b.textContent = String(number);
      label.appendChild(b);
    }
    label.appendChild(document.createTextNode(part));
  });
}

function select(index) {
  const showEnter = jumpRows.length > 0;
  document.getElementById("jumpEnter").classList.toggle("jump-hidden", !showEnter);
  document.getElementById("trackingBar").classList.toggle("jump-hidden", showEnter);
  if (!showEnter) return;
  selected = (index + jumpRows.length) % jumpRows.length;
  jumpRows.forEach((row, i) => row.btn.classList.toggle("selected", i === selected));
  jumpRows[selected].btn.scrollIntoView({ block: "nearest" });
  renderEnterLine(jumpRows[selected].item, jumpRows[selected].number);
}

function renderJump() {
  const text = jumpInput.value.trim();
  const parsed = text ? parseJumpInput(text) : null;
  // The # in front of the field reads wrongly once someone is typing
  // owner/repo#number, which carries its own.
  document.getElementById("jumpHash").hidden = text.includes("/");

  jumpResults.innerHTML = "";
  jumpRows = [];
  const groups = parsed ? jumpGroups(parsed) : [];

  groups.forEach((group) => {
    const section = document.createElement("section");
    if (group.heading) {
      const h2 = document.createElement("h2");
      h2.textContent = group.heading;
      section.appendChild(h2);
    }
    const ul = document.createElement("ul");
    ul.className = "repo-list";
    group.items.forEach((item) => {
      const li = makeJumpRow(item, parsed.number, jumpRows.length);
      jumpRows.push({ item, btn: li.firstChild, number: parsed.number });
      ul.appendChild(li);
    });
    section.appendChild(ul);
    jumpResults.appendChild(section);
  });

  const jumping = text !== "";
  listSections.forEach((s) => s.classList.toggle("jump-hidden", jumping));
  jumpResults.hidden = jumpRows.length === 0;
  jumpHelp.hidden = !jumping || jumpRows.length > 0;
  document.getElementById("jumpPickHint").hidden = jumpRows.length < 2;
  select(0);
}

jumpInput.addEventListener("input", renderJump);

jumpInput.addEventListener("keydown", (e) => {
  if (e.key === "ArrowDown" || e.key === "ArrowUp") {
    e.preventDefault();
    select(selected + (e.key === "ArrowDown" ? 1 : -1));
  } else if (e.key === "Enter" && jumpRows.length > 0) {
    e.preventDefault();
    openJump(jumpRows[selected].item);
  }
});

document.getElementById("settingsBtn").addEventListener("click", () => {
  chrome.runtime.openOptionsPage();
});

document.getElementById("trackingToggle").addEventListener("click", toggleTracking);

// ----------------------------------------------- daily open, and the one offer

const promptEl = document.getElementById("statsPrompt");

// Every open, not one a day. Throttling this to a daily count would roughly
// halve the events sent, but it also makes it impossible to work out how often
// someone opened the popup and clicked nothing, which is the closest thing
// available to "is this actually working for people". The quota it was
// protecting needs thousands of installs before it bites, and throttling later
// is a one-line change, where the sessions we did not measure are gone.
function reportOpen({ orgs, favorites }) {
  track("popup_opened", {
    orgs: bucketOrgs(orgs.length),
    favorites: bucketFavorites(favorites.length),
  });
}

// Offered once, on the fourth separate day of use, and never again afterwards
// whether it was accepted, declined or ignored.
async function maybeOfferStats() {
  if (!WEBSITE_ID) return;
  const { analyticsEnabled, promptState } = await chrome.storage.local.get({
    analyticsEnabled: false,
    promptState: null,
  });
  if (analyticsEnabled) return;

  const next = recordDay(promptState, todayStamp());
  await chrome.storage.local.set({ promptState: next });
  promptEl.hidden = !shouldShowPrompt(next);
}

async function settlePrompt() {
  const { promptState } = await chrome.storage.local.get({ promptState: null });
  await chrome.storage.local.set({ promptState: settle(promptState) });
  promptEl.hidden = true;
}

// openOptionsPage cannot carry a fragment, and the fragment is what tells the
// settings page to scroll to the switch and light it.
document.getElementById("statsPromptGo").addEventListener("click", async () => {
  await settlePrompt();
  chrome.tabs.create({ url: chrome.runtime.getURL("options.html#usage-stats") });
  window.close();
});

document.getElementById("statsPromptDismiss").addEventListener("click", settlePrompt);

async function start() {
  localizeDocument();
  jumpInput.focus();
  const [state, repo] = await Promise.all([render(), readTabRepo()]);
  popupState = state;
  tabRepo = repo;
  renderJump();
  reportOpen(state);
  await maybeOfferStats();
}

start();
