import { fetchAbout } from "./about-data.js";
const dayMs = 24 * 60 * 60 * 1000;
const dateText = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: "UTC" });
const shortDate = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
const weekdayName = new Intl.DateTimeFormat("en-GB", { weekday: "long", timeZone: "UTC" });
const londonTime = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/London" });
const compact = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 2 });
const exact = new Intl.NumberFormat("en");
const percent = new Intl.NumberFormat("en", { style: "percent", maximumFractionDigits: 1 });
const isLocal = (snapshot) => snapshot.source === "codex-local-observations";

function stat(label, value) {
  return `<div><dt>${label}</dt><dd title="${value === null ? "" : exact.format(value)}">${value === null ? "—" : compact.format(value)}</dd></div>`;
}

function distribution(parts) {
  const total = parts.reduce((sum, part) => sum + part.tokens, 0);
  const share = (tokens) => total ? tokens / total : 0;
  const bar = parts.map(({ tokens, tone }) => `<span data-tone="${tone}" style="width:${share(tokens) * 100}%"></span>`).join("");
  const items = parts.map(({ label, tokens, tone }) =>
    `<li><span data-tone="${tone}">${label}</span><strong title="${exact.format(tokens)} tokens">${compact.format(tokens)} · ${percent.format(share(tokens))}</strong></li>`).join("");
  return `<div class="codex-activity__meter" aria-hidden="true">${bar}</div><ul class="codex-activity__split">${items}</ul>`;
}

function factsFor(days, sum, active, coverageLabel) {
  if (!days.length) return "";
  const weekdays = new Map();
  for (const { day, tokens } of days) {
    const weekday = weekdayName.format(day);
    weekdays.set(weekday, (weekdays.get(weekday) ?? 0) + (tokens ?? 0));
  }
  const [busiest, weekdayTokens] = [...weekdays].sort((a, b) => b[1] - a[1])[0];
  const complete = days.filter((day) => day.tokens !== null && !day.partial).length;
  return [
    ["Per active day", active ? `${compact.format(Math.round(sum / active))} recorded tokens on average` : "No active day recorded"],
    ["Busiest weekday", sum ? `${busiest} · ${percent.format(weekdayTokens / sum)} of the period’s tokens` : "No token usage recorded"],
    [coverageLabel, `${complete} of ${days.length} days`],
  ].map(([label, value]) => `<div><dt>${label}</dt><dd>${value}</dd></div>`).join("");
}

function dayButton(date, index) {
  const cell = document.createElement("button");
  cell.type = "button";
  cell.dataset.codexDay = index;
  cell.toggleAttribute("data-partial", date.partial);
  cell.tabIndex = -1;
  cell.title = `${dateText.format(date.day)} · ${date.tokens === null ? "No local record" : `${exact.format(date.tokens)} tokens`}`;
  if (date.partial) cell.title += " · Second account has no local record";
  cell.setAttribute("aria-label", cell.title);
  cell.setAttribute("aria-pressed", "false");
  return cell;
}

async function loadSnapshot(path) {
  try {
    const response = await fetchAbout(path, { cache: "no-store" });
    if (response.ok) return await response.json();
    if (response.status === 404) return null;
  } catch { /* The other account can still be displayed. */ }
  return undefined;
}

export function activitySeries(snapshots, length, uncached = false) {
  const spanStarts = snapshots.map((snapshot) => Date.parse(snapshot.start ?? snapshot.daily[0]?.date));
  const spanEnds = snapshots.map((snapshot) => Date.parse(snapshot.end ?? snapshot.daily.at(-1)?.date));
  const latest = Math.min(...spanEnds);
  const start = Math.max(...spanStarts, latest - (length - 1) * dayMs);
  if (!Number.isFinite(start) || start > latest) return [];

  const sources = snapshots.map((snapshot) => ({
    missingValue: isLocal(snapshot) ? null : 0,
    buckets: new Map(snapshot.daily.map((row) => [row.date, uncached && isLocal(snapshot) ? row.uncachedTokens : row.tokens])),
  }));
  const days = [];
  for (let day = start; day <= latest; day += dayMs) {
    const date = new Date(day).toISOString().slice(0, 10);
    const byAccount = sources.map(({ buckets, missingValue }) => buckets.get(date) ?? missingValue);
    const known = byAccount.filter((tokens) => tokens !== null);
    days.push({
      day,
      tokens: known.length ? known.reduce((total, tokens) => total + tokens, 0) : null,
      partial: known.length > 0 && known.length < sources.length,
      byAccount,
    });
  }
  return days;
}

export function renderCodexActivity() {
  const section = document.querySelector("#codexActivity");
  if (!section || section.dataset.refreshBound) return;
  section.dataset.refreshBound = "true";
  let current, second, signature;
  let pending = false;

  const periods = Array.from(section.querySelectorAll("[data-codex-period]"));
  const accounts = Array.from(section.querySelectorAll("[data-codex-account]"));
  const cachedControl = section.querySelector("#codexActivityCached");
  const countingModes = Array.from(cachedControl.querySelectorAll("[data-codex-count]"));
  const scope = section.querySelector("#codexActivityScope");
  const range = section.querySelector("#codexActivityRange");
  const stats = section.querySelector("#codexActivityStats");
  const heatmap = section.querySelector("#codexActivityDays");
  const plot = section.querySelector("#codexActivityPlot");
  const trend = section.querySelector("#codexActivityBars");
  const axis = section.querySelector("#codexActivityAxis");
  const dates = section.querySelector("#codexActivityDates");
  const breakdownTitle = section.querySelector("#codexActivityBreakdownTitle");
  const breakdown = section.querySelector("#codexActivityBreakdown");
  const dayDetail = section.querySelector("#codexActivityDay");
  const facts = section.querySelector("#codexActivityFacts");
  const streaks = section.querySelector("#codexActivityStreak");
  const footer = section.querySelector("#codexActivityFooter");
  const calendar = section.querySelector("#codexActivityCalendar");

  let selectedAccount = "current";
  let selectedPeriod = 90;
  let withoutCache = false;
  let cells = [];
  let bars = [];
  let selected = -1;

  async function refresh() {
    if (pending) return;
    pending = true;
    try {
      const [nextCurrent, nextSecond] = await Promise.all([
        loadSnapshot("/api/codex-activity"),
        loadSnapshot("/api/codex-activity/second"),
      ]);
      // A transient request failure keeps the previously displayed account.
      if (nextCurrent !== undefined) current = nextCurrent;
      if (nextSecond !== undefined) second = nextSecond;
      const nextSignature = JSON.stringify([current, second]);
      if (signature === nextSignature) return;
      signature = nextSignature;
      section.hidden = !current && !second;
      if (section.hidden) return;
      const duplicate = current?.daily.length > 0 && second?.source === "codex-account" &&
        current.summary.lifetimeTokens === second.summary.lifetimeTokens && JSON.stringify(current.daily) === JSON.stringify(second.daily);
      const available = { current: Boolean(current), second: Boolean(second), combined: Boolean(current && second && !duplicate) };
      for (const button of accounts) button.disabled = !available[button.dataset.codexAccount];
      accounts.find(button => button.dataset.codexAccount === "combined").title = duplicate
        ? "The two snapshots contain the same totals and days."
        : available.combined ? "" : "Combined usage requires a snapshot for each account.";
      if (!available[selectedAccount]) selectedAccount = current ? "current" : "second";
      const focusGroup = heatmap.contains(document.activeElement) ? "calendar" : trend.contains(document.activeElement) ? "trend" : null;
      const selectedDate = cells[selected]?.dataset.date;
      render(selectedDate, focusGroup);
    } finally {
      pending = false;
    }
  }

  function selectDay(index, focus) {
    if (index < 0 || index >= cells.length) return;
    for (const buttons of [cells, bars]) {
      if (selected >= 0) {
        buttons[selected].tabIndex = -1;
        buttons[selected].setAttribute("aria-pressed", "false");
      }
      buttons[index].tabIndex = 0;
      buttons[index].setAttribute("aria-pressed", "true");
    }
    selected = index;
    dayDetail.textContent = cells[index].title;
    focus?.[index].focus();
  }

  function renderBreakdown(days, primary, isCombined, scoped, peak) {
    if (isCombined) {
      breakdownTitle.textContent = "Account contribution";
      const parts = [
        { label: "Current account", tone: "current" },
        { label: "Second account", tone: "second" },
      ].map((part, index) => ({ ...part, tokens: days.reduce((total, day) => total + (day.byAccount[index] ?? 0), 0) }));
      breakdown.innerHTML = distribution(parts);
    } else if (scoped) {
      breakdownTitle.textContent = "Cache breakdown";
      const start = days[0]?.day;
      const end = days.at(-1)?.day;
      const observed = primary.daily.filter((row) => Date.parse(row.date) >= start && Date.parse(row.date) <= end);
      const recorded = observed.reduce((total, row) => total + row.tokens, 0);
      const nonCached = observed.reduce((total, row) => total + row.uncachedTokens, 0);
      breakdown.innerHTML = distribution([
        { label: "Cache reads", tone: "second", tokens: recorded - nonCached },
        { label: "Uncached input and output", tone: "current", tokens: nonCached },
      ]);
    } else {
      breakdownTitle.textContent = "Busiest days";
      const busiest = days.filter((day) => day.tokens > 0).sort((a, b) => b.tokens - a.tokens).slice(0, 3);
      breakdown.innerHTML = busiest.length ? `<ol class="codex-activity__rank">${busiest.map(({ day, tokens }) =>
        `<li><span>${dateText.format(day)}</span><strong title="${exact.format(tokens)} tokens">${compact.format(tokens)}</strong><div class="codex-activity__meter" aria-hidden="true"><span style="width:${tokens / peak * 100}%"></span></div></li>`).join("")}</ol>` :
        '<p class="codex-activity__chart-note">No active day in this period.</p>';
    }
    if (isCombined && !days.length) breakdown.innerHTML = '<p class="codex-activity__chart-note">The two snapshots have no overlapping dates.</p>';
  }

  function render(selectedDate, focusGroup) {
    const isCombined = selectedAccount === "combined";
    const sources = isCombined ? [current, second] : [selectedAccount === "current" ? current : second];
    const primary = sources[0];
    const scoped = !isCombined && isLocal(primary);
    const partial = isCombined && sources.some(isLocal);
    const uncached = scoped && withoutCache;
    const days = activitySeries(sources, selectedPeriod, uncached);
    const observed = days.filter((day) => day.tokens !== null);
    const sum = observed.length ? observed.reduce((total, day) => total + day.tokens, 0) : null;
    const peak = observed.length ? Math.max(...observed.map((day) => day.tokens)) : null;
    const active = observed.filter((day) => day.tokens > 0).length;
    const lifetimes = sources.map((snapshot) => snapshot.summary?.lifetimeTokens ?? null);
    const lifetimeTokens = lifetimes.includes(null) ? null : lifetimes.reduce((total, value) => total + value, 0);
    const snapshotTokens = scoped || partial ? sources.flatMap((snapshot) => snapshot.daily)
      .reduce((total, row) => total + (uncached ? row.uncachedTokens : row.tokens), 0) : null;
    scope.textContent = scoped ? "This snapshot covers local logs. Hatched days have no record." :
      partial ? "Current account usage plus the second account’s local logs. Hatched days have partial coverage." :
      isCombined ? "Account-wide usage · overlapping dates" : "Account-wide usage";
    const freshness = sources.map((source, index) => {
      const label = isCombined ? (index === 0 ? "Current" : "Second") : "Snapshot";
      return source.generatedAt ? `${label} updated ${londonTime.format(new Date(source.generatedAt))} (London)` : "";
    }).filter(Boolean);
    if (freshness.length) scope.textContent += " · " + freshness.join(" · ");
    const accountLabel = isCombined ? "Combined accounts" : selectedAccount === "current" ? "Current account" : "Second account";
    const end = days.at(-1)?.day;
    range.textContent = days.length
      ? `${accountLabel} · ${observed.length ? active + " recorded active days" : "No activity records"} · ${dateText.formatRange(days[0].day, end)}`
      : `${accountLabel} · No daily coverage for this view`;
    const glance = section.querySelector("#usageGlance");
    const miniBars = days.map(({tokens}) => {
      const height = tokens && peak ? 100 * tokens / peak : 0;
      return `<i style="height:${Math.max(3, height)}%"${tokens == null ? ' class="is-missing"' : ""}></i>`;
    }).join("");
    glance.innerHTML = sum == null ? "" : `<div class="usage-glance__chart" aria-hidden="true">${miniBars}</div>
      <div><strong title="${exact.format(sum)}">${compact.format(sum)}</strong><small>${uncached ? "uncached " : ""}tokens · ${days.length} days</small></div>`;
    for (const button of periods) {
      button.textContent = `${button.dataset.codexPeriod} days`;
      button.setAttribute("aria-pressed", String(Number(button.dataset.codexPeriod) === selectedPeriod));
    }
    stats.innerHTML = stat(scoped ? "Observed tokens" : partial ? "Recorded tokens" : "Tokens", sum) +
      stat(scoped ? "Recorded days" : partial ? "Recorded active days" : "Active days", scoped ? observed.length : days.length ? active : null) +
      stat("Peak daily tokens", peak) + (scoped || partial ? stat("Snapshot tokens", snapshotTokens) : stat("Lifetime tokens", lifetimeTokens));
    accounts.forEach((button) => button.setAttribute("aria-pressed", String(button.dataset.codexAccount === selectedAccount)));
    countingModes.forEach((button) => button.setAttribute("aria-pressed", String((button.dataset.codexCount === "uncached") === uncached)));
    cachedControl.hidden = !scoped;
    calendar.hidden = !days.length;
    plot.hidden = !days.length;
    dayDetail.textContent = "";
    facts.innerHTML = factsFor(days, sum, active, partial ? "Both accounts represented" : scoped ? "Local records available" : "Days covered by the snapshot");
    renderBreakdown(days, primary, isCombined, scoped, peak);

    if (scoped && primary.limits) {
      const limits = primary.limits.windows.map((window) => `${window.minutes === 300 ? "5 h" : "7 d"} quota · ${window.remainingPercent}% left`);
      streaks.textContent = `${limits.join(" / ")} · ${londonTime.format(new Date(primary.limits.capturedAt))}`;
      streaks.title = primary.limits.windows.map((window) => `${window.minutes === 300 ? "5 h" : "7 d"} resets ${londonTime.format(new Date(window.resetsAt))}`).join(" / ");
    } else {
      const { currentStreakDays, longestStreakDays } = sources.length === 1 ? primary.summary ?? {} : {};
      streaks.textContent = [
        Number.isSafeInteger(currentStreakDays) ? `Current streak · ${currentStreakDays} days` : "",
        Number.isSafeInteger(longestStreakDays) ? `Longest · ${longestStreakDays} days` : "",
      ].filter(Boolean).join("  /  ");
      streaks.removeAttribute("title");
    }
    footer.hidden = !streaks.textContent;

    const level = (tokens) => tokens === null ? "unknown" : tokens === 0 ? 0 : Math.ceil(4 * Math.sqrt(tokens / peak));
    const fragment = document.createDocumentFragment();
    const blankCount = days.length ? (new Date(days[0].day).getUTCDay() + 6) % 7 : 0;
    for (let blank = 0; blank < blankCount; blank += 1) fragment.append(document.createElement("span"));
    cells = days.map((day, index) => {
      const cell = dayButton(day, index);
      cell.dataset.date = String(day.day);
      cell.dataset.level = level(day.tokens);
      fragment.append(cell);
      return cell;
    });
    heatmap.replaceChildren(fragment);
    bars = days.map((day, index) => {
      const bar = dayButton(day, index);
      bar.className = "codex-activity__bar";
      day.byAccount.forEach((tokens, accountIndex) => {
        if (!tokens || !peak) return;
        const segment = document.createElement("span");
        segment.dataset.tone = selectedAccount === "second" || accountIndex === 1 ? "second" : "current";
        segment.style.height = `${tokens / peak * 100}%`;
        bar.append(segment);
      });
      return bar;
    });
    trend.replaceChildren(...bars);
    axis.innerHTML = (peak ? [peak, Math.round(peak / 2), 0] : [0]).map((tick) => `<span>${compact.format(tick)}</span>`).join("");
    dates.innerHTML = days.length ? `<span>${shortDate.format(days[0].day)}</span><span>${shortDate.format(days.at(-1).day)}</span>` : "";
    selected = -1;
    const restored = selectedDate ? cells.findIndex(cell => cell.dataset.date === selectedDate) : -1;
    const index = restored >= 0 ? restored : Math.max(0, days.findLastIndex(day => day.tokens !== null));
    selectDay(index, focusGroup === "calendar" ? cells : focusGroup === "trend" ? bars : null);
  }

  periods.forEach((button) => button.addEventListener("click", () => {
    selectedPeriod = Number(button.dataset.codexPeriod);
    render();
  }));
  accounts.forEach((button) => button.addEventListener("click", () => {
    selectedAccount = button.dataset.codexAccount;
    render();
  }));
  countingModes.forEach((button) => button.addEventListener("click", () => {
    withoutCache = button.dataset.codexCount === "uncached";
    render();
  }));
  for (const group of [heatmap, trend]) {
    group.addEventListener("click", (event) => {
      const cell = event.target.closest("[data-codex-day]");
      if (cell) selectDay(Number(cell.dataset.codexDay));
    });
    group.addEventListener("keydown", (event) => {
      const cell = event.target.closest("[data-codex-day]");
      const offsets = group === heatmap ? { ArrowUp: -1, ArrowDown: 1, ArrowLeft: -7, ArrowRight: 7 } :
        { ArrowLeft: -1, ArrowRight: 1 };
      const offset = offsets[event.key];
      if (!cell || offset === undefined) return;
      event.preventDefault();
      selectDay(Number(cell.dataset.codexDay) + offset, group === heatmap ? cells : bars);
    });
  }
  function refreshIfVisible() {
    if (!document.hidden && location.hash.split("/")[1] === "about") void refresh();
  }
  window.addEventListener("hashchange", refreshIfVisible);
  document.addEventListener("visibilitychange", refreshIfVisible);
  setInterval(refreshIfVisible, 60_000);
  refreshIfVisible();
}
