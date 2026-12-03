const escape = value => String(value || "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]);
let dispose = () => {};

// The profile chooses the paths and published content supplies the destinations.
export function renderOverviewHome({profile, projects, collections}) {
  dispose();
  const identity=document.querySelector('#overviewIdentity');
  const explorer=document.querySelector('#overviewExplorer');
  if(!identity||!explorer)return;
  const paths=(Array.isArray(profile.homeThreads)?profile.homeThreads:[]).map(record=>{
    const [id,label,target,description]=String(record).split('|').map(value=>value.trim());
    const collection=target?.startsWith('knowledge:')?collections.find(item=>item.id===target.slice(10)):null;
    const project=projects.find(item=>item.slug===target);
    if(!/^[a-z][a-z0-9-]*$/.test(id||'')||!label||(!project&&!collection))return null;
    const title=project?.title||collection.title;
    const href=project?'#/projects/'+encodeURIComponent(project.slug):'#/knowledge/'+encodeURIComponent(collection.id);
    return {id,label,description:description||project?.summary||collection?.summary,title,href};
  }).filter(Boolean);
  identity.classList.remove('content-loading');
  identity.innerHTML='<h1 class="home-name">'+escape(profile.title)+'</h1><p class="home-intro">'+escape(profile.intro||profile.summary)+'</p>'+
    '<div class="home-links"><a class="home-projects" href="#/projects">View projects <span aria-hidden="true">→</span></a>'+
    '<a class="home-about" href="#/about">About me <span aria-hidden="true">↗</span></a></div>';
  explorer.hidden = !paths.length;
  if(!paths.length){explorer.innerHTML='';return;}
  const tabs = '<div class="home-threads" role="tablist" aria-label="Interests to explore">'+paths.map((path,index)=>
    '<button type="button" role="tab" id="home-thread-'+path.id+'" aria-controls="home-thread-panel" aria-selected="'+(index===0)+
    '" tabindex="'+(index===0?0:-1)+'" data-home-thread="'+index+'">'+escape(path.label)+'</button>').join('')+'</div>';
  explorer.innerHTML=tabs+'<div id="home-thread-panel" class="home-thread-panel" role="tabpanel" tabindex="0"></div>';
  const panel=explorer.querySelector('[role="tabpanel"]');
  const buttons=[...explorer.querySelectorAll('[role="tab"]')];
  let active=-1,animation;
  const select = (index,animate=true) => {
    if(index===active)return;
    active=index;
    const path=paths[index];
    buttons.forEach((button,i)=>{button.setAttribute('aria-selected',String(i===index));button.tabIndex=i===index?0:-1;});
    panel.setAttribute('aria-labelledby','home-thread-'+path.id);
    panel.innerHTML='<h2><a href="'+path.href+'">'+escape(path.title)+' <span aria-hidden="true">↗</span></a></h2><p>'+escape(path.description)+'</p>';
    animation?.cancel();
    if(animate&&!matchMedia('(prefers-reduced-motion: reduce)').matches)animation=panel.animate([{opacity:.5,transform:'translateY(5px)'},{opacity:1,transform:'none'}],{duration:200,easing:'ease-out'});
  };
  const click=event=>{const button=event.target.closest('[data-home-thread]');if(button)select(Number(button.dataset.homeThread));};
  const keydown=event=>{
    const button=event.target.closest('[data-home-thread]');
    if(!button||!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;
    event.preventDefault();
    const next=event.key==='Home'?0:event.key==='End'?paths.length-1:(active+(event.key==='ArrowRight'?1:-1)+paths.length)%paths.length;
    select(next);buttons[next].focus();
  };
  explorer.addEventListener('click',click);explorer.addEventListener('keydown',keydown);select(0,false);
  dispose=()=>{explorer.removeEventListener('click',click);explorer.removeEventListener('keydown',keydown);animation?.cancel();};
}
