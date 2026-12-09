const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const lerp = (from, to, amount) => from + (to - from) * amount;
const hashString = (text) => {
  let hash = 2166136261;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
};
const seeded = (seed) => {
  const value = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return value - Math.floor(value);
};

// Cursor and recoil --------------------------------------------------------
const cursor = document.querySelector("#cursor");
const cursorMode = document.querySelector("#cursorMode");
const finePointer = matchMedia("(pointer: fine)").matches;
const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
const pointer = {
  x: innerWidth / 2,
  y: innerHeight / 2,
  visualX: innerWidth / 2,
  visualY: innerHeight / 2,
  recoilX: 0,
  recoilY: 0,
  recoilTargetX: 0,
  recoilTargetY: 0,
  firing: false,
  shots: 0,
  yawDirection: 1,
  yawStartedAt: 0,
  horizontalRecoil: 0,
  recoveryStartedAt: 0,
  recoveryFromX: 0,
  recoveryFromY: 0,
  mode: "track",
};

const VANDAL = Object.freeze({
  roundsPerSecond: 9.75,
  shotInterval: (1000 / 9.75) * 1.2,
  recoveryTime: 375,
  protectedBullets: 6,
  yawSwitchTime: 600,
  yawSwitchChance: 0.10,
});

let cursorFrame = 0;
function requestCursorFrame() {
  if (!cursorFrame && !document.hidden && document.body.classList.contains("cursor-enabled")) {
    cursorFrame = requestAnimationFrame(animateCursor);
  }
}

if (finePointer && !reduceMotion) {
  document.body.classList.add("cursor-enabled");
  addEventListener("pointermove", (event) => {
    if (pointer.firing && (event.buttons & 1) === 0) stopFiring();
    pointer.x = event.clientX;
    pointer.y = event.clientY;
    requestCursorFrame();
    cursor.classList.remove("cursor--hidden");
    const target = event.target.closest("[data-cursor]");
    setCursorMode(target?.dataset.cursor || "track");
  }, { passive: true });
  addEventListener("mouseout", (event) => {
    if (!event.relatedTarget) cursor.classList.add("cursor--hidden");
  });
}

function setCursorMode(mode) {
  if (mode === pointer.mode) return;
  pointer.mode = mode;
  cursor.dataset.mode = mode;
  cursorMode.textContent = ({ track: "TRACK", select: "SELECT", inspect: "OPEN", field: "FIELD" })[mode] || "TRACK";
}

function animateCursor() {
  cursorFrame = 0;
  if (!document.body.classList.contains("cursor-enabled") || document.hidden) return;
  const now = performance.now();
  if (!pointer.firing && pointer.recoveryStartedAt) {
    const progress = clamp((now - pointer.recoveryStartedAt) / VANDAL.recoveryTime, 0, 1);
    const remaining = Math.pow(1 - progress, 3);
    pointer.recoilTargetX = pointer.recoveryFromX * remaining;
    pointer.recoilTargetY = pointer.recoveryFromY * remaining;
    if (progress >= 1) {
      pointer.recoveryStartedAt = 0;
      pointer.recoilTargetX = 0;
      pointer.recoilTargetY = 0;
      pointer.recoilX = 0;
      pointer.recoilY = 0;
      pointer.shots = 0;
      pointer.horizontalRecoil = 0;
      pointer.yawStartedAt = 0;
    }
  }
  pointer.visualX = lerp(pointer.visualX, pointer.x, 0.24);
  pointer.visualY = lerp(pointer.visualY, pointer.y, 0.24);
  pointer.recoilX = lerp(pointer.recoilX, pointer.recoilTargetX, pointer.firing ? 0.44 : 0.3);
  pointer.recoilY = lerp(pointer.recoilY, pointer.recoilTargetY, pointer.firing ? 0.44 : 0.3);
  const travelAngle = Math.atan2(pointer.y - pointer.visualY, pointer.x - pointer.visualX) * 180 / Math.PI;
  // The hit marker/crosshair is authoritative and moves without easing.
  // Only the decorative diamond trails behind it.
  const lagX = pointer.visualX - pointer.x + pointer.recoilX - pointer.recoilTargetX;
  const lagY = pointer.visualY - pointer.y + pointer.recoilY - pointer.recoilTargetY;
  cursor.style.setProperty("--rotate", `${45 + travelAngle * 0.16 + pointer.recoilX * 0.55}deg`);
  cursor.style.setProperty("--lag-x", `${lagX}px`);
  cursor.style.setProperty("--lag-y", `${lagY}px`);
  cursor.style.transform = `translate3d(${pointer.x - 27 + pointer.recoilTargetX}px,${pointer.y - 27 + pointer.recoilTargetY}px,0)`;
  if (pointer.firing || pointer.recoveryStartedAt || Math.abs(lagX) + Math.abs(lagY) > 0.08) requestCursorFrame();
}

let fireTimer = null;
let shotPulseTimer = null;
let confirmPulseTimer = null;
let lastShot = 0;
function canFire(target) {
  return document.body.dataset.route !== "knowledge" && !target.closest("a,button,input,label,summary,[role='button'],[data-cursor='field'],[data-cursor='select'],[data-cursor='inspect']");
}

addEventListener("pointerdown", (event) => {
  if (!finePointer || event.button !== 0) return;
  const interactive = event.target.closest("a,button,input,label,summary,[role='button'],[data-cursor='select'],[data-cursor='inspect']");
  if (!interactive) return;
  cursor.dataset.interactionCount = String(Number(cursor.dataset.interactionCount || 0) + 1);
  cursor.classList.remove("is-confirming");
  void cursor.offsetWidth;
  cursor.classList.add("is-confirming");
  clearTimeout(confirmPulseTimer);
  confirmPulseTimer = setTimeout(() => cursor.classList.remove("is-confirming"), 290);
}, true);

function resetVandalSpray() {
  pointer.shots = 0;
  pointer.yawDirection = Math.random() < 0.5 ? -1 : 1;
  pointer.yawStartedAt = 0;
  pointer.horizontalRecoil = 0;
}

function setVandalPulse(shot) {
  const protectedShot = shot <= VANDAL.protectedBullets;
  const pressure = protectedShot ? shot / VANDAL.protectedBullets : 1;
  cursor.style.setProperty("--shot-kick-x", `${protectedShot ? 0 : pointer.yawDirection * 2.2}px`);
  cursor.style.setProperty("--shot-kick-y", `${-2.2 - pressure * 2.4}px`);
  cursor.style.setProperty("--shot-kick-rotate", `${protectedShot ? -2.5 - pressure * 2 : pointer.yawDirection * 5}deg`);
  cursor.style.setProperty("--shot-diamond-scale", `${1.24 + pressure * 0.34}`);
  cursor.style.setProperty("--shot-cross-scale", `${1.18 + pressure * 0.28}`);
  cursor.style.setProperty("--shot-line-thickness", `${2.05 + pressure * 0.55}px`);
  cursor.style.setProperty("--shot-dot-scale", `${1.35 + pressure * 0.45}`);
}

function applyVandalRecoil(now) {
  pointer.shots += 1;
  const shot = pointer.shots;
  const verticalCurve = [0, 0, -1.7, -5.8, -10.8, -16.8, -23.4];
  const triangularNoise = () => Math.random() + Math.random() - 1;

  if (shot <= VANDAL.protectedBullets) {
    const horizontalNoise = shot <= 2 ? triangularNoise() * 0.14 : triangularNoise() * (0.75 + shot * 0.34);
    const verticalNoise = shot <= 2 ? 0 : triangularNoise() * (0.28 + shot * 0.09);
    pointer.recoilTargetX = horizontalNoise;
    pointer.recoilTargetY = verticalCurve[shot] + verticalNoise;
  } else {
    if (!pointer.yawStartedAt) pointer.yawStartedAt = now;
    const yawAge = now - pointer.yawStartedAt;
    if (yawAge >= VANDAL.yawSwitchTime && Math.random() < VANDAL.yawSwitchChance) {
      pointer.yawDirection *= -1;
      pointer.yawStartedAt = now;
    }

    const sustainedShot = shot - VANDAL.protectedBullets;
    const lateralStep = 1.15 + Math.min(sustainedShot, 8) * 0.11;
    const trajectoryNoise = triangularNoise() * (1.85 + Math.min(sustainedShot, 10) * 0.16);
    pointer.horizontalRecoil += pointer.yawDirection * lateralStep + trajectoryNoise * 0.38;
    if (Math.abs(pointer.horizontalRecoil) >= 18) {
      pointer.horizontalRecoil = clamp(pointer.horizontalRecoil, -18, 18);
      pointer.yawDirection *= -1;
      pointer.yawStartedAt = now;
    }
    pointer.recoilTargetX = pointer.horizontalRecoil + trajectoryNoise;
    pointer.recoilTargetY = -25.8 - Math.min(4.4, sustainedShot * 0.34)
      + Math.sin(sustainedShot * 0.9) * 0.7
      + triangularNoise() * (1.15 + Math.min(sustainedShot, 10) * 0.1);
  }

  setVandalPulse(shot);
  return shot;
}

function shoot(x = pointer.x, y = pointer.y) {
  const now = performance.now();
  if (lastShot && now - lastShot < VANDAL.shotInterval * 0.82) return false;
  if (!pointer.firing && lastShot && now - lastShot >= VANDAL.recoveryTime) resetVandalSpray();
  lastShot = now;
  cursor.dataset.shotCount = String(Number(cursor.dataset.shotCount || 0) + 1);
  const shot = applyVandalRecoil(now);
  requestCursorFrame();
  cursor.classList.remove("is-shot");
  void cursor.offsetWidth;
  cursor.classList.add("is-shot");
  clearTimeout(shotPulseTimer);
  shotPulseTimer = setTimeout(() => cursor.classList.remove("is-shot"), VANDAL.shotInterval * 0.92);

  const impact = document.createElement("span");
  impact.className = "impact";
  const spreadNoise = () => Math.random() + Math.random() - 1;
  const spread = shot <= 2 ? 0.2 : shot <= VANDAL.protectedBullets
    ? 0.8 + shot * 0.18
    : 3.1 + Math.min(shot - VANDAL.protectedBullets, 10) * 0.32;
  const ballisticX = spreadNoise() * spread;
  const ballisticY = spreadNoise() * spread * (shot > VANDAL.protectedBullets ? 0.78 : 0.48);
  const hitX = x + pointer.recoilTargetX + ballisticX;
  const hitY = y + pointer.recoilTargetY + ballisticY;
  impact.style.left = `${hitX - 3}px`;
  impact.style.top = `${hitY - 3}px`;
  document.body.append(impact);
  setTimeout(() => impact.remove(), 520);
  flowImpulse(hitX, hitY, 48 + Math.min(shot, 12) * 3.4);
  dispatchEvent(new CustomEvent("jasonce:shot", { detail: {
    x: hitX, y: hitY, pointerX: x, pointerY: y, shot,
    recoilX: pointer.recoilTargetX, recoilY: pointer.recoilTargetY,
  } }));
  return true;
}

function queueVandalShot() {
  if (!pointer.firing) return;
  const delay = Math.max(0, VANDAL.shotInterval - (performance.now() - lastShot));
  fireTimer = setTimeout(() => {
    if (!pointer.firing) return;
    shoot(pointer.x, pointer.y);
    queueVandalShot();
  }, delay);
}

function stopFiring() {
  const wasFiring = pointer.firing;
  pointer.firing = false;
  clearTimeout(fireTimer);
  fireTimer = null;
  clearTimeout(shotPulseTimer);
  shotPulseTimer = null;
  cursor.classList.remove("is-firing", "is-shot");
  if (wasFiring) {
    pointer.recoveryStartedAt = performance.now();
    requestCursorFrame();
    pointer.recoveryFromX = pointer.recoilTargetX;
    pointer.recoveryFromY = pointer.recoilTargetY;
  }
}

addEventListener("pointerdown", (event) => {
  if (!finePointer || event.button !== 0 || !canFire(event.target)) return;
  stopFiring();
  const now = performance.now();
  if (!lastShot || now - lastShot >= VANDAL.recoveryTime) resetVandalSpray();
  pointer.recoveryStartedAt = 0;
  pointer.firing = true;
  cursor.classList.add("is-firing");
  shoot(event.clientX, event.clientY);
  queueVandalShot();
});
addEventListener("pointerup", stopFiring, true);
addEventListener("pointercancel", stopFiring, true);
addEventListener("blur", stopFiring);
addEventListener("pagehide", stopFiring);
document.addEventListener("visibilitychange", () => { if (document.hidden) stopFiring(); });

// Masthead galaxy ----------------------------------------------------------
const flowCanvas = document.querySelector("#flowCanvas");
const flowContext = flowCanvas.getContext("2d");
const flowMotionPreference = matchMedia("(prefers-reduced-motion: reduce)");
const flowPointer = { active: false, x: 0, y: 0, trailX: 0, trailY: 0, weight: 0 };
let flowNodes = [];
let flowParallaxX = 0;
let flowParallaxY = 0;
let flowFrame = 0;
let flowIdleTimer = 0;
let flowActiveUntil = 0;
let flowLastTime = 0;

function requestFlowFrame() {
  if (!flowFrame && !document.hidden && document.body.dataset.route !== "knowledge") flowFrame = requestAnimationFrame(drawFlow);
}

function resizeFlow() {
  const ratio = Math.min(devicePixelRatio || 1, 1);
  const rect = flowCanvas.getBoundingClientRect();
  flowCanvas.width = Math.round(rect.width * ratio);
  flowCanvas.height = Math.round(rect.height * ratio);
  flowContext.setTransform(ratio, 0, 0, ratio, 0, 0);
  const count = clamp(Math.round(rect.width / 8), 140, 220);
  flowCanvas.dataset.nodeCount = String(count);
  flowNodes = Array.from({ length: count }, (_, index) => {
    const x = seeded(index * 7 + 11) * rect.width;
    const y = seeded(index * 13 + 77) * rect.height;
    return { x, y, ax: x, ay: y, vx: 0, vy: 0, size: index % 13 === 0 ? 2.8 : 1.2, type: index % 5 };
  });
  flowLastTime = 0;
  requestFlowFrame();
}

function flowImpulse(clientX, clientY, strength) {
  if (flowMotionPreference.matches) return;
  const rect = flowCanvas.getBoundingClientRect();
  const x = clientX - rect.left;
  const y = clientY - rect.top;
  if (y < 0 || y > rect.height) return;
  flowNodes.forEach((node) => {
    const dx = node.x - x;
    const dy = node.y - y;
    const distance = Math.max(25, Math.hypot(dx, dy));
    if (distance < 250) {
      node.vx += dx / distance * strength / distance * 8;
      node.vy += dy / distance * strength / distance * 8;
    }
  });
}

function drawFlow(time) {
  flowFrame = 0;
  if (document.hidden || document.body.dataset.route === "knowledge") {
    flowLastTime = 0;
    return;
  }
  const staticFlow = flowMotionPreference.matches;
  const elapsed = flowLastTime ? clamp(time - flowLastTime, 0, 34) : 1000 / 60;
  const step = elapsed / (1000 / 60);
  flowLastTime = time;
  const rect = flowCanvas.getBoundingClientRect();
  flowContext.clearRect(0, 0, rect.width, rect.height);
  const mouseX = flowPointer.x - rect.left;
  const mouseY = flowPointer.y - rect.top;
  const engaged = !staticFlow && flowPointer.active && mouseX >= 0 && mouseX <= rect.width && mouseY >= 0 && mouseY <= rect.height;
  const easing = 1 - Math.exp(-elapsed / 210);
  flowPointer.weight = staticFlow ? 0 : lerp(flowPointer.weight, engaged ? 1 : 0, easing);
  flowPointer.trailX = lerp(flowPointer.trailX, flowPointer.x, 1 - Math.exp(-elapsed / 150));
  flowPointer.trailY = lerp(flowPointer.trailY, flowPointer.y, 1 - Math.exp(-elapsed / 150));
  const trailX = flowPointer.trailX - rect.left;
  const trailY = flowPointer.trailY - rect.top;
  const wakeX = clamp(mouseX - trailX, -68, 68) * flowPointer.weight;
  const wakeY = clamp(mouseY - trailY, -68, 68) * flowPointer.weight;
  const parallaxTargetX = engaged ? (mouseX / Math.max(1, rect.width) - .5) * 104 : 0;
  const parallaxTargetY = engaged ? (mouseY / Math.max(1, rect.height) - .5) * 72 : 0;
  flowParallaxX = staticFlow ? 0 : lerp(flowParallaxX, parallaxTargetX, easing);
  flowParallaxY = staticFlow ? 0 : lerp(flowParallaxY, parallaxTargetY, easing);
  flowCanvas.dataset.parallax = `${flowParallaxX.toFixed(1)},${flowParallaxY.toFixed(1)}`;
  const damping = .97 ** step;
  if (!staticFlow) for (const node of flowNodes) {
    const depth = 0.32 + node.type * 0.12;
    node.vx += ((node.ax + flowParallaxX * depth - node.x) * .0024 + Math.cos(time * .00035 + node.ay) * .003) * step;
    node.vy += ((node.ay + flowParallaxY * depth - node.y) * .0024 + Math.sin(time * .0004 + node.ax) * .003) * step;
    if (flowPointer.weight > .015) {
      const dx = mouseX - node.x;
      const dy = mouseY - node.y;
      const distance = Math.max(35, Math.hypot(dx, dy));
      if (distance < 320) {
        const gazePull = (1 - distance / 320) * .042 * flowPointer.weight * step;
        node.vx += (dx - dy * .38) / distance * gazePull;
        node.vy += (dy + dx * .38) / distance * gazePull;
      }
      const falloff = Math.max(0, 1 - Math.hypot(node.x - trailX, node.y - trailY) / 245);
      const wake = falloff * falloff * depth * .0032 * step;
      node.vx += (wakeX - wakeY * .2) * wake;
      node.vy += (wakeY + wakeX * .2) * wake;
    }
    node.vx *= damping;
    node.vy *= damping;
    node.x += node.vx * step;
    node.y += node.vy * step;
  }

  for (let index = 0; index < flowNodes.length; index += 1) {
    const first = flowNodes[index];
    for (let next = index + 1; next < flowNodes.length; next += 1) {
      const second = flowNodes[next];
      const dx = first.x - second.x;
      const dy = first.y - second.y;
      const squared = dx * dx + dy * dy;
      if (squared > 124 * 124) continue;
      const distance = Math.sqrt(squared);
      flowContext.strokeStyle = `rgba(120,190,208,${(1 - distance / 124) * 0.36})`;
      flowContext.lineWidth = 0.72;
      flowContext.beginPath();
      flowContext.moveTo(first.x, first.y);
      flowContext.lineTo(second.x, second.y);
      flowContext.stroke();
    }
  }
  if (flowPointer.weight > .015) {
    const glow = flowContext.createRadialGradient(trailX, trailY, 0, trailX, trailY, 190);
    glow.addColorStop(0, `rgba(120,190,208,${flowPointer.weight * .09})`);
    glow.addColorStop(1, "rgba(120,190,208,0)");
    flowContext.fillStyle = glow;
    flowContext.fillRect(trailX - 190, trailY - 190, 380, 380);
    flowNodes.forEach((node) => {
      const distance = Math.hypot(node.x - mouseX, node.y - mouseY);
      if (distance > 210) return;
      flowContext.strokeStyle = `rgba(199,218,225,${(1 - distance / 210) * .15 * flowPointer.weight})`;
      flowContext.lineWidth = 0.55;
      flowContext.beginPath();
      flowContext.moveTo(mouseX, mouseY);
      flowContext.lineTo(node.x, node.y);
      flowContext.stroke();
    });
  }
  flowNodes.forEach((node) => {
    flowContext.fillStyle = node.type === 0 ? "rgba(199,139,89,.9)" : "rgba(120,190,208,.82)";
    flowContext.beginPath();
    flowContext.arc(node.x, node.y, node.size, 0, Math.PI * 2);
    flowContext.fill();
  });
  if (!staticFlow) {
    clearTimeout(flowIdleTimer);
    if (time < flowActiveUntil) requestFlowFrame();
    else flowIdleTimer = setTimeout(requestFlowFrame, 24);
  }
}

function releaseFlowPointer() {
  flowPointer.active = false;
}

addEventListener("pointermove", (event) => {
  if (flowMotionPreference.matches || event.pointerType === "touch") return;
  if (!flowPointer.active) {
    flowPointer.trailX = event.clientX;
    flowPointer.trailY = event.clientY;
  }
  flowActiveUntil = performance.now() + 300;
  clearTimeout(flowIdleTimer);
  requestFlowFrame();
  flowPointer.active = true;
  flowPointer.x = event.clientX;
  flowPointer.y = event.clientY;
}, { passive: true });
document.documentElement.addEventListener("pointerleave", releaseFlowPointer);
addEventListener("blur", releaseFlowPointer);
flowMotionPreference.addEventListener("change", () => {
  releaseFlowPointer();
  resizeFlow();
});
document.addEventListener("visibilitychange", () => {
  if (document.hidden) {
    releaseFlowPointer();
    clearTimeout(flowIdleTimer);
    cancelAnimationFrame(flowFrame);
    flowFrame = 0;
    flowLastTime = 0;
  } else requestFlowFrame();
});
resizeFlow();

// Route system -------------------------------------------------------------
const routes = ["overview", "projects", "notes", "about", "knowledge", "atlas"];
const pages = [...document.querySelectorAll("[data-page]")];
const routeLinks = [...document.querySelectorAll("[data-route-link]")];
const routeTrack = document.querySelector("#routeTrack");
const routeProgress = document.querySelector("#routeProgress");
let activeRoute = "overview";
let routeTransitionTimer = null;
let routeProgressFrame = 0;
let routeLiftToken = 0;

function animateScrollTo(target, duration = 420) {
  if (Math.abs(target - scrollY) < 2) return Promise.resolve();
  if (reduceMotion) {
    scrollTo({ top: target, behavior: "instant" });
    return Promise.resolve();
  }
  const start = scrollY;
  const distance = target - start;
  const startedAt = performance.now();
  const token = ++routeLiftToken;
  return new Promise((resolve) => {
    function step(now) {
      if (token !== routeLiftToken) return resolve();
      const t = clamp((now - startedAt) / duration, 0, 1);
      const c = 1.12;
      const eased = 1 + (c + 1) * (t - 1) ** 3 + c * (t - 1) ** 2;
      scrollTo({ top: start + distance * eased, behavior: "instant" });
      if (t < 1) requestAnimationFrame(step);
      else resolve();
    }
    requestAnimationFrame(step);
  });
}

document.addEventListener("click", async (event) => {
  if (event.defaultPrevented) return;
  const link = event.target.closest("a[href^='#/']");
  if (!link) return;
  const nextRoute = link.getAttribute("href").replace(/^#\/?/, "").split("/")[0];
  if (!routes.includes(nextRoute) || nextRoute === activeRoute || scrollY <= 4) return;
  event.preventDefault();
  document.body.classList.add("is-route-lifting");
  await animateScrollTo(0);
  document.body.classList.remove("is-route-lifting");
  location.hash = link.hash;
});

function updateRouteProgress() {
  routeProgressFrame = 0;
  const maximum = Math.max(0, document.documentElement.scrollHeight - innerHeight);
  const progress = activeRoute === "atlas" || maximum < 2 ? 1 : clamp(scrollY / maximum, 0, 1);
  const percent = Math.round(progress * 100);
  routeProgress.textContent = `${percent}%`;
  routeTrack.style.transform = `scaleX(${progress})`;
  routeTrack.parentElement.setAttribute("aria-label", `Page progress ${percent}%`);
}

function getRoute() {
  const value = location.hash.replace(/^#\/?/, "").split("/")[0];
  return routes.includes(value) ? value : "overview";
}

function getRawRoute() {
  return location.hash.replace(/^#\/?/, "").split("/")[0];
}

function renderRoute() {
  const nextRoute = getRoute();
  // The reader owns scroll restoration while switching documents and anchors.
  const readerOwnsScroll = nextRoute === activeRoute && ["knowledge", "notes"].includes(nextRoute)
    && /^#\/(knowledge|notes)\/.+/.test(location.hash);
  const previousPage = pages.find((page) => page.classList.contains("is-active"));
  const nextPage = pages.find((page) => page.dataset.page === nextRoute);
  const mastheadHeight = document.querySelector(".masthead").offsetHeight;
  activeRoute = nextRoute;
  clearTimeout(routeTransitionTimer);
  pages.forEach((page) => page.classList.remove("is-leaving"));
  if (previousPage && previousPage !== nextPage) {
    previousPage.classList.remove("is-active");
    previousPage.classList.add("is-leaving");
    previousPage.setAttribute("inert", "");
    routeTransitionTimer = setTimeout(() => previousPage.classList.remove("is-leaving"), 240);
  }
  pages.forEach((page) => {
    const active = page === nextPage;
    if (active) {
      page.scrollTop = 0;
      page.classList.add("is-active");
      page.removeAttribute("inert");
    } else if (page !== previousPage) {
      page.classList.remove("is-active");
      page.setAttribute("inert", "");
    }
  });
  routeLinks.forEach((link) => link.classList.toggle("is-active", link.dataset.routeLink === activeRoute));
  document.body.dataset.route = activeRoute;
  document.body.classList.toggle("cursor-enabled", finePointer && !reduceMotion && activeRoute !== "knowledge");
  if (activeRoute === "knowledge") stopFiring();
  else requestFlowFrame();
  document.title = `${activeRoute[0].toUpperCase()}${activeRoute.slice(1)} | Jasonce`;
  requestAnimationFrame(() => {
    if (!readerOwnsScroll) scrollTo({ top: 0, behavior: "instant" });
    requestAnimationFrame(updateRouteProgress);
  });
  if (activeRoute === "atlas") activateAtlas();
}
addEventListener("hashchange", renderRoute);
if (!location.hash || !routes.includes(getRawRoute())) history.replaceState(null, "", "#/overview");

const masthead = document.querySelector(".masthead");
let heroScrollFrame = 0;
function updateHeroExit() {
  heroScrollFrame = 0;
  const progress = clamp(scrollY / Math.max(1, masthead.offsetHeight), 0, 1);
  masthead.style.setProperty("--hero-exit", progress.toFixed(3));
}
addEventListener("scroll", () => {
  if (!heroScrollFrame) heroScrollFrame = requestAnimationFrame(updateHeroExit);
  if (!routeProgressFrame) routeProgressFrame = requestAnimationFrame(updateRouteProgress);
}, { passive: true });
updateHeroExit();
updateRouteProgress();

// Obsidian gravity atlas ---------------------------------------------------
const atlasCanvas = document.querySelector("#atlasCanvas");
const atlasContext = atlasCanvas.getContext("2d");
const atlasLoading = document.querySelector("#atlasLoading");
const atlasTooltip = document.querySelector("#atlasTooltip");
const graphStats = document.querySelector("#graphStats");
const graphSearch = document.querySelector("#graphSearch");
const showLabels = document.querySelector("#showLabels");
const showUnresolved = document.querySelector("#showUnresolved");
const showOrphans = document.querySelector("#showOrphans");
const showArrows = document.querySelector("#showArrows");
const graphPreset = {
  showArrow: false,
  textFadeMultiplier: -0.2,
  nodeSizeMultiplier: 1,
  lineSizeMultiplier: 1,
  centerStrength: 0.5,
  repelStrength: 2,
  linkStrength: 0.6,
  linkDistance: 200,
};

const graph = {
  loaded: false,
  loading: false,
  nodes: [],
  links: [],
  nodeById: new Map(),
  alpha: 1,
  frame: 0,
  hovered: null,
  dragged: null,
  panning: false,
  lastX: 0,
  lastY: 0,
  panX: 0,
  panY: 0,
  zoom: 0.18,
  search: "",
  settings: {
    ...graphPreset,
  },
  defaults: {},
  sourcePayload: null,
};
window.__jasonceGraph = graph;

function resizeAtlas() {
  const ratio = Math.min(devicePixelRatio || 1, 2);
  const rect = atlasCanvas.getBoundingClientRect();
  if (!rect.width || !rect.height) return rect;
  const width = Math.round(rect.width * ratio);
  const height = Math.round(rect.height * ratio);
  if (atlasCanvas.width !== width || atlasCanvas.height !== height) {
    atlasCanvas.width = width;
    atlasCanvas.height = height;
    atlasContext.setTransform(ratio, 0, 0, ratio, 0, 0);
  }
  return rect;
}

let atlasFrame = 0;
function requestAtlasFrame() {
  if (!atlasFrame && activeRoute === "atlas" && !document.hidden) atlasFrame = requestAnimationFrame(drawAtlas);
}

async function activateAtlas() {
  requestAtlasFrame();
  if (graph.loaded || graph.loading) return;
  graph.loading = true;
  try {
    const publicView = document.querySelector('meta[name="jasonce-data-mode"]')?.content === "public";
    const response = await fetch(publicView ? "/api/graph.json" : "/api/graph", { cache: "no-store" });
    const payload = await response.json();
    if (!response.ok || payload.error) throw new Error(payload.error || "Graph request failed");
    buildGraph(payload);
    atlasLoading.classList.add("is-hidden");
    const nodeCount = graph.nodes.reduce((count, node) => count + (node.resolved ? 1 : 0), 0);
    graphStats.textContent = `${payload.vaultName} / ${nodeCount} notes / ${graph.links.length} links`;
    graph.loaded = true;
    requestAtlasFrame();
  } catch (error) {
    atlasLoading.textContent = `GRAPH ERROR / ${error.message}`;
    graphStats.textContent = "Vault graph unavailable";
  } finally {
    graph.loading = false;
  }
}

function buildGraph(payload) {
  graph.sourcePayload = payload;
  graph.settings = { ...graph.settings, ...payload.settings, ...graphPreset };
  graph.defaults = { ...graph.settings };
  const degrees = new Map(payload.nodes.map((node) => [node.id, 0]));
  payload.links.forEach(({ source, target }) => {
    degrees.set(source, (degrees.get(source) || 0) + 1);
    degrees.set(target, (degrees.get(target) || 0) + 1);
  });

  const nodeSource = new Map(payload.nodes.map((node) => [node.id, node]));
  const baseGroup = (node) => {
    const parts = node.id.split("/");
    if (parts[0] === "10-Knowledge" && parts.length > 3) return parts.slice(0, 3).join("/");
    return node.group;
  };
  const unresolvedGroups = new Map();
  payload.links.forEach(({ source, target }) => {
    const sourceNode = nodeSource.get(source);
    const targetNode = nodeSource.get(target);
    if (sourceNode?.resolved && targetNode && !targetNode.resolved && !unresolvedGroups.has(target)) {
      unresolvedGroups.set(target, baseGroup(sourceNode));
    }
  });
  const layoutGroup = (node) => node.resolved ? baseGroup(node) : unresolvedGroups.get(node.id) || "Unresolved";
  const grouped = new Map();
  payload.nodes.forEach((node) => {
    const name = layoutGroup(node);
    if (!grouped.has(name)) grouped.set(name, []);
    grouped.get(name).push(node);
  });
  const clusters = [...grouped.entries()]
    .map(([name, nodes]) => ({ name, nodes, radius: 90 + Math.sqrt(nodes.length) * 18 }))
    .sort((first, second) => second.nodes.length - first.nodes.length);
  const placed = [];
  clusters.forEach((cluster, index) => {
    if (index === 0) {
      cluster.x = 0;
      cluster.y = 0;
    } else {
      let turn = index * 0.52;
      let attempts = 0;
      do {
        const ring = 140 + turn * 65;
        cluster.x = Math.cos(turn * 2.399963) * ring;
        cluster.y = Math.sin(turn * 2.399963) * ring;
        turn += 0.16;
        attempts += 1;
      } while (attempts < 900 && placed.some((other) => Math.hypot(cluster.x - other.x, cluster.y - other.y) < cluster.radius + other.radius + 90));
    }
    placed.push(cluster);
  });
  const clusterByName = new Map(clusters.map((cluster, index) => [cluster.name, { ...cluster, index }]));
  const localIndex = new Map();
  clusters.forEach((cluster) => {
    [...cluster.nodes]
      .sort((first, second) => (degrees.get(second.id) || 0) - (degrees.get(first.id) || 0))
      .forEach((node, index) => localIndex.set(node.id, index));
  });

  const clusterPalette = ["#8fc4d2", "#c79a72", "#aab7c3", "#789caf", "#b0a3cb", "#72aab8", "#b18d73", "#93a9bc"];
  graph.nodes = payload.nodes.map((node, index) => {
    const seed = hashString(node.id);
    const groupName = layoutGroup(node);
    const cluster = clusterByName.get(groupName);
    const place = localIndex.get(node.id) || 0;
    const angle = place * 2.399963 + seeded(seed) * 0.35;
    const radius = place === 0 ? 0 : 22 + Math.sqrt(place) * 17;
    const x = cluster.x + Math.cos(angle) * radius;
    const y = cluster.y + Math.sin(angle) * radius;
    const degree = degrees.get(node.id) || 0;
    return {
      ...node,
      index,
      layoutGroup: groupName,
      x,
      y,
      anchorX: x,
      anchorY: y,
      vx: 0,
      vy: 0,
      degree,
      mass: 1 + Math.sqrt(degree) * 0.62,
      radius: clamp(2.2 + Math.sqrt(degree) * 0.9, 2.2, 12),
      color: node.resolved ? clusterPalette[cluster.index % clusterPalette.length] : "#9b72e8",
    };
  });
  graph.nodeById = new Map(graph.nodes.map((node) => [node.id, node]));
  graph.links = payload.links.map((link) => {
    const source = graph.nodeById.get(link.source);
    const target = graph.nodeById.get(link.target);
    if (!source || !target) return null;
    const leaf = Math.min(source.degree, target.degree) <= 1;
    const sameCluster = source.layoutGroup === target.layoutGroup;
    return { source, target, restScale: leaf ? 0.32 : sameCluster ? 0.55 : 1.15 };
  }).filter(Boolean);
  applySettingsToControls();
  fitGraph();
  graph.alpha = 1;
  requestAtlasFrame();
}

function isVisibleNode(node) {
  if (!showUnresolved.checked && !node.resolved) return false;
  if (!showOrphans.checked && node.degree === 0) return false;
  return true;
}

function simulateGraph() {
  if (!graph.loaded || activeRoute !== "atlas" || graph.alpha < 0.002) return;
  const alpha = graph.alpha;
  const centerStrength = graph.settings.centerStrength;
  const centerForce = centerStrength * 0.00055 * alpha;
  const centerScale = 1.3 - centerStrength * 0.9;
  const anchorForce = 0.0011 * alpha;
  const linkForce = graph.settings.linkStrength * 0.0016 * alpha;
  const desiredDistance = graph.settings.linkDistance;

  graph.links.forEach(({ source, target, restScale }) => {
    if (!isVisibleNode(source) || !isVisibleNode(target)) return;
    const dx = target.x - source.x;
    const dy = target.y - source.y;
    const distance = Math.max(1, Math.hypot(dx, dy));
    const pull = (distance - desiredDistance * restScale) * linkForce;
    const fx = dx / distance * pull;
    const fy = dy / distance * pull;
    source.vx += fx / source.mass;
    source.vy += fy / source.mass;
    target.vx -= fx / target.mass;
    target.vy -= fy / target.mass;
  });

  const cellSize = Math.max(72, desiredDistance * 0.58);
  const cells = new Map();
  graph.nodes.forEach((node) => {
    if (!isVisibleNode(node)) return;
    const key = `${Math.floor(node.x / cellSize)},${Math.floor(node.y / cellSize)}`;
    if (!cells.has(key)) cells.set(key, []);
    cells.get(key).push(node);
  });
  const repel = graph.settings.repelStrength * 1.35 * alpha;
  graph.nodes.forEach((node) => {
    if (!isVisibleNode(node) || node === graph.dragged) return;
    const cx = Math.floor(node.x / cellSize);
    const cy = Math.floor(node.y / cellSize);
    for (let ox = -1; ox <= 1; ox += 1) {
      for (let oy = -1; oy <= 1; oy += 1) {
        const neighbours = cells.get(`${cx + ox},${cy + oy}`) || [];
        neighbours.forEach((other) => {
          if (other === node) return;
          const dx = node.x - other.x;
          const dy = node.y - other.y;
          const minimum = (node.radius + other.radius) * graph.settings.nodeSizeMultiplier * 1.6;
          const distanceSq = Math.max(minimum * minimum, dx * dx + dy * dy);
          if (distanceSq > cellSize * cellSize * 2.5) return;
          const force = repel / distanceSq;
          node.vx += dx * force / node.mass;
          node.vy += dy * force / node.mass;
        });
      }
    }
    node.vx += -node.x * centerForce + (node.anchorX * centerScale - node.x) * anchorForce;
    node.vy += -node.y * centerForce + (node.anchorY * centerScale - node.y) * anchorForce;
    node.vx *= 0.86;
    node.vy *= 0.86;
    node.x += node.vx;
    node.y += node.vy;
  });
  graph.alpha *= 0.996;
  graph.frame += 1;
}

function worldToScreen(node, rect) {
  return { x: rect.width / 2 + graph.panX + node.x * graph.zoom, y: rect.height / 2 + graph.panY + node.y * graph.zoom };
}
function screenToWorld(x, y, rect) {
  return { x: (x - rect.width / 2 - graph.panX) / graph.zoom, y: (y - rect.height / 2 - graph.panY) / graph.zoom };
}

function drawAtlas() {
  atlasFrame = 0;
  if (activeRoute !== "atlas" || document.hidden) return;
  const rect = resizeAtlas();
  if (!rect.width || !rect.height) return;
  atlasContext.clearRect(0, 0, rect.width, rect.height);
  if (graph.loaded && activeRoute === "atlas") {
    simulateGraph();
    const search = graph.search.toLowerCase();
    atlasContext.lineWidth = Math.max(0.1, 0.65 * graph.settings.lineSizeMultiplier);
    graph.links.forEach(({ source, target }) => {
      if (!isVisibleNode(source) || !isVisibleNode(target)) return;
      const first = worldToScreen(source, rect);
      const second = worldToScreen(target, rect);
      if ((first.x < -30 && second.x < -30) || (first.y < -30 && second.y < -30) || (first.x > rect.width + 30 && second.x > rect.width + 30) || (first.y > rect.height + 30 && second.y > rect.height + 30)) return;
      atlasContext.strokeStyle = source.layoutGroup === target.layoutGroup ? "rgba(120,190,208,.22)" : "rgba(199,139,89,.17)";
      atlasContext.beginPath();
      atlasContext.moveTo(first.x, first.y);
      atlasContext.lineTo(second.x, second.y);
      atlasContext.stroke();
      if (showArrows.checked) {
        const angle = Math.atan2(second.y - first.y, second.x - first.x);
        const x = first.x + (second.x - first.x) * 0.72;
        const y = first.y + (second.y - first.y) * 0.72;
        const size = 3.2 + graph.settings.lineSizeMultiplier * 0.55;
        atlasContext.fillStyle = "rgba(190,190,190,.34)";
        atlasContext.beginPath();
        atlasContext.moveTo(x + Math.cos(angle) * size, y + Math.sin(angle) * size);
        atlasContext.lineTo(x + Math.cos(angle + 2.55) * size, y + Math.sin(angle + 2.55) * size);
        atlasContext.lineTo(x + Math.cos(angle - 2.55) * size, y + Math.sin(angle - 2.55) * size);
        atlasContext.closePath();
        atlasContext.fill();
      }
    });

    graph.nodes.forEach((node) => {
      if (!isVisibleNode(node)) return;
      const point = worldToScreen(node, rect);
      if (point.x < -25 || point.y < -25 || point.x > rect.width + 25 || point.y > rect.height + 25) return;
      const match = !search || node.label.toLowerCase().includes(search) || node.id.toLowerCase().includes(search);
      const hovered = node === graph.hovered;
      const radius = Math.max(0.62, node.radius * graph.settings.nodeSizeMultiplier * 0.62 * Math.sqrt(graph.zoom * 3.8)) + (hovered ? 2 : 0);
      atlasContext.globalAlpha = match ? 0.92 : 0.12;
      atlasContext.fillStyle = hovered ? "#e8e3d9" : (search && match) ? "#c78b59" : node.color;
      atlasContext.shadowColor = atlasContext.fillStyle;
      atlasContext.shadowBlur = hovered ? 14 : node.degree > 12 ? 5 : 0;
      atlasContext.beginPath();
      atlasContext.arc(point.x, point.y, radius, 0, Math.PI * 2);
      atlasContext.fill();
      atlasContext.shadowBlur = 0;
      atlasContext.globalAlpha = 1;
      if (showLabels.checked || hovered || (search && match)) {
        const textAlpha = hovered ? 1 : clamp(0.58 + graph.settings.textFadeMultiplier * 0.14 + graph.zoom * 0.25, 0.08, 1);
        atlasContext.fillStyle = `rgba(235,235,235,${textAlpha})`;
        atlasContext.font = `${hovered ? 600 : 500} 10px "Cascadia Code",monospace`;
        atlasContext.fillText(node.label, point.x + radius + 5, point.y + 3);
      }
    });
  }
  if (graph.loaded && graph.alpha >= 0.002) requestAtlasFrame();
}
document.addEventListener("visibilitychange", requestAtlasFrame);
new ResizeObserver(requestAtlasFrame).observe(atlasCanvas);

function nodeAt(clientX, clientY) {
  if (!graph.loaded) return null;
  const rect = atlasCanvas.getBoundingClientRect();
  const x = clientX - rect.left;
  const y = clientY - rect.top;
  let closest = null;
  let best = 18;
  graph.nodes.forEach((node) => {
    if (!isVisibleNode(node)) return;
    const point = worldToScreen(node, rect);
    const distance = Math.hypot(point.x - x, point.y - y);
    if (distance < best) {
      best = distance;
      closest = node;
    }
  });
  return closest;
}

atlasCanvas.addEventListener("pointerdown", (event) => {
  const node = nodeAt(event.clientX, event.clientY);
  if (node) graph.dragged = node;
  else graph.panning = true;
  graph.lastX = event.clientX;
  graph.lastY = event.clientY;
  atlasCanvas.setPointerCapture(event.pointerId);
});
atlasCanvas.addEventListener("pointermove", (event) => {
  requestAtlasFrame();
  const rect = atlasCanvas.getBoundingClientRect();
  if (graph.dragged) {
    const world = screenToWorld(event.clientX - rect.left, event.clientY - rect.top, rect);
    graph.dragged.x = world.x;
    graph.dragged.y = world.y;
    graph.dragged.vx = 0;
    graph.dragged.vy = 0;
    graph.alpha = Math.max(graph.alpha, 0.15);
  } else if (graph.panning) {
    graph.panX += event.clientX - graph.lastX;
    graph.panY += event.clientY - graph.lastY;
  }
  graph.lastX = event.clientX;
  graph.lastY = event.clientY;
  graph.hovered = graph.dragged || nodeAt(event.clientX, event.clientY);
  if (graph.hovered) {
    atlasTooltip.style.display = "block";
    atlasTooltip.style.left = `${event.clientX - rect.left + 15}px`;
    atlasTooltip.style.top = `${event.clientY - rect.top + 15}px`;
    atlasTooltip.textContent = `${graph.hovered.label} · ${graph.hovered.degree} links`;
  } else atlasTooltip.style.display = "none";
});
atlasCanvas.addEventListener("pointerup", () => {
  graph.dragged = null;
  graph.panning = false;
});
atlasCanvas.addEventListener("click", (event) => {
  const node = nodeAt(event.clientX, event.clientY);
  if (node?.route) location.hash = node.route;
});
atlasCanvas.addEventListener("pointerleave", () => {
  requestAtlasFrame();
  if (!graph.dragged) graph.hovered = null;
  atlasTooltip.style.display = "none";
});
atlasCanvas.addEventListener("wheel", (event) => {
  requestAtlasFrame();
  event.preventDefault();
  const rect = atlasCanvas.getBoundingClientRect();
  const mouseX = event.clientX - rect.left;
  const mouseY = event.clientY - rect.top;
  const before = screenToWorld(mouseX, mouseY, rect);
  graph.zoom = clamp(graph.zoom * Math.exp(-event.deltaY * 0.001), 0.035, 2.5);
  const after = worldToScreen(before, rect);
  graph.panX += mouseX - after.x;
  graph.panY += mouseY - after.y;
}, { passive: false });

function fitGraph() {
  if (!graph.nodes.length) return;
  const rect = atlasCanvas.getBoundingClientRect();
  const resolved = graph.nodes.filter((node) => node.resolved);
  const xs = resolved.map((node) => node.x);
  const ys = resolved.map((node) => node.y);
  const width = Math.max(...xs) - Math.min(...xs) || 1;
  const height = Math.max(...ys) - Math.min(...ys) || 1;
  graph.zoom = clamp(Math.min(rect.width * 0.76 / width, rect.height * 0.88 / height), 0.035, 0.7);
  graph.panX = 0;
  graph.panY = 0;
}

const ranges = [
  ["textOpacity", "textOpacityValue", "textFadeMultiplier", 2, false],
  ["nodeSize", "nodeSizeValue", "nodeSizeMultiplier", 2, false],
  ["lineSize", "lineSizeValue", "lineSizeMultiplier", 2, false],
  ["centerStrength", "centerValue", "centerStrength", 2],
  ["repelStrength", "repelValue", "repelStrength", 2],
  ["linkStrength", "linkValue", "linkStrength", 2],
  ["linkDistance", "distanceValue", "linkDistance", 0],
];
ranges.forEach(([inputId, outputId, key, digits, reheats = true]) => {
  document.querySelector(`#${inputId}`).addEventListener("input", (event) => {
    graph.settings[key] = Number(event.target.value);
    document.querySelector(`#${outputId}`).textContent = graph.settings[key].toFixed(digits);
    if (reheats) graph.alpha = 0.85;
    requestAtlasFrame();
  });
});

function applySettingsToControls() {
  ranges.forEach(([inputId, outputId, key, digits]) => {
    const input = document.querySelector(`#${inputId}`);
    input.value = graph.settings[key];
    document.querySelector(`#${outputId}`).textContent = Number(graph.settings[key]).toFixed(digits);
  });
  showArrows.checked = graph.defaults.showArrow === true;
  showUnresolved.checked = !graph.defaults.hideUnresolved;
  showOrphans.checked = graph.defaults.showOrphans !== false;
}

document.querySelector("#resetGraph").addEventListener("click", () => {
  if (graph.sourcePayload) buildGraph(graph.sourcePayload);
});
document.querySelector("#playGraph").addEventListener("click", () => { graph.alpha = 1; requestAtlasFrame(); });
graphSearch.addEventListener("input", () => { graph.search = graphSearch.value.trim(); requestAtlasFrame(); });
[showLabels, showUnresolved, showOrphans, showArrows].forEach((input) => input.addEventListener("change", () => { graph.alpha = Math.max(graph.alpha, 0.15); requestAtlasFrame(); }));

// Clock and resize ---------------------------------------------------------
setInterval(() => {
  document.querySelector("#localClock").textContent = new Intl.DateTimeFormat("zh-CN", {
    timeZone: "Asia/Shanghai", hour12: false, hour: "2-digit", minute: "2-digit", second: "2-digit",
  }).format(new Date());
}, 1000);

addEventListener("resize", () => {
  resizeFlow();
  if (activeRoute === "atlas") {
    if (graph.loaded) fitGraph();
    requestAtlasFrame();
  }
});

renderRoute();
