import { fetchAbout, publicAbout } from "./about-data.js";
import { createReadingMotion, createReadingNavigator } from "./reading-motion.js";
import { knowledgeArticleMarkup } from "./knowledge-reader.js";
import { observeProjectCaseCopy, projectCaseStudyMarkup, projectFeatureVideos } from "./project-case-study.js";
import { renderOverviewHome } from "./overview-home.js";
import { createReadingDetails, readingIdentityMarkup } from "./reading-details.js";
import { createBookCoverPreview } from "./reading-preview.js";
import { createSteamLibrary } from "./steam-library.js?v=surface-cards";
import { AI_COURSE_ID, createAiCourseView } from "./ai-course.js?v=public-knowledge";
import { createStudyProgress, formatStudyTime, knowledgeTitle, renderStudyIndex } from "./knowledge-study.js";

const reduceMotionPreference = matchMedia("(prefers-reduced-motion: reduce)");
const readingMotion = createReadingMotion({ preference: reduceMotionPreference });
const readingNavigator = createReadingNavigator({ motion: readingMotion, preference: reduceMotionPreference });
const parseIntro = document.querySelector("#parseIntro");
const routeCurtain = document.querySelector("#routeCurtain");
const projectPreviewPortal = document.querySelector("#projectPreview");
const projectPreviewScrim = document.querySelector("#projectPreviewScrim");
const contentState = { payload: null, items: [], bySlug: new Map() };
const knowledgeState = { payload: null, collections: [], activeCollection: null, sections: [], byId: new Map(), observer: null };
const readingLifeState = { timer: 0, request: null, bookBank: null, finishedSignature: "", finishedDisplayCount: 0 };
const steamLifeState = { timer: 0, request: null };
let duolingoRefreshTimer = 0;
const publicMode = publicAbout;
const snapshotMode = publicMode || document.querySelector('meta[name="jasonce-data-mode"]')?.content === "snapshot";

function scheduleAboutRefresh(refresh, { pauseInBookBank = false } = {}) {
  if (!snapshotMode) return setInterval(refresh, 5 * 60 * 1000);
  return setInterval(() => {
    if (document.hidden || !document.querySelector('[data-page="about"].is-active')) return;
    if (pauseInBookBank && document.documentElement.classList.contains("book-bank-active")) return;
    refresh();
  }, 15_000);
}

// The preview must live at the document root. Keeping it inside the animated
// page shell traps it below the sticky navigation's stacking context.
if (projectPreviewScrim?.parentElement !== document.body) document.body.append(projectPreviewScrim);
if (projectPreviewPortal?.parentElement !== document.body) document.body.append(projectPreviewPortal);
if (projectPreviewPortal) { projectPreviewPortal.inert = true; projectPreviewPortal.setAttribute("aria-hidden", "true"); }

const escapeText = (value) => String(value ?? "")
  .replaceAll("&", "&amp;")
  .replaceAll("<", "&lt;")
  .replaceAll(">", "&gt;")
  .replaceAll('"', "&quot;")
  .replaceAll("'", "&#039;");
const steamLibrary = createSteamLibrary(escapeText);
const aiCourseView = createAiCourseView(document.querySelector("#aiCourse"), escapeText, renderKnowledgeMath);
const studyProgress = createStudyProgress();
const studyIndex = document.querySelector("#knowledgeStudyIndex");
const studyNav = document.querySelector("#knowledgeStudyNav");
const studyRail = document.querySelector("#knowledgeStudyRail");
const studyAside = document.querySelector("#knowledgeStudyAside");
const studyWide = matchMedia("(min-width: 1000px)");
studyRail.open = studyWide.matches;
studyWide.addEventListener("change", (event) => { studyRail.open = event.matches; });

const splitRecord = (value) => String(value || "").split("|").map((part) => part.trim());
const routeParts = () => location.hash.replace(/^#\/?/, "").split("/").map(decodeURIComponent);
const itemsOfType = (type) => contentState.items.filter((item) => item.type === type);
const itemHref = (item) => `#/${item.route}/${encodeURIComponent(item.slug)}`;
const statusClass = (status) => `status-${String(status || "growing").toLowerCase()}`;
const compactInteraction = () => innerWidth <= 760 || matchMedia("(hover:none), (pointer:coarse)").matches;

function tagsMarkup(tags = [], limit = 4) {
  return `<div class="content-tags">${tags.slice(0, limit).map((tag) => `<span>${escapeText(tag)}</span>`).join("")}</div>`;
}

function linkedItem(slug) {
  return contentState.bySlug.get(String(slug).toLowerCase());
}

function relationMarkup(slugs = [], emptyText = "暂无公开关联") {
  const items = slugs.map(linkedItem).filter(Boolean);
  if (!items.length) return `<span class="relation-empty">${emptyText}</span>`;
  return items.map((item) => `<a href="${itemHref(item)}">${escapeText(item.title)} →</a>`).join("");
}

const parsingField = parseIntro?.querySelector(".parse-intro__field");
const parsingSegments = parsingField ? [...parsingField.children] : [];
const heroWordmark = document.querySelector(".hero-wordmark");
const heroWordmarkLabel = heroWordmark?.querySelector("h1");
const replayParsingControl = document.querySelector("#replayParsing");
const parsingState = { run: 0, running: false, animations: new Set() };
const parsingTiming = {
  compose: 900,
  separate: 400,
  settle: 650,
  returnToCenter: 680,
  dock: 820,
  handoff: 180,
};
const parsingPose = {
  initial: ["translateX(-.86em)", "translateY(.32em) scale(.68)", "translateX(.86em)"],
  replay: ["translateX(-.72em)", "translateY(-.2em) scale(.82)", "translateX(.72em)"],
  initialOpacity: .12,
};
const parsingEase = "cubic-bezier(.22,1,.36,1)";

function trackParsingAnimation(element, keyframes, options) {
  const animation = element.animate(keyframes, { fill: "forwards", ...options });
  parsingState.animations.add(animation);
  animation.finished.finally(() => parsingState.animations.delete(animation)).catch(() => {});
  return animation.finished.catch(() => {});
}

function cancelParsingAnimations() {
  parsingState.animations.forEach((animation) => animation.cancel());
  parsingState.animations.clear();
}

function clearParsingStyles() {
  [parseIntro, parsingField, heroWordmark, ...parsingSegments].forEach((element) => {
    if (!element) return;
    element.getAnimations().forEach((animation) => animation.cancel());
    element.removeAttribute("style");
  });
}

function parsingDockTransform() {
  const target = heroWordmarkLabel?.getBoundingClientRect();
  const source = parsingField?.getBoundingClientRect();
  if (!target || !source || !source.width) return { transform: "none", scale: 1 };
  const scale = target.width / source.width;
  const dx = target.left + target.width / 2 - (source.left + source.width / 2);
  const dy = target.top + target.height / 2 - (source.top + source.height / 2);
  return { transform: `translate3d(${dx}px,${dy}px,0) scale(${scale})`, scale };
}

function showParsingLayer(background = "rgba(7,16,25,.94)", assembled = true) {
  parseIntro.classList.remove("is-done");
  parseIntro.style.transition = "none";
  parseIntro.style.opacity = "1";
  parseIntro.style.visibility = "visible";
  parseIntro.style.backgroundColor = background;
  parsingField.style.opacity = "1";
  parsingField.style.transform = "none";
  parsingSegments.forEach((segment) => {
    segment.style.opacity = assembled ? "1" : ".16";
    segment.style.transform = "none";
  });
}

function finishParsing(remember = true) {
  parsingState.run += 1;
  parsingState.running = false;
  cancelParsingAnimations();
  document.documentElement.classList.remove("is-parsing");
  parseIntro.dataset.phase = "idle";
  parseIntro.classList.add("is-done");
  parseIntro.style.opacity = "0";
  parseIntro.style.visibility = "hidden";
  heroWordmark?.removeAttribute("aria-disabled");
  clearParsingStyles();
  if (remember) sessionStorage.setItem("jasonce-parsed", "1");
}

async function composeParsingWord(run, replay = false) {
  if (replay) {
    parseIntro.dataset.phase = "separating";
    await Promise.all([
      trackParsingAnimation(parsingSegments[0], [{ transform: "translateX(0)" }, { transform: parsingPose.replay[0] }], { duration: parsingTiming.separate, easing: "ease-out" }),
      trackParsingAnimation(parsingSegments[1], [{ transform: "translateY(0) scale(1)" }, { transform: parsingPose.replay[1] }], { duration: parsingTiming.separate, easing: "ease-out" }),
      trackParsingAnimation(parsingSegments[2], [{ transform: "translateX(0)" }, { transform: parsingPose.replay[2] }], { duration: parsingTiming.separate, easing: "ease-out" }),
    ]);
  } else {
    parsingSegments.forEach((segment, index) => {
      segment.style.transform = parsingPose.initial[index];
      segment.style.opacity = `${parsingPose.initialOpacity}`;
    });
  }
  if (run !== parsingState.run) return;
  parseIntro.dataset.phase = "composing";
  const starts = replay ? parsingPose.replay : parsingPose.initial;
  await Promise.all([
    trackParsingAnimation(parsingSegments[0], [{ opacity: replay ? 1 : parsingPose.initialOpacity, transform: starts[0] }, { opacity: 1, transform: "translateX(0)" }], { duration: parsingTiming.compose, easing: parsingEase }),
    trackParsingAnimation(parsingSegments[1], [{ opacity: replay ? 1 : parsingPose.initialOpacity, transform: starts[1] }, { opacity: 1, transform: "translateY(0) scale(1)" }], { duration: parsingTiming.compose, easing: parsingEase }),
    trackParsingAnimation(parsingSegments[2], [{ opacity: replay ? 1 : parsingPose.initialOpacity, transform: starts[2] }, { opacity: 1, transform: "translateX(0)" }], { duration: parsingTiming.compose, easing: parsingEase }),
  ]);
}

async function playParsing(replay = false) {
  if (!parseIntro || !parsingField || !heroWordmark || parsingState.running) return;
  if (!replay && (sessionStorage.getItem("jasonce-parsed") || reduceMotionPreference.matches)) {
    finishParsing();
    return;
  }
  if (replay && reduceMotionPreference.matches) return;

  cancelParsingAnimations();
  parsingState.running = true;
  const run = ++parsingState.run;
  heroWordmark.setAttribute("aria-disabled", "true");
  document.documentElement.classList.add("is-parsing");
  await document.fonts?.ready?.catch?.(() => {});
  if (run !== parsingState.run) return;

  showParsingLayer(replay ? "rgba(7,16,25,0)" : "rgba(7,16,25,.94)", replay);
  const dock = parsingDockTransform();

  if (replay) {
    parseIntro.dataset.phase = "returning";
    parsingField.style.transform = dock.transform;
    heroWordmark.style.visibility = "hidden";
    await Promise.all([
      trackParsingAnimation(parsingField, [{ transform: dock.transform }, { transform: "translate3d(0,0,0) scale(1)" }], { duration: parsingTiming.returnToCenter, easing: parsingEase }),
      trackParsingAnimation(parseIntro, [{ backgroundColor: "rgba(7,16,25,0)", backdropFilter: "blur(0px)" }, { backgroundColor: "rgba(7,16,25,.94)", backdropFilter: "blur(3px)" }], { duration: parsingTiming.returnToCenter, easing: parsingEase }),
    ]);
    if (run !== parsingState.run) return;
    parsingField.style.transform = "none";
  } else {
    heroWordmark.style.visibility = "hidden";
  }

  await composeParsingWord(run, replay);
  if (run !== parsingState.run) return;
  parseIntro.dataset.phase = "settled";
  await new Promise((resolve) => setTimeout(resolve, parsingTiming.settle));
  if (run !== parsingState.run) return;

  parseIntro.dataset.phase = "docking";
  await Promise.all([
    trackParsingAnimation(parsingField, [{ transform: "translate3d(0,0,0) scale(1)" }, { transform: dock.transform }], { duration: parsingTiming.dock, easing: parsingEase }),
    trackParsingAnimation(parseIntro, [{ backgroundColor: "rgba(7,16,25,.94)", backdropFilter: "blur(3px)" }, { backgroundColor: "rgba(7,16,25,0)", backdropFilter: "blur(0px)" }], { duration: parsingTiming.dock, easing: parsingEase }),
  ]);
  if (run !== parsingState.run) return;

  parseIntro.dataset.phase = "handoff";
  heroWordmark.style.visibility = "visible";
  heroWordmark.style.opacity = "0";
  await Promise.all([
    trackParsingAnimation(parsingField, [{ opacity: 1 }, { opacity: 0 }], { duration: parsingTiming.handoff, easing: "ease-out" }),
    trackParsingAnimation(heroWordmark, [{ opacity: 0 }, { opacity: 1 }], { duration: parsingTiming.handoff, easing: "ease-out" }),
  ]);
  if (run === parsingState.run) finishParsing();
}

document.querySelector("#skipParsing")?.addEventListener("click", () => finishParsing());
if (replayParsingControl) {
  replayParsingControl.dataset.replayBound = "true";
  replayParsingControl.addEventListener("pointerdown", (event) => {
    if (event.button !== 0) return;
    event.preventDefault();
    playParsing(true);
  });
  replayParsingControl.addEventListener("click", (event) => {
    if (event.detail !== 0) return;
    event.preventDefault();
    playParsing(true);
  });
}
playParsing(false);

document.addEventListener("click", (event) => {
  const link = event.target.closest("a[href^='#/']");
  if (!link || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || reduceMotionPreference.matches) return;
  if (link.hash === location.hash) return;
  // Let the gallery handle a touch preview before the route curtain takes the link.
  if (link.matches("[data-project-slug]") && event.detail && (touchProjectPreviewMedia.matches || ["touch", "pen"].includes(projectPointerType))) return;
  // Reader navigation owns its local entrance, without a second page curtain.
  const destination = link.hash.replace(/^#\/?/, "").split("#")[0].split("/");
  if (["notes", "knowledge"].includes(destination[0]) && destination[1]) return;
  // When the hero is partially collapsed, app.js first lifts the shared
  // masthead back into view; the content-only curtain is reserved for the
  // already-at-top state so it cannot interrupt that motion.
  if (scrollY > 4) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  routeCurtain.classList.remove("is-active", "is-leaving");
  void routeCurtain.offsetWidth;
  routeCurtain.classList.add("is-active");
  setTimeout(() => {
    location.hash = link.hash;
    routeCurtain.classList.add("is-leaving");
    setTimeout(() => routeCurtain.classList.remove("is-active", "is-leaving"), 430);
  }, 260);
}, true);

function renderIdentity() {
  const profile = itemsOfType("about")[0];
  const target = document.querySelector("#overviewIdentity");
  if (!profile) {
    target.innerHTML = `<p class="empty-state">在公开内容目录中添加一篇 <code>type: about</code> Markdown。</p>`;
    return;
  }
  renderOverviewHome({profile,projects:itemsOfType("project"),collections:knowledgeState.collections});

  const path = Array.isArray(profile.path) ? profile.path : [];
  const overviewPath = document.querySelector("#overviewPath");
  if (overviewPath) overviewPath.innerHTML = path.map((record) => {
    const [time, title, note] = splitRecord(record);
    return `<div><time>${escapeText(time)}</time><strong>${escapeText(title)}</strong><span>${escapeText(note)}</span></div>`;
  }).join("") || `<p class="empty-state">暂无公开路径条目。</p>`;
}

function sortProjects(projects) {
  const building = String(itemsOfType("about")[0]?.building || "").toLowerCase();
  return [...projects].sort((a, b) => Number(String(b.title).toLowerCase() === building) - Number(String(a.title).toLowerCase() === building)
    || (Number(b.featured) || 0) - (Number(a.featured) || 0)
    || String(b.updated || b.date || "").localeCompare(String(a.updated || a.date || ""))
    || String(a.title).localeCompare(String(b.title)));
}

function renderOverviewFeeds() {
  const projects = sortProjects(itemsOfType("project")).slice(0, 3);
  const notes = itemsOfType("note").slice(0, 3);
  const profile=itemsOfType("about")[0]||{};
  const labels=new Map((profile.homeFeedLabels||[]).map(record=>{const [slug,title,summary]=String(record).split("|").map(value=>value.trim());return [slug,{title,summary}];}));
  document.querySelector("#overviewProjects").innerHTML = projects.map((item) => `
    <a class="compact-entry" href="${itemHref(item)}" data-cursor="inspect">
      <span class="compact-entry__index">${String(projects.indexOf(item) + 1).padStart(2, "0")}</span>
      <strong>${escapeText(labels.get(item.slug)?.title||item.title)}</strong>
      <p>${escapeText(labels.get(item.slug)?.summary||item.summary)}</p><b>→</b>
    </a>`).join("") || `<p class="empty-state">No published projects yet.</p>`;
  document.querySelector("#overviewNotes").innerHTML = notes.map((item) => `
    <a class="compact-entry compact-entry--note" href="${itemHref(item)}" data-cursor="inspect">
      <time>${escapeText(item.date || item.updated || "")}</time>
      <strong>${escapeText(labels.get(item.slug)?.title||item.title)}</strong>
      <p>${escapeText(labels.get(item.slug)?.summary||item.summary)}</p><b>→</b>
    </a>`).join("") || `<p class="empty-state">暂无公开笔记。</p>`;
}

function renderLiveSignals() {
  const stats = contentState.payload.stats || {};
  const signals = [
    stats.publicProjects ? [String(stats.publicProjects).padStart(2, "0"), "public projects"] : null,
    stats.publicNotes ? [String(stats.publicNotes).padStart(2, "0"), "public notes"] : null,
    stats.nowReading ? ["NOW READING", stats.nowReading] : null,
    stats.lastUpdated ? ["LAST UPDATED", stats.lastUpdated] : null,
  ].filter(Boolean);
  document.querySelector("#liveSignals").innerHTML = signals.map(([value, label]) => `<div><strong>${escapeText(value)}</strong><span>${escapeText(label)}</span></div>`).join("") || `<p class="empty-state">公开内容增加后，状态会在这里自动出现。</p>`;
}

function projectArtMarkup(item, compact = false) {
  if (item.cover) return `<img class="project-art__image" src="${escapeText(item.cover)}" alt="" />`;
  const area = escapeText(item.area || "field");
  return `<div class="project-art ${compact ? "project-art--compact" : ""}" data-area="${area}">
    <i></i><i></i><i></i><i></i><span>${area}</span>
  </div>`;
}

function projectPreviewPageMarkup(item) {
  if (!item) return "";
  return `<div class="project-preview__page" data-preview-page="${escapeText(item.slug)}" aria-hidden="true">
    <article class="content-reader project-preview__document">${readerMarkup(item, "projects", "preview")}</article>
  </div>`;
}

function showProjectPreview(item, event, anchor = event?.target?.closest?.("[data-project-slug]")) {
  const preview = document.querySelector("#projectPreview");
  if (!item) return;
  previewMotion.active = true;
  if (event?.clientX) setPreviewTarget(event.clientX, event.clientY, anchor);
  const previousSlug = preview.dataset.slug || "";
  if (previousSlug !== item.slug) {
    const oldPage = [...preview.querySelectorAll(".project-preview__page")].at(-1);
    const holder = document.createElement("div");
    holder.innerHTML = projectPreviewPageMarkup(item);
    const newPage = holder.firstElementChild;
    newPage.querySelectorAll("a, button, input, select, textarea, [tabindex]").forEach((element) => { element.tabIndex = -1; });
    const projects = sortProjects(itemsOfType("project"));
    const oldIndex = projects.findIndex((entry) => entry.slug === previousSlug);
    const newIndex = projects.findIndex((entry) => entry.slug === item.slug);
    const direction = oldIndex < 0 || newIndex >= oldIndex ? "next" : "previous";
    newPage.classList.add("is-entering", `is-${direction}`);
    preview.appendChild(newPage);
    requestAnimationFrame(() => requestAnimationFrame(() => newPage.classList.remove("is-entering")));
    if (oldPage) {
      oldPage.classList.add("is-leaving", `is-${direction}`);
      setTimeout(() => oldPage.remove(), 620);
    }
    preview.dataset.slug = item.slug;
  }
  preview.classList.add("is-active");
}

function hideProjectPreview() {
  const preview = document.querySelector("#projectPreview");
  if (preview.classList.contains("is-touch-open")) return;
  previewMotion.active = false;
  previewMotion.anchor = null;
  preview.classList.remove("is-active");
}

const touchProjectPreviewMedia = matchMedia("(hover: none), (pointer: coarse)");
const projectPreviewClose = document.querySelector("#projectPreviewClose");
const projectPreviewOpen = document.querySelector("#projectPreviewOpen");
let touchPreviewTrigger = null;
let projectPointerType = "";

function closeTouchProjectPreview(restoreFocus = true) {
  const preview = projectPreviewPortal;
  if (!preview.classList.contains("is-touch-open")) return;
  preview.classList.remove("is-touch-open", "is-active");
  preview.inert = true;
  preview.setAttribute("aria-hidden", "true");
  preview.removeAttribute("role");
  preview.removeAttribute("aria-modal");
  projectPreviewScrim.hidden = true;
  document.documentElement.classList.remove("project-preview-open");
  previewMotion.active = false;
  previewMotion.anchor = null;
  if (restoreFocus && touchPreviewTrigger?.isConnected) touchPreviewTrigger.focus({ preventScroll:true });
  touchPreviewTrigger = null;
}

function openTouchProjectPreview(item, trigger) {
  if (!item) return;
  closeTouchProjectPreview(false);
  touchPreviewTrigger = trigger;
  showProjectPreview(item);
  previewMotion.active = false;
  projectPreviewPortal.classList.add("is-touch-open");
  projectPreviewPortal.inert = false;
  projectPreviewPortal.setAttribute("aria-hidden", "false");
  projectPreviewPortal.setAttribute("role", "dialog");
  projectPreviewPortal.setAttribute("aria-modal", "true");
  projectPreviewPortal.setAttribute("aria-label", `${item.title} project preview`);
  document.querySelector("#projectPreviewAccessibleSummary").textContent = item.summary || "";
  projectPreviewOpen.href = itemHref(item);
  projectPreviewOpen.setAttribute("aria-label", `Open full project: ${item.title}`);
  projectPreviewScrim.hidden = false;
  document.documentElement.classList.add("project-preview-open");
  projectPreviewOpen.focus({ preventScroll:true });
}

function handleProjectTouchPreview(event) {
  const trigger = event.target.closest("a[data-project-slug]");
  if (!trigger || event.detail === 0 || !(touchProjectPreviewMedia.matches || ["touch", "pen"].includes(projectPointerType))) return;
  event.preventDefault();
  openTouchProjectPreview(linkedItem(trigger.dataset.projectSlug), trigger);
  projectPointerType = "";
}

function rememberProjectPointer(event) { projectPointerType = event.pointerType; }

projectPreviewClose.addEventListener("click", () => closeTouchProjectPreview());
projectPreviewScrim.addEventListener("click", () => closeTouchProjectPreview());
projectPreviewOpen.addEventListener("click", () => closeTouchProjectPreview(false));
projectPreviewPortal.addEventListener("keydown", (event) => {
  if (!projectPreviewPortal.classList.contains("is-touch-open") || event.key !== "Tab") return;
  if (event.shiftKey && document.activeElement === projectPreviewClose) {
    event.preventDefault();
    projectPreviewOpen.focus();
  } else if (!event.shiftKey && document.activeElement === projectPreviewOpen) {
    event.preventDefault();
    projectPreviewClose.focus();
  }
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") closeTouchProjectPreview();
});
addEventListener("hashchange", () => closeTouchProjectPreview(false));

function projectRowMarkup(item) {
  const photo = item.resources?.photos?.[0];
  const cover = item.cover || photo?.src;
  const media = cover
    ? `<img class="project-art__image" src="${escapeText(cover)}" alt="${escapeText(item.cover ? "" : photo.alt || "")}" loading="lazy" decoding="async">`
    : projectArtMarkup(item);
  const status = { ACTIVE: "In progress", GROWING: "Evolving", COMPLETED: "Completed" }[item.status] || item.status;
  return `<a class="project-gallery-card" href="${itemHref(item)}" data-project-slug="${escapeText(item.slug)}" data-cursor="inspect">
    <div class="project-gallery-card__frame" data-surface="card">
      <div class="project-gallery-card__media">${media}</div>
      <div class="project-gallery-card__title"><strong>${escapeText(item.title)}</strong></div>
    </div>
    <div class="project-gallery-card__facts">
      <div class="project-gallery-card__meta">${status ? `<span>${escapeText(status)}</span>` : ""}${item.updated ? `<time datetime="${escapeText(item.updated)}">Updated ${escapeText(item.updated)}</time>` : ""}</div>
      ${item.role ? `<p class="project-gallery-card__role">My role · ${escapeText(item.role)}</p>` : ""}
      ${item.outcome || item.summary ? `<p>${escapeText(item.outcome || item.summary)}</p>` : ""}
    </div>
  </a>`;
}

function arrangeProjectStrip(frames) {
  const overlaps = (a, b) => b ? 2 * Number(a.item.slug === b.item.slug) + Number(a.kind === b.kind) : 0;
  const ordered = frames.splice(0, 1);
  while (frames.length) {
    const previous = ordered.at(-1);
    const seam = frames.length === 1 ? ordered[0] : null;
    const rank = frame => 100 * (overlaps(frame, previous) + overlaps(frame, seam))
      - 4 * frames.filter(other => frame.item.slug === other.item.slug).length
      - frames.filter(other => frame.kind === other.kind).length;
    const next = frames.reduce((best, frame, index) => rank(frame) < rank(frames[best]) ? index : best, 0);
    ordered.push(frames.splice(next, 1)[0]);
  }

  const first = ordered[0];
  const last = ordered.at(-1);
  if (ordered.length > 3 && overlaps(last, first)) {
    const swap = ordered.findIndex((frame, index) => {
      if (index === 0 || index === ordered.length - 1 || overlaps(last, ordered[index - 1]) || overlaps(frame, first)) return false;
      return index === ordered.length - 2
        ? !overlaps(last, frame)
        : !overlaps(last, ordered[index + 1]) && !overlaps(frame, ordered.at(-2));
    });
    if (swap > 0) {
      ordered[ordered.length - 1] = ordered[swap];
      ordered[swap] = last;
    }
  }
  return ordered;
}

function projectStripMarkup(groups, lane) {
  const frames = arrangeProjectStrip(groups.flatMap(({ item, media, index }) => [
    { item, kind:"cover" },
    ...media.filter((_, position) => (index + position) % 2 === lane)
      .map(asset => ({ item, asset, kind:asset.kind || "photo" })),
  ]));
  const cards = (duplicate) => frames.map(({ item, asset, kind }) => {
    const title = escapeText(item.title);
    const attributes = `href="${itemHref(item)}" data-surface="tile" data-project-slug="${escapeText(item.slug)}" data-cursor="inspect"${duplicate ? ' tabindex="-1"' : ""}`;
    if (!asset) return `<a ${attributes}><div>${projectArtMarkup(item, true)}</div><span>${title}</span></a>`;
    const demo = asset.kind === "video";
    const label = escapeText(asset.alt || "Video demo");
    const media = demo
      ? `<video src="${escapeText(asset.url)}"${asset.poster ? ` poster="${escapeText(asset.poster)}"` : ""} muted playsinline loop preload="none" aria-hidden="true"></video>`
      : `<img src="${escapeText(asset.src)}" alt="" loading="lazy" decoding="async">`;
    return `<a ${attributes} class="project-filmstrip__media${demo ? " project-filmstrip__media--video" : ""}" data-media-kind="${escapeText(kind)}" aria-label="${title} — ${label}"><div>${media}</div><span>${title}</span></a>`;
  }).join("");
  return `<div class="project-filmstrip__set">${cards(false)}</div><div class="project-filmstrip__set" aria-hidden="true">${cards(true)}</div>`;
}

function renderProjects() {
  closeTouchProjectPreview(false);
  const projects = sortProjects(itemsOfType("project"));
  const index = document.querySelector("#projectIndex");
  index.innerHTML = projects.length ? projects.map(projectRowMarkup).join("") : `<p class="empty-state">No published projects yet.</p>`;
  const seenPhotos = new Set();
  const groups = projects.map((item, index) => {
    const { photos = [], demo } = item.resources || {};
    const distinctPhotos = photos.filter(({ src }) => {
      if (seenPhotos.has(src)) return false;
      seenPhotos.add(src);
      return true;
    });
    const clips = projectFeatureVideos(item).filter(clip => clip.layout !== "portrait-reveal");
    if (demo?.kind === "video" && !clips.some(clip => clip.url === demo.url)) {
      clips.unshift({ ...demo, poster:photos[0]?.src });
    }
    const media = [...clips, ...distinctPhotos];
    return { item, index, media };
  });
  document.querySelector("#projectStripA").innerHTML = projectStripMarkup(groups, 0);
  document.querySelector("#projectStripB").innerHTML = projectStripMarkup(groups.reverse(), 1);
  hideProjectPreview();
  queueProjectStrips();
  queueProjectParallax();
}
document.querySelector("#projectIndex").addEventListener("load", (event) => {
  const image = event.target;
  if (!image.matches(".project-art__image") || !image.naturalHeight) return;
  image.closest(".project-gallery-card__frame")?.classList.toggle("is-panoramic", image.naturalWidth / image.naturalHeight >= 2.5);
}, true);
document.querySelector("#projectIndex").addEventListener("pointerover", (event) => {
  if (touchProjectPreviewMedia.matches || event.pointerType !== "mouse" || projectPreviewPortal.classList.contains("is-touch-open")) return;
  const row = event.target.closest("[data-project-slug]");
  if (row) showProjectPreview(linkedItem(row.dataset.projectSlug), event, row);
});
document.querySelector("#projectIndex").addEventListener("pointermove", (event) => {
  if (touchProjectPreviewMedia.matches || event.pointerType !== "mouse") return;
  const row = event.target.closest("[data-project-slug]");
  if (row) setPreviewTarget(event.clientX, event.clientY, row);
});
document.querySelector("#projectIndex").addEventListener("pointerout", (event) => {
  if (!event.relatedTarget?.closest?.("[data-project-slug]")) hideProjectPreview();
});
document.querySelector("#projectIndex").addEventListener("focusin", (event) => {
  if (touchProjectPreviewMedia.matches) return;
  const row = event.target.closest("[data-project-slug]");
  if (row) {
    const rect = row.getBoundingClientRect();
    showProjectPreview(linkedItem(row.dataset.projectSlug), { clientX:innerWidth * .5, clientY:rect.top + rect.height * .5 }, row);
  }
});
document.querySelector("#projectIndex").addEventListener("focusout", hideProjectPreview);
document.querySelector("#projectIndex").addEventListener("pointerdown", rememberProjectPointer);
document.querySelector("#projectIndex").addEventListener("click", handleProjectTouchPreview);

const previewMotion = {
  x: innerWidth * .742,
  y: innerHeight * .56,
  targetX: innerWidth * .742,
  targetY: innerHeight * .56,
  active:false,
  anchor:null,
};

let previewFrame = 0;
function setPreviewTarget(clientX, clientY, anchor = previewMotion.anchor) {
  const preview = document.querySelector("#projectPreview");
  if (anchor) previewMotion.anchor = anchor;
  const horizontalIntent = Math.max(-1, Math.min(1, (clientX - innerWidth * .5) / (innerWidth * .5 || 1)));
  previewMotion.targetX = innerWidth * .742 + horizontalIntent * 25;

  const rect = previewMotion.anchor?.getBoundingClientRect?.();
  const anchorCenter = rect ? rect.top + rect.height * .5 : clientY;
  const verticalIntent = Math.max(-80, Math.min(80, (clientY - anchorCenter) * .55));
  if (!previewFrame && previewMotion.active) previewFrame = requestAnimationFrame(animateProjectPreview);
  const previewHalf = (preview.offsetHeight || Math.min(520, innerHeight * .5)) * .5;
  previewMotion.targetY = Math.max(previewHalf + 16, Math.min(innerHeight - previewHalf - 16, anchorCenter + verticalIntent));
}

function animateProjectPreview() {
  previewFrame = 0;
  if (!previewMotion.active || document.hidden || document.body.dataset.route !== "projects") return;
  const preview = document.querySelector("#projectPreview");
  const xEase = reduceMotionPreference.matches ? 1 : .08;
  const yEase = reduceMotionPreference.matches ? 1 : .14;
  previewMotion.x += (previewMotion.targetX - previewMotion.x) * xEase;
  previewMotion.y += (previewMotion.targetY - previewMotion.y) * yEase;
  preview.style.setProperty("--preview-left", `${previewMotion.x}px`);
  preview.style.setProperty("--preview-top", `${previewMotion.y}px`);
  if (Math.abs(previewMotion.targetX - previewMotion.x) + Math.abs(previewMotion.targetY - previewMotion.y) > .1) {
    previewFrame = requestAnimationFrame(animateProjectPreview);
  }
}

let projectParallaxFrame = 0;
function updateProjectParallax() {
  projectParallaxFrame = 0;
  const viewportHeight = innerHeight || 1;
  const visibleTop = Math.max(0, document.querySelector(".site-nav")?.getBoundingClientRect().bottom || 0);
  const cards = document.querySelectorAll(".project-gallery-card:has(.project-gallery-card__media > .project-art)");
  const positions = Array.from(cards, card => card.querySelector(".project-gallery-card__frame").getBoundingClientRect());
  cards.forEach((card, index) => {
    const rect = positions[index];
    const travel = Math.max(1, viewportHeight - visibleTop - rect.height);
    const positionInViewport = Math.max(0, Math.min(1, (rect.top - visibleTop) / travel));
    const titlePosition = reduceMotionPreference.matches
      ? rect.height * .5
      : rect.height * (.375 + positionInViewport * .25);
    const mediaShift = reduceMotionPreference.matches ? 0 : (positionInViewport - .5) * 36;
    card.style.setProperty("--project-title-y", `${titlePosition}px`);
    card.style.setProperty("--project-media-y", `${mediaShift}px`);
  });
}

function queueProjectParallax() {
  if (projectParallaxFrame || routeParts()[0] !== "projects" || routeParts()[1]) return;
  projectParallaxFrame = requestAnimationFrame(updateProjectParallax);
}

addEventListener("scroll", queueProjectParallax, { passive:true });
addEventListener("resize", queueProjectParallax, { passive:true });
addEventListener("hashchange", () => {
  requestAnimationFrame(() => requestAnimationFrame(queueProjectParallax));
});
document.fonts?.ready.then(() => {
  requestAnimationFrame(() => requestAnimationFrame(queueProjectParallax));
});
document.querySelector("#projectFilmstrip").addEventListener("pointerover", (event) => {
  if (touchProjectPreviewMedia.matches || event.pointerType !== "mouse" || projectPreviewPortal.classList.contains("is-touch-open")) return;
  const card = event.target.closest("[data-project-slug]");
  if (!card || card.contains(event.relatedTarget)) return;
  const clip = card.querySelector("video");
  if (clip && !reduceMotionPreference.matches) clip.play().catch(() => {});
  showProjectPreview(linkedItem(card.dataset.projectSlug), event);
});
document.querySelector("#projectFilmstrip").addEventListener("pointerout", (event) => {
  const card = event.target.closest("[data-project-slug]");
  if (card && !card.contains(event.relatedTarget)) card.querySelector("video")?.pause();
});
addEventListener("hashchange", () => {
  document.querySelectorAll("#projectFilmstrip video").forEach(clip => clip.pause());
});
document.addEventListener("visibilitychange", () => {
  if (document.hidden) document.querySelectorAll("#projectFilmstrip video").forEach(clip => clip.pause());
});
reduceMotionPreference.addEventListener("change", (event) => {
  if (event.matches) document.querySelectorAll("#projectFilmstrip video").forEach(clip => clip.pause());
});
document.querySelector("#projectFilmstrip").addEventListener("pointerleave", hideProjectPreview);
document.querySelector("#projectFilmstrip").addEventListener("pointerdown", rememberProjectPointer);
document.querySelector("#projectFilmstrip").addEventListener("click", handleProjectTouchPreview);

const projectStripMotion = { target:scrollY * .72, position:scrollY * .72 };
const stripA = document.querySelector("#projectStripA");
const stripB = document.querySelector("#projectStripB");
let stripWidthA = 0;
let stripWidthB = 0;
const stripObserver = new ResizeObserver(() => {
  stripWidthA = stripA.scrollWidth / 2;
  stripWidthB = stripB.scrollWidth / 2;
  queueProjectStrips();
});
stripObserver.observe(stripA);
stripObserver.observe(stripB);
let stripFrame = 0;
function queueProjectStrips() {
  if (document.hidden || routeParts()[0] !== "projects" || routeParts()[1]) return;
  projectStripMotion.target = scrollY * .72;
  if (!stripFrame) stripFrame = requestAnimationFrame(animateProjectStrips);
}
addEventListener("scroll", queueProjectStrips, { passive:true });
addEventListener("resize", queueProjectStrips);
addEventListener("hashchange", queueProjectStrips);
document.addEventListener("visibilitychange", queueProjectStrips);
function animateProjectStrips() {
  stripFrame = 0;
  if (document.hidden || routeParts()[0] !== "projects" || routeParts()[1]) return;
  const remaining = projectStripMotion.target - projectStripMotion.position;
  const settled = Math.abs(remaining) < .1 || reduceMotionPreference.matches;
  projectStripMotion.position = settled ? projectStripMotion.target : projectStripMotion.position + remaining * .075;
  if (stripWidthA && stripWidthB) {
    const a = ((projectStripMotion.position % stripWidthA) + stripWidthA) % stripWidthA;
    const b = ((projectStripMotion.position * .82 % stripWidthB) + stripWidthB) % stripWidthB;
    stripA.style.transform = `translate3d(${-a}px,0,0)`;
    stripB.style.transform = `translate3d(${b - stripWidthB}px,0,0)`;
  }
  if (!settled) stripFrame = requestAnimationFrame(animateProjectStrips);
}

function renderNotes() {
  const notes = itemsOfType("note");
  const grid = document.querySelector("#notesGrid");
  const noteMarkup = (item, cycle) => `
    <article class="note-card${cycle === 1 ? "" : " note-card--clone"}" data-surface="card" data-note-cycle="${cycle}"${cycle === 1 ? "" : ' aria-hidden="true"'}>
      <div class="note-card__meta"><span>NOTE / ${escapeText(item.area || "FIELD")}</span><time>${escapeText(item.date || item.updated || "")}</time></div>
      <h2>${escapeText(item.title)}</h2><p>${escapeText(item.summary)}</p>
      <div class="note-card__excerpt">${item.html.replace(/<[^>]+>/g, " ").trim().slice(0, 220)}</div>
      <footer>${tagsMarkup(item.tags, 3)}<span>${escapeText(item.readingTime || "")}</span></footer>
      <a href="${itemHref(item)}" aria-label="阅读 ${escapeText(item.title)}"${cycle === 1 ? "" : ' tabindex="-1"'}>阅读笔记 →</a>
    </article>`;
  grid.innerHTML = notes.length
    ? [0, 1, 2].map((cycle) => notes.map((item) => noteMarkup(item, cycle)).join("")).join("")
    : `<p class="empty-state">暂无公开笔记。</p>`;
  setupNotesRail(grid);
}

function setupNotesRail(rail) {
  const first = rail.querySelector('[data-note-cycle="0"]');
  if (!first) return;
  const repeat = [...rail.querySelectorAll('[data-note-cycle="2"]')];
  let velocity = 0;
  let frame = 0;
  let lastTime = 0;
  let cycleWidth = 0;
  let position = 0;
  let extraCycles = 0;

  const wrap = x => cycleWidth + ((x % cycleWidth) + cycleWidth) % cycleWidth;
  const move = x => {
    position = wrap(x);
    rail.scrollLeft = position;
  };
  const measure = () => {
    if (!rail.clientWidth) return;
    const gap = parseFloat(getComputedStyle(rail).columnGap);
    const width = (parseFloat(getComputedStyle(first).width) + gap) * repeat.length;
    if (!(width > 0)) return;
    const needed = Math.max(0, Math.ceil((rail.clientWidth + 2) / width) - 1);
    while (extraCycles < needed) {
      rail.append(...repeat.map(card => card.cloneNode(true)));
      extraCycles++;
    }
    if (width === cycleWidth) return;
    const progress = cycleWidth ? wrap(position) / cycleWidth - 1 : 0;
    cycleWidth = width;
    move(progress * width);
  };

  const animate = (time) => {
    const elapsed = Math.min(40, time - lastTime);
    lastTime = time;
    if (Math.abs(velocity) < .025 || !rail.clientWidth) {
      velocity = 0;
      frame = 0;
      return;
    }
    const drag = Math.exp(-elapsed / 135);
    move(position + velocity * 135 * (1 - drag));
    velocity *= drag;
    frame = requestAnimationFrame(animate);
  };

  rail.addEventListener("wheel", (event) => {
    if (!cycleWidth || event.ctrlKey || !event.cancelable) return;
    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? rail.clientWidth : 1;
    const delta = (Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY) * unit;
    if (!delta) return;
    event.preventDefault();
    if (reduceMotionPreference.matches) {
      cancelAnimationFrame(frame);
      frame = velocity = 0;
      move(rail.scrollLeft + delta);
      return;
    }
    velocity = Math.max(-5.5, Math.min(5.5, velocity + delta * .009));
    if (!frame) {
      position = rail.scrollLeft;
      lastTime = performance.now();
      frame = requestAnimationFrame(animate);
    }
  }, { passive:false });

  rail.addEventListener("scroll", () => {
    if (frame || !cycleWidth || !rail.clientWidth) return;
    const x = rail.scrollLeft;
    position = x;
    if (x < cycleWidth - 1 || x >= 2 * cycleWidth + 1) move(x);
  }, { passive:true });

  new ResizeObserver(measure).observe(rail);
}

let aboutReady = false;
function renderAbout() {
  const profile = itemsOfType("about")[0];
  if (!profile || aboutReady) return;
  aboutReady = true;
  document.querySelector("#aboutThesis").innerHTML = `<span>DIRECTION / JASON ZHANG</span><h1>${escapeText(profile.thesis || profile.summary)}</h1>`;
  const path = Array.isArray(profile.path) ? profile.path : [];
  document.querySelector("#aboutTrajectory").innerHTML = path.map((record) => {
    const [time, title, note] = splitRecord(record);
    return `<div><time>${escapeText(time)}</time><strong>${escapeText(title)}</strong><span>${escapeText(note)}</span></div>`;
  }).join("");
  const modes = Array.isArray(profile.workingMode) ? profile.workingMode : [];
  document.querySelector("#workingMode").innerHTML = modes.map((record, index) => {
    const [title, note] = splitRecord(record);
    return `<article><span>${String.fromCharCode(65 + index)}</span><h2>${escapeText(title)}</h2><p>${escapeText(note)}</p></article>`;
  }).join("");
  renderReadingField();
  renderSteamField();
  if (!snapshotMode || publicMode) {
    void import("./codex-activity.js").then(({ renderCodexActivity }) => renderCodexActivity());
  }
  if (!publicMode && !duolingoRefreshTimer) {
    void refreshDuolingo();
    duolingoRefreshTimer = scheduleAboutRefresh(refreshDuolingo);
  }
}

async function refreshDuolingo() {
  const streak = document.querySelector("#duolingoStreak");
  if (!streak) return;
  try {
    const response = await fetch("/api/duolingo", { cache: "no-store" });
    if (!response.ok) return;
    const data = await response.json();
    if (!data.available || !Number.isSafeInteger(data.streak) || data.streak < 0) return;
    streak.querySelector("strong").textContent = data.streak;
    streak.hidden = false;
    if (Array.isArray(data.languages) && data.languages.length) {
      document.querySelector("#duolingoLanguages").textContent = data.languages.join(" & ");
    }
  } catch {
    // Leave the last rendered snapshot visible on a transient connection failure.
  }
}

function steamProfileLink(value) {
  const link = String(value || "").trim();
  return /^https:\/\/steamcommunity\.com\/(?:id|profiles)\//i.test(link) ? link : "";
}

function steamImage(value) {
  const link = String(value || "").trim();
  return /^https:\/\//i.test(link) ? link : "";
}

function steamHours(minutes) {
  const hours = Math.max(0, Number(minutes || 0) / 60);
  return hours >= 100 ? hours.toFixed(0) : hours.toFixed(1);
}

function renderSteamProfile(data) {
  const profile = document.querySelector("#steamPersonalProfile");
  const portrait = document.querySelector("#steamProfileAvatar");
  const source = document.querySelector("#steamProfileSource");
  const profileUrl = steamProfileLink(data.profileUrl);
  const avatar = steamImage(data.avatar);
  if (portrait.querySelector("img")?.getAttribute("src") !== avatar) {
    portrait.innerHTML = avatar ? `<img src="${escapeText(avatar)}" alt="" referrerpolicy="no-referrer" />` : "◉";
  }
  document.querySelector("#steamProfileName").textContent = data.name || "Steam player";
  document.querySelector("#steamProfileStatus").textContent = data.snapshot ? "Profile snapshot" : data.status || "Offline";
  source.hidden = !profileUrl;
  if (profileUrl) source.href = profileUrl;
  else source.removeAttribute("href");
  document.querySelector("#steamProfileStats").innerHTML = `
    <div><dt>Games owned</dt><dd>${Number(data.gamesOwned || 0).toLocaleString()}</dd></div>
    <div><dt>Total playtime</dt><dd>${steamHours(data.totalMinutes)} <small>hrs</small></dd></div>
    <div><dt>Last 14 days</dt><dd>${steamHours(data.recentMinutes)} <small>hrs</small></dd></div>`;
  document.querySelector("#steamProfileMessage").hidden = true;
  profile.hidden = false;
}

const aboutSyncTime = new Intl.DateTimeFormat("en-GB", {
  day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZoneName: "short",
});

async function refreshSteamLife() {
  if (steamLifeState.request) return steamLifeState.request;
  const status = document.querySelector("#steamSyncStatus");
  const message = document.querySelector("#steamProfileMessage");
  steamLifeState.request = fetchAbout("/api/steam", { cache: "no-store" })
    .then(async (response) => {
      const data = await response.json();
      if (!response.ok || !data.available) throw new Error(data.error || "unavailable");
      if (steamLifeState.updatedAt !== data.generatedAt) {
        renderSteamProfile(data);
        steamLibrary.update(data);
        steamLifeState.updatedAt = data.generatedAt;
      }
      if (status) {
        const syncedAt = aboutSyncTime.format(new Date(data.generatedAt));
        status.textContent = data.snapshot ? `Snapshot · ${syncedAt}` : `Synced ${syncedAt}`;
      }
      return data;
    })
    .catch((error) => {
      if (steamLifeState.updatedAt) {
        if (status) status.textContent = "Showing last Steam sync";
        return;
      }
      message.hidden = false;
      if (error?.message === "snapshot-unavailable") {
        message.textContent = "The Steam profile will appear after the publishing device syncs its snapshot.";
        if (status) status.textContent = "Snapshot unavailable";
        return;
      }
      const notConfigured = error?.message === "not-configured";
      const privateProfile = error?.message === "private-or-unavailable";
      message.textContent = notConfigured ? "Set up Steam on the publishing device to show this profile." : privateProfile ? "Steam game details are unavailable for this profile." : "Steam data is temporarily unavailable.";
      if (status) status.textContent = notConfigured ? "Steam setup required" : "Steam data unavailable";
    })
    .finally(() => { steamLifeState.request = null; });
  return steamLifeState.request;
}

function renderSteamField() {
  refreshSteamLife();
  if (!steamLifeState.timer) steamLifeState.timer = setInterval(() => {
    if (!document.hidden && document.querySelector('[data-page="about"].is-active')) refreshSteamLife();
  }, snapshotMode ? 15_000 : 120_000);
}

function readingLink(value) {
  const link = String(value || "").trim();
  return /^(?:https:\/\/|weread:\/\/)/i.test(link) ? link : "";
}

function readingImage(value) {
  const link = String(value || "").trim();
  return /^https:\/\//i.test(link) ? link : "";
}

function readingDuration(seconds) {
  const totalMinutes = Math.max(0, Math.round(Number(seconds || 0) / 60));
  if (totalMinutes < 60) return `${totalMinutes} min`;
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return minutes ? `${hours}h ${minutes}m` : `${hours}h`;
}

function renderReadingTagCloud(tags = []) {
  const svg = document.querySelector("#readingTagCloud");
  if (!svg) return;
  svg.replaceChildren();
  const entries = tags
    .filter((tag) => tag?.label)
    .sort((a, b) => Number(b.weight) - Number(a.weight))
    .slice(0, 24);
  if (!entries.length) return;

  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d");
  const boxes = [];
  const width = 760;
  const height = 430;
  const intersects = (box) => boxes.some((placed) => !(
    box.right + 8 < placed.left || box.left - 8 > placed.right
    || box.bottom + 5 < placed.top || box.top - 5 > placed.bottom
  ));

  entries.forEach((tag, index) => {
    const weight = Math.max(0, Math.min(1, Number(tag.weight) || 0));
    const fontSize = Math.round(15 + Math.pow(weight, .7) * (tag.kind === "author" ? 38 : 26));
    context.font = `${tag.kind === "author" ? 580 : 520} ${fontSize}px "Noto Serif SC", "Microsoft YaHei", sans-serif`;
    const textWidth = context.measureText(tag.label).width;
    let position = null;
    for (let step = 0; step < 1800; step += 1) {
      const angle = step * .48 + index * 1.7;
      const radius = 7.2 * Math.sqrt(step);
      const x = width / 2 + Math.cos(angle) * radius;
      const y = height / 2 + Math.sin(angle) * radius * .54;
      const box = {
        left: x - textWidth / 2,
        right: x + textWidth / 2,
        top: y - fontSize * .58,
        bottom: y + fontSize * .58,
      };
      if (box.left < 18 || box.right > width - 18 || box.top < 18 || box.bottom > height - 18 || intersects(box)) continue;
      position = { x, y, box };
      break;
    }
    if (!position) return;
    boxes.push(position.box);
    const text = document.createElementNS("http://www.w3.org/2000/svg", "text");
    text.setAttribute("x", position.x.toFixed(1));
    text.setAttribute("y", position.y.toFixed(1));
    text.setAttribute("text-anchor", "middle");
    text.setAttribute("dominant-baseline", "middle");
    text.setAttribute("class", `reading-tag reading-tag--${tag.kind}`);
    text.style.fontSize = `${fontSize}px`;
    text.style.setProperty("--tag-opacity", String(.32 + weight * .68));
    const title = document.createElementNS("http://www.w3.org/2000/svg", "title");
    title.textContent = tag.detail ? `${tag.label} · ${tag.detail}` : tag.label;
    text.append(title, document.createTextNode(tag.label));
    svg.append(text);
  });
}

function renderCurrentReading(data) {
  const target = document.querySelector("#currentReading");
  const book = data.current;
  if (!target) return;
  if (!book) {
    target.innerHTML = `<div class="reading-life__empty"><span>CURRENT READING</span><p>No current book is available.</p></div>`;
    return;
  }
  const readerHref = readingLink(book.readerLink);
  const href = readerHref || readingLink(book.deepLink);
  const cover = readingImage(book.cover);
  const progress = Math.max(0, Math.min(100, Number(book.progress) || 0));
  const companionDays = Math.max(1, Number(data.stats?.companionDays) || 1);
  const totalHours = Math.max(0, Math.round((Number(data.stats?.totalReadSeconds) || 0) / 3600));
  const coverMarkup = cover
    ? `<img src="${escapeText(cover)}" alt="Cover of ${escapeText(book.title)}" referrerpolicy="no-referrer" />`
    : `<span class="current-reading__monogram" aria-hidden="true">${escapeText(book.title.slice(0, 1))}</span>`;
  const coverFrame = href
    ? `<a class="current-reading__cover" href="${escapeText(href)}" aria-label="Open ${escapeText(book.title)} in WeRead">${coverMarkup}</a>`
    : `<div class="current-reading__cover">${coverMarkup}</div>`;
  target.innerHTML = `<header class="current-reading__header">${readingIdentityMarkup(data.profile) || '<div class="reading-identity"><strong>My reading history</strong></div>'}<p class="reading-companion"><span>With WeRead since <time datetime="2024-05-11">May 2024</time></span><span><strong>${companionDays}</strong> days · <strong>${totalHours}</strong> hours read</span></p></header>
    ${coverFrame}
    <div class="current-reading__copy">
      <div class="current-reading__now">
        <span>NOW READING</span>
        <h3>${escapeText(book.title)}</h3>
        <p>${escapeText(book.author)}</p>
      </div>
      <div class="reading-progress" role="progressbar" aria-label="Reading progress" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${progress}">
        <i style="--reading-progress:${progress / 100}"></i>
      </div>
      <div class="current-reading__meta">
        <strong>${progress}%</strong>
        <span>${readingDuration(data.month?.readSeconds)} this month</span>
        ${book.lastRead ? `<time datetime="${escapeText(book.lastRead)}">Last read ${escapeText(book.lastRead)}</time>` : ""}
      </div>
      ${href ? `<a class="current-reading__open" href="${escapeText(href)}">${readerHref ? "Continue reading" : "View in WeRead"} ↗</a>` : ""}
    </div>`;
}

function bookCoverMarkup(book, lazy = false) {
  const cover = readingImage(book.cover);
  const face = cover
    ? `<img src="${escapeText(cover)}" alt=""${lazy ? ' loading="lazy"' : ""} draggable="false" decoding="async" referrerpolicy="no-referrer" />`
    : `<span class="book-object__fallback">${escapeText(book.title.slice(0, 1))}</span>`;
  return `<span class="book-object" aria-hidden="true"><span class="book-object__pages"></span><span class="book-object__face">${face}</span></span>`;
}

function initBookBank(target, totalCount, profile) {
  const books = Array.from(target.querySelectorAll(".book-bank__entry-book")).map((node) => ({
    id: node.dataset.id || "",
    title: node.dataset.title || "",
    author: node.dataset.author || "",
    cover: node.dataset.cover || "",
    href: node.dataset.href || "",
  }));
  if (!books.length) return null;

  const CONFIG = Object.freeze({
    coverWidth: 156,
    coverRatio: 1.5,
    gapX: 86,
    gapY: 72,
    autoAxisSpeed: 67.5,
    pressedScale: .85,
    releaseDelay: 900,
    wheelImpulse: 5.2,
    wheelDirectGain: .72,
    inertiaFriction: .9,
    inertiaStopSpeed: 6,
    dragThreshold: 6,
    velocityBlend: .38,
    maxReleaseSpeed: 1400,
    directionSpeedFloor: 80,
  });
  const fineHover = matchMedia("(hover: hover) and (pointer: fine)");
  const overlay = document.createElement("section");
  overlay.className = "book-bank-layer";
  overlay.style.setProperty("--book-pressed-scale", String(CONFIG.pressedScale));
  overlay.hidden = true;
  overlay.setAttribute("role", "dialog");
  overlay.setAttribute("aria-modal", "true");
  overlay.setAttribute("aria-label", "finished bookshelf");
  overlay.setAttribute("data-cursor", "inspect");
  overlay.innerHTML = `<div class="book-bank-layer__scrim" aria-hidden="true"></div>
    <div class="book-bank-layer__viewport" data-cursor="inspect" tabindex="-1">
      <div class="book-bank-layer__grid" aria-label="Finished books"></div>
      <div class="book-bank-layer__count" aria-hidden="true"><span>BOOK BANK</span><b>${String(totalCount).padStart(2, "0")}</b></div>
    </div><div class="book-bank-layer__tools"><button type="button" data-close-shelf>Close shelf</button></div><p class="book-bank-layer__help">Drag to explore · ${fineHover.matches ? 'Click a cover for details' : 'Tap a cover for details'}</p>`;
  document.body.append(overlay);

  const viewport = overlay.querySelector(".book-bank-layer__viewport");
  const grid = overlay.querySelector(".book-bank-layer__grid");
  const scrim = overlay.querySelector(".book-bank-layer__scrim");
  const state = {
    open: false, preview: false, pressed: false, dragged: false, pointerId: null,
    x: 0, y: 0, targetX: 0, targetY: 0, lastX: 0, lastY: 0,
    velocityX: 0, velocityY: 0, lastPointerTime: 0,
    autoDirectionX: -1, autoDirectionY: -1,
    lastTime: 0, resumeAt: 0, frame: 0, scrollY: 0, focus: null,
    stepX: 0, stepY: 0, cols: 0, rows: 0, tiles: [], inertSiblings: [], destroyed: false,
    downTile: null, startX: 0, startY: 0,
    viewWidth: 0, viewHeight: 0, coverWidth: 0, coverHeight: 0,
  };
  const coverPreview = createBookCoverPreview(viewport, books, reduceMotionPreference);
  const details = createReadingDetails({ parent: overlay, profile,
    onOpen() {
      cancelAnimationFrame(state.frame); state.frame = 0;
      overlay.classList.add('has-reading-detail');
      coverPreview.suspend(true);
    },
    onClose() {
      overlay.classList.remove('has-reading-detail');
      coverPreview.suspend(false);
      if (state.open && !state.destroyed) {
        state.lastTime = 0;
        state.resumeAt = grid.contains(document.activeElement) && document.activeElement.matches(':focus-visible') ? Infinity : performance.now() + CONFIG.releaseDelay;
        if (!state.frame) state.frame = requestAnimationFrame(tick);
      }
    },
  });
  function openBookDetails(index) {
    if (index >= 0 && books[index]) details.open(books[index]);
  }
  const wrap = (value, size) => size ? ((value % size) + size) % size : 0;

  function chooseAutoDirection(velocityX, velocityY) {
    const speed = Math.hypot(velocityX, velocityY);
    if (speed < CONFIG.directionSpeedFloor) return;
    const unitX = velocityX / speed;
    const unitY = velocityY / speed;
    const diagonal = Math.SQRT1_2;
    const candidates = [
      [-diagonal, -diagonal],
      [diagonal, diagonal],
      [diagonal, -diagonal],
      [-diagonal, diagonal],
    ];
    const nearest = candidates.reduce((best, candidate) => (
      unitX * candidate[0] + unitY * candidate[1]
        > unitX * best[0] + unitY * best[1] ? candidate : best
    ));
    state.autoDirectionX = Math.sign(nearest[0]);
    state.autoDirectionY = Math.sign(nearest[1]);
  }

  function buildGrid() {
    coverPreview.reset();
    const width = viewport.clientWidth || innerWidth;
    const height = viewport.clientHeight || innerHeight;
    const coverWidth = Math.min(CONFIG.coverWidth, Math.max(108, width * .14));
    const coverHeight = coverWidth * CONFIG.coverRatio;
    state.viewWidth = width; state.viewHeight = height;
    state.coverWidth = coverWidth; state.coverHeight = coverHeight;
    state.stepX = coverWidth + Math.min(CONFIG.gapX, width * .075);
    state.stepY = coverHeight + Math.min(CONFIG.gapY, height * .09);
    state.cols = Math.ceil(width / state.stepX) + 3;
    state.rows = Math.ceil(height / state.stepY) + 3;
    grid.replaceChildren();
    state.tiles = [];
    for (let row = 0; row < state.rows; row += 1) {
      for (let col = 0; col < state.cols; col += 1) {
        const node = document.createElement("button");
        node.type = 'button';
        node.className = "book-bank-tile";
        node.style.setProperty("--tile-width", `${coverWidth}px`);
        node.style.setProperty("--tile-delay", `${Math.min(360, (Math.abs(row - state.rows / 2) + Math.abs(col - state.cols / 2)) * 24)}ms`);
        node.draggable = false;
        grid.append(node);
        state.tiles.push({ node, row, col, bookIndex: -1 });
      }
    }
    draw();
  }

  function showTileBook(tile, index) {
    if (tile.bookIndex === index) return;
    const book = books[index];
    const node = tile.node;
    tile.bookIndex = index;
    node.classList.remove('is-previewed', 'has-previewed');
    node.dataset.bookIndex = String(index);
    node.dataset.bookId = book.id;
    node.setAttribute("aria-label", `Reading details for ${book.title}`);
    node.setAttribute('aria-haspopup', 'dialog');
    node.innerHTML = `<span class="book-bank-tile__image">${bookCoverMarkup(book)}</span>`;
  }

  function draw() {
    const spanX = state.cols * state.stepX;
    const spanY = state.rows * state.stepY;
    const originX = -state.stepX * 1.5;
    const originY = -state.stepY * 1.5;
    state.tiles.forEach((tile) => {
      const rawX = tile.col * state.stepX + state.x - originX;
      const rawY = tile.row * state.stepY + state.y - originY;
      const wrapX = Math.floor(rawX / spanX);
      const wrapY = Math.floor(rawY / spanY);
      const x = originX + wrap(rawX, spanX);
      const y = originY + wrap(rawY, spanY);
      const worldCol = tile.col - wrapX * state.cols;
      const worldRow = tile.row - wrapY * state.rows;
      const bookIndex = wrap(worldRow * (state.cols + 2) + worldCol, books.length);
      showTileBook(tile, bookIndex);
      tile.x = x; tile.y = y;
      tile.previewKey = `${tile.row}:${tile.col}:${bookIndex}`;
      tile.node.style.transform = `translate3d(${x.toFixed(2)}px,${y.toFixed(2)}px,0)`;
      tile.node.tabIndex = x >= 0 && y >= 0 && x + state.coverWidth <= state.viewWidth && y + state.coverHeight <= state.viewHeight ? 0 : -1;
    });
    coverPreview.update(state.tiles, state);
  }

  function tick(now) {
    if (!state.open || state.destroyed || details.isOpen) { state.frame = 0; return; }
    const dt = state.lastTime ? Math.min(40, now - state.lastTime) / 1000 : 0;
    state.lastTime = now;
    if (!state.pressed) {
      const inertialSpeed = Math.hypot(state.velocityX, state.velocityY);
      if (inertialSpeed > CONFIG.inertiaStopSpeed) {
        state.x += state.velocityX * dt;
        state.y += state.velocityY * dt;
        const damping = Math.pow(CONFIG.inertiaFriction, dt * 60);
        state.velocityX *= damping;
        state.velocityY *= damping;
        state.targetX = state.x;
        state.targetY = state.y;
      } else {
        state.velocityX = 0;
        state.velocityY = 0;
      }
      if (!reduceMotionPreference.matches && now >= state.resumeAt
        && state.velocityX === 0 && state.velocityY === 0) {
        state.x += state.autoDirectionX * CONFIG.autoAxisSpeed * dt;
        state.y += state.autoDirectionY * CONFIG.autoAxisSpeed * dt;
        state.targetX = state.x;
        state.targetY = state.y;
      }
    }
    draw();
    state.frame = requestAnimationFrame(tick);
  }

  function open() {
    if (state.open || state.destroyed) return;
    state.open = true;
    state.focus = document.activeElement;
    state.scrollY = scrollY;
    state.resumeAt = performance.now() + CONFIG.releaseDelay;
    overlay.hidden = false;
    target.setAttribute("aria-expanded", "true");
    document.documentElement.classList.add("book-bank-active");
    document.body.classList.add("book-bank-active");
    document.body.style.top = `-${state.scrollY}px`;
    state.inertSiblings = [...document.body.children]
      .filter((node) => node !== overlay && !node.matches(".galaxy-backdrop,.cursor,.impact,script"))
      .map((node) => [node, node.hasAttribute("inert")]);
    state.inertSiblings.forEach(([node]) => node.setAttribute("inert", ""));
    buildGrid();
    requestAnimationFrame(() => {
      overlay.classList.add("is-open");
      viewport.focus?.({ preventScroll: true });
    });
    state.lastTime = 0;
    state.frame = requestAnimationFrame(tick);
  }

  function setPreview(active) {
    state.preview = active;
    target.classList.toggle("is-preview", active);
    target.setAttribute("aria-label", active ? "Open the full bookshelf" : "Open the finished bookshelf");
    const title = target.querySelector(".book-bank__prompt b");
    const hint = target.querySelector(".book-bank__prompt small");
    if (title) title.textContent = "Enter the shelf";
    if (hint) hint.textContent = fineHover.matches ? (active ? "Click to open" : "Hover to preview · Click to open") : "Tap to open";
  }

  function releasePointer(event, cancelled = false) {
    if (!state.pressed) return;
    state.pressed = false;
    state.pointerId = null;
    overlay.classList.remove("is-pressed", "is-dragging");
    state.resumeAt = performance.now() + CONFIG.releaseDelay;
    if (cancelled || !state.dragged) {
      state.targetX = state.x;
      state.targetY = state.y;
      state.velocityX = 0;
      state.velocityY = 0;
    } else {
      const speed = Math.hypot(state.velocityX, state.velocityY);
      chooseAutoDirection(state.velocityX, state.velocityY);
      const limit = speed > CONFIG.maxReleaseSpeed ? CONFIG.maxReleaseSpeed / speed : 1;
      state.velocityX *= limit;
      state.velocityY *= limit;
      state.targetX = state.x;
      state.targetY = state.y;
    }
    try { viewport.releasePointerCapture(event.pointerId); } catch {}
  }

  function close() {
    if (!state.open) return;
    if (state.pressed) releasePointer({ pointerId: state.pointerId }, true);
    state.open = false;
    coverPreview.reset();
    details.close();
    cancelAnimationFrame(state.frame);
    state.frame = 0;
    overlay.classList.remove("is-open");
    target.setAttribute("aria-expanded", "false");
    document.documentElement.classList.remove("book-bank-active");
    document.body.classList.remove("book-bank-active");
    document.body.style.top = "";
    state.inertSiblings.forEach(([node, wasInert]) => { if (!wasInert) node.removeAttribute("inert"); });
    state.inertSiblings = [];
    scrollTo({ top: state.scrollY, behavior: "instant" });
    setTimeout(() => { if (!state.open) overlay.hidden = true; }, 480);
    state.focus?.focus?.({ preventScroll: true });
  }

  const onEntryPointerEnter = () => { if (fineHover.matches) setPreview(true); };
  const onEntryPointerLeave = () => { if (fineHover.matches && !state.open) setPreview(false); };
  const onEntryClick = () => open();
  const onEntryKey = (event) => {
    if (event.key === "Enter" || event.key === " ") { event.preventDefault(); open(); }
  };
  const onPointerDown = (event) => {
    coverPreview.point(event);
    if (event.button === 2 && event.target.closest('.book-bank-tile')) {
      state.resumeAt = performance.now() + 1500;
      state.targetX = state.x; state.targetY = state.y;
      return;
    }
    if (event.button !== 0 || state.pressed || !event.isPrimary) return;
    event.preventDefault();
    state.pressed = true;
    state.dragged = false;
    state.pointerId = event.pointerId;
    state.lastX = event.clientX;
    state.lastY = event.clientY;
    state.startX = event.clientX;
    state.startY = event.clientY;
    const tile = event.target.closest('.book-bank-tile');
    state.downTile = tile;
    state.lastPointerTime = event.timeStamp;
    state.velocityX = 0;
    state.velocityY = 0;
    state.targetX = state.x;
    state.targetY = state.y;
    state.resumeAt = Infinity;
    overlay.classList.add("is-pressed");
    viewport.setPointerCapture?.(event.pointerId);

  };
  const onPointerMove = (event) => {
    coverPreview.point(event);
    if (!state.pressed || event.pointerId !== state.pointerId) return;
    const dx = event.clientX - state.lastX;
    const dy = event.clientY - state.lastY;
    const dt = Math.max(8, event.timeStamp - state.lastPointerTime) / 1000;
    if (Math.hypot(event.clientX - state.startX, event.clientY - state.startY) >= CONFIG.dragThreshold || state.dragged) {
      state.dragged = true;
      overlay.classList.add("is-dragging");
    }
    state.lastX = event.clientX;
    state.lastY = event.clientY;
    state.lastPointerTime = event.timeStamp;
    const instantX = dx / dt;
    const instantY = dy / dt;
    state.velocityX += (instantX - state.velocityX) * CONFIG.velocityBlend;
    state.velocityY += (instantY - state.velocityY) * CONFIG.velocityBlend;
    state.x += dx;
    state.y += dy;
    state.targetX = state.x;
    state.targetY = state.y;
    draw();
  };
  const onPointerUp = (event) => {
    if (!state.pressed || event.pointerId !== state.pointerId) return;
    const tile = state.downTile;
    const moved = Math.hypot(event.clientX - state.startX, event.clientY - state.startY);
    const activate = tile?.isConnected && !state.dragged && moved < CONFIG.dragThreshold;
    releasePointer(event);
    if (activate) {
      tile.focus({ preventScroll: true });
      openBookDetails(Number(tile.dataset.bookIndex));
    }
  };
  const onWheel = (event) => {
    event.preventDefault();
    if (state.pressed) return;
    const deltaUnit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? state.viewHeight : 1;
    const deltaX = Math.max(-240, Math.min(240, event.deltaX * deltaUnit));
    const deltaY = Math.max(-240, Math.min(240, event.deltaY * deltaUnit));
    if (reduceMotionPreference.matches) {
      state.x -= deltaX * CONFIG.wheelDirectGain;
      state.y -= deltaY * CONFIG.wheelDirectGain;
      state.velocityX = 0;
      state.velocityY = 0;
      state.targetX = state.x;
      state.targetY = state.y;
      draw();
      return;
    }
    // Wheel and pointer release now feed the same velocity vector. New wheel
    // input adds momentum instead of replacing an active throw or easing to a
    // fixed destination, so motion continues naturally after the wheel stops.
    state.velocityX -= deltaX * CONFIG.wheelImpulse;
    state.velocityY -= deltaY * CONFIG.wheelImpulse;
    const speed = Math.hypot(state.velocityX, state.velocityY);
    if (speed > CONFIG.maxReleaseSpeed) {
      const limit = CONFIG.maxReleaseSpeed / speed;
      state.velocityX *= limit;
      state.velocityY *= limit;
    }
    chooseAutoDirection(state.velocityX, state.velocityY);
    state.targetX = state.x;
    state.targetY = state.y;
    state.resumeAt = performance.now() + CONFIG.releaseDelay;
  };
  const onGridClick = (event) => {
    event.preventDefault();
    const tile = event.target.closest('.book-bank-tile');
    if (tile && event.detail === 0) openBookDetails(Number(tile.dataset.bookIndex));
  };
  const onContextMenu = (event) => {
    const tile = event.target.closest('.book-bank-tile');
    if (!tile) return;
    event.preventDefault();
    if (state.pressed) return;
    tile.focus({ preventScroll: true });
    openBookDetails(Number(tile.dataset.bookIndex));
  };
  const onKeyDown = (event) => {
    if (!state.open) return;
    if (details.isOpen) return;
    if (event.key === "Escape") { event.preventDefault(); close(); }
    if (event.key === "Tab") {
      const focusable = [...overlay.querySelectorAll("button:not([hidden]),a[href]")].filter(node => node.tabIndex >= 0 && !node.closest('dialog'));
      if (!focusable.length) return;
      const first = focusable[0], last = focusable.at(-1);
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    }
  };
  const onResize = () => { if (state.open) buildGrid(); };
  const onBlur = () => { if (state.pressed) releasePointer({ pointerId: state.pointerId }, true); };
  const onRouteChange = () => close();
  const onReducedMotion = () => {
    state.resumeAt = reduceMotionPreference.matches ? Infinity : performance.now() + CONFIG.releaseDelay;
    if (reduceMotionPreference.matches) {
      state.velocityX = 0;
      state.velocityY = 0;
      state.targetX = state.x;
      state.targetY = state.y;
    }
  };

  target.addEventListener("pointerenter", onEntryPointerEnter);
  target.addEventListener("pointerleave", onEntryPointerLeave);
  target.addEventListener("click", onEntryClick);
  target.addEventListener("keydown", onEntryKey);
  scrim.addEventListener("click", close);
  viewport.addEventListener("pointerdown", onPointerDown);
  viewport.addEventListener("pointermove", onPointerMove);
  viewport.addEventListener('pointerleave', () => coverPreview.leave());
  viewport.addEventListener("pointerup", onPointerUp);
  viewport.addEventListener("pointercancel", (event) => releasePointer(event, true));
  viewport.addEventListener("lostpointercapture", onBlur);
  viewport.addEventListener("wheel", onWheel, { passive: false });
  grid.addEventListener("click", onGridClick, true);
  grid.addEventListener('contextmenu', onContextMenu);
  grid.addEventListener('focusin', event => {
    if (event.target.matches(':focus-visible')) {
      coverPreview.focus(event.target);
      state.resumeAt = Infinity;
      state.velocityX = 0;
      state.velocityY = 0;
      state.targetX = state.x;
      state.targetY = state.y;
    }
  });
  grid.addEventListener('focusout', event => {
    coverPreview.blur(event.target);
    if (!grid.contains(event.relatedTarget)) state.resumeAt = performance.now() + CONFIG.releaseDelay;
  });
  overlay.querySelector('[data-close-shelf]').addEventListener('click', close);
  document.addEventListener("keydown", onKeyDown);
  window.addEventListener("resize", onResize);
  window.addEventListener("blur", onBlur);
  window.addEventListener("hashchange", onRouteChange);
  reduceMotionPreference.addEventListener?.("change", onReducedMotion);

  return { open, close, setCount(value) {
    overlay.querySelector(".book-bank-layer__count b").textContent = String(value).padStart(2, "0");
  }, destroy() {
    state.destroyed = true;
    close();
    details.destroy();
    coverPreview.destroy();
    cancelAnimationFrame(state.frame);
    target.removeEventListener("pointerenter", onEntryPointerEnter);
    target.removeEventListener("pointerleave", onEntryPointerLeave);
    target.removeEventListener("click", onEntryClick);
    target.removeEventListener("keydown", onEntryKey);
    document.removeEventListener("keydown", onKeyDown);
    window.removeEventListener("resize", onResize);
    window.removeEventListener("blur", onBlur);
    window.removeEventListener("hashchange", onRouteChange);
    reduceMotionPreference.removeEventListener?.("change", onReducedMotion);
    overlay.remove();
  } };
}

function renderFinishedLibrary(books = [], totalCount = books.length, profile = null) {
  const target = document.querySelector("#finishedLibrary");
  const count = document.querySelector("#finishedBookCount");
  if (!target || !count) return;
  readingLifeState.bookBank?.destroy();
  readingLifeState.bookBank = null;
  count.textContent = String(totalCount).padStart(2, "0");
  if (!books.length) {
    target.innerHTML = `<p class="reading-life__empty">No finished book covers are available.</p>`;
    return;
  }
  const stackBooks = books.slice(0, 7);
  target.setAttribute("aria-expanded", "false");
  const stackMarkup = stackBooks.map((book, index) => {
    const offset = index - (stackBooks.length - 1) / 2;
    return `<span class="book-bank__volume" style="--book-offset:${offset};--book-drop:${Math.abs(offset)}">${bookCoverMarkup(book, true)}</span>`;
  }).join("");
  target.innerHTML = `<div class="book-bank__stack" aria-hidden="true">${stackMarkup}</div>
    <div class="book-bank__entry-books" aria-hidden="true">${books.slice(0, 11).map((book, index) => `<span class="book-bank__sample" style="--entry-index:${index}">${bookCoverMarkup(book, true)}</span>`).join("")}</div>
    <div class="book-bank__prompt"><span>BOOK BANK</span><b>Enter the shelf</b><small>Open the full shelf</small></div>
    <div class="book-bank__data" hidden>${books.map((book) => `<i class="book-bank__entry-book" data-id="${escapeText(book.id)}" data-title="${escapeText(book.title)}" data-author="${escapeText(book.author)}" data-cover="${escapeText(readingImage(book.cover))}" data-href="${escapeText(readingLink(book.readerLink || book.deepLink))}"></i>`).join("")}</div>`;
  readingLifeState.bookBank = initBookBank(target, totalCount, profile);
}

async function refreshReadingLife() {
  if (readingLifeState.request) return readingLifeState.request;
  const status = document.querySelector("#readingSyncStatus");
  readingLifeState.request = fetchAbout("/api/weread", { cache: "no-store" })
    .then(async (response) => {
      const data = await response.json();
      if (!response.ok || !data.available) throw new Error(data.error || "unavailable");
      if (snapshotMode && readingLifeState.snapshotAt === data.generatedAt) return data;
      renderCurrentReading(data);
      renderReadingTagCloud(data.tags);
      const displayFinishedCount = Math.max((data.finished || []).length, Number(data.reportedFinishedCount) || 0);
      const finishedSignature = JSON.stringify([data.profile, (data.finished || []).map((book) => [book.id, book.title, book.cover, book.readerLink, book.deepLink])]);
      if (finishedSignature !== readingLifeState.finishedSignature) {
        renderFinishedLibrary(data.finished, displayFinishedCount, data.profile);
        readingLifeState.finishedSignature = finishedSignature;
      } else if (displayFinishedCount !== readingLifeState.finishedDisplayCount) {
        document.querySelector("#finishedBookCount").textContent = String(displayFinishedCount).padStart(2, "0");
        readingLifeState.bookBank?.setCount(displayFinishedCount);
      }
      readingLifeState.finishedDisplayCount = displayFinishedCount;
      if (snapshotMode) readingLifeState.snapshotAt = data.generatedAt;
      if (status) {
        const syncedAt = aboutSyncTime.format(new Date(data.generatedAt));
        const available = Number(data.finishedCount) || 0;
        const reported = Number(data.reportedFinishedCount) || 0;
        status.textContent = data.snapshot ? `Snapshot · ${syncedAt}` : reported > available
          ? `Synced ${syncedAt} · ${available}/${reported} finished covers available`
          : `Synced ${syncedAt}`;
      }
      return data;
    })
    .catch((error) => {
      const notConfigured = error?.message === "not-configured";
      const snapshotMissing = error?.message === "snapshot-unavailable";
      if (snapshotMode && readingLifeState.snapshotAt && !snapshotMissing) return;
      readingLifeState.snapshotAt = null;
      document.querySelector("#currentReading").innerHTML = snapshotMissing
        ? `<div class="reading-life__empty"><p>No WeRead snapshot was provided for this preview.</p></div>`
        : notConfigured
        ? `<div class="reading-life__empty"><span>READING / SETUP REQUIRED</span><p>WeRead is not connected on this device.</p></div>`
        : `<div class="reading-life__empty"><span>READING / OFFLINE</span><p>Reading data is temporarily unavailable.</p></div>`;
      document.querySelector("#readingTagCloud")?.replaceChildren();
      renderFinishedLibrary([]);
      readingLifeState.finishedSignature = "";
      readingLifeState.finishedDisplayCount = 0;
      if (status) status.textContent = snapshotMissing ? "Snapshot unavailable" : notConfigured ? "WeRead setup required" : "Reading data unavailable";
    })
    .finally(() => { readingLifeState.request = null; });
  return readingLifeState.request;
}

function renderReadingField() {
  refreshReadingLife();
  if (!readingLifeState.timer) readingLifeState.timer = scheduleAboutRefresh(refreshReadingLife, { pauseInBookBank: true });
}

function engineeringKnowledgeRoute() {
  const raw = location.hash.replace(/^#\/?/, "");
  const [path, anchor = ""] = raw.split("#");
  const parts = path.split("/").map((part) => decodeURIComponent(part));
  return {
    isCollection: parts[0] === "knowledge" && Boolean(parts[1]),
    collectionId: parts[1] || "",
    sectionSlug: parts[2] || "",
    anchor: decodeURIComponent(anchor || ""),
  };
}

function activateKnowledgeCollection(collectionId) {
  const collection = knowledgeState.collections.find((record) => record.id === collectionId) || null;
  knowledgeState.activeCollection = collection;
  knowledgeState.sections = collection?.sections || [];
  knowledgeState.byId = new Map(knowledgeState.sections.map((section) => [section.id, section]));
  return collection;
}

function knowledgeSectionHref(section, anchor = "") {
  return `${section.route}${anchor ? `#${encodeURIComponent(anchor)}` : ""}`;
}

function knowledgeSectionBySlug(slug) {
  return knowledgeState.sections.find((section) => decodeURIComponent(section.route.split("/").at(-1)) === slug);
}

function knowledgeRelationMarkup(ids = []) {
  const records = ids.map((id) => knowledgeState.byId.get(id)).filter(Boolean);
  return records.map((record) => `<a href="${escapeText(record.route)}">${escapeText(knowledgeTitle(record))}</a>`).join("");
}

function renderKnowledgeList() {
  const concepts = itemsOfType("concept");
  document.querySelector("#knowledgeList").innerHTML = concepts.map((item) => `<a href="${itemHref(item)}" data-knowledge-slug="${escapeText(item.slug)}"><span>${escapeText(item.area || "concept")}</span><strong>${escapeText(item.title)}</strong><time>${escapeText(item.updated || "")}</time></a>`).join("") || `<p class="empty-state">No standalone public notes yet.</p>`;
}

function renderKnowledgeNavigation(activeSection) {
  const payload = knowledgeState.activeCollection;
  document.querySelector("#knowledgeChapterTools").hidden = !payload || !activeSection;
  if (!payload) return;
  const visibleChapter = activeSection?.chapter || payload.chapters[0]?.number;
  const sections = knowledgeState.sections.filter((section) => section.chapter === visibleChapter);
  document.querySelector("#knowledgeSections").innerHTML = sections.map((section) => `<a href="${escapeText(section.route)}"
    ${section.id === activeSection?.id ? 'aria-current="page"' : ""}><span>${escapeText(section.number)}</span>
    <strong>${escapeText(knowledgeTitle(section))}</strong>${studyProgress.isDone(payload.id, section.id) ? '<i aria-label="Completed">✓</i>' : ""}</a>`).join("");

  const chapterSelect = document.querySelector("#knowledgeChapterSelect");
  chapterSelect.innerHTML = payload.chapters.map((chapter) => `<option value="${chapter.number}" ${chapter.number === visibleChapter ? "selected" : ""}>${String(chapter.number).padStart(2, "0")} · ${escapeText(chapter.title)}</option>`).join("");
}

function renderKnowledgeMath(root = document.querySelector("#knowledgeReader")) {
  root.querySelectorAll("[data-tex]").forEach((element) => {
    try {
      if (!window.katex) throw new Error("Formula renderer unavailable");
      window.katex.render(element.dataset.tex, element, {
        displayMode: element.classList.contains("display"), throwOnError: true, strict: "warn", trust: false,
      });
    } catch (error) {
      element.textContent = element.dataset.tex;
      element.classList.add("math-error");
      element.title = error.message;
    }
  });
}

function knowledgeOutlineLinks(section, reader) {
  return section.headings.filter((heading) => reader.querySelector(`[id="${CSS.escape(heading.id)}"]`))
    .map((heading) => `<a href="${escapeText(knowledgeSectionHref(section, heading.id))}" data-heading="${escapeText(heading.id)}">${escapeText(heading.label)}</a>`).join("");
}

function setKnowledgeOutline(section, links) {
  knowledgeState.observer?.disconnect();
  const outline = document.querySelector("#knowledgeOutline");
  outline.innerHTML = links;
  const items = document.querySelector("#knowledgeItems");
  items.innerHTML = section.knowledgeItems.length ? `<span>Key ideas</span>${section.knowledgeItems.map((item) =>
    `<a href="${escapeText(knowledgeSectionHref(section, item.anchor))}"><b>${escapeText(item.type)}</b><strong>${escapeText(item.name)}</strong></a>`).join("")}` : "";
  studyAside.hidden = !links && !section.knowledgeItems.length;
  const headings = [...document.querySelectorAll("#knowledgeReader .knowledge-article h2")];
  knowledgeState.observer = new IntersectionObserver((entries) => {
    const visible = entries.find((entry) => entry.isIntersecting);
    if (!visible) return;
    outline.querySelectorAll("a").forEach((link) => {
      if (link.dataset.heading === visible.target.id) link.setAttribute("aria-current", "location");
      else link.removeAttribute("aria-current");
    });
  }, { rootMargin:"-18% 0px -67% 0px" });
  headings.forEach((heading) => knowledgeState.observer.observe(heading));
}

function scrollToKnowledgeAnchor(anchor) {
  if (!anchor) return;
  requestAnimationFrame(() => requestAnimationFrame(() => {
    const target = document.getElementById(anchor);
    if (!target || !document.querySelector("#knowledgeReader").contains(target)) return;
    target.classList.add("knowledge-anchor-hit");
    target.scrollIntoView({ behavior:reduceMotionPreference.matches ? "auto" : "smooth", block:"start" });
    if (!target.hasAttribute("tabindex")) target.tabIndex = -1;
    target.focus({ preventScroll:true });
    setTimeout(() => target.classList.remove("knowledge-anchor-hit"), 1400);
  }));
}

function renderEngineeringKnowledge(section, anchor = "") {
  if (!section) return;
  const collection = knowledgeState.activeCollection;
  const siblings = knowledgeState.sections;
  const index = siblings.findIndex((record) => record.id === section.id);
  const previous = siblings[index - 1];
  const next = siblings[index + 1];
  const articleHtml = knowledgeArticleMarkup(section.html);
  const knowledgeReader = document.querySelector("#knowledgeReader");
  const changed = readingMotion.prepare(knowledgeReader, (collection?.id || "knowledge") + ":" + section.id,
    JSON.stringify([section.html, section.title, section.summary, section.status, section.prerequisites, section.usedBy, section.studyMinutes]));
  if (studyNav.dataset.collection !== collection.id) {
    studyNav.innerHTML = `<a href="#/knowledge">← Knowledge</a><a href="${escapeText(collection.route)}">Collection contents</a>`;
    studyNav.dataset.collection = collection.id;
    document.querySelector("#knowledgeSearch").value = "";
    renderKnowledgeSearch("");
  }
  studyProgress.markVisited(collection.id, section.id);
  if (!changed) {
    document.title = section.title + " | Jasonce Knowledge";
    if (anchor) {
      readingMotion.finish();
      scrollToKnowledgeAnchor(anchor);
    }
    return;
  }
  knowledgeReader.dataset.collection = collection?.id || "";
  const mindmap=collection?.mindmap?.sections?.[section.id]
    ? `<a class="course-button" href="${collection.mindmap.base}?${escapeText(new URLSearchParams({map:collection.mindmap.sections[section.id],engine:"markmap",return:"/"+section.route}))}">Section mind map <span aria-hidden="true"> ↗</span></a>`
    : collection?.mindmap?.chapters?.includes(section.chapter)
    ? `<a class="course-button" href="${collection.mindmap.base}?${escapeText(new URLSearchParams({chapter:section.chapter,map:"chapter"+section.chapter,engine:"markmap",scope:"rev-"+section.id,return:"/"+section.route}))}">Chapter mind map <span aria-hidden="true"> ↗</span></a>` : "";
  const chapter = collection.chapters.find((entry) => entry.number === section.chapter);
  const group = chapter ? `Chapter ${String(chapter.number).padStart(2, "0")} · ${chapter.title}` : collection.title;
  const prerequisites = knowledgeRelationMarkup(section.prerequisites);
  const usedBy = knowledgeRelationMarkup(section.usedBy);
  const details = [
    ["Type", section.type === "concept" ? "Concept" : section.type],
    ["Estimated reading", formatStudyTime(section.studyMinutes)],
    ["Status", section.status],
    ...(section.knowledgeItems.length ? [["Key ideas", section.knowledgeItems.length]] : []),
  ];
  const complete = studyProgress.isDone(collection.id, section.id);
  knowledgeReader.innerHTML = `
    <header class="knowledge-study__note-header">
      <a class="course-label" href="${escapeText(collection.route)}#study-curriculum">${escapeText(group)}</a>
      <h1>${escapeText(knowledgeTitle(section))}</h1>
      ${section.summary ? `<p>${escapeText(section.summary)}</p>` : ""}
      <dl>${details.filter(([, value]) => value).map(([label, value]) =>
        `<div><dt>${escapeText(label)}</dt><dd>${escapeText(value)}</dd></div>`).join("")}
        ${prerequisites ? `<div><dt>Prerequisites</dt><dd class="knowledge-study__links">${prerequisites}</dd></div>` : ""}</dl>
      <div class="course-document__actions">
        <button class="course-button" id="markKnowledgeSection" type="button" aria-pressed="${complete}">${complete ? "Completed ✓" : "Mark as complete"}</button>
        ${mindmap}
      </div>
      <details class="course-outline-mobile" id="knowledgeMobileOutline" hidden>
        <summary>In this section</summary><nav aria-label="Section outline"></nav>
      </details>
    </header>
    <div class="knowledge-article course-article">${articleHtml}</div>
    ${usedBy ? `<aside class="knowledge-study__connections"><h2>Used in later sections</h2><div class="knowledge-study__links">${usedBy}</div></aside>` : ""}
    <nav class="course-pager" aria-label="Adjacent sections">
      ${previous ? `<a href="${escapeText(previous.route)}"><small>← Previous</small><strong>${escapeText(knowledgeTitle(previous))}</strong></a>` : ""}
      ${next ? `<a href="${escapeText(next.route)}"><small>Next →</small><strong>${escapeText(knowledgeTitle(next))}</strong></a>` : ""}
    </nav>`;
  const links = knowledgeOutlineLinks(section, knowledgeReader);
  const mobile = document.querySelector("#knowledgeMobileOutline");
  mobile.hidden = !links;
  mobile.querySelector("nav").innerHTML = links;
  const completion = document.querySelector("#markKnowledgeSection");
  completion.addEventListener("click", () => {
    studyProgress.toggle(collection.id, section.id);
    const done = studyProgress.isDone(collection.id, section.id);
    completion.setAttribute("aria-pressed", String(done));
    completion.textContent = done ? "Completed ✓" : "Mark as complete";
    renderKnowledgeNavigation(section);
  });
  renderKnowledgeNavigation(section);
  renderKnowledgeMath();
  setKnowledgeOutline(section, links);
  document.title = `${knowledgeTitle(section)} | Jasonce Knowledge`;
  scrollToKnowledgeAnchor(anchor);
}

function renderKnowledgeOverview() {
  activateKnowledgeCollection("");
  const course = knowledgeState.payload?.aiCourse;
  const ready = knowledgeState.collections.filter((collection) => collection.sections?.length && collection.state !== "needs-review");
  const activeCount = ready.length + Number(Boolean(course));
  document.querySelector("#knowledgeOverviewStatus").textContent = `COLLECTIONS / ${String(activeCount).padStart(2, "0")} ACTIVE`;
  const courseCard = course ? `<a class="knowledge-collection is-ready" href="${escapeText(course.route)}">
    <span>01</span><div><b>AI ENGINEERING / COURSE</b><h2>${escapeText(course.title)}</h2><p>Study from first principles with a searchable curriculum, code examples and lesson quizzes.</p></div><aside><strong>${formatStudyTime(course.studyMinutes) || "LOCAL COURSE"}</strong><em>OPEN ↗</em></aside></a>` : "";
  const collections = knowledgeState.collections.map((collection, index) => {
    const sections = collection.sections?.length || 0;
    const readyState = sections > 0 && collection.state !== "needs-review";
    const total = [`${sections} SECTIONS`, formatStudyTime(collection.studyMinutes)].filter(Boolean).join(" · ");
    const content = `<span>${String(index + 1 + Number(Boolean(course))).padStart(2, "0")}</span><div><b>${escapeText(collection.eyebrow || "KNOWLEDGE")}</b><h2>${escapeText(collection.title)}</h2><p>${escapeText(collection.summary)}</p></div><aside><strong>${readyState ? total : escapeText(String(collection.state || "planned").toUpperCase())}</strong>${readyState ? "<em>OPEN ↗</em>" : ""}</aside>`;
    return readyState
      ? `<a class="knowledge-collection is-ready" href="${escapeText(collection.route)}">${content}</a>`
      : `<article class="knowledge-collection is-planned">${content}</article>`;
  }).join("");
  document.querySelector("#knowledgeCollections").innerHTML = (courseCard + collections) || `<p class="empty-state">No knowledge collection manifest is available.</p>`;
  document.querySelector("#knowledgeEyebrow").textContent = "ENGINEERING KNOWLEDGE / CONNECTED NOTES";
  document.querySelector("#knowledgePageTitle").textContent = "Knowledge";
  document.querySelector("#knowledgePageSummary").textContent = "A growing map of what I am learning, organised for both direct reading and connected retrieval.";
  document.title = "Knowledge | Jasonce";
}

function renderKnowledgeSearch(query) {
  const results = document.querySelector("#knowledgeSearchResults");
  const normalized = query.trim().toLowerCase();
  if (!normalized) { results.hidden = true; results.replaceChildren(); return; }
  const hits = [];
  knowledgeState.sections.forEach((section) => {
    const sectionText = [section.title, section.summary, ...section.aliases, ...section.headings.map((heading) => heading.label)].join(" ").toLowerCase();
    if (sectionText.includes(normalized)) hits.push({ section, label:section.title, kind:"SECTION", anchor:"" });
    section.knowledgeItems.forEach((item) => {
      if ([item.name, item.type].join(" ").toLowerCase().includes(normalized)) hits.push({ section, label:item.name, kind:item.type.toUpperCase(), anchor:item.anchor });
    });
  });
  results.hidden = false;
  results.innerHTML = `<span>${hits.length} MATCH${hits.length === 1 ? "" : "ES"}</span>${hits.slice(0, 12).map((hit) => `<a href="${knowledgeSectionHref(hit.section, hit.anchor)}"><b>${escapeText(hit.kind)}</b><strong>${escapeText(hit.label)}</strong><small>${escapeText(hit.section.number)}</small></a>`).join("") || `<p>No matching section or knowledge item.</p>`}`;
}

document.querySelector("#knowledgeSearch").addEventListener("input", (event) => renderKnowledgeSearch(event.target.value));
document.querySelector("#knowledgeSearchResults").addEventListener("click", (event) => {
  if (!event.target.closest("a")) return;
  document.querySelector("#knowledgeSearch").value = "";
  document.querySelector("#knowledgeSearchResults").hidden = true;
});
document.querySelector("#knowledgeChapterSelect").addEventListener("change", (event) => {
  const chapter = knowledgeState.activeCollection?.chapters.find((record) => String(record.number) === event.target.value);
  const section = chapter && knowledgeState.byId.get(chapter.sections[0]);
  if (section) location.hash = section.route;
});

const knowledgeSectionNavigation = document.querySelector("#knowledgeSections");
knowledgeSectionNavigation.addEventListener("click", (event) => {
  if (!event.target.closest('a[aria-current="page"]') || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  // A single click on the current section preserves its reading position.
  event.preventDefault();
});
knowledgeSectionNavigation.addEventListener("dblclick", (event) => {
  if (!event.target.closest('a[aria-current="page"]') || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  readingNavigator.returnToTop();
});
knowledgeSectionNavigation.addEventListener("keydown", (event) => {
  if (event.key !== "Enter" || !event.target.closest('a[aria-current="page"]') || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  readingNavigator.returnToTop();
});
document.querySelector('[data-page="knowledge"]').addEventListener("click", async (event) => {
  const button = event.target.closest(".knowledge-code__copy");
  if (!button) return;
  const lines = [...button.closest(".knowledge-code").querySelectorAll(".knowledge-code__text")];
  const source = lines.map((line) => line.innerText.replace(/\u00a0/g, "")).join("\n");
  const original = button.textContent;
  try {
    await navigator.clipboard.writeText(source);
    button.textContent = "COPIED";
  } catch {
    button.textContent = "COPY FAILED";
  }
  setTimeout(() => { button.textContent = original; }, 1400);
});

function projectDetailBody(item, idPrefix) {
  if (item.caseStudy === true) return projectCaseStudyMarkup(item, idPrefix);
  const resources = item.resources || {};
  const photos = Array.isArray(resources.photos) ? resources.photos : [];
  const demo = resources.demo || null;
  const repository = resources.repository || "";
  return `<div class="reader-body project-story">
    <div class="project-story__overview">${item.html}</div>
    <section class="project-resources" aria-labelledby="${idPrefix}ResourcesTitle">
      <div class="project-story__section-heading"><span>EVIDENCE</span><h2 id="${idPrefix}ResourcesTitle">See the work</h2><p>Selected material only. Missing evidence is marked as pending.</p></div>
      <div class="project-resources__tabs" role="tablist" aria-label="Project evidence">
        <button type="button" role="tab" id="${idPrefix}ResourceTabPhotos" aria-controls="${idPrefix}ResourcePhotos" aria-selected="true" tabindex="0" data-project-resource="photos">Photos <small>${photos.length ? String(photos.length).padStart(2, "0") : "PENDING"}</small></button>
        <button type="button" role="tab" id="${idPrefix}ResourceTabDemo" aria-controls="${idPrefix}ResourceDemo" aria-selected="false" tabindex="-1" data-project-resource="demo">Demo <small>${demo ? "READY" : "PENDING"}</small></button>
        <button type="button" role="tab" id="${idPrefix}ResourceTabSource" aria-controls="${idPrefix}ResourceSource" aria-selected="false" tabindex="-1" data-project-resource="source">Source code <small>${repository ? "GITHUB" : "PENDING"}</small></button>
      </div>
      <div class="project-resources__panel" role="tabpanel" id="${idPrefix}ResourcePhotos" aria-labelledby="${idPrefix}ResourceTabPhotos" data-project-panel="photos">
        ${photos.length ? `<figure class="project-photo"><button class="project-photo__open" type="button" data-project-photo-open aria-label="Enlarge project photo"><img src="${escapeText(photos[0].src)}" alt="${escapeText(photos[0].alt)}" loading="lazy" decoding="async" /></button><figcaption><span data-project-photo-count>01 / ${String(photos.length).padStart(2, "0")}</span><p data-project-photo-caption>${escapeText(photos[0].caption)}</p></figcaption></figure>${photos.length > 1 ? `<div class="project-photo__controls"><button type="button" data-project-photo-step="-1" aria-label="Previous photo">←</button><button type="button" data-project-photo-step="1" aria-label="Next photo">→</button></div>` : ""}` : `<div class="project-resources__pending"><span>PHOTOS / TO BE ADDED</span><p>The first prototype and test setup can be shown here once selected images are cleared for publication.</p></div>`}
      </div>
      <div class="project-resources__panel" role="tabpanel" id="${idPrefix}ResourceDemo" aria-labelledby="${idPrefix}ResourceTabDemo" data-project-panel="demo" hidden>
        ${demo?.kind === "video" ? `<video controls preload="metadata" playsinline src="${escapeText(demo.url)}">Your browser cannot play this demonstration video.</video>` : demo?.kind === "link" ? `<a class="project-resource-link" href="${escapeText(demo.url)}" target="_blank" rel="noopener noreferrer"><span>DEMONSTRATION</span><strong>Open the published demo ↗</strong></a>` : `<div class="project-resources__pending"><span>DEMO / TO BE ADDED</span><p>A short balancing test can be added here. No unverified performance clip is shown yet.</p></div>`}
      </div>
      <div class="project-resources__panel" role="tabpanel" id="${idPrefix}ResourceSource" aria-labelledby="${idPrefix}ResourceTabSource" data-project-panel="source" hidden>
        ${repository ? `<a class="project-resource-link" href="${escapeText(repository)}" target="_blank" rel="noopener noreferrer"><span>GITHUB / PUBLIC REPOSITORY</span><strong>Browse source code ↗</strong></a>` : `<div class="project-resources__pending"><span>GITHUB / TO BE ADDED</span><p>The public repository will be linked here after its contents and test-version attribution are checked.</p></div>`}
      </div>
    </section>
  </div>`;
}

function readerMarkup(item, backRoute, idPrefix = "reader") {
  const prerequisites = item.prerequisites || [];
  if (item.caseStudy === true) {
    const related = (item.related || []).length
      ? `<div class="case-related-links"><span>Related reading</span>${relationMarkup(item.related)}</div>` : "";
    const photo = idPrefix === "reader" && item.resources?.revealPhoto
      ? `<div class="case-photo-reveal"><button class="aim-bubble__orb" type="button" aria-label="Open the bench photo" aria-haspopup="dialog" data-project-photo-open data-project-photo-reveal data-cursor="select"><span aria-hidden="true"></span></button></div>` : "";
    return `<a class="reader-back" href="#/${backRoute}">← Back to projects</a>
      <header class="reader-header case-study-header"><h1>${escapeText(item.title)}</h1><p>${escapeText(item.summary)}</p><footer><span class="reader-role">${escapeText(item.role)}</span><time>Updated ${escapeText(item.updated)}</time></footer></header>
      ${projectCaseStudyMarkup(item,idPrefix)}
      ${related ? `<aside class="case-related">${related}</aside>` : ""}
      ${photo}`;
  }
  return `<a class="reader-back" href="#/${backRoute}">${item.caseStudy === true ? "← Back to projects" : "← 返回索引"}</a>
    <header class="reader-header${item.caseStudy === true ? " case-study-header" : ""}">
      <div><span>${escapeText(item.type)} / ${escapeText(item.area || "field")}</span>${item.status ? `<b class="content-status ${statusClass(item.status)}">${escapeText(item.status)}</b>` : ""}</div>
      <h1>${escapeText(item.title)}</h1><p>${escapeText(item.summary)}</p>
      <footer><time>${item.type === "project" ? "UPDATED " : ""}${escapeText(item.updated || item.date || "")}</time>${item.type === "project" && item.role ? `<span class="reader-role">${escapeText(item.role)}</span>` : ""}${tagsMarkup(item.tags)}</footer>
    </header>
    ${item.type === "project" && item.evidenceLayout === true ? projectDetailBody(item, idPrefix) : `<div class="reader-body">${item.html}</div>`}
    <aside class="reader-relations">
      <section><span>PREREQUISITES</span>${relationMarkup(prerequisites)}</section>
      <section><span>RELATED</span>${relationMarkup(item.related || [])}</section>
      <section><span>BACKLINKS</span>${relationMarkup(item.backlinks || [])}</section>
    </aside>`;
}

const projectReader = document.querySelector("#projectReader");
const projectPhotoState = { index: 0 };

function selectProjectResource(button) {
  const tabs = [...projectReader.querySelectorAll("button[data-project-resource]")];
  tabs.forEach((tab) => {
    const selected = tab === button;
    tab.setAttribute("aria-selected", String(selected));
    tab.tabIndex = selected ? 0 : -1;
  });
  projectReader.querySelectorAll("[data-project-panel]").forEach((panel) => {
    panel.hidden = panel.dataset.projectPanel !== button.dataset.projectResource;
  });
  if (button.dataset.projectResource !== "demo") {
    projectReader.querySelectorAll(".project-resources video").forEach((video) => video.pause());
  }
  button.focus();
}

function updateProjectPhoto(index) {
  const [, slug] = routeParts();
  const photos = linkedItem(slug)?.resources?.photos || [];
  if (!photos.length) return;
  projectPhotoState.index = (index + photos.length) % photos.length;
  const photo = photos[projectPhotoState.index];
  const image = projectReader.querySelector(".project-photo img");
  if (!image) return;
  image.src = photo.src;
  image.alt = photo.alt;
  projectReader.querySelector("[data-project-photo-count]").textContent = `${String(projectPhotoState.index + 1).padStart(2, "0")} / ${String(photos.length).padStart(2, "0")}`;
  projectReader.querySelector("[data-project-photo-caption]").textContent = photo.caption;
}

projectReader.addEventListener("click", (event) => {
  const stageLink = event.target.closest("[data-case-open]");
  if (stageLink) {
    const stage = document.getElementById(stageLink.dataset.caseOpen);
    if (stage) {
      stage.open = true;
      stage.scrollIntoView({ behavior:reduceMotionPreference.matches ? "instant" : "smooth", block:"start" });
      stage.querySelector("summary").focus({ preventScroll:true });
    }
    return;
  }
  const expand = event.target.closest("[data-case-expand]");
  if (expand) {
    const open = expand.getAttribute("aria-expanded") !== "true";
    projectReader.querySelectorAll(".case-stage").forEach(stage => { stage.open = open; });
    expand.setAttribute("aria-expanded", String(open));
    expand.textContent = open ? "Collapse all sections" : "Expand all sections";
    return;
  }
  const resource = event.target.closest("button[data-project-resource]");
  if (resource) {
    selectProjectResource(resource);
    return;
  }
  const photoStep = event.target.closest("[data-project-photo-step]");
  if (photoStep) {
    updateProjectPhoto(projectPhotoState.index + Number(photoStep.dataset.projectPhotoStep));
    return;
  }
  const open = event.target.closest("[data-project-photo-open]");
  if (open) {
    const reveal = open.hasAttribute("data-project-photo-reveal")
      ? linkedItem(routeParts()[1])?.resources?.revealPhoto : null;
    const image = reveal || open.querySelector("img");
    if (!image) return;
    const dialog = document.createElement("dialog");
    dialog.className = reveal ? "project-photo-dialog project-photo-dialog--reveal" : "project-photo-dialog";
    dialog.setAttribute("aria-label", reveal ? "Bench photo" : "Enlarged project photo");
    dialog.innerHTML = `<button type="button" aria-label="Close enlarged photo">Close ×</button><img src="${escapeText(image.src)}" alt="${escapeText(image.alt)}" />
      ${reveal?.caption ? `<p>${escapeText(reveal.caption)}</p>` : ""}`;
    document.body.append(dialog);
    dialog.addEventListener("close", () => { dialog.remove(); open.focus({ preventScroll:true }); });
    dialog.querySelector("button").addEventListener("click", () => dialog.close());
    dialog.addEventListener("click", (dialogEvent) => { if (dialogEvent.target === dialog) dialog.close(); });
    dialog.showModal();
  }
});

projectReader.addEventListener("keydown", (event) => {
  const button = event.target.closest("button[data-project-resource]");
  if (!button || !["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
  const tabs = [...projectReader.querySelectorAll("button[data-project-resource]")];
  const current = tabs.indexOf(button);
  const next = event.key === "Home" ? 0 : event.key === "End" ? tabs.length - 1 : (current + (event.key === "ArrowRight" ? 1 : -1) + tabs.length) % tabs.length;
  event.preventDefault();
  tabs[next].click();
});

document.querySelector("#projectReader").addEventListener("toggle", ({ target }) => {
  if (target.matches("details[data-case-video-reveal]") && !target.open) target.querySelector("video")?.pause();
}, true);

function renderRouteDetailNow() {
  document.querySelector(".project-photo-dialog")?.close();
  hideProjectPreview();
  const [route, slug] = routeParts();
  if (route === "about") renderAbout();
  const courseActive = route === "knowledge" && slug?.split("#")[0] === AI_COURSE_ID;
  if (!courseActive) aiCourseView.close();
  const item = slug ? linkedItem(slug) : null;
  const projectBrowser = document.querySelector(".project-browser");
  const projectReader = document.querySelector("#projectReader");
  const notesGrid = document.querySelector("#notesGrid");
  const noteReader = document.querySelector("#noteReader");
  if (!["notes", "knowledge"].includes(route)) readingMotion.leave();

  projectBrowser.hidden = route === "projects" && Boolean(item);
  projectReader.hidden = !(route === "projects" && item);
  if (route === "projects" && item) {
    projectReader.innerHTML = readerMarkup(item, "projects");
    projectPhotoState.index = 0;
    if (item.caseStudy === true) requestAnimationFrame(() => projectReader.scrollIntoView({ behavior:"instant", block:"start" }));
  } else {
    projectReader.querySelector("iframe[data-furuta-frame]")?.remove();
    projectReader.querySelector("[data-case-video-reveal] video")?.pause();
  }
  observeProjectCaseCopy(route === "projects" && item?.caseStudy === true ? projectReader : null);

  notesGrid.hidden = route === "notes" && Boolean(item);
  noteReader.hidden = !(route === "notes" && item);
  if (route === "notes" && item) {
    const markup = readerMarkup(item, "notes");
    if (readingMotion.prepare(noteReader, "notes:" + item.slug, markup)) {
      noteReader.innerHTML = markup;
    }
  } else if (route === "notes") {
    readingMotion.leave();
  }

  if (route === "knowledge") {
    const overview = document.querySelector("#knowledgeOverview");
    const workspace = document.querySelector("#knowledgeWorkspace");
    const heading = document.querySelector(".knowledge-heading");
    if (courseActive) {
      heading.hidden = true;
      overview.hidden = true;
      workspace.hidden = true;
      studyIndex.hidden = true;
      readingMotion.leave();
      void aiCourseView.open();
      return;
    }
    const engineeringRoute = engineeringKnowledgeRoute();
    const collection = engineeringRoute.isCollection ? activateKnowledgeCollection(engineeringRoute.collectionId) : activateKnowledgeCollection("");
    const concept = item?.type === "concept" ? item : null;
    const indexActive = collection && knowledgeState.sections.length && !engineeringRoute.sectionSlug;
    const renderIndex = studyIndex.hidden || studyIndex.dataset.collection !== collection?.id;
    heading.hidden = Boolean(collection);
    overview.hidden = Boolean(collection || concept);
    workspace.hidden = Boolean(indexActive) || !overview.hidden;
    studyIndex.hidden = !indexActive;
    if (indexActive) {
      readingMotion.leave();
      if (renderIndex) {
        renderStudyIndex(studyIndex, collection, studyProgress, escapeText);
        studyIndex.dataset.collection = collection.id;
      }
      document.title = `${collection.title} | Jasonce Knowledge`;
      if (engineeringRoute.anchor) {
        requestAnimationFrame(() => document.getElementById("study-curriculum")?.scrollIntoView({ block:"start" }));
      } else if (renderIndex) {
        studyIndex.scrollIntoView({ behavior:"instant", block:"start" });
      }
    } else if (collection && knowledgeState.sections.length) {
      const section = knowledgeSectionBySlug(engineeringRoute.sectionSlug) || knowledgeState.sections[0];
      renderEngineeringKnowledge(section, engineeringRoute.anchor);
    } else if (!overview.hidden) {
      readingMotion.leave();
      renderKnowledgeOverview();
      return;
    } else {
      readingMotion.leave();
      const fallback = collection ? "This collection has no readable sections yet." : "No public knowledge entry is available.";
      document.querySelector("#knowledgeReader").innerHTML = !collection && concept ? readerMarkup(concept, "knowledge") : `<p class="empty-state">${fallback}</p>`;
      studyAside.hidden = true;
      studyNav.innerHTML = '<a href="#/knowledge">← Knowledge</a>';
      delete studyNav.dataset.collection;
      renderKnowledgeNavigation(null);
    }
  }
  if (item) document.title = `${item.title} | Jasonce`;
}

function renderRouteDetail() {
  const [route, slug] = routeParts();
  let destination = null;
  if (route === "knowledge") {
    const target = engineeringKnowledgeRoute();
    const collection = knowledgeState.collections.find((record) => record.id === target.collectionId);
    const section = target.sectionSlug && (collection?.sections.find((record) => decodeURIComponent(record.route.split("/").at(-1)) === target.sectionSlug) || collection?.sections[0]);
    if (section) destination = {
      key: collection.id + ":" + section.id,
      moduleKey: collection.id + ":" + section.chapter,
      root: document.querySelector("#knowledgeReader"), anchor: target.anchor,
      shell: [...document.querySelectorAll("#knowledgeStudyNav,#knowledgeWorkspace .course-rail,#knowledgeStudyAside")],
      surfaces: [document.querySelector("#knowledgeWorkspace")],
    };
  } else if (route === "notes" && slug && linkedItem(slug)) {
    destination = { key: "notes:" + slug, moduleKey: "notes", root: document.querySelector("#noteReader") };
  }
  readingNavigator.navigate(destination, renderRouteDetailNow);
}

function globalPanelMarkup() {
  const profile = itemsOfType("about")[0] || {};
  const githubName = profile.github
    ? profile.github.replace(/^https?:\/\/(www\.)?github\.com\//i, "").replace(/\/$/, "")
    : "";
  const contacts = [
    ["Email", profile.email, profile.email ? `mailto:${profile.email}` : ""],
    ["GitHub", githubName, profile.github || ""],
    profile.instagram ? ["Instagram", profile.instagram, profile.instagram] : null,
  ].filter(Boolean);
  const contactMarkup = contacts.map(([label, value, href]) => {
    const details = `<span>${escapeText(label)}</span><strong>${escapeText(value || "Not public yet")}</strong><i>${href ? "↗" : "—"}</i>`;
    return href
      ? `<a class="contact-channel" href="${escapeText(href)}" ${href.startsWith("http") ? 'target="_blank" rel="noreferrer"' : ""}>${details}</a>`
      : `<div class="contact-channel is-empty">${details}</div>`;
  }).join("");
  const navigation = [
    ["Overview", "overview"], ["Projects", "projects"], ["Notes", "notes"],
    ["About", "about"], ["Knowledge", "knowledge"], ["Atlas", "atlas"],
  ];
  const navigationMarkup = navigation.map(([label, route]) => `<a href="#/${route}"><span>${label}</span></a>`).join("");
  return `<section class="contact-panel">
    <div class="contact-panel__curve" aria-hidden="true"></div>
    <div class="contact-panel__inner">
      <div class="contact-panel__main">
        <header class="contact-panel__heading">
          <span>CONTACT</span>
          <strong>Jason Zhang</strong>
        </header>
        <div class="contact-panel__links">${contactMarkup}</div>
      </div>
      <aside class="contact-panel__aside">
        <span>Explore</span>
        <nav>${navigationMarkup}</nav>
      </aside>
    </div>
  </section>`;
}

let contactCurveFrame = 0;
function updateContactCurves() {
  contactCurveFrame = 0;
  document.querySelectorAll(".page.is-active .contact-panel").forEach((panel) => {
    const rect = panel.getBoundingClientRect();
    const flattenDistance = Math.min(innerHeight * .84, Math.max(320, panel.offsetHeight));
    const progress = Math.max(0, Math.min(1, (innerHeight - rect.top) / flattenDistance));
    panel.style.setProperty("--curve-depth", `${Math.round((1 - progress) * Math.min(180, innerWidth * .11))}px`);
    panel.classList.toggle("is-visible", progress > .08);
  });
}

function setupGlobalPanels() {
  document.querySelectorAll("[data-global-panel]").forEach((slot) => { slot.innerHTML = globalPanelMarkup(); });
  updateContactCurves();
  addEventListener("scroll", () => {
    if (!contactCurveFrame) contactCurveFrame = requestAnimationFrame(updateContactCurves);
  }, { passive:true });
  addEventListener("resize", updateContactCurves, { passive:true });
  addEventListener("hashchange", updateContactCurves);
}

function setupRevealObserver() {
  if (reduceMotionPreference.matches) {
    document.querySelectorAll(".reveal").forEach((element) => element.classList.add("is-visible"));
    return;
  }
  const observer = new IntersectionObserver((entries) => entries.forEach((entry) => {
    if (entry.isIntersecting) { entry.target.classList.add("is-visible"); observer.unobserve(entry.target); }
  }), { threshold: 0.12 });
  document.querySelectorAll(".reveal").forEach((element) => observer.observe(element));
}

async function loadContent() {
  try {
    const [response, knowledgeResponse] = await Promise.all([
      fetch(publicMode ? "/api/content.json" : "/api/content", { cache: "no-store" }),
      fetch(publicMode ? "/api/knowledge.json" : "/api/knowledge-preview", { cache: "no-store" }).catch(() => null),
    ]);
    if (!response.ok) throw new Error(`Content request failed: ${response.status}`);
    contentState.payload = await response.json();
    contentState.items = contentState.payload.items || [];
    contentState.bySlug = new Map(contentState.items.map((item) => [item.slug.toLowerCase(), item]));
    if (knowledgeResponse?.ok) {
      knowledgeState.payload = await knowledgeResponse.json();
      knowledgeState.collections = knowledgeState.payload.collections || [];
    }
    renderIdentity();
    renderOverviewFeeds();
    renderLiveSignals();
    renderProjects();
    renderNotes();
    if (!publicMode) renderAbout();
    renderKnowledgeList();
    renderRouteDetail();
    setupGlobalPanels();
    setupRevealObserver();
  } catch (error) {
    console.error(error);
    document.querySelectorAll(".content-loading").forEach((element) => { element.textContent = "PUBLIC CONTENT UNAVAILABLE"; });
  }
}

addEventListener("hashchange", renderRouteDetail);
document.addEventListener("click", event => {
  const entry = event.target.closest?.("a.knowledge-chapter-map");
  if (!entry) return;
  const destination = new URL(entry.href);
  destination.searchParams.set("return", location.pathname + location.search + location.hash);
  entry.href = destination.href;
});
loadContent();
