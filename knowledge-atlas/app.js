const colors=['#315ad4','#18766e','#996123','#7b56a7','#b45162','#477c9b'];
const params=new URLSearchParams(location.search);
let mapKey=Object.hasOwn(MAPS,params.get('map'))?params.get('map'):'deca',engine=params.get('engine')==='g6'?'g6':'markmap';
let collapsed=new Set(),selected=null,renderer=null,version=0,scope=params.get('scope')||'';
if(innerWidth<=680)collapsed=new Set(MAPS[mapKey].children.map(n=>n.id));
const el=id=>document.getElementById(id),esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const walk=n=>[n,...n.children.flatMap(walk)];
const roles={definition:'Definition',formula:'Relations','formula-context':'Relations & conditions',table:'Tables',code:'Code pattern',method:'Methods'};
const fullTree=()=>engine==='markmap'?REVISION_MAPS[mapKey]:MAPS[mapKey];
const activeCourse=()=>MAP_INFO[mapKey].course||mapKey;
const rememberedChapters={};
const scopeTree=()=>walk(fullTree()).find(n=>n.id===scope)||fullTree();
function tex(s,display=false){return katex.renderToString(s,{displayMode:display,throwOnError:false,trust:false});}
function rich(s){return String(s||'').split(/(`[^`\n]+`|\$\$[\s\S]*?\$\$|\$[^$\n]+?\$)/g).map(t=>t.startsWith('`')?'<code>'+esc(t.slice(1,-1))+'</code>':t.startsWith('$$')?tex(t.slice(2,-2),true):t.startsWith('$')?tex(t.slice(1,-1)):esc(t).replace(/\*\*(.+?)\*\*/g,'<strong>$1</strong>')).join('');}
function code(s){return '<pre><code>'+esc(s)+'</code></pre>';}
function table(s){return '<table>'+s.trim().split('\n').filter(l=>!/^\|[ :|\-]+\|$/.test(l.trim())).map((l,i)=>'<tr>'+l.trim().replace(/^\||\|$/g,'').split('|').map(c=>'<'+(i?'td':'th')+'>'+rich(c.trim())+'</'+(i?'td':'th')+'>').join('')+'</tr>').join('')+'</table>';}
function sourceBody(s){return String(s).split(/(```[^\n]*\n[\s\S]*?```|(?:^\|[^\n]*\|[ \t]*\n){2,})/gm).map(t=>t.startsWith('```')?code(t.replace(/^```[^\n]*\n|```$/g,'')):t.trim().startsWith('|')?table(t):rich(t.replace(/^#{1,6} (.+)$/gm,'$1'))).join('');}
function cardHTML(card){const parts=Object.entries(roles);if(card.presentation==='code-first')parts.sort(([a],[b])=>(a==='code'?0:1)-(b==='code'?0:1));return parts.filter(([key])=>key==='table'?card.tables?.length:key==='code'?card.code:key==='formula'?card.formulas?.length||card.formulaContexts?.length:card[key]).map(([key,title])=>`<section class="card-part ${key}"><h3>${title}</h3><div>${key==='formula'?card.formulas.map(f=>tex(f,true)).join('')+(card.formulaContexts||[]).map(t=>'<p class="relation-context">'+rich(t)+'</p>').join(''):key==='code'?code(card.code):key==='table'?card.tables.map(table).join(''):rich(card[key])}</div></section>`).join('');}
function resetRevision(){
 const root=fullTree(),all=walk(root);
 if(!all.some(n=>n.id===scope))scope=engine==='markmap'?root.children[0].id:'';
 collapsed=new Set();selected=null;
 if(engine==='markmap'){
  const focus=scopeTree();
  if(focus===root)all.filter(n=>n.scope).forEach(n=>collapsed.add(n.id));
  else all.filter(n=>(n.body&&!n.card)||n.bank||n.label==='Full concept details').forEach(n=>collapsed.add(n.id));
 }else if(innerWidth<=680)collapsed=new Set(root.children.map(n=>n.id));
}
function choose(n){
 if(!n)return;
 if(n.ownerId)n=walk(fullTree()).find(owner=>owner.id===n.ownerId)||n;
 selected=n;const card=n.card;
 el('detail-title').textContent=n.conceptTitle||n.label;
 el('detail-text').innerHTML=card?'':rich(n.body||n.detail);el('detail-text').classList.toggle('source-body',Boolean(n.body));el('condition').textContent=n.condition||'';
 el('source-title').textContent=n.sourceLabel+(n.sourcePages?.length?' · '+(n.sourceEdition?(n.sourceEdition.startsWith('completed')?'Completed notes':'Term pack')+' · ':'')+'PDF pp. '+(n.sourcePages.length>3?n.sourcePages[0]+'–'+n.sourcePages.at(-1):n.sourcePages.join(', ')):'');el('open-note').href=n.url;el('open-note').removeAttribute('aria-disabled');
 el('formula').innerHTML=!card&&n.formula?tex(n.formula,true):'';
 el('revision-card').innerHTML=card?cardHTML(card)+(n.body?`<details class="complete-explanation"><summary>Full lecture block</summary><div class="source-body">${sourceBody(n.body)}</div></details>`:''):'';
 el('toggle-branch').hidden=!n.children.length;
 el('toggle-branch').textContent=collapsed.has(n.id)?'Expand branch':'Fold branch';
 const target=n.chapterTarget||({'complex':'chapter1','signals':'chapter2','limits':'chapter3','derivatives':'chapter4','integration':'chapter5'}[n.id])||(['overview','rev-overview','rev-chapter-1'].includes(n.id)?'chapter1':null);
 el('open-chapter').hidden=!(mapKey==='overview'&&target);el('open-chapter').dataset.target=target||'';if(target)el('open-chapter').textContent='Explore '+MAP_INFO[target].label+' →';
}
function syncURL(){const p=new URLSearchParams({map:mapKey,engine});if(engine==='markmap'&&scope)p.set('scope',scope);if(window.KNOWLEDGE_RETURN)p.set('return',window.KNOWLEDGE_RETURN);history.replaceState(null,'','?'+p);}
function contentTree(n,depth=0,branch=0){return {...n,depth,branch,color:depth===0?'#263a58':colors[branch%colors.length],children:collapsed.has(n.id)?[]:n.children.map((c,i)=>contentTree(c,depth+1,depth===0?i:branch))};}
function markmapTree(n){const label=n.kind==='formula'?tex(n.formula):n.kind==='code'?code(n.code):n.kind==='table'?table(n.table):rich(n.label);return {content:`<a class="node-label revision-label ${n.kind||''}" href="${n.url}" data-node="${n.id}" style="--node-color:${n.color};font-weight:${n.depth<2?'600':'400'}">${n.kind&&n.kind!=='formula'?'<span class="role-label">'+roles[n.kind]+'</span>':''}${label}${collapsed.has(n.id)?' <small>＋</small>':''}</a>`,payload:{},branch:n.branch,children:n.children.map(markmapTree)};}
function outline(n){return `<li><button data-select="${n.id}">${n.kind?roles[n.kind]:esc(n.label)}</button>${n.scope?` <button class="read-section" data-scope="${n.id}">Read section →</button>`:''}${n.children.length?`<details><summary>${n.children.length} details</summary><ul>${n.children.map(outline).join('')}</ul></details>`:''}</li>`;}
async function render(){
 const ticket=++version;window.mapReady=false;el('loading').hidden=false;el('loading').textContent='Preparing map…';el('open-note').removeAttribute('href');el('open-note').setAttribute('aria-disabled','true');
 try{
  if(renderer){renderer.destroy();renderer=null;}
  el('map').replaceChildren();
  const root=fullTree(),focus=engine==='markmap'?scopeTree():root,tree=contentTree(focus),all=walk(root),visible=walk(tree);
  document.body.classList.toggle('revision-mode',engine==='markmap');
  document.body.classList.toggle('code-course',activeCourse()==='programming');
  el('revision-controls').hidden=engine!=='markmap';
  el('scope').innerHTML=`<option value="${root.id}">Whole lecture / section</option>`+all.filter(n=>n.scope).map(n=>`<option value="${n.id}">${esc(n.label)}</option>`).join('');el('scope').value=scope||root.id;
  if(engine==='markmap'){
   const height=visible.filter(n=>!n.children.length).reduce((sum,n)=>sum+(n.kind==='code'?40+19*n.code.split('\n').length:n.kind==='table'?35+29*n.table.split('\n').length:n.kind==='formula'?46+24*(n.formula.match(/\\\\/g)||[]).length:Math.max(38,Math.ceil(n.label.length/37)*23+18)),40);
   el('map').dataset.canvasHeight=Math.max(640,Math.min(10000,height));
   el('map').style.height=(innerWidth<=680?640:el('map').dataset.canvasHeight)+'px';
  }else el('map').style.height='';
  el('page-title').textContent=MAP_INFO[mapKey].title;document.title=MAP_INFO[mapKey].title+' mind map | Jasonce';window.setKnowledgeMapReturn(ATLAS_READERS[mapKey]);
  const course=activeCourse();rememberedChapters[course]=mapKey;
  const chapterRows=CHAPTERS[course],chapterGroups=[...new Set(chapterRows.map(c=>c.group))];
  el('chapter').innerHTML=chapterGroups.map(group=>`<optgroup label="${esc(group)}">${chapterRows.filter(c=>c.group===group).map(c=>`<option value="${c.key}">${esc(c.number+' · '+c.title.replace(/^(?:Lecture \d+\s*[—–:-]\s*|\d+(?:\.\d+)*\s+)/,''))}</option>`).join('')}</optgroup>`).join('');el('chapter').value=mapKey;
  el('chapter-count').textContent=chapterRows.length+(course==='programming'?' sections':' lectures');
  el('subtitle').textContent=engine==='markmap'?(activeCourse()==='programming'?'Code patterns · Calls & results · Short rules':'Definitions · Relations · Named methods'):'Compact topic overview · Select an idea to open its lecture connection';
  el('course-label').textContent=MAP_INFO[mapKey].label.toUpperCase()+' / REVISION ATLAS';
  el('revision-legend').textContent=activeCourse()==='programming'?'Code · Calls & results · Short rules':'Definitions · Relations · Methods';
  document.querySelectorAll('[data-engine]').forEach(b=>{b.classList.toggle('active',b.dataset.engine===engine);b.setAttribute('aria-pressed',b.dataset.engine===engine);});
  document.querySelectorAll('[data-map]').forEach(b=>{b.classList.toggle('active',b.dataset.map===activeCourse());b.setAttribute('aria-pressed',b.dataset.map===activeCourse());});
  el('map-stats').textContent=engine==='markmap'?`${all.filter(n=>n.scope).length} source sections · ${visible.length} visible branches · ${scope?'Section reading':'Choose a section above'}`:`${root.children.length} main branches · ${all.length} ideas`;
  el('download').hidden=true;
  el('expand').textContent=engine==='markmap'?'Expand section':'Expand all';
  el('outline').innerHTML='<ul>'+root.children.map(outline).join('')+'</ul>';
  if(engine==='markmap'){
   const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
   svg.setAttribute('width',innerWidth<=680?1000:el('map').clientWidth);svg.setAttribute('height',el('map').dataset.canvasHeight);
   if(innerWidth<=680){svg.style.width='1000px';svg.style.height=el('map').dataset.canvasHeight+'px';}
   el('map').append(svg);
   renderer=markmap.Markmap.create(svg,{duration:0,color:n=>colors[(n.branch||0)%colors.length],paddingX:10,spacingHorizontal:35,spacingVertical:12,maxWidth:285,initialExpandLevel:-1,autoFit:false,fitRatio:0.94},markmapTree(tree));
   await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));await renderer.fit();
   if(innerWidth<=680){const leaf=el('map').querySelector(activeCourse()==='programming'?'[data-node$="-code"]':'[data-node$="-definition"]')||el('map').querySelector('[data-node]');if(leaf){const a=leaf.getBoundingClientRect(),b=el('map').getBoundingClientRect();el('map').scrollLeft=Math.max(0,a.left-b.left-20);el('map').scrollTop=Math.max(0,a.top-b.top-20);}}
  }else{
   const convert=n=>({id:n.id,data:{label:n.label,depth:n.depth,color:n.color,hasChildren:all.find(x=>x.id===n.id).children.length>0},children:n.children.map(convert)});
   const graph=new G6.Graph({container:el('map'),width:el('map').clientWidth,height:el('map').clientHeight,autoFit:'view',padding:35,animation:false,
    data:G6.treeToGraphData(convert(tree)),
    node:{type:'rect',style:d=>({size:d.data.depth===0?[210,58]:d.data.depth===1?[203,46]:[188,38],radius:7,fill:d.data.depth===0?'#263a58':d.data.depth===1?d.data.color+'12':'#ffffff',stroke:d.data.depth===0?'#263a58':d.data.depth===1?d.data.color+'55':'#dce3ec',lineWidth:1,labelText:(d.data.label==='Mathematics Foundation'?'Mathematics\nFoundation':d.data.label)+(collapsed.has(d.id)?'  +':''),labelPlacement:'center',labelFontSize:d.data.depth===0?17:d.data.depth===1?15:14,labelFontWeight:d.data.depth<2?600:400,labelFontFamily:'Segoe UI, Arial, sans-serif',labelFill:d.data.depth===0?'#ffffff':'#26354e',labelWordWrap:true,labelMaxLines:2,labelMaxWidth:d.data.depth===0?185:175})},
    edge:{type:'cubic-horizontal',style:{stroke:innerWidth<=680?'transparent':'#becad9',lineWidth:1.3}},
    layout:innerWidth<=680?{type:'indented',direction:'LR',indent:26,getHeight:()=>48,getWidth:()=>210,getVGap:()=>6}:{type:'mindmap',direction:'H',getHeight:n=>n.data.depth===0?58:n.data.depth===1?46:38,getWidth:n=>n.data.depth===0?210:n.data.depth===1?203:188,getVGap:()=>13,getHGap:()=>48},
    behaviors:['drag-canvas','zoom-canvas']});
   renderer=graph;graph.on('node:click',e=>{const id=e.target.id;choose(all.find(n=>n.id===id)||root);});
   await graph.render();await graph.fitView();
  }
  if(ticket!==version)return;
  choose(all.find(n=>n.id===selected?.id)||(engine==='markmap'?walk(focus).find(n=>n.card&&!n.kind):null)||focus);el('loading').hidden=true;window.mapReady=true;window.previewState={engine,map:mapKey,scope,nodeCount:all.length,visibleNodes:visible.length};syncURL();
 }catch(e){el('loading').hidden=false;el('loading').textContent='Could not render this map: '+e.message;console.error(e);window.mapFailure=String(e);}
}
el('map').addEventListener('click',e=>{const a=e.target.closest('[data-node]');if(a){e.preventDefault();choose(walk(fullTree()).find(n=>n.id===a.dataset.node));if(engine==='markmap'&&innerWidth<=680)el('detail').scrollIntoView({block:'start'});}});
el('outline').addEventListener('click',e=>{const s=e.target.closest('[data-scope]');if(s){scope=s.dataset.scope;resetRevision();render();return;}const b=e.target.closest('[data-select]');if(b)choose(walk(fullTree()).find(n=>n.id===b.dataset.select));});
el('scope').onchange=()=>{scope=el('scope').value;resetRevision();render();};
document.querySelectorAll('[data-engine]').forEach(b=>b.onclick=()=>{if(engine!==b.dataset.engine){engine=b.dataset.engine;scope='';resetRevision();render();}});
document.querySelectorAll('[data-map]').forEach(b=>b.onclick=()=>switchMap(rememberedChapters[b.dataset.map]||b.dataset.map));
el('chapter').onchange=()=>switchMap(el('chapter').value);
function switchMap(key){mapKey=key;scope='';resetRevision();render();}
el('fit').onclick=()=>engine==='markmap'?renderer.fit():renderer.fitView();
el('expand').onclick=()=>{if(engine==='markmap'&&scopeTree()===fullTree()){const section=walk(fullTree()).find(n=>n.scope&&walk(n).some(c=>c.id===selected?.id))||walk(fullTree()).find(n=>n.scope);scope=section.id;selected=null;}collapsed.clear();render();};
el('collapse').onclick=()=>{collapsed=new Set(scopeTree().children.map(n=>n.id));render();};
el('toggle-branch').onclick=()=>{if(!selected)return;collapsed.has(selected.id)?collapsed.delete(selected.id):collapsed.add(selected.id);render();};
el('open-chapter').onclick=()=>switchMap(el('open-chapter').dataset.target||'chapter1');
let timer;window.addEventListener('resize',()=>{clearTimeout(timer);timer=setTimeout(()=>render(),180);});
resetRevision();render();

