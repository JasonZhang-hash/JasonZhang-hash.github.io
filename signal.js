(() => {
  const header = document.querySelector(".masthead");
  const traces = document.querySelector("#signalTraces");
  const replay = document.querySelector("#replayParsing");
  const skip = document.querySelector("#skipParsing");
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const lines = [];
  for (let step = 0; step <= 24; step++) {
    const phase = step / 24;
    const path = `M0 110 C130 110,165 ${83 + phase * 50},218 110
      S${285 + phase * 45} ${260 - phase * 112},${352 + phase * 46} 110
      S${439 + phase * 24} ${-94 + phase * 156},${488 + phase * 52} 110
      S${560 + phase * 83} ${242 - phase * 176},${644 + phase * 30} 110
      S764 ${59 + phase * 82},840 110`;
    lines.push(`<path d="${path}" stroke-width="${step === 0 ? 2 : 1}" opacity="${step === 0 ? 1 : .28 + phase * .24}"/>`);
  }
  traces.innerHTML = lines.join("") +
    '<path stroke="#e3aa77" stroke-width="1.5" d="M75 110C284 110 344 175 436 110S569 32 644 110S742 110 814 110"/>' +
    '<g fill="#ffcf99" stroke="none"><circle cx="436" cy="110" r="4"/><circle cx="644" cy="110" r="3"/></g>';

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
