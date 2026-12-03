export function knowledgeTitle(section) {
  return section.title.replace(/^(?:\d+\.\d+\s+|Lecture\s+\d+\s*[—-]\s*)/i, "");
}

export function formatStudyTime(minutes) {
  if (!Number.isFinite(minutes) || minutes <= 0) return "";
  const hours = Math.floor(minutes / 60);
  const remainder = minutes % 60;
  return `≈ ${[hours ? `${hours.toLocaleString("en")} h` : "", remainder ? `${remainder} min` : ""].filter(Boolean).join(" ")}`;
}

export function createStudyProgress(storage = localStorage) {
  const key = "jasonce.knowledge-progress.v1";
  let state = {};
  function refresh() {
    try {
      const saved = JSON.parse(storage.getItem(key));
      if (saved && typeof saved === "object" && !Array.isArray(saved)) state = saved;
    } catch {}
  }
  refresh();
  function entry(collection) {
    if (!Array.isArray(state[collection]?.done)) state[collection] = { done: [], last: "" };
    return state[collection];
  }
  function save() {
    try { storage.setItem(key, JSON.stringify(state)); } catch {}
  }
  return {
    markVisited(collection, section) {
      refresh();
      const progress = entry(collection);
      if (progress.last !== section) {
        progress.last = section;
        save();
      }
    },
    toggle(collection, section) {
      refresh();
      const progress = entry(collection);
      progress.done = progress.done.includes(section)
        ? progress.done.filter((item) => item !== section)
        : [...progress.done, section];
      save();
    },
    isDone: (collection, section) => entry(collection).done.includes(section),
    last(collection) {
      refresh();
      return entry(collection).last;
    },
  };
}

export function renderStudyIndex(root, collection, progress, escapeText) {
  const { id, chapters, sections } = collection;
  const done = (section) => progress.isDone(id, section.id);
  const last = progress.last(id);
  const completeCount = sections.filter(done).length;
  const resume = sections.find((section) => section.id === last);
  const next = resume || sections.find((section) => !done(section)) || sections[0];
  const directoryId = "study-curriculum";
  root.innerHTML = `<nav class="course-nav" aria-label="Collection navigation"><a href="#/knowledge">← Knowledge</a>
    <a href="${escapeText(collection.route)}#${directoryId}">Contents</a></nav>
    <header class="course-hero">
      <div><p class="course-label">${escapeText(collection.eyebrow)}</p>
        <h1>${escapeText(collection.title)}</h1>
        ${collection.summary ? `<p class="course-byline">${escapeText(collection.summary)}</p>` : ""}
        <div class="course-hero__actions"><a class="course-button course-button--primary" href="${escapeText(next.route)}">${resume ? "Continue reading" : "Start reading"} →</a>
          <a class="course-button" href="${escapeText(collection.route)}#${directoryId}">Browse contents ↓</a></div>
      </div>
      <div class="course-summary">
        <div><strong>${chapters.length}</strong><span>Chapters</span></div>
        <div><strong>${sections.length}</strong><span>Sections</span></div>
        <div><strong class="course-summary__time">${formatStudyTime(collection.studyMinutes)}</strong><span>Estimated reading</span></div>
        <section><span>${completeCount} of ${sections.length} sections complete</span>
          <progress value="${completeCount}" max="${sections.length}" aria-label="Collection completion"></progress></section>
      </div>
    </header>
    <section class="course-directory" id="${directoryId}">
      <div class="course-section-head"><h2>Contents</h2><p>Progress is stored in this browser.</p></div>
      <div class="course-filters knowledge-study__filters">
        <label>Search this collection<input type="search" placeholder="Title, topic or keyword" autocomplete="off"></label>
        <label>Chapter<select><option value="">All</option>${chapters.map((chapter) =>
          `<option value="${escapeText(chapter.number)}">${escapeText(chapter.title)}</option>`).join("")}</select></label>
      </div>
      <p class="course-count" role="status"></p><div data-study-index></div>
    </section>`;
  const search = root.querySelector("input");
  const filter = root.querySelector("select");
  const status = root.querySelector('[role="status"]');
  const list = root.querySelector("[data-study-index]");
  const expanded = new Set([String(chapters[0]?.number)]);
  const searchable = sections.map((section) => ({
    section,
    keywords: [section.title, section.summary, ...(section.aliases || []),
      ...section.headings.map(({ label }) => label), ...section.knowledgeItems.map(({ name }) => name)]
      .join(" ").toLowerCase(),
  }));
  function refresh() {
    const terms = search.value.toLowerCase().trim().split(/\s+/).filter(Boolean);
    const selected = filter.value;
    list.querySelectorAll("details").forEach((group) => {
      if (group.open) expanded.add(group.dataset.chapter);
      else expanded.delete(group.dataset.chapter);
    });
    const groups = chapters.filter((chapter) => !selected || String(chapter.number) === selected).map((chapter) => ({
      ...chapter,
      entries: searchable.filter(({ section, keywords }) => section.chapter === chapter.number
        && terms.every((term) => keywords.includes(term))).map(({ section }) => section),
    })).filter(({ entries }) => entries.length);
    const count = groups.reduce((total, { entries }) => total + entries.length, 0);
    status.textContent = `${count} ${count === 1 ? "match" : "matches"}`;
    list.innerHTML = groups.map(({ number, title, entries }) => `<details class="course-phase" data-chapter="${escapeText(number)}"
      ${selected || terms.length || expanded.has(String(number)) ? "open" : ""}>
      <summary><span>${String(number).padStart(2, "0")}</span><strong>${escapeText(title)}</strong><small>${entries.filter(done).length}/${entries.length}</small></summary>
      <div>${entries.map((section) => `<a class="course-lesson-row knowledge-study__section-row" href="${escapeText(section.route)}">
        <span class="course-lesson-row__number">${escapeText(section.number)}</span>
        <div><strong>${escapeText(knowledgeTitle(section))}</strong>${section.summary ? `<p>${escapeText(section.summary)}</p>` : ""}</div>
        <small>${formatStudyTime(section.studyMinutes)}</small><span class="course-lesson-row__mark">${done(section) ? '<span aria-label="Completed">✓</span>' : '<span aria-hidden="true">→</span>'}</span></a>`).join("")}</div>
      </details>`).join("") || "<p>No matching entries.</p>";
  }
  search.addEventListener("input", refresh);
  filter.addEventListener("change", refresh);
  refresh();
}
