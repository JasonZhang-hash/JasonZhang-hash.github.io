(async()=>{
  const params=new URLSearchParams(location.search);
  const chapter=Number(params.get('chapter')||0);
  const response=await fetch('/api/maths-map/'+chapter+'.json',{cache:'no-store'});
  if(!response.ok)throw new Error('The chapter map is not available. Return to the notes and try again.');
  const data=await response.json();
  window.JASONCE_MAP=data;
  window.MAPS={overview:data.compact,chapter1:data.compact,['chapter'+chapter]:data.compact};
  window.REVISION_MAPS={overview:data.revision,chapter1:data.revision,['chapter'+chapter]:data.revision};
  window.MAP_INFO=Object.fromEntries(data.chapters.map(c=>['chapter'+c.number,{title:'Chapter '+c.number+' · '+c.title,label:'Chapter '+c.number}]));
  window.MAP_INFO.overview={title:data.title,label:'Course overview'};
  document.title=data.title+' mind map | Jasonce';
  document.querySelector('#back-reader').href=data.reader;
  const {setupMapNavigation}=await import('./navigation.js');
  setupMapNavigation(data.reader);
  const mapSearch=values=>new URLSearchParams({...values,...(window.KNOWLEDGE_RETURN?{return:window.KNOWLEDGE_RETURN}:{})}).toString();
  const select=document.querySelector('#chapter-picker');
  const chapters=[{number:0,title:'Course overview'},...data.chapters];
  select.replaceChildren(...chapters.map(c=>new Option((c.number?c.number+' · ':'')+c.title,c.number,false,c.number===chapter)));
  select.addEventListener('change',()=>{location.search=mapSearch({chapter:select.value,engine:new URLSearchParams(location.search).get('engine')||'markmap',map:select.value==='0'?'overview':'chapter'+select.value});});
  if(!params.has('map')){params.set('map',chapter?'chapter'+chapter:'overview');history.replaceState(null,'','?'+params);}
  await new Promise((resolve,reject)=>{const script=document.createElement('script');script.src='app.js';script.onload=resolve;script.onerror=reject;document.body.append(script);});
  document.querySelector('#open-chapter').onclick=()=>{const chapter=Number(document.querySelector('#open-chapter').dataset.target?.match(/^chapter(\d+)$/)?.[1])||1;location.search=mapSearch({chapter,map:'chapter'+chapter,engine:new URLSearchParams(location.search).get('engine')||'markmap'});};
})().catch(error=>{const status=document.querySelector('#loading');status.hidden=false;status.textContent=error.message||'The mind map could not be loaded.';});
