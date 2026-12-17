import { publicAbout } from "./about-data.js";
const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[char]));
const safeImage = value => /^https:\/\//i.test(String(value || '')) ? value : '';
const safeLink = value => /^(https:\/\/|weread:\/\/)/i.test(String(value || '')) ? value : '';
const duration = value => {
  if (value == null) return 'Not available';
  const minutes = Math.round(value / 60), hours = Math.floor(minutes / 60);
  return hours ? `${hours}h ${minutes % 60}m` : minutes ? `${minutes} min` : `${value} sec`;
};
const dateLabel = value => value ? new Intl.DateTimeFormat('en-GB', { day:'numeric', month:'short', year:'numeric', timeZone:'UTC' }).format(new Date(value + 'T00:00:00Z')) : 'Not available';
const posterDuration = value => {
  if (value < 60) return Math.round(value) + '<span>sec</span>';
  const minutes = Math.round(value / 60), hours = Math.floor(minutes / 60);
  return hours ? `${hours}<span>h</span> ${minutes % 60}<span>m</span>` : `${minutes}<span>min</span>`;
};
const ordinal = value => {
  const ending = value % 100;
  return `${value}${ending >= 11 && ending <= 13 ? 'th' : ({1:'st',2:'nd',3:'rd'}[value % 10] || 'th')}`;
};

export function readingIdentityMarkup(profile, className = 'reading-identity') {
  if (!profile?.name) return '';
  const avatar = safeImage(profile.avatar);
  return `<div class="${escape(className)}">${avatar ? `<img src="${escape(avatar)}" alt="" referrerpolicy="no-referrer">` : ''}<div><strong>${escape(profile.name)}</strong>${profile.signature ? `<p>${escape(profile.signature)}</p>` : ''}</div></div>`;
}

function completionMarkup(book, data = book.reading || {}) {
  const cover = safeImage(book.cover), href = safeLink(book.href);
  const metric = (label, value) => value ? `<div><dt>${label}</dt><dd>${value}</dd></div>` : '';
  const dates = [
    ['Started', data.firstRead],
    ['Longest day', data.longestDate],
    [data.finishedDate ? 'Finished' : 'Last read', data.finishedDate || data.lastRead || book.lastRead],
  ].filter(([, date]) => /^\d{4}-\d{2}-\d{2}$/.test(date || ''));
  const stats = [
    metric('Reading time', data.totalSeconds && posterDuration(data.totalSeconds)),
    metric('Reading days', data.readingDays),
    metric('Per reading day', data.totalSeconds && data.readingDays && posterDuration(data.totalSeconds / data.readingDays)),
    metric('Longest day', data.longestSeconds && posterDuration(data.longestSeconds)),
  ].join('');
  return `<article class="reading-completion">
    <header class="reading-completion__head">
      ${cover ? `<img class="reading-completion__cover" src="${escape(cover)}" alt="" referrerpolicy="no-referrer">` : ''}
      <div>
        <span class="reading-completion__edition">${data.finishedIndex ? 'My ' + ordinal(data.finishedIndex) + ' book on WeRead' : 'Finished on WeRead'}</span>
        <h2 id="readingDetailTitle">${escape(book.title)}</h2>
        <p>${escape(book.author)}</p>
        ${book.category ? `<small>${escape(book.category.replace(/-/g,' · '))}</small>` : ''}
      </div>
    </header>
    ${stats ? `<dl class="reading-completion__metrics">${stats}</dl>` : ''}
    ${dates.length ? `<ol class="reading-completion__dates">${dates.map(([label,date]) =>
      `<li>${label}<time datetime="${date}">${dateLabel(date)}</time></li>`).join('')}</ol>` : ''}
    </article>${href ? `<a class="reading-completion__link" href="${escape(href)}" target="_blank" rel="noopener noreferrer">Read on WeRead ↗</a>` : ''}`;
}
function dailyMarkup(days) {
  if (!days.length) return '<section class="reading-detail__history"><h3>Daily reading</h3><p>No daily records are available for this book.</p></section>';
  const first = Date.parse(days[0].date), last = Date.parse(days.at(-1).date), span = Math.max(86400000, last - first);
  const max = Math.max(60, ...days.map(day => day.seconds));
  const bars = days.map((day, index) => {
    const x = 24 + (Date.parse(day.date) - first) / span * 650;
    const height = Math.max(2, day.seconds / max * 160);
    return `<rect class="reading-detail__bar" data-day="${index}" x="${x.toFixed(2)}" y="${(184-height).toFixed(2)}" width="${Math.min(10, Math.max(2, 500 / days.length))}" height="${height.toFixed(2)}"><title>${escape(dateLabel(day.date))}: ${duration(day.seconds)}</title></rect>`;
  }).join('');
  return `<section class="reading-detail__history" aria-labelledby="readingDailyTitle">
    <div class="reading-detail__section-heading"><h3 id="readingDailyTitle">Daily reading</h3><span>${days.length} recorded days</span></div>
    <svg class="reading-detail__chart" viewBox="0 0 710 212" role="img" aria-label="Reading time by date. Use the reading-day selector or daily record table for exact values.">
      <path d="M24 24H690M24 104H690M24 184H690" class="reading-detail__grid"/><text x="24" y="14">${escape(duration(max))}</text>${bars}
      <text x="24" y="207">${escape(dateLabel(days[0].date))}</text><text x="690" y="207" text-anchor="end">${escape(dateLabel(days.at(-1).date))}</text>
    </svg>
    <div class="reading-detail__day"><label for="readingDay">Reading day</label><select id="readingDay" aria-label="Reading day">${days.map((day, i) => `<option value="${i}"${i===days.length-1?' selected':''}>${escape(dateLabel(day.date))}</option>`).join('')}</select><output id="readingDayValue" for="readingDay">${duration(days.at(-1).seconds)}</output></div>
    <details class="reading-detail__records"><summary>All daily records (${days.length})</summary><table><caption>Recorded reading time · WeRead dates (UTC+8)</caption><thead><tr><th scope="col">Date</th><th scope="col">Reading time</th></tr></thead><tbody>${[...days].reverse().map(day => `<tr><td><time datetime="${day.date}">${escape(dateLabel(day.date))}</time></td><td>${duration(day.seconds)}</td></tr>`).join('')}</tbody></table></details>
  </section>`;
}

export function createReadingDetails({ parent, onOpen, onClose }) {
  const dialog = document.createElement('dialog');
  dialog.className = 'reading-detail';
  dialog.setAttribute('aria-labelledby', 'readingDetailTitle');
  dialog.setAttribute('tabindex', '-1');
  parent.append(dialog);
  let currentBook, requestNumber = 0, destroyed = false;
  const cache = new Map();
  const close = () => { if (dialog.open) dialog.close(); };
  const finish = () => { requestNumber++; onClose(); };
  dialog.addEventListener('close', finish);
  let edgePress = false;
  dialog.addEventListener('pointerdown', event => { edgePress = event.target === dialog; });
  dialog.addEventListener('click', event => {
    if (event.target.closest('[data-close-reading]') || (event.target === dialog && edgePress)) close();
    edgePress = false;
    if (event.target.closest('[data-retry-detail]')) load();
    const bar = event.target.closest('[data-day]');
    if (bar) { dialog.querySelector('#readingDay').value = bar.dataset.day; showDay(); }
  });
  dialog.addEventListener('change', event => { if (event.target.id === 'readingDay') showDay(); });
  dialog.addEventListener('pointerover', event => {
    const bar = event.target.closest('[data-day]');
    if (bar && dialog.querySelector('#readingDay')) { dialog.querySelector('#readingDay').value = bar.dataset.day; showDay(); }
  });
  let daily = [];
  function showDay() {
    const index = Number(dialog.querySelector('#readingDay').value);
    dialog.querySelector('#readingDayValue').textContent = duration(daily[index].seconds);
    dialog.querySelectorAll('[data-day]').forEach(bar => bar.classList.toggle('is-selected', Number(bar.dataset.day) === index));
  }
  async function load() {
    const ticket = ++requestNumber, book = currentBook;
    const content = dialog.querySelector('[data-reading-content]');
    content.innerHTML = completionMarkup(book);
    if (publicAbout) return;
    content.setAttribute('aria-busy', 'true');
    content.insertAdjacentHTML('beforeend', '<p class="reading-detail__status" role="status">Loading reading history…</p>');
    try {
      let record = cache.get(book.id);
      if (!record || Date.now() >= record.expiresAt) {
        const response = await fetch('/api/weread/book?' + new URLSearchParams({ id:book.id }), { cache:'no-store' });
        const value = await response.json();
        if (!response.ok) throw new Error(value.error);
        record = { value, expiresAt:Date.now()+10*60*1000 }; cache.set(book.id, record);
      }
      if (destroyed || !dialog.open || ticket !== requestNumber) return;
      const data = record.value;
      daily = data.daily || [];
      const dailyTotal = daily.reduce((sum, day) => sum + day.seconds, 0);
      const coverageNote = data.totalSeconds != null && daily.length && Math.abs(dailyTotal - data.totalSeconds) > 60
        ? ' Daily records may not cover the full cumulative total.' : '';
      content.innerHTML = completionMarkup(book, data) + `<details class="reading-detail__more"><summary>Explore daily reading${daily.length ? ' · '+daily.length+' recorded days' : ''}</summary>${dailyMarkup(daily)}</details><p class="reading-detail__source">Reading history from WeRead · Dates follow UTC+8.${coverageNote}</p>`;
      if (daily.length) showDay();
    } catch (error) {
      if (destroyed || !dialog.open || ticket !== requestNumber) return;
      const notice = error.message === 'snapshot-details-unavailable'
        ? '<p class="reading-detail__status" role="status">Daily reading history is unavailable in this preview.</p>'
        : '<div class="reading-detail__status" role="alert"><p>This reading history could not be loaded.</p><button type="button" data-retry-detail>Try again</button></div>';
      content.innerHTML = completionMarkup(book) + notice;
    } finally { if (!destroyed && ticket === requestNumber) content.removeAttribute('aria-busy'); }
  }
  return {
    get isOpen() { return dialog.open; },
    open(book) {
      if (!book.id || dialog.open || destroyed) return;
      currentBook = book;
      dialog.innerHTML = '<div class="reading-detail__toolbar"><span>My reading record</span><button type="button" data-close-reading>Back to shelf <span aria-hidden="true">×</span></button></div><div class="reading-detail__inner"><div data-reading-content></div></div>';
      const source = parent.querySelector('.book-bank-tile:focus')?.getBoundingClientRect();
      onOpen();
      load();
      dialog.showModal();
      dialog.scrollTop = 0;
      if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
        const from = source ? `translate(${(source.left + source.width / 2 - innerWidth / 2) * .22}px,${(source.top + source.height / 2 - innerHeight / 2) * .22}px) scale(.84)` : 'translateY(20px) scale(.96)';
        dialog.animate([{ opacity:0, transform:from }, { opacity:1, transform:'none' }],
          { duration:350, easing:'cubic-bezier(.16,1,.3,1)' });
      }
    },
    close,
    destroy() { destroyed = true; close(); dialog.remove(); cache.clear(); },
  };
}
