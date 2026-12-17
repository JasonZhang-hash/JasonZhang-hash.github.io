import { fetchAbout } from "./about-data.js";
const titleOrder = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });
const dateFormat = new Intl.DateTimeFormat("en", { dateStyle: "medium" });
const artworkRoot = "https://shared.fastly.steamstatic.com/store_item_assets/steam/apps";

function duration(minutes) {
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const remainder = minutes % 60;
  return remainder ? `${hours.toLocaleString()} h ${remainder} min` : `${hours.toLocaleString()} h`;
}

function timePlayed(game) {
  return game.playtimeMinutes ? duration(game.playtimeMinutes) : "Unplayed";
}

function gameDate(timestamp) {
  return timestamp ? dateFormat.format(new Date(timestamp * 1000)) : "—";
}

function steamImage(value) {
  try {
    const url = new URL(value);
    if (url.protocol === "https:" && /(?:^|\.)(?:steampowered\.com|steamstatic\.com|steamusercontent\.com|akamaihd\.net)$/i.test(url.hostname)) return url.href;
  } catch {}
  return "";
}

function gameArtwork(game, shape, escapeText) {
  const base = `${artworkRoot}/${game.appId}`;
  const cover = `${base}/${shape === "wide" ? "header.jpg" : "library_600x900.jpg"}`;
  const initials = game.name.trim().split(/\s+/u).slice(0, 2).map((word) => Array.from(word)[0]).join("");
  return `<div class="steam-art steam-art--${shape}" style="--game-hue:${194 + game.appId % 160}" aria-hidden="true">
    <span>${escapeText(initials)}</span><img src="${cover}" data-header="${shape === "cover" ? `${base}/header.jpg` : ""}" data-icon="${escapeText(steamImage(game.icon))}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" />
  </div>`;
}

function fallbackArtwork(event) {
  const image = event.target;
  if (!(image instanceof HTMLImageElement) || !image.closest(".steam-art")) return;
  if (image.dataset.header) {
    image.src = image.dataset.header;
    image.dataset.header = "";
    image.classList.add("is-banner");
  } else if (image.dataset.icon) {
    image.src = image.dataset.icon;
    image.dataset.icon = "";
    image.classList.add("is-icon");
  } else {
    image.hidden = true;
  }
}

export function createSteamLibrary(escapeText) {
  const highlights = document.querySelector("#steamHighlights");
  const recent = document.querySelector("#steamRecent");
  const recentList = recent.querySelector("ul");
  const recentTime = recent.querySelector("#steamRecentTime");
  const recentEmpty = recent.querySelector(".steam-recent__empty");
  const shelf = document.querySelector("#steamLibraryShelf");
  const opener = document.querySelector("#steamLibraryOpen");
  const librarySize = document.querySelector("#steamLibrarySize");
  const toolbar = shelf.querySelector(".steam-shelf__toolbar");
  const filters = [...shelf.querySelectorAll("[data-filter]")];
  const search = shelf.querySelector("input");
  const sort = shelf.querySelector("select");
  const count = shelf.querySelector(".steam-shelf__count");
  const grid = shelf.querySelector(".steam-shelf__grid");
  const empty = shelf.querySelector(".steam-shelf__empty");
  const dialog = document.querySelector("#steamGameDetail");
  const dialogTitle = dialog.querySelector("h2");
  const dialogBody = dialog.querySelector(".steam-game-detail__body");
  const artwork = dialog.querySelector(".steam-game-detail__artwork");
  const stats = dialog.querySelector(".steam-game-detail__stats");
  const store = dialog.querySelector(".steam-game-detail__source");
  const achievements = dialog.querySelector(".steam-game-detail__achievements");
  let library = null;
  let updatedAt;
  let currentFilter = "all";
  let detailRequest;

  function replaceCards(target, markup) {
    const focusedCard = target.contains(document.activeElement) ? document.activeElement.dataset.appId : "";
    target.innerHTML = markup;
    if (focusedCard) target.querySelector(`[data-app-id="${focusedCard}"]`)?.focus({ preventScroll: true });
  }

  function renderHighlights() {
    const games = (library || []).filter(game => game.playtimeMinutes > 0)
      .sort((first, second) => second.playtimeMinutes - first.playtimeMinutes).slice(0, 3);
    highlights.parentElement.hidden = !games.length;
    replaceCards(highlights, games.map(game => `
      <button type="button" data-app-id="${game.appId}" aria-haspopup="dialog">
        ${gameArtwork(game, "wide", escapeText)}
        <span><strong>${escapeText(game.name)}</strong><small>${timePlayed(game)}</small></span>
      </button>`).join(""));
  }

  function renderRecent(data) {
    const games = (library || []).filter((game) => game.recentMinutes > 0 || game.lastPlayedAt > 0)
      .sort((a, b) => b.recentMinutes - a.recentMinutes || b.lastPlayedAt - a.lastPlayedAt);
    recent.hidden = !library;
    recentTime.textContent = `${duration(data.recentMinutes)} in the last 14 days`;
    recentList.hidden = !games.length;
    recentEmpty.hidden = Boolean(games.length);
    recentEmpty.textContent = "No recent play recorded by Steam.";
    replaceCards(recentList, games.map((game) => `<li><button class="steam-recent__card" type="button" data-app-id="${game.appId}" aria-haspopup="dialog">
      ${gameArtwork(game, "wide", escapeText)}<span class="steam-recent__name"><strong>${escapeText(game.name)}</strong><small>${game.lastPlayedAt ? `Last played ${gameDate(game.lastPlayedAt)}` : ""}</small></span>
      <span class="steam-recent__time"><strong>${timePlayed(game)}</strong><small>${game.recentMinutes ? `${duration(game.recentMinutes)} / last 14 days` : "Total playtime"}</small></span><span class="steam-recent__arrow" aria-hidden="true">›</span>
    </button></li>`).join(""));
  }

  function renderShelf() {
    const searchTerm = search.value.trim().toLocaleLowerCase();
    const games = (library || []).filter((game) => (
      (currentFilter === "all" || game.recentMinutes > 0) && game.name.toLocaleLowerCase().includes(searchTerm)
    ));
    games.sort((a, b) => {
      const title = titleOrder.compare(a.name, b.name);
      if (sort.value === "name") return title;
      if (sort.value === "recent") return b.lastPlayedAt - a.lastPlayedAt || b.recentMinutes - a.recentMinutes || title;
      return b.playtimeMinutes - a.playtimeMinutes || title;
    });
    toolbar.hidden = !library?.length;
    grid.hidden = !games.length;
    empty.hidden = Boolean(games.length);
    if (!library) empty.textContent = "The library will appear after the publishing device refreshes its Steam snapshot.";
    else if (!library.length) empty.textContent = "This Steam library is empty.";
    else if (searchTerm) empty.textContent = "No games match your search.";
    else empty.textContent = "No games played in the last 14 days.";
    count.textContent = games.length === library?.length ? `${games.length} ${games.length === 1 ? "game" : "games"}` : `${games.length} of ${library?.length || 0} games`;
    replaceCards(grid, games.map((game) => `<li><button class="steam-shelf__card" data-surface="tile" type="button" data-app-id="${game.appId}" aria-haspopup="dialog">
      ${gameArtwork(game, "cover", escapeText)}<span class="steam-shelf__card-copy"><strong>${escapeText(game.name)}</strong><small>${timePlayed(game)}</small></span>
    </button></li>`).join(""));
  }

  function renderAchievements(items) {
    if (!items.length) {
      achievements.innerHTML = "<p>No Steam achievements listed for this game.</p>";
      return;
    }
    const unlocked = items.filter((item) => item.unlocked).sort((a, b) => b.unlockedAt - a.unlockedAt);
    const locked = items.filter((item) => !item.unlocked);
    const formatItems = (list) => list.map((item) => {
      const icon = steamImage(item.icon);
      return `<li>${icon ? `<img src="${escapeText(icon)}" alt="" loading="lazy" referrerpolicy="no-referrer" />` : '<span class="steam-achievement__mark" aria-hidden="true">◇</span>'}
        <div><strong>${escapeText(item.name)}</strong>${item.description ? `<small>${escapeText(item.description)}</small>` : ""}</div>
        <span class="steam-achievement__date">${item.unlocked ? (item.unlockedAt ? gameDate(item.unlockedAt) : "Unlocked") : "Locked"}</span></li>`;
    }).join("");
    const preview = unlocked.slice(0, 4);
    const remaining = [...unlocked.slice(4), ...locked];
    const percentage = Math.round(100 * unlocked.length / items.length);
    achievements.innerHTML = `<div class="steam-achievement__progress">
      <span><strong>${unlocked.length} / ${items.length}</strong> unlocked</span><b>${percentage}%</b>
      <progress max="${items.length}" value="${unlocked.length}" aria-label="Achievement completion"></progress>
    </div>
    ${preview.length ? `<ul class="steam-achievement__list">${formatItems(preview)}</ul>` : ""}
    ${remaining.length ? `<details class="steam-achievement__more"><summary>${preview.length ? "More achievements" : "View achievements"}</summary>
      <ul class="steam-achievement__list">${formatItems(remaining)}</ul></details>` : ""}`;
  }

  async function openGame(event) {
    const appId = Number(event.target.closest("[data-app-id]")?.dataset.appId);
    const game = library?.find((item) => item.appId === appId);
    if (!game || dialog.open) return;
    dialogTitle.textContent = game.name;
    artwork.innerHTML = gameArtwork(game, "wide", escapeText);
    store.href = `https://store.steampowered.com/app/${appId}/`;
    stats.innerHTML = `<div><dt>Total playtime</dt><dd>${timePlayed(game)}</dd></div>
      <div><dt>Last 14 days</dt><dd>${duration(game.recentMinutes)}</dd></div>
      <div><dt>Last played</dt><dd>${gameDate(game.lastPlayedAt)}</dd></div>`;
    achievements.innerHTML = "<p>Loading Steam achievements…</p>";
    dialog.showModal();
    dialogBody.scrollTop = 0;
    const controller = new AbortController();
    detailRequest = controller;
    try {
      const response = await fetchAbout(`/api/steam/game?appId=${appId}`, { cache: "no-store", signal: controller.signal });
      const result = await response.json();
      if (detailRequest !== controller || !dialog.open) return;
      if (!response.ok || !result.available) {
        achievements.textContent = result.error === "snapshot-unavailable" ? "Achievements are waiting for the next Steam snapshot." : "Steam achievements are currently unavailable.";
        return;
      }
      if (result.progressPrivate) {
        const total = result.totalAchievements;
        if (total === 0) renderAchievements([]);
        else achievements.innerHTML = `<div class="steam-achievement__private">
          <div>${Number.isSafeInteger(total) ? `<strong>${total.toLocaleString()} achievements</strong>` : ""}<p>Personal unlock progress is private.</p></div>
          <a class="steam-game-detail__source" href="https://steamcommunity.com/my/stats/${appId}/" target="_blank" rel="noopener noreferrer">My achievements on Steam <span aria-hidden="true">↗</span></a>
        </div>`;
        return;
      }
      renderAchievements(result.achievements);
    } catch {
      if (detailRequest === controller && dialog.open && !controller.signal.aborted) achievements.textContent = "Steam achievements are currently unavailable.";
    }
  }

  opener.addEventListener("click", () => {
    shelf.hidden = !shelf.hidden;
    opener.setAttribute("aria-expanded", !shelf.hidden);
    if (!shelf.hidden) renderShelf();
  });
  for (const button of filters) {
    button.addEventListener("click", () => {
      currentFilter = button.dataset.filter;
      for (const filter of filters) filter.setAttribute("aria-pressed", filter === button);
      renderShelf();
    });
  }
  search.addEventListener("input", renderShelf);
  sort.addEventListener("change", renderShelf);
  highlights.addEventListener("click", openGame);
  recentList.addEventListener("click", openGame);
  grid.addEventListener("click", openGame);
  for (const target of [highlights, recent, shelf, dialog]) target.addEventListener("error", fallbackArtwork, true);
  dialog.querySelector("button").addEventListener("click", () => dialog.close());
  dialog.addEventListener("close", () => { if (!dialog.open) detailRequest?.abort(); });
  dialog.addEventListener("pointerdown", (event) => {
    if (event.target !== dialog) return;
    const box = dialog.getBoundingClientRect();
    if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) dialog.close();
  });
  addEventListener("hashchange", () => { if (dialog.open) dialog.close(); });

  return {
    update(data) {
      if (data.generatedAt === updatedAt) return;
      updatedAt = data.generatedAt;
      library = Array.isArray(data.library) ? data.library : null;
      opener.hidden = false;
      librarySize.textContent = library ? library.length.toLocaleString() : "";
      renderHighlights();
      renderRecent(data);
      if (!shelf.hidden) renderShelf();
    },
  };
}
