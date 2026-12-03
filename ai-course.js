import { formatStudyTime } from "./knowledge-study.js";

export const AI_COURSE_ID = "ai-engineering-from-scratch";

const home = `#/knowledge/${AI_COURSE_ID}`;
const official = "https://aiengineeringfromscratch.com";
const repository = "https://github.com/rohitg00/ai-engineering-from-scratch";
const progressKey = "jasonce.ai-course.v1";
const sources = [
  ["Learning paths", `${official}/learning-paths`], ["Glossary", `${official}/glossary`],
  ["Practice problems", `${official}/practice`], ["Cheat sheets", `${official}/cheatsheets`],
  ["Agent simulation", `${official}/inside-an-ai-agent`], ["GPU simulation", `${official}/inside-an-llm-serving-gpu`],
  ["Manuals", `${official}/manuals`], ["Book releases", `${repository}/releases`], ["Course repository", repository],
];

function loadProgress() {
  try {
    const data = JSON.parse(localStorage.getItem(progressKey));
    return { last: typeof data?.last === "string" ? data.last : "", done: new Set(Array.isArray(data?.done) ? data.done : []) };
  } catch { return { last: "", done: new Set() }; }
}

function dotProductLabMarkup() {
  return `<section class="course-vector-lab" aria-labelledby="course-vector-lab-title" id="course-vector-lab">
    <div class="course-vector-lab__visual" aria-hidden="true"><i></i><i></i></div>
    <div><h2 id="course-vector-lab-title">Explore the dot product</h2>
      <p>Turn the blue vector to compare it with the copper vector. Both vectors have length 1.</p>
      <label>Angle between the vectors <input type="range" min="0" max="180" value="45" data-course-angle></label>
      <output aria-live="polite" data-course-dot-product></output>
    </div></section>`;
}

async function getCourse(parameters) {
  const publicView = document.querySelector('meta[name="jasonce-data-mode"]')?.content === "public";
  if (publicView) {
    const path = parameters
      ? [parameters.phase, parameters.lesson].map(encodeURIComponent).join("/")
      : "index";
    const response = await fetch(`/api/ai-course/${path}.json`);
    if (!response.ok) throw new Error("Course entry unavailable");
    return response.json();
  }
  const url = parameters ? `/api/ai-course?${new URLSearchParams(parameters)}` : "/api/ai-course";
  const response = await fetch(url, { cache: "no-store" });
  if (!response.ok) throw new Error("Course entry unavailable");
  return response.json();
}

let diagramLibrary;
let diagramCount = 0;
function getDiagrams() {
  if (!diagramLibrary) diagramLibrary = new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "/vendor/mermaid-12.4.0/mermaid.min.js";
    script.onload = () => {
      if (!window.mermaid) { reject(new Error("Diagram library unavailable")); return; }
      window.mermaid.initialize({ startOnLoad: false, securityLevel: "strict", suppressErrorRendering: true, htmlLabels: false, theme: "dark" });
      resolve(window.mermaid);
    };
    script.onerror = () => { script.remove(); reject(new Error("Diagram library unavailable")); };
    document.head.append(script);
  }).catch((error) => { diagramLibrary = null; throw error; });
  return diagramLibrary;
}

async function renderDiagram(details) {
  const graphic = details.querySelector(".course-diagram__graphic");
  if (!graphic || graphic.dataset.rendered) return;
  graphic.dataset.rendered = "pending";
  graphic.textContent = "Rendering diagram…";
  const fallback = details.querySelector(".course-diagram__source");
  try {
    const source = fallback.querySelector("code").textContent;
    const mermaid = await getDiagrams();
    const { svg } = await mermaid.render(`ai-course-diagram-${++diagramCount}`, source);
    if (!details.isConnected) return;
    graphic.innerHTML = svg;
    graphic.dataset.rendered = "true";
  } catch {
    graphic.textContent = "This diagram could not be drawn. The original diagram source is below.";
    fallback.open = true;
    delete graphic.dataset.rendered;
  }
}

export function createAiCourseView(root, escapeText, renderMath) {
  const progress = loadProgress();
  const storage = () => {
    try { localStorage.setItem(progressKey, JSON.stringify({ last: progress.last, done: [...progress.done] })); }
    catch {}
  };
  const external = (label, href) => `<a href="${escapeText(href)}" target="_blank" rel="noopener noreferrer">${escapeText(label)} <span aria-hidden="true">↗</span></a>`;
  const courseNav = () => `<nav class="course-nav" aria-label="Course navigation"><a href="#/knowledge">← Knowledge</a>
    <a href="${home}">Contents</a><a href="${home}#course-search">Find a lesson</a><a href="${home}#course-resources">Resources</a></nav>`;
  const completed = (lesson) => progress.done.has(lesson.key);
  const lessonRow = (lesson) => `<a class="course-lesson-row" href="${escapeText(lesson.route)}">
    <span class="course-lesson-row__number">${escapeText(lesson.number)}</span><strong>${escapeText(lesson.title)}</strong>
    <small>${formatStudyTime(lesson.studyMinutes) || escapeText(lesson.duration || lesson.type)}${lesson.hasQuiz ? " · Quiz" : ""}</small><span class="course-lesson-row__mark">${completed(lesson) ? '<span aria-label="Completed">✓</span>' : "→"}</span></a>`;
  let catalogRequest;
  let activeRoute = "";
  let activeLesson;
  let currentView = "";
  let renderId = 0;

  function scrollAnchor(anchor) {
    if (!anchor) return;
    requestAnimationFrame(() => {
      const target = document.getElementById(anchor);
      if (target && root.contains(target)) target.scrollIntoView({ block: "start" });
      if (target?.matches("input")) target.focus({ preventScroll: true });
    });
  }

  function updateProgress(lessons) {
    const count = lessons.filter(completed).length;
    root.querySelectorAll("[data-course-progress]").forEach((element) => { element.textContent = `${count} of ${lessons.length} lessons complete`; });
    const bar = root.querySelector("progress");
    if (bar) bar.value = count;
  }

  function showIndex(catalog, lessons, phaseId) {
    const last = lessons.find((lesson) => lesson.key === progress.last);
    const first = lessons.find((lesson) => !completed(lesson)) || lessons[0];
    const starters = [["Start with setup", 0], ["Build the math foundation", 1], ["Build an LLM", 10], ["Study agent engineering", 14]];
    root.innerHTML = `${courseNav()}<header class="course-hero">
      <div><p class="course-label">COURSE / READER EDITION</p><h1>AI Engineering<br>from Scratch<span>.</span></h1>
        <p class="course-byline">Rohit Ghumare &amp; contributors <span>·</span> MIT licensed</p>
        <div class="course-hero__actions"><a class="course-button course-button--primary" href="${escapeText((last || first).route)}">${last ? "Continue learning" : "Start the course"} →</a>
          <a class="course-button" href="${home}#course-search">Browse lessons</a></div></div>
      <div class="course-summary"><div><strong>${catalog.phases.length}</strong><span>Phases</span></div>
        <div><strong>${catalog.lessonCount}</strong><span>Lessons</span></div><div><strong>${catalog.quizCount}</strong><span>Lesson quizzes</span></div>
        <div><strong class="course-summary__time">${formatStudyTime(catalog.studyMinutes)}</strong><span>Estimated study time</span></div>
        <section><span data-course-progress></span><progress max="${catalog.lessonCount}" aria-label="Course completion"></progress></section></div>
    </header>
    <section class="course-start"><h2>Start where you are</h2><div>${starters.map(([label, number]) => {
      const phase = catalog.phases.find((item) => Number(item.number) === number);
      if (!phase) return "";
      return `<a href="${escapeText(phase.lessons[0].route)}"><small>Phase ${escapeText(phase.number)}</small><strong>${label}</strong><span aria-hidden="true">→</span></a>`;
    }).join("")}</div></section>
    <section class="course-directory"><div class="course-section-head"><h2>Curriculum</h2><p>Progress is stored in this browser.</p></div>
      <div class="course-filters"><label>Search lessons<input id="course-search" data-course-search type="search" placeholder="Try embeddings or attention" autocomplete="off"></label>
      <label>Phase<select data-course-filter><option value="">All phases</option>${catalog.phases.map((phase) => `<option value="${escapeText(phase.id)}"${phase.id === phaseId ? " selected" : ""}>${escapeText(phase.number)} · ${escapeText(phase.title)}</option>`).join("")}</select></label>
      <label class="course-filters__check"><input type="checkbox" data-course-quiz-filter> With quizzes</label></div>
      <p class="course-count" role="status" data-course-results></p><div data-course-catalog></div>
    </section>
    <section class="course-resources" id="course-resources"><div class="course-section-head"><h2>From the original course</h2>${external("Official site", official)}</div>
      <div>${sources.map(([label, href]) => external(label, href)).join("")}</div>
      <p>The course text and diagrams are adapted from AI Engineering from Scratch. Copyright © 2026 Rohit Ghumare. ${external("MIT license", `${repository}/blob/main/LICENSE`)}</p>
    </section>`;
    updateProgress(lessons);
    const search = root.querySelector("[data-course-search]");
    const filter = root.querySelector("[data-course-filter]");
    const quizzes = root.querySelector("[data-course-quiz-filter]");
    const listing = root.querySelector("[data-course-catalog]");
    let openPhases = new Set(phaseId ? [phaseId] : []);
    const refresh = () => {
      listing.querySelectorAll("details").forEach((entry) => {
        if (entry.open) openPhases.add(entry.dataset.phase);
        else openPhases.delete(entry.dataset.phase);
      });
      const terms = search.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
      const selected = filter.value;
      const groups = catalog.phases.filter((phase) => !selected || phase.id === selected).map((phase) => ({
        ...phase, lessons: phase.lessons.filter((lesson) => (!quizzes.checked || lesson.hasQuiz) &&
          terms.every((term) => [lesson.title, lesson.summary, lesson.type, phase.title, ...lesson.languages].join(" ").toLowerCase().includes(term))),
      })).filter((phase) => phase.lessons.length);
      const count = groups.reduce((total, phase) => total + phase.lessons.length, 0);
      root.querySelector("[data-course-results]").textContent = `${count} ${count === 1 ? "lesson" : "lessons"}`;
      listing.innerHTML = groups.map((phase) => `<details class="course-phase"${selected || terms.length || openPhases.has(phase.id) ? " open" : ""} data-phase="${escapeText(phase.id)}">
        <summary><span>${escapeText(phase.number)}</span><strong>${escapeText(phase.title)}</strong><small>${phase.lessons.filter(completed).length}/${phase.lessons.length}</small></summary>
        <div>${phase.lessons.map(lessonRow).join("")}</div></details>`).join("") || "<p>No lessons match these filters.</p>";
    };
    search.addEventListener("input", refresh);
    filter.addEventListener("change", refresh);
    quizzes.addEventListener("change", refresh);
    refresh();
  }

  function quizMarkup(questions) {
    if (!questions.length) return "";
    return `<section class="course-quiz" id="course-practice"><h2>Practice quiz</h2><form data-course-quiz>
      ${questions.map((question, index) => `<fieldset><legend><span>${index + 1}.</span> ${question.prompt}</legend>
      ${question.choices.map((choice) => `<label><input type="radio" name="question-${index}" value="${escapeText(choice.id)}"><span>${choice.label}</span></label>`).join("")}
      <div class="course-quiz__feedback" data-quiz-feedback hidden></div></fieldset>`).join("")}
      <div class="course-quiz__actions"><button class="course-button course-button--primary" type="submit">Check answers</button>
      <button class="course-button" type="reset" hidden>Try again</button><output data-quiz-score aria-live="polite"></output></div></form></section>`;
  }

  function bindQuiz(lesson) {
    const form = root.querySelector("[data-course-quiz]");
    if (!form) return;
    const fields = [...form.querySelectorAll("fieldset")];
    const score = form.querySelector("[data-quiz-score]");
    const retry = form.querySelector('[type="reset"]');
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      const answers = new FormData(form);
      const count = fields.filter((_, index) => answers.has(`question-${index}`)).length;
      if (count < fields.length) { score.textContent = `Answer all ${fields.length} questions before checking.`; return; }
      let correct = 0;
      fields.forEach((field, index) => {
        const question = lesson.quiz[index];
        const right = answers.get(`question-${index}`) === question.answer;
        correct += Number(right);
        field.querySelectorAll("label").forEach((label) => {
          if (label.querySelector("input").value === question.answer) label.dataset.answer = "correct";
          else if (label.querySelector("input").checked) label.dataset.answer = "incorrect";
        });
        const feedback = field.querySelector("[data-quiz-feedback]");
        feedback.innerHTML = `<strong>${right ? "Correct" : "Review this answer"}</strong>${question.explanation}`;
        feedback.hidden = false;
        field.disabled = true;
      });
      score.textContent = `${correct} / ${fields.length} correct`;
      retry.hidden = false;
      form.querySelector('[type="submit"]').disabled = true;
    });
    form.addEventListener("reset", () => {
      fields.forEach((field) => {
        field.disabled = false;
        field.querySelector("[data-quiz-feedback]").hidden = true;
        field.querySelectorAll("[data-answer]").forEach((label) => delete label.dataset.answer);
      });
      score.textContent = "";
      retry.hidden = true;
      form.querySelector('[type="submit"]').disabled = false;
    });
  }

  function showLesson(catalog, lessons, lesson) {
    const phase = catalog.phases.find((entry) => entry.id === lesson.phase);
    const index = lessons.findIndex((entry) => entry.key === lesson.key);
    const previous = lessons[index - 1];
    const next = lessons[index + 1];
    const metrics = [["Type", lesson.type], ["Languages", lesson.languages.join(", ")], ["Estimated study time", formatStudyTime(lesson.studyMinutes) || lesson.duration], ["Prerequisites", lesson.prerequisites]];
    const hasVectorLab = lesson.key === "math-foundations/linear-algebra-intuition";
    const outline = lesson.headings.map((heading) => `<a href="${escapeText(lesson.route)}#${encodeURIComponent(heading.id)}">${escapeText(heading.label)}</a>`).join("")
      + (hasVectorLab ? `<a href="${escapeText(lesson.route)}#course-vector-lab">Dot product lab</a>` : "")
      + (lesson.quiz.length ? `<a href="${escapeText(lesson.route)}#course-practice">Practice quiz</a>` : "");
    root.innerHTML = `${courseNav()}<div class="course-reader">
      <aside class="course-rail"><details${matchMedia("(min-width: 1000px)").matches ? " open" : ""}>
        <summary>Lesson navigation</summary><label>Phase<select data-course-phase aria-label="Choose a course phase">${catalog.phases.map((item) => `<option value="${escapeText(item.id)}"${item.id === phase.id ? " selected" : ""}>${escapeText(item.number)} · ${escapeText(item.title)}</option>`).join("")}</select></label>
        <nav aria-label="Lessons in this phase">${phase.lessons.map((item) => `<a href="${escapeText(item.route)}"${item.key === lesson.key ? ' aria-current="page"' : ""}><span>${escapeText(item.number)}</span><strong>${escapeText(item.title)}</strong>${completed(item) ? '<i aria-label="Completed">✓</i>' : ""}</a>`).join("")}</nav>
      </details></aside>
      <article class="course-document">
        <header><a class="course-label" href="${home}/${escapeText(phase.id)}">Phase ${escapeText(phase.number)} · ${escapeText(phase.title)}</a>
          <h1>${escapeText(lesson.title)}</h1>${lesson.summary ? `<p>${escapeText(lesson.summary)}</p>` : ""}
          <dl>${metrics.filter(([, value]) => value).map(([label, value]) => `<div><dt>${label}</dt><dd>${escapeText(value)}</dd></div>`).join("")}</dl>
          <div class="course-document__actions"><button class="course-button" type="button" data-mark-course>${completed(lesson) ? "Completed ✓" : "Mark as complete"}</button>
            ${lesson.quiz.length ? `<a class="course-button" href="${escapeText(lesson.route)}#course-practice">Practice quiz ↓</a>` : ""}
            ${lesson.source ? external("Original lesson", lesson.source) : ""} ${lesson.repository ? external("Code and files", lesson.repository) : ""}</div>
          ${outline ? `<details class="course-outline-mobile"><summary>In this lesson</summary><nav aria-label="Lesson outline">${outline}</nav></details>` : ""}
        </header>
        <div class="knowledge-article course-article">${lesson.html}</div>
        ${hasVectorLab ? dotProductLabMarkup() : ""}
        ${quizMarkup(lesson.quiz)}
        <nav class="course-pager" aria-label="Previous and next lesson">${previous ? `<a href="${escapeText(previous.route)}"><small>← Previous</small><strong>${escapeText(previous.title)}</strong></a>` : ""}
          ${next ? `<a href="${escapeText(next.route)}"><small>Next →</small><strong>${escapeText(next.title)}</strong></a>` : ""}</nav>
        <p class="course-credit">Copyright © 2026 Rohit Ghumare. ${external("MIT license", `${repository}/blob/main/LICENSE`)}</p>
      </article>
      <aside class="course-outline"><h2>In this lesson</h2><nav aria-label="Lesson outline">${outline}</nav><span data-course-progress></span></aside>
    </div>`;
    root.querySelector("[data-course-phase]").addEventListener("change", (event) => {
      const selected = catalog.phases.find((item) => item.id === event.target.value);
      if (selected) location.hash = selected.lessons[0].route;
    });
    const mark = root.querySelector("[data-mark-course]");
    mark.setAttribute("aria-pressed", String(completed(lesson)));
    mark.addEventListener("click", () => {
      if (completed(lesson)) progress.done.delete(lesson.key);
      else progress.done.add(lesson.key);
      mark.textContent = completed(lesson) ? "Completed ✓" : "Mark as complete";
      mark.setAttribute("aria-pressed", String(completed(lesson)));
      const active = root.querySelector('[aria-current="page"]');
      active.querySelector("i")?.remove();
      if (completed(lesson)) active.insertAdjacentHTML("beforeend", '<i aria-label="Completed">✓</i>');
      storage();
      updateProgress(lessons);
    });
    bindQuiz(lesson);
    if (hasVectorLab) {
      const input = root.querySelector("[data-course-angle]");
      const output = root.querySelector("[data-course-dot-product]");
      const graphic = root.querySelector(".course-vector-lab__visual");
      const change = () => {
        const degrees = input.valueAsNumber;
        const dot = Math.cos(degrees * Math.PI / 180).toFixed(2);
        graphic.style.setProperty("--vector-angle", `-${degrees}deg`);
        output.value = `${degrees}° · Dot product ${dot}`;
      };
      input.addEventListener("input", change);
      change();
    }
    renderMath(root);
    updateProgress(lessons);
  }

  root.addEventListener("toggle", (event) => {
    if (event.target.matches(".course-diagram") && event.target.open) void renderDiagram(event.target);
  }, true);

  return {
    async open() {
      const [path, anchor = ""] = location.hash.slice(1).split("#");
      const [, , phase, lesson] = path.split("/").filter(Boolean);
      if (activeRoute === path && currentView === path) {
        document.title = lesson && activeLesson ? `${activeLesson.title} | Jasonce` : "AI Engineering from Scratch | Jasonce";
        scrollAnchor(decodeURIComponent(anchor));
        return;
      }
      const id = ++renderId;
      activeRoute = path;
      root.hidden = false;
      document.title = "AI Engineering from Scratch | Jasonce";
      if (!currentView) root.innerHTML = `${courseNav()}<p class="empty-state" role="status">Loading course…</p>`;
      try {
        catalogRequest ||= getCourse().catch((error) => { catalogRequest = null; throw error; });
        const catalog = await catalogRequest;
        const lessons = catalog.phases.flatMap((entry) => entry.lessons);
        if (lesson) {
          const selected = lessons.find((entry) => entry.phase === phase && entry.id === lesson);
          if (!selected) throw new Error("Lesson unavailable");
          const entry = activeLesson?.key === selected.key ? activeLesson : await getCourse({ phase, lesson });
          if (id !== renderId) return;
          activeLesson = entry;
          progress.last = entry.key;
          storage();
          document.title = `${entry.title} | Jasonce`;
          showLesson(catalog, lessons, entry);
        } else {
          if (id !== renderId) return;
          showIndex(catalog, lessons, phase);
        }
        currentView = path;
        if (anchor) scrollAnchor(decodeURIComponent(anchor));
        else root.scrollIntoView({ behavior: "instant", block: "start" });
      } catch {
        if (id !== renderId) return;
        currentView = "";
        root.innerHTML = `${courseNav()}<p class="empty-state">This course entry is unavailable. <a href="${home}">Return to the course contents</a>.</p>`;
      }
    },
    close() {
      if (root.hidden) return;
      root.hidden = true;
      activeRoute = "";
      currentView = "";
      renderId++;
    },
  };
}
