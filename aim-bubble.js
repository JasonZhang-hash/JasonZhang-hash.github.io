const root = document.querySelector("#aimBubble");

if (root) {
  const elements = {
    open: root.querySelector("#aimBubbleOpen"), frame: root.querySelector("#aimBubbleFrame"),
    return: root.querySelector("#aimBubbleReturn"),
    setup: root.querySelector("#aimBubbleSetup"), play: root.querySelector("#aimBubblePlay"),
    results: root.querySelector("#aimBubbleResults"), arena: root.querySelector("#aimArena"),
    start: root.querySelector("#aimBubbleStart"), mode: root.querySelector("#aimMode"),
    targetCount: root.querySelector("#aimTargetCount"), limit: root.querySelector("#aimLimitValue"),
    unit: root.querySelector("#aimLimitUnit"), hits: root.querySelector("#aimHits"),
    shots: root.querySelector("#aimShots"), accuracy: root.querySelector("#aimAccuracy"),
    remaining: root.querySelector("#aimRemaining"), remainingLabel: root.querySelector("#aimRemainingLabel"),
    countdown: root.querySelector("#aimCountdown"),
  };
  const presets = { hits: [25, 50, 100, 200], time: [15, 30, 60, 90] };
  const state = {
    expanded: false, phase: "setup", mode: "hits", preset: 1, targetCount: 3, limit: 50,
    targets: [], hits: 0, shots: 0, streak: 0, bestStreak: 0, reactions: [], hitTimes: [],
    startedAt: 0, endedAt: 0, timer: 0, countdownTimer: 0,
  };
  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

  function setPanel(panel) {
    elements.setup.hidden = panel !== "setup";
    elements.play.hidden = panel !== "play";
    elements.results.hidden = panel !== "results";
    state.phase = panel;
  }

  function renderSettings() {
    elements.targetCount.textContent = state.targetCount;
    elements.mode.querySelector("b").textContent = state.mode === "hits" ? "HITS" : "TIME";
    elements.unit.textContent = state.mode === "hits" ? "HITS" : "SECONDS";
    elements.limit.value = state.limit;
    elements.limit.setAttribute("aria-label", state.mode === "hits" ? "训练命中次数" : "训练秒数");
  }

  function setLimit(raw) {
    const bounds = state.mode === "hits" ? [5, 999] : [5, 600];
    state.limit = clamp(Math.round(Number(raw) || presets[state.mode][state.preset]), ...bounds);
    elements.limit.value = state.limit;
  }

  function expand() {
    if (state.expanded) return;
    state.expanded = true;
    root.classList.remove("is-closing");
    root.classList.add("is-expanded");
    elements.frame.hidden = false;
    elements.open.setAttribute("aria-expanded", "true");
    setPanel("setup");
    requestAnimationFrame(() => {
      root.classList.add("is-open");
      root.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "center" });
      elements.mode.focus({ preventScroll: true });
    });
  }

  function clearSession() {
    cancelAnimationFrame(state.timer);
    clearInterval(state.countdownTimer);
    state.timer = 0;
    state.countdownTimer = 0;
    state.targets = [];
    elements.arena.replaceChildren();
  }

  function collapse() {
    clearSession();
    state.expanded = false;
    root.classList.add("is-closing");
    root.classList.remove("is-open");
    elements.open.setAttribute("aria-expanded", "false");
    setTimeout(() => {
      if (!state.expanded) {
        elements.frame.hidden = true;
        root.classList.remove("is-expanded", "is-closing");
        setPanel("setup");
        elements.open.focus({ preventScroll: true });
      }
    }, 190);
  }

  function targetPosition(radius) {
    const rect = elements.arena.getBoundingClientRect();
    // Keep the complete hit-burst inside the invisible arena boundary.
    const padding = radius * 1.85 + 12;
    let candidate = { x: rect.width / 2, y: rect.height / 2 };
    for (let attempt = 0; attempt < 80; attempt += 1) {
      candidate = {
        x: padding + Math.random() * Math.max(1, rect.width - padding * 2),
        y: padding + Math.random() * Math.max(1, rect.height - padding * 2),
      };
      if (state.targets.every((target) => Math.hypot(target.x - candidate.x, target.y - candidate.y) > target.radius + radius + 18)) break;
    }
    return candidate;
  }

  function spawnTarget() {
    const rect = elements.arena.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const radius = clamp(Math.min(rect.width, rect.height) * .048, 19, 33);
    const position = targetPosition(radius);
    const node = document.createElement("span");
    node.className = "aim-target";
    node.style.cssText = `--target-size:${radius * 2}px;transform:translate3d(${position.x - radius}px,${position.y - radius}px,0)`;
    node.setAttribute("aria-hidden", "true");
    elements.arena.append(node);
    state.targets.push({ node, ...position, radius, spawnedAt: performance.now() });
  }

  function fillTargets() {
    while (state.targets.length < state.targetCount) spawnTarget();
  }

  function updateHud(now = performance.now()) {
    const elapsed = Math.max(0, now - state.startedAt);
    elements.hits.textContent = state.hits;
    elements.shots.textContent = state.shots;
    elements.accuracy.textContent = state.shots ? `${(state.hits / state.shots * 100).toFixed(1)}%` : "—";
    if (state.mode === "hits") {
      elements.remainingLabel.textContent = "REMAINING";
      elements.remaining.textContent = Math.max(0, state.limit - state.hits);
    } else {
      elements.remainingLabel.textContent = "TIME LEFT";
      elements.remaining.textContent = `${Math.max(0, (state.limit * 1000 - elapsed) / 1000).toFixed(1)}s`;
    }
  }

  function runClock(now) {
    if (state.phase !== "play") return;
    updateHud(now);
    if (state.mode === "time" && now - state.startedAt >= state.limit * 1000) finish();
    else state.timer = requestAnimationFrame(runClock);
  }

  function begin() {
    clearSession();
    Object.assign(state, { hits: 0, shots: 0, streak: 0, bestStreak: 0, reactions: [], hitTimes: [], startedAt: 0, endedAt: 0 });
    setPanel("play");
    elements.countdown.hidden = false;
    let count = 3;
    elements.countdown.textContent = count;
    state.countdownTimer = setInterval(() => {
      count -= 1;
      if (count > 0) { elements.countdown.textContent = count; return; }
      clearInterval(state.countdownTimer);
      state.countdownTimer = 0;
      elements.countdown.textContent = "GO";
      setTimeout(() => { if (state.phase === "play") elements.countdown.hidden = true; }, 360);
      state.startedAt = performance.now();
      fillTargets();
      updateHud(state.startedAt);
      state.timer = requestAnimationFrame(runClock);
    }, 620);
  }

  function finish() {
    if (state.phase !== "play") return;
    state.endedAt = performance.now();
    cancelAnimationFrame(state.timer);
    const elapsed = Math.max(1, state.endedAt - state.startedAt);
    const accuracy = state.shots ? state.hits / state.shots * 100 : 0;
    const meanReaction = state.reactions.length ? state.reactions.reduce((sum, value) => sum + value, 0) / state.reactions.length : 0;
    const hitIntervals = state.hitTimes.slice(1).map((time, index) => time - state.hitTimes[index]);
    const meanHitInterval = hitIntervals.length ? hitIntervals.reduce((sum, value) => sum + value, 0) / hitIntervals.length : elapsed / Math.max(1, state.hits);
    const kps = state.hits / (elapsed / 1000);
    clearSession();
    elements.results.innerHTML = `<header><span>SESSION COMPLETE</span><h3>${accuracy >= 90 ? "Controlled speed." : accuracy >= 75 ? "Push precision." : "Slow down. Confirm the target."}</h3></header>
      <dl><div><dt>Hits</dt><dd>${state.hits}</dd></div><div><dt>Shots</dt><dd>${state.shots}</dd></div><div><dt>Accuracy</dt><dd>${accuracy.toFixed(1)}<small>%</small></dd></div><div><dt>Kills / sec</dt><dd>${kps.toFixed(2)}</dd></div><div><dt>Avg hit interval</dt><dd>${Math.round(meanHitInterval)}<small>ms</small></dd></div><div><dt>Avg target age</dt><dd>${Math.round(meanReaction)}<small>ms</small></dd></div><div><dt>Best streak</dt><dd>${state.bestStreak}</dd></div><div><dt>Duration</dt><dd>${(elapsed / 1000).toFixed(1)}<small>s</small></dd></div></dl>
      <div class="aim-bubble__result-actions">
        <button type="button" id="aimReconfigure" data-cursor="select"><span>Change setup</span><b>↙</b></button>
        <button type="button" id="aimRestart" data-cursor="select"><span>Same setup again</span><b>↗</b></button>
      </div>`;
    setPanel("results");
    elements.results.querySelector("#aimRestart").addEventListener("click", begin, { once: true });
    elements.results.querySelector("#aimReconfigure").addEventListener("click", () => setPanel("setup"), { once: true });
  }

  function registerShot(event) {
    if (state.phase !== "play" || !state.startedAt || elements.countdown.hidden === false) return;
    const rect = elements.arena.getBoundingClientRect();
    const x = event.detail.x - rect.left;
    const y = event.detail.y - rect.top;
    if (x < 0 || y < 0 || x > rect.width || y > rect.height) return;
    state.shots += 1;
    const hit = state.targets.find((target) => Math.hypot(target.x - x, target.y - y) <= target.radius);
    if (hit) {
      state.hits += 1;
      state.hitTimes.push(performance.now());
      state.streak += 1;
      state.bestStreak = Math.max(state.bestStreak, state.streak);
      state.reactions.push(performance.now() - hit.spawnedAt);
      state.targets = state.targets.filter((target) => target !== hit);
      hit.node.classList.add("is-hit");
      setTimeout(() => hit.node.remove(), 150);
      if (state.mode === "hits" && state.hits >= state.limit) { updateHud(); finish(); return; }
      fillTargets();
    } else state.streak = 0;
    updateHud();
  }

  elements.open.addEventListener("click", expand);
  elements.return.addEventListener("click", collapse);
  elements.start.addEventListener("click", begin);
  elements.mode.addEventListener("click", () => {
    state.mode = state.mode === "hits" ? "time" : "hits";
    state.preset = 1;
    state.limit = presets[state.mode][state.preset];
    renderSettings();
  });
  root.querySelectorAll("[data-target-step]").forEach((button) => button.addEventListener("click", () => {
    state.targetCount = clamp(state.targetCount + Number(button.dataset.targetStep), 1, 6);
    renderSettings();
  }));
  root.querySelectorAll("[data-preset-step]").forEach((button) => button.addEventListener("click", () => {
    const list = presets[state.mode];
    state.preset = (state.preset + Number(button.dataset.presetStep) + list.length) % list.length;
    state.limit = list[state.preset];
    renderSettings();
  }));
  elements.limit.addEventListener("change", () => setLimit(elements.limit.value));
  elements.limit.addEventListener("keydown", (event) => { if (event.key === "Enter") { setLimit(elements.limit.value); elements.limit.blur(); } });
  addEventListener("jasonce:shot", registerShot);
  addEventListener("hashchange", collapse);
  addEventListener("resize", () => { if (state.phase === "play" && state.startedAt) { elements.arena.replaceChildren(); state.targets = []; fillTargets(); } });
  document.addEventListener("visibilitychange", () => { if (document.hidden && state.phase === "play" && state.startedAt) finish(); });
  renderSettings();
}
