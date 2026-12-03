(async () => {
  const response = await fetch('/api/engineering-mindmaps.json', { cache: 'no-store' });
  if (!response.ok) throw new Error('Revision maps could not be loaded. Return to the notes and try again.');
  const data = await response.json();
  for (const key of ['MAPS', 'REVISION_MAPS', 'MAP_INFO', 'CHAPTERS']) window[key] = data[key];
  window.ATLAS_READERS = data.readers;
  const params = new URLSearchParams(location.search);
  if (!Object.hasOwn(data.MAPS, params.get('map'))) {
    params.set('map', Object.keys(data.MAPS)[0]);
    history.replaceState(null, '', '?' + params);
  }
  const {setupMapNavigation}=await import('/knowledge-maps/navigation.js');
  setupMapNavigation(data.readers[new URLSearchParams(location.search).get('map')]);
  const script = document.createElement('script');
  script.src = 'app.js';
  script.onerror = () => { document.querySelector('#loading').textContent = 'The map controls could not be loaded.'; };
  document.body.append(script);
})().catch(error => {
  const status = document.querySelector('#loading');
  status.hidden = false;
  status.textContent = error.message;
});
