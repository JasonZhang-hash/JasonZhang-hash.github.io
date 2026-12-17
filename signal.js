(() => {
  const header = document.querySelector(".masthead");
  const traces = document.querySelector("#signalTraces");
  const replay = document.querySelector("#replayParsing");
  const skip = document.querySelector("#skipParsing");
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const lines = [];
  for (let step = 0; step <= 24; step++) {
    const phase = step / 24;
    // Equal tangents at each 840-unit boundary keep both periods continuous.
    const slope = 54 - phase * 62;
    const period = x => `C${x + 48} ${110 + slope},${x + 70 + phase * 28} ${183 - phase * 55},${x + 105 + phase * 23} 110
      S${x + 165 + phase * 20} ${47 + phase * 78},${x + 218 + phase * 10} 110
      S${x + 285 + phase * 45} ${260 - phase * 112},${x + 352 + phase * 46} 110
      S${x + 439 + phase * 24} ${-94 + phase * 156},${x + 488 + phase * 52} 110
      S${x + 560 + phase * 83} ${242 - phase * 176},${x + 644 + phase * 30} 110
      S${x + 792} ${110 - slope},${x + 840} 110`;
    const path = `M0 110${period(0)}${period(840)}`;
    lines.push(`<path d="${path}" stroke-width="${step === 0 ? 2 : 1}" opacity="${step === 0 ? 1 : .28 + phase * .24}"/>`);
  }
  traces.innerHTML = lines.join("");

  let inView = false;
  function syncMotion() {
    header.classList.toggle("signal-running", inView && !document.hidden && !reduced.matches);
  }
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
