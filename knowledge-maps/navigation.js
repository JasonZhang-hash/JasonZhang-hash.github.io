// Both map adapters share the same internal-navigation contract.
export function setupMapNavigation(fallback) {
  const raw = new URLSearchParams(location.search).get('return');
  let original = '';
  try {
    const url = new URL(raw || '', location.origin);
    if (url.origin === location.origin && url.pathname === '/' && url.hash.startsWith('#/knowledge/')) {
      original = url.pathname + url.search + url.hash;
    }
  } catch { /* A direct map visit uses its registered reader fallback. */ }
  window.KNOWLEDGE_RETURN = original;
  const back = document.querySelector('#back-reader');
  window.setKnowledgeMapReturn = target => { back.href = original || target; };
  window.setKnowledgeMapReturn(fallback);
  back.textContent = '← Back to notes';
  back.addEventListener('click', event => {
    if (event.button || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    // Native Back restores the existing reader and its scroll position when
    // this document was opened directly from that reader in the same tab.
    const referrer = document.referrer ? new URL(document.referrer) : null;
    const source = original ? new URL(original, location.origin) : null;
    // Browsers omit the fragment from document.referrer.
    if (source && referrer?.origin === source.origin && referrer.pathname === source.pathname && referrer.search === source.search && history.length > 1) {
      event.preventDefault();
      history.back();
    }
  });
  const lecture = document.querySelector('#open-note');
  lecture.removeAttribute('target');
  lecture.removeAttribute('rel');
  lecture.textContent = 'Open lecture →';
}
