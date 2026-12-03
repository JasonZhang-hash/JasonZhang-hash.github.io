// Navigation-only reading entrances. Default content stays visible without JS.
export const READING_TIME_SCALE = .66;
export const READING_ENTRY_MOTION = Object.freeze({
  blank: 0, duration: 860, stagger: 140, maxStagger: 560,
  distance: 24, scale: 1, reducedDuration: 100,
  easing: "cubic-bezier(.16,1,.3,1)",
});

export function readingGroups(root) {
  const groups = [];
  for (const child of root.children) {
    if (child.matches(".reader-back")) continue;
    if (child.matches(".knowledge-study__note-header,.knowledge-document__header,.reader-header") && child.children.length) {
      // Metadata, title and introduction arrive separately, without wrapping text.
      groups.push(...[...child.children].map((node) => [node]));
      continue;
    }
    if (!child.matches(".knowledge-article,.reader-body")) {
      groups.push([child]);
      continue;
    }
    let group = [];
    for (const block of child.children) {
      if (block.tagName === "H2" && group.length) {
        groups.push(group);
        group = [];
      }
      group.push(block);
    }
    if (group.length) groups.push(group);
  }
  return groups;
}

export function createReadingMotion({
  preference = matchMedia("(prefers-reduced-motion: reduce)"),
  events = window,
  documentRef = document,
  viewportHeight = () => innerHeight,
  requestFrame = (callback) => requestAnimationFrame(callback),
  cancelFrame = (id) => cancelAnimationFrame(id),
  timing = READING_ENTRY_MOTION,
} = {}) {
  const states = new WeakMap();
  let currentRoot = null;
  let animations = [];
  let targets = [];
  let generation = 0;
  let pendingFrame = 0;

  function finish() {
    generation += 1;
    if (pendingFrame) cancelFrame(pendingFrame);
    pendingFrame = 0;
    for (const animation of animations) animation.cancel();
    animations = [];
    for (const node of targets) delete node.dataset.readingEntryGroup;
    targets = [];
    if (currentRoot) currentRoot.dataset.readingEntryState = "settled";
  }
  function leave() {
    finish();
    currentRoot = null;
  }
  function prepare(root, identity, signature = identity) {
    const old = states.get(root);
    const changed = currentRoot !== root || old?.identity !== identity || old?.signature !== signature;
    if (!changed) return false;
    finish();
    currentRoot = root;
    states.set(root, { identity, signature, runs: old?.runs || 0 });
    root.dataset.readingDocument = identity;
    root.dataset.readingEntryState = "settled";
    return true;
  }
  function play(root, { scope = "section", shell = [], immediate = false } = {}) {
    if (currentRoot !== root || documentRef.hidden) return;
    finish();
    const token = generation;
    root.dataset.readingEntryState = "pending";
    if (immediate) return playVisible(root, token, scope, shell);
    // Deferred callers may restore scroll in this frame. The navigator uses
    // immediate mode to avoid painting the new document before its entrance.
    pendingFrame = requestFrame(() => {
      pendingFrame = 0;
      if (token !== generation || currentRoot !== root) return;
      playVisible(root, token, scope, shell);
    });
  }
  function playVisible(root, token, scope, shell) {
    // Measure before writes. Offscreen blocks stay rendered: scrolling never
    // reveals them and no IntersectionObserver participates in this effect.
    const groups = scope === "module" ? [...shell.map((node) => [node]), ...readingGroups(root)] : readingGroups(root);
    const visible = groups.map((group, index) => ({ index, nodes: group.filter((node) => {
      const rect = node.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0 && rect.bottom > 0 && rect.top < viewportHeight();
    }) })).filter((group) => group.nodes.length);
    if (!visible.length || visible.some((group) => group.nodes.some((node) => typeof node.animate !== "function"))) {
      root.dataset.readingEntryState = "settled";
      return;
    }
    const state = states.get(root);
    state.runs += 1;
    root.dataset.readingEntryRun = String(state.runs);
    root.dataset.readingEntryState = preference.matches ? "reduced" : "entering";
    root.dataset.readingTransitionScope = scope;
    const reduced = preference.matches;
    for (const { index, nodes: group } of visible) {
      const shellCount = scope === "module" ? shell.length : 0;
      const delay = reduced ? 0 : READING_TIME_SCALE * (timing.blank + (index < shellCount
        ? index * 90
        : (shellCount ? 80 : 0) + Math.min((index - shellCount) * timing.stagger, timing.maxStagger)));
      for (const node of group) {
        node.dataset.readingEntryGroup = String(index);
        targets.push(node);
        const keyframes = reduced ? [{ opacity: 0 }, { opacity: 1 }] : [
          { opacity: 0, transform: "translateY(" + timing.distance + "px) scale(" + timing.scale + ")" },
          { opacity: 1, transform: "translateY(0) scale(1)" },
        ];
        animations.push(node.animate(keyframes, {
          duration: reduced ? timing.reducedDuration : READING_TIME_SCALE * (timing.duration + (scope === "module" ? 160 : 0)),
          delay, easing: timing.easing, fill: "backwards",
        }));
      }
    }
    Promise.allSettled(animations.map((animation) => animation.finished)).then(() => {
      if (token === generation) finish();
    });
  }
  // Reading input finishes an unfinished entrance; it never starts one.
  const interrupt = () => { if (animations.length || pendingFrame) finish(); };
  const onKey = (event) => {
    if (["PageDown", "PageUp", "Home", "End", "ArrowDown", "ArrowUp", " "].includes(event.key)) interrupt();
  };
  const onVisibility = () => { if (documentRef.hidden) finish(); };
  const onPreference = () => { if (preference.matches) finish(); };
  events.addEventListener("wheel", interrupt, { passive: true });
  events.addEventListener("touchmove", interrupt, { passive: true });
  events.addEventListener("keydown", onKey);
  events.addEventListener("resize", interrupt, { passive: true });
  events.addEventListener("pagehide", leave);
  documentRef.addEventListener("visibilitychange", onVisibility);
  preference.addEventListener("change", onPreference);
  return {
    prepare, play, finish, leave,
    destroy() {
      leave();
      events.removeEventListener("wheel", interrupt);
      events.removeEventListener("touchmove", interrupt);
      events.removeEventListener("keydown", onKey);
      events.removeEventListener("resize", interrupt);
      events.removeEventListener("pagehide", leave);
      documentRef.removeEventListener("visibilitychange", onVisibility);
      preference.removeEventListener("change", onPreference);
    },
  };
}

// Own the complete leave → inertial return → commit → entrance lifecycle.
// Hash changes (including Back/Forward and mobile selects) all use this path.
function createLocalReadingReturn(distance, viewportWidth = 1000) {
  const start = Math.max(0, distance);
  if (!start) return { duration: 300, peakAt: 0, commitAt: 140, position: () => 0 };
  const amplitude = Math.min(Math.max(0, viewportWidth) * .1, Math.sqrt(start) * 2.8, start * .3);
  // Starting speed scales linearly with distance. A cubic position curve has
  // linearly changing acceleration, and passes straight through scrollY=0.
  const velocity = -start * .0016; // px/ms
  const travel = start + amplitude;
  const peakAt = Math.min(360 + Math.sqrt(start) * 6, 1000, 1.3 * travel / -velocity);
  const tangent = velocity * peakAt;
  const approach = (time) => {
    const s = Math.max(0, Math.min(1, time / peakAt));
    return start + tangent * s + (-3 * travel - 2 * tangent) * s * s + (2 * travel + tangent) * s * s * s;
  };
  const acceleration = (6 * travel + 2 * tangent) / (peakAt * peakAt);
  const recovery = amplitude ? Math.sqrt(acceleration / amplitude) : 1;
  const duration = peakAt + (amplitude ? 14 / recovery : 0);
  let low = 0, high = peakAt;
  for (let i = 0; i < 32; i += 1) {
    const middle = (low + high) / 2;
    if (approach(middle) > 140) low = middle; else high = middle;
  }
  return { mode: "standard", duration, peakAt, commitAt: Math.max(140, high), velocity(time) {
    if (time >= duration) return 0;
    if (time <= peakAt) {
      const s = Math.max(0, time / peakAt);
      return (tangent + 2 * (-3 * travel - 2 * tangent) * s + 3 * (2 * travel + tangent) * s * s) / peakAt;
    }
    const tail = (time - peakAt) * recovery;
    return amplitude * recovery * tail * Math.exp(-tail);
  }, position(time) {
    if (time >= duration) return 0;
    if (time <= peakAt) return approach(time);
    const tail = (time - peakAt) * recovery;
    // Critically damped recovery: position, velocity and acceleration match
    // at the single negative peak. There is no new curve at the normal top.
    return -amplitude * (1 + tail) * Math.exp(-tail);
  } };
}

function createUnscaledReadingReturn(distance, viewportWidth = 1000) {
  const base = createLocalReadingReturn(distance, viewportWidth);
  if (distance <= viewportWidth * 2) return base;
  let low = 0, high = base.peakAt;
  for (let i = 0; i < 48; i += 1) {
    const middle = (low + high) / 2;
    if (base.position(middle) > 0) low = middle; else high = middle;
  }
  const crossing = (low + high) / 2;
  const finalSpeed = -base.velocity(crossing);
  const tailDuration = base.duration - crossing;
  // Reserve time for both the existing recoil and the longest text entrance.
  // A high initial speed handles the full distance; nothing is skipped.
  const approachTime = Math.min(1120, 2800 - tailDuration, .8 * distance / finalSpeed,
    700 + Math.sqrt((distance - viewportWidth * 2) / viewportWidth) * 240);
  const initialSpeed = 2 * distance / approachTime - finalSpeed;
  const deceleration = (initialSpeed - finalSpeed) / approachTime;
  const approach = (time) => distance - initialSpeed * time + .5 * deceleration * time * time;
  low = 0; high = approachTime;
  for (let i = 0; i < 48; i += 1) {
    const middle = (low + high) / 2;
    if (approach(middle) > 140) low = middle; else high = middle;
  }
  return {
    mode: "decelerating", joinAt: approachTime, initialSpeed, finalSpeed,
    duration: approachTime + tailDuration,
    peakAt: approachTime + base.peakAt - crossing,
    commitAt: Math.max(140, high),
    velocity(time) {
      if (time <= approachTime) return -initialSpeed + deceleration * Math.max(0, time);
      return base.velocity(crossing + time - approachTime);
    },
    position(time) {
      if (time >= approachTime + tailDuration) return 0;
      if (time < approachTime) return approach(Math.max(0, time));
      return base.position(crossing + time - approachTime);
    },
  };
}

export function createReadingReturn(distance, viewportWidth = 1000) {
  const curve = createUnscaledReadingReturn(distance, viewportWidth);
  // Scale the whole clock, including the tail and entrances, so velocity
  // continuity survives the faster two-second interaction budget.
  return {
    ...curve,
    duration: curve.duration * READING_TIME_SCALE,
    peakAt: curve.peakAt * READING_TIME_SCALE,
    commitAt: curve.commitAt * READING_TIME_SCALE,
    joinAt: curve.joinAt === undefined ? undefined : curve.joinAt * READING_TIME_SCALE,
    initialSpeed: curve.initialSpeed === undefined ? undefined : curve.initialSpeed / READING_TIME_SCALE,
    finalSpeed: curve.finalSpeed === undefined ? undefined : curve.finalSpeed / READING_TIME_SCALE,
    position(time) { return time >= curve.duration * READING_TIME_SCALE ? 0 : curve.position(time / READING_TIME_SCALE); },
    velocity(time) { return time >= curve.duration * READING_TIME_SCALE ? 0 : (curve.velocity?.(time / READING_TIME_SCALE) || 0) / READING_TIME_SCALE; },
  };
}

export function readingReturnPosition(progress, distance, viewportWidth = 1000) {
  const trajectory = createReadingReturn(distance, viewportWidth);
  return trajectory.position(Math.max(0, Math.min(1, progress)) * trajectory.duration);
}

export function createReadingNavigator({
  motion, preference = matchMedia("(prefers-reduced-motion: reduce)"),
  events = window, documentRef = document,
  readScroll = () => scrollY,
  viewportWidth = () => innerWidth,
  writeScroll = (top) => scrollTo({ top, behavior: "instant" }),
  requestFrame = (callback) => requestAnimationFrame(callback),
  cancelFrame = (id) => cancelAnimationFrame(id),
} = {}) {
  let current = null;
  let pending = null;
  let serial = 0;
  function release(job) {
    if (!job) return;
    cancelFrame(job.frame);
    job.exits.forEach((animation) => animation.cancel());
    job.previous.root.inert = job.wasInert;
    job.previous.root.removeAttribute("aria-busy");
    if (!job.committed) job.previous.root.dataset.readingEntryState = "settled";
    job.surfaces.forEach(({ node, translate }) => { node.style.translate = translate; });
  }
  function cancel() {
    serial += 1;
    release(pending);
    pending = null;
  }
  function enter(next, commit, scope, { reveal = true, reset = true } = {}) {
    if (reset) writeScroll(0);
    current = next;
    commit();
    if (reveal && !next.anchor) motion.play(next.root, { scope, shell: next.shell || [], immediate: true });
    else motion.finish();
  }
  function complete(job, interrupted = false) {
    if (pending !== job || job.token !== serial) return;
    release(job);
    pending = null;
    if (!job.committed) enter(job.next, job.commit, job.scope, { reveal: !interrupted });
    else if (interrupted) { writeScroll(0); motion.finish(); }
  }
  function navigate(next, commit, { force = false } = {}) {
    cancel();
    if (!next) {
      current = null;
      motion.leave();
      commit();
      return;
    }
    if (current?.key === next.key && !force) {
      // A same-note anchor or data refresh retains the reading position.
      current = next;
      commit();
      return;
    }
    const scope = current?.moduleKey === next.moduleKey ? "section" : "module";
    if (!current || current.root !== next.root || preference.matches || documentRef.hidden || !current.root.animate) {
      motion.finish();
      enter(next, commit, scope);
      return;
    }
    motion.finish();
    const previous = current;
    const start = readScroll();
    const trajectory = createReadingReturn(start, viewportWidth());
    const duration = trajectory.duration;
    const surfaces = (next.surfaces || [next.root]).map((node) => ({ node, translate: node.style.translate }));
    const job = { token: serial, next, previous, commit, scope, surfaces, exits: [], frame: 0, committed: false, wasInert: previous.root.inert };
    pending = job;
    previous.root.dataset.readingEntryState = "leaving";
    previous.root.dataset.readingReturnProfile = trajectory.mode || "standard";
    previous.root.setAttribute("aria-busy", "true");
    previous.root.inert = true;
    const exitTargets = scope === "module" ? [previous.root, ...(previous.shell || [])] : [previous.root];
    for (const node of exitTargets) {
      job.exits.push(node.animate([{ opacity: 1 }, { opacity: 0 }], {
        duration: 140 * READING_TIME_SCALE, delay: trajectory.commitAt - 140 * READING_TIME_SCALE, easing: "ease-in", fill: "forwards",
      }));
    }
    let started;
    function step(now) {
      if (pending !== job || job.token !== serial) return;
      started ??= now;
      const progress = Math.min(1, (now - started) / duration);
      const elapsed = now - started;
      const position = trajectory.position(elapsed);
      writeScroll(Math.max(0, position));
      job.surfaces.forEach(({ node, translate }) => {
        node.style.translate = position < 0 ? "0 " + (-position).toFixed(3) + "px" : translate;
      });
      // Start the new title while the return still has momentum. Only the
      // final bounded overscroll is visual, since browsers clamp scrollY to 0.
      if (!job.committed && elapsed >= trajectory.commitAt) {
        job.exits.forEach((animation) => animation.cancel());
        job.exits = [];
        previous.root.inert = job.wasInert;
        previous.root.removeAttribute("aria-busy");
        job.committed = true;
        enter(next, commit, scope, { reset: false });
      }
      if (progress < 1) job.frame = requestFrame(step);
      else complete(job);
    }
    job.frame = requestFrame(step);
  }
  const interrupt = () => { if (pending) complete(pending, true); };
  const onKey = (event) => {
    if (["PageDown", "PageUp", "Home", "End", "ArrowDown", "ArrowUp", " "].includes(event.key)) interrupt();
  };
  const onHidden = () => { if (documentRef.hidden) interrupt(); };
  const onPreference = () => { if (preference.matches) interrupt(); };
  events.addEventListener("wheel", interrupt, { passive: true });
  events.addEventListener("touchmove", interrupt, { passive: true });
  events.addEventListener("keydown", onKey);
  events.addEventListener("resize", interrupt);
  documentRef.addEventListener("visibilitychange", onHidden);
  preference.addEventListener("change", onPreference);
  return { navigate, returnToTop() {
    if (current && readScroll() > 1) navigate({ ...current, anchor: "" }, () => {}, { force: true });
  }, destroy() {
    cancel(); current = null;
    events.removeEventListener("wheel", interrupt);
    events.removeEventListener("touchmove", interrupt);
    events.removeEventListener("keydown", onKey);
    events.removeEventListener("resize", interrupt);
    documentRef.removeEventListener("visibilitychange", onHidden);
    preference.removeEventListener("change", onPreference);
    motion.leave();
  } };
}
