import { ORG_SLUG_PATTERN, normalizeOrgInput } from "./lib/org-slug.js";
import { isPersonalAccount } from "./lib/org-destinations.js";
import { localizeDocument, t } from "./lib/i18n.js";
import { UMAMI_ORIGIN, WEBSITE_ID } from "./lib/analytics.js";
import { decodeSetup, encodeSetup, mergeSetup } from "./lib/config-transfer.js";
import { MAX_FAVORITES } from "./lib/favorites.js";

const form = document.getElementById("addOrgForm");
const input = document.getElementById("orgInput");
const errorMsg = document.getElementById("errorMsg");
const orgListEl = document.getElementById("orgList");
const emptyState = document.getElementById("emptyState");
const favoriteListEl = document.getElementById("favoriteList");
const favEmptyState = document.getElementById("favEmptyState");
const clearHistoryBtn = document.getElementById("clearHistoryBtn");
const clearedMsg = document.getElementById("clearedMsg");

function showError(msg) {
  errorMsg.textContent = msg;
  errorMsg.hidden = false;
}

function clearError() {
  errorMsg.hidden = true;
}

async function getOrgs() {
  const { orgs } = await chrome.storage.sync.get({ orgs: [] });
  return orgs;
}

async function getPersonalAccounts() {
  const { personalAccounts } = await chrome.storage.sync.get({ personalAccounts: [] });
  return personalAccounts;
}

// An organization and a personal account need different URLs for their
// Repositories and Projects pages, and only the user knows which this is.
// Storing just the personal ones keeps the default right without writing a
// type for every row.
async function setAccountType(name, personal) {
  const current = await getPersonalAccounts();
  const others = current.filter((n) => n.toLowerCase() !== name.toLowerCase());
  const next = personal ? [...others, name.toLowerCase()] : others;
  return saveSync({ personalAccounts: next });
}

// Sync storage can refuse a write (per-item size, or the write rate limit).
// Reporting it through the same error line the form already uses beats an
// unhandled rejection that looks like nothing happened.
async function saveSync(values) {
  try {
    await chrome.storage.sync.set(values);
    return true;
  } catch (err) {
    console.error("Could not save to Chrome sync storage", err);
    showError(t("errorSyncRefused"));
    return false;
  }
}

async function setOrgs(orgs) {
  return saveSync({ orgs });
}

async function renderOrgs() {
  const orgs = await getOrgs();
  const personalAccounts = await getPersonalAccounts();
  orgListEl.innerHTML = "";
  emptyState.hidden = orgs.length !== 0;

  orgs.forEach((org, idx) => {
    const li = document.createElement("li");

    const name = document.createElement("span");
    name.className = "name";
    name.textContent = org;

    const controls = document.createElement("div");
    controls.className = "controls";

    // A plain select rather than a custom toggle: two named states, reachable
    // by keyboard and announced properly by a screen reader, with no code of
    // our own to get wrong.
    const type = document.createElement("select");
    type.className = "type-select";
    type.setAttribute("aria-label", t("accountTypeLabel", org));
    type.title = t("accountTypeTitle");
    [
      ["org", t("accountTypeOrganization")],
      ["personal", t("accountTypePersonal")],
    ].forEach(([value, label]) => {
      const option = document.createElement("option");
      option.value = value;
      option.textContent = label;
      type.appendChild(option);
    });
    type.value = isPersonalAccount(personalAccounts, org) ? "personal" : "org";
    type.addEventListener("change", async () => {
      // Re-rendered only when the write fails, to put the select back to what
      // is actually stored. On success it is already showing the right thing.
      if (!(await setAccountType(org, type.value === "personal"))) renderOrgs();
    });
    controls.appendChild(type);

    const upBtn = document.createElement("button");
    upBtn.className = "icon-btn";
    upBtn.textContent = "↑";
    upBtn.title = t("moveUp");
    upBtn.disabled = idx === 0;
    upBtn.addEventListener("click", () => moveOrg(idx, -1));

    const downBtn = document.createElement("button");
    downBtn.className = "icon-btn";
    downBtn.textContent = "↓";
    downBtn.title = t("moveDown");
    downBtn.disabled = idx === orgs.length - 1;
    downBtn.addEventListener("click", () => moveOrg(idx, 1));

    const removeBtn = document.createElement("button");
    removeBtn.className = "icon-btn remove-btn";
    removeBtn.textContent = "✕";
    removeBtn.title = t("remove");
    removeBtn.addEventListener("click", () => removeOrg(idx));

    controls.append(upBtn, downBtn, removeBtn);
    li.append(name, controls);
    orgListEl.appendChild(li);
  });
}

async function moveOrg(idx, delta) {
  const orgs = await getOrgs();
  const newIdx = idx + delta;
  if (newIdx < 0 || newIdx >= orgs.length) return;
  [orgs[idx], orgs[newIdx]] = [orgs[newIdx], orgs[idx]];
  if (await setOrgs(orgs)) renderOrgs();
}

// The account type is left behind in personalAccounts on purpose: re-adding a
// name later should remember what it was, and a stale name in that list means
// nothing to anything that reads it.
async function removeOrg(idx) {
  const orgs = await getOrgs();
  orgs.splice(idx, 1);
  if (await setOrgs(orgs)) renderOrgs();
}

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  clearError();

  const slug = normalizeOrgInput(input.value);

  if (!slug) {
    showError(t("errorEnterSlug"));
    return;
  }
  if (!ORG_SLUG_PATTERN.test(slug)) {
    showError(t("errorInvalidSlug"));
    return;
  }

  const orgs = await getOrgs();
  if (orgs.some((o) => o.toLowerCase() === slug.toLowerCase())) {
    showError(t("errorAlreadyInList", slug));
    return;
  }

  orgs.push(slug);
  if (!(await setOrgs(orgs))) return;
  input.value = "";
  renderOrgs();
});

async function renderFavorites() {
  const { favorites } = await chrome.storage.sync.get({ favorites: [] });
  favoriteListEl.innerHTML = "";
  favEmptyState.hidden = favorites.length !== 0;

  favorites.forEach((repo) => {
    const li = document.createElement("li");

    const name = document.createElement("span");
    name.className = "name";
    name.textContent = `${repo.owner}/${repo.repo}`;

    const controls = document.createElement("div");
    controls.className = "controls";

    const removeBtn = document.createElement("button");
    removeBtn.className = "icon-btn remove-btn";
    removeBtn.textContent = "✕";
    removeBtn.title = t("removeFavorite");
    removeBtn.addEventListener("click", async () => {
      const { favorites: current } = await chrome.storage.sync.get({ favorites: [] });
      const kept = current.filter((f) => f.key !== repo.key);
      if (await saveSync({ favorites: kept })) renderFavorites();
    });

    controls.appendChild(removeBtn);
    li.append(name, controls);
    favoriteListEl.appendChild(li);
  });
}

clearHistoryBtn.addEventListener("click", async () => {
  try {
    await chrome.storage.local.set({ recentRepos: [] });
  } catch (err) {
    console.error("Could not clear the recent list", err);
    showError(t("errorClearRefused"));
    return;
  }
  clearedMsg.hidden = false;
  setTimeout(() => {
    clearedMsg.hidden = true;
  }, 2500);
});

// ------------------------------------------------ moving a setup between profiles

const copySetupBtn = document.getElementById("copySetupBtn");
const copiedMsg = document.getElementById("copiedMsg");
const setupOut = document.getElementById("setupOut");
const setupIn = document.getElementById("setupIn");
const applySetupBtn = document.getElementById("applySetupBtn");
const setupMsg = document.getElementById("setupMsg");
const setupError = document.getElementById("setupError");

const SETUP_KEYS = { orgs: [], personalAccounts: [], favorites: [] };

function showSetupError(msg) {
  setupError.textContent = msg;
  setupError.hidden = false;
}

function showSetupMessage(msg) {
  setupMsg.textContent = msg;
  setupMsg.hidden = false;
}

function clearSetupFeedback() {
  setupError.hidden = true;
  setupMsg.hidden = true;
}

copySetupBtn.addEventListener("click", async () => {
  clearSetupFeedback();
  const text = encodeSetup(await chrome.storage.sync.get(SETUP_KEYS));

  // The box is opened and selected whether or not the clipboard write lands,
  // because that is the fallback: if Chrome refuses the write there is still
  // something on screen to copy by hand. "Copied." is shown only on success,
  // so it never claims something that did not happen.
  setupOut.value = text;
  setupOut.hidden = false;
  setupOut.select();

  try {
    await navigator.clipboard.writeText(text);
  } catch (err) {
    console.error("Could not write the setup to the clipboard", err);
    return;
  }
  copiedMsg.hidden = false;
  setTimeout(() => {
    copiedMsg.hidden = true;
  }, 2500);
});

applySetupBtn.addEventListener("click", async () => {
  clearSetupFeedback();

  const decoded = decodeSetup(setupIn.value);
  if (!decoded.ok) {
    showSetupError(
      decoded.code === "empty" ? t("errorSetupEmpty") : t("errorSetupFormat")
    );
    return;
  }

  const current = await chrome.storage.sync.get(SETUP_KEYS);
  const merged = mergeSetup(current, decoded.setup, MAX_FAVORITES);

  const skipped =
    merged.skippedFavorites > 0
      ? " " + t("setupFavoritesSkipped", merged.skippedFavorites, MAX_FAVORITES)
      : "";

  // Nothing new means no write at all. A sync write that changes nothing still
  // counts against the write quota, and "already here" is a different thing to
  // tell the user than "added".
  if (merged.addedOrgs === 0 && merged.addedFavorites === 0) {
    showSetupMessage(t("setupNothingNew") + skipped);
    return;
  }

  // Reported here rather than through saveSync, which writes to the error line
  // beside the Add form at the top of the page. A failure belongs next to the
  // button that caused it, not off-screen above it.
  try {
    await chrome.storage.sync.set(merged.setup);
  } catch (err) {
    console.error("Could not save to Chrome sync storage", err);
    showSetupError(t("errorSyncRefused"));
    return;
  }

  setupIn.value = "";
  renderOrgs();
  renderFavorites();
  showSetupMessage(
    t("setupApplied", merged.addedOrgs, merged.addedFavorites) + skipped
  );
});

// ---------------------------------------------------------------- usage stats

const statsSection = document.getElementById("usage-stats");
const statsToggle = document.getElementById("statsToggle");
const statsError = document.getElementById("statsError");

function showStatsError(msg) {
  statsError.textContent = msg;
  statsError.hidden = false;
}

// The switch reflects two things that can disagree: what the user set here,
// and what Chrome actually granted. A permission revoked from Chrome's own
// extension settings has to show as off, or the box would promise something
// that is not happening.
async function renderStats() {
  const { analyticsEnabled } = await chrome.storage.local.get({
    analyticsEnabled: false,
  });
  const granted = await chrome.permissions.contains({ origins: [UMAMI_ORIGIN] });
  const on = analyticsEnabled && granted;

  statsToggle.checked = on;

  if (analyticsEnabled && !granted) {
    await chrome.storage.local.set({ analyticsEnabled: false });
  }
}

statsToggle.addEventListener("change", async () => {
  statsError.hidden = true;

  if (!statsToggle.checked) {
    await chrome.storage.local.set({ analyticsEnabled: false });
    await chrome.permissions.remove({ origins: [UMAMI_ORIGIN] });
    await renderStats();
    return;
  }

  if (!WEBSITE_ID) {
    statsToggle.checked = false;
    showStatsError(t("errorStatsNotConfigured"));
    return;
  }

  // Must run inside the click that ticked the box: Chrome only shows the
  // permission dialog from a user gesture.
  let granted = false;
  try {
    granted = await chrome.permissions.request({ origins: [UMAMI_ORIGIN] });
  } catch (err) {
    console.error("Permission request failed", err);
  }

  if (!granted) {
    statsToggle.checked = false;
    showStatsError(t("errorPermissionDeclined"));
    return;
  }

  await chrome.storage.local.set({ analyticsEnabled: true });
  await renderStats();
});

// Arriving from the popup prompt. Scroll it into view either way; the flash is
// only for people who have not asked for reduced motion.
function highlightIfRequested() {
  if (location.hash !== "#usage-stats") return;
  statsSection.scrollIntoView({ block: "center" });
  const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (still) return;
  statsSection.classList.add("lit");
  setTimeout(() => statsSection.classList.remove("lit"), 1200);
}

localizeDocument();
renderOrgs();
renderFavorites();
renderStats().then(highlightIfRequested);
