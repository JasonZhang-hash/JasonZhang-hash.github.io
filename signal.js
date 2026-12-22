(() => {
  const header = document.querySelector(".masthead");
  const traces = document.querySelector("#signalTraces");
  const replay = document.querySelector("#replayParsing");
  const skip = document.querySelector("#skipParsing");
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const tracks = header.querySelectorAll(".signal-track");
  const tau = 2 * Math.PI;

  // A moving envelope and a smaller counter-wave vary the height at each
  // crossing. Offset the rear strands slightly so the ribbon also fans out.
  function gain(time, position, depth = 0) {
    return .61 + .335 * Math.cos(2 * time + position - .85 * depth - 1.1)
      + .08 * Math.cos(3 * time - 2 * position + .5 * depth - 1.6);
  }

  // Interpolate the control points in SVG. The zero crossings stay on y=110,
  // and matching end tangents keep the join smooth at any scroll position.
  function modulate(path, seconds, shape) {
    const frames = Array.from({ length: 48 }, (_, i) => shape(tau * i / 48));
    frames.push(frames[0]);
    path.setAttribute("d", frames[0]);
    const animation = document.createElementNS(path.namespaceURI, "animate");
    animation.setAttribute("attributeName", "d");
    animation.setAttribute("dur", seconds + "s");
    animation.setAttribute("repeatCount", "indefinite");
    animation.setAttribute("values", frames.join(";"));
    path.append(animation);
  }

  for (let step = 0; step <= 24; step++) {
    const depth = step / 24;
    const path = document.createElementNS(traces.namespaceURI, "path");
    path.setAttribute("stroke-width", step === 0 ? 2 : 1);
    path.setAttribute("opacity", step === 0 ? 1 : .28 + depth * .24);
    const heights = [108 - depth * 122, 126 - depth * 94, 119 - depth * 146,
      157 - depth * 117, 204 - depth * 156, 145 - depth * 193];
    modulate(path, 10.8, time => {
      const [a, b, c, d, e, f] = heights.map((value, i) =>
        Math.round(value * gain(time, (i - 4) * tau / 6, depth) * 10) / 10);
      return `M0 110C48 ${110 + a},${70 + depth * 28} ${110 + b},${105 + depth * 23} 110
        S${165 + depth * 20} ${110 - c},${218 + depth * 10} 110
        S${285 + depth * 45} ${110 + d},${352 + depth * 46} 110
        S${439 + depth * 24} ${110 - e},${488 + depth * 52} 110
        S${560 + depth * 83} ${110 + f},${644 + depth * 30} 110
        S792 ${110 - a},840 110`;
    });
    traces.append(path);
  }

  modulate(header.querySelector("#referencePeriod path"), 14.2, time => {
    const [a, b, c, d] = [63, 72, 81, 96].map((value, i) =>
      Math.round(value * gain(time, (3 - i) * tau / 4)));
    return `M0 110C55 ${110 - a} 136 ${110 - b} 210 110S344 ${110 + c} 436 110S569 ${110 - d} 644 110S785 ${110 + a} 840 110`;
  });

  let inView = false;
  function syncMotion() {
    const running = inView && !document.hidden && !reduced.matches;
    header.classList.toggle("signal-running", running);
    for (const track of tracks) {
      if (running) track.unpauseAnimations();
      else track.pauseAnimations();
      if (reduced.matches) track.setCurrentTime(0);
    }
  }
  syncMotion();
  const observer = new IntersectionObserver(([entry]) => {
    inView = entry.isIntersecting;
    syncMotion();
  });
  observer.observe(header);
  document.addEventListener("visibilitychange", syncMotion);
  reduced.addEventListener("change", syncMotion);

  let active = false;
  function finish() {
    if (!active) return;
    active = false;
    const restoreFocus = document.activeElement === skip;
    document.documentElement.classList.remove("signal-intro");
    if (restoreFocus) replay.focus({ preventScroll:true });
  }

  function play() {
    if (active || reduced.matches || location.hash.startsWith("#/knowledge")) return;
    active = true;
    document.documentElement.classList.add("signal-intro");
  }

  header.addEventListener("animationend", event => {
    if (event.animationName === "signal-land") finish();
  });
  replay.addEventListener("click", play);
  skip.addEventListener("click", finish);
  reduced.addEventListener("change", finish);
  addEventListener("hashchange", finish);
  addEventListener("pagehide", finish);
  addEventListener("wheel", finish, { passive:true });
  addEventListener("touchmove", finish, { passive:true });
  addEventListener("keydown", event => {
    if (event.key === "Escape" || event.key === "Tab") finish();
  });
  try {
    if (!sessionStorage.getItem("jasonce-signal-1") && !document.hidden && !scrollY &&
        /^(#\/(overview|about|projects|atlas|notes)?)?$/.test(location.hash)) {
      play();
      sessionStorage.setItem("jasonce-signal-1", "1");
    }
  } catch {
  }
})();
