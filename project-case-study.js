const escape = value => String(value || "").replace(/[&<>"']/g, c => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" })[c]);

function featureRecords(item) {
  return (Array.isArray(item.featureSections) ? item.featureSections : []).map(value => {
    const [title, href, label, media = "", layout] = String(value).split("|").map(part => part.trim());
    return { title, href, label, layout, files:media.split(",").map(name => name.trim()).filter(Boolean) };
  });
}

function findFeaturePhoto(photos, name) {
  return photos.find(photo => decodeURIComponent(photo.src).split("/").at(-1) === name);
}

export function projectFeatureVideos(item) {
  const directory = String(item.sourcePath || "").split("/").slice(0, -1).join("/");
  if (!directory || !/^[a-z0-9-]+$/i.test(item.slug)) return [];
  const photos = item.resources?.photos || [];
  const base = "/content-assets/" + (directory + "/assets/" + item.slug).split("/").map(encodeURIComponent).join("/");
  return featureRecords(item).flatMap(({ title, files, layout }) => {
    const poster = files.map(name => findFeaturePhoto(photos, name)).find(Boolean) || photos[0];
    return files.filter(name => /^[a-z0-9][a-z0-9_-]*\.(?:mp4|webm)$/i.test(name))
      .map(name => ({ name, kind:"video", url:base+"/"+name, alt:title, poster:poster?.src, layout }));
  });
}

function photoCallouts(item) {
  return (Array.isArray(item.photoCallouts) ? item.photoCallouts : []).flatMap((value, index) => {
    const [file, x, y, side, name, description] = String(value).split("|").map(part => part.trim());
    const [targetX, targetY] = [Number(x), Number(y)];
    if (!name || !description || ![targetX, targetY].every(n => n > 0 && n < 100)) return [];
    return [{ file, targetX, targetY, fromLeft:side === "left", name, description, number:index + 1 }];
  });
}

function photoFigure(photo, callouts = []) {
  const image = '<img src="'+escape(photo.src)+'" alt="'+escape(photo.alt)+'" loading="lazy" decoding="async">';
  const arrows = callouts.map(({ targetX:x, targetY:y, fromLeft, number }) => {
    const edge = fromLeft ? 0 : 100;
    const shoulder = fromLeft ? 10 : 90;
    const tip = x + (fromLeft ? -3 : 3);
    return '<g><polyline points="'+edge+','+(y-4)+' '+shoulder+','+(y-4)+' '+tip+','+y+' '+x+','+y+'"/>'+
      '<polyline points="'+tip+','+(y-1.2)+' '+x+','+y+' '+tip+','+(y+1.2)+'"/></g>';
  }).join("");
  const markers = callouts.map(({ targetY, fromLeft, number }) =>
    '<span class="case-callout-marker'+(fromLeft ? '' : ' case-callout-marker--right')+'" style="'+(fromLeft ? 'left:0' : 'right:0')+';top:'+(targetY-4)+'%">'+number+'</span>').join("");
  const art = callouts.length ? '<span class="case-callout-photo">'+image+
    '<svg class="case-callout-lines" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">'+arrows+'</svg>'+
    '<span class="case-callout-markers" aria-hidden="true">'+markers+'</span></span>' : image;
  const legend = callouts.length ? '<ol class="case-callout-notes">'+callouts.map(({ name, description, number }) =>
    '<li value="'+number+'"><span aria-hidden="true">'+number+'</span><div><strong>'+escape(name)+'</strong> '+escape(description)+'</div></li>').join("")+'</ol>' : "";
  return '<figure'+(callouts.length ? ' class="case-photo--annotated"' : '')+'><button type="button" data-project-photo-open aria-label="Enlarge '+
    escape(photo.alt)+'">'+art+'</button><figcaption>'+escape(photo.caption)+'</figcaption>'+legend+'</figure>';
}

let caseCopyObserver;
let casePushObserver;
let casePushResizeObserver;
let casePushBlocks = [];
let casePushFrame = 0;

function pushCaseContent(content, variant) {
  return content ? '<div class="case-push case-push--'+variant+'"><span class="case-push-anchor" aria-hidden="true"></span><div class="case-push-content">'+content+'</div></div>' : "";
}

function maskCaseWords(paragraph) {
  const text = paragraph.textContent;
  const words = text.match(/\S+/g) || [];
  if (paragraph.children.length || words.length < 2 || !/^[\p{Script=Latin}\p{Script=Common}\p{Script=Inherited}\s]+$/u.test(text)) return;

  const step = Math.min(10, 320 / (words.length - 1));
  let index = 0;
  paragraph.innerHTML = escape(text).replace(/\S+/g, word => {
    const delay = Math.round(index++ * step);
    return '<span class="case-copy-word"><span style="--case-word-delay:'+delay+'ms">'+word+'</span></span>';
  });
  paragraph.classList.add("case-copy-motion--words");
}

function revealCasePushes() {
  let remainingGrowth = 0;
  for (const block of casePushBlocks) {
    const { top, height } = block.getBoundingClientRect();
    const growth = Math.max(0, block.lastElementChild.scrollHeight - height);
    if (!block.classList.contains("is-case-expanded")) {
      // Account for the space that earlier sections are still opening.
      if (top + remainingGrowth > window.innerHeight - 20) break;
      block.classList.add("is-case-expanded");
      casePushObserver.unobserve(block.firstElementChild);
      if (!block.classList.contains("case-push--development")) {
        block.querySelectorAll(".case-copy-motion").forEach(copy => copy.classList.add("is-case-visible"));
      }
      if (growth > 1) {
        casePushResizeObserver?.observe(block);
        block.addEventListener("transitionend", function onPushEnd(event) {
          if (event.target !== block || event.propertyName !== "grid-template-rows") return;
          block.removeEventListener("transitionend", onPushEnd);
          casePushResizeObserver?.unobserve(block);
          revealCasePushes();
        });
      }
    }
    remainingGrowth += growth;
  }
}

export function observeProjectCaseCopy(reader) {
  caseCopyObserver?.disconnect();
  casePushObserver?.disconnect();
  casePushResizeObserver?.disconnect();
  cancelAnimationFrame(casePushFrame);
  casePushFrame = 0;
  casePushBlocks = [];
  if (!reader || typeof IntersectionObserver !== "function" || matchMedia("(prefers-reduced-motion: reduce)").matches) return;

  caseCopyObserver ??= new IntersectionObserver(entries => {
    for (const { target, isIntersecting, boundingClientRect, rootBounds } of entries) {
      if (!rootBounds || !boundingClientRect.height) continue;
      if (target.closest(".case-push.is-case-ready:not(.is-case-expanded)")) continue;
      if (isIntersecting || boundingClientRect.bottom <= rootBounds.top) {
        target.classList.add("is-case-visible");
      } else if (boundingClientRect.top >= rootBounds.bottom) {
        target.classList.remove("is-case-visible");
      }
    }
  }, { rootMargin:"0px 0px -20px 0px" });

  casePushObserver ??= new IntersectionObserver(revealCasePushes, { rootMargin:"0px 0px -20px 0px" });
  if (typeof ResizeObserver === "function") {
    casePushResizeObserver ??= new ResizeObserver(() => {
      if (!casePushFrame) casePushFrame = requestAnimationFrame(() => {
        casePushFrame = 0;
        revealCasePushes();
      });
    });
  }

  reader.querySelectorAll(".case-push--intro .case-scroll-copy > p, .case-feature-explanation > p, .case-overview > p:first-child")
    .forEach(maskCaseWords);
  reader.querySelectorAll(".case-scroll-copy > :is(p, ul, ol, blockquote)").forEach(paragraph => {
    paragraph.classList.add("case-copy-motion");
    caseCopyObserver.observe(paragraph);
  });
  casePushBlocks = [...reader.querySelectorAll(".case-push")];
  casePushBlocks.forEach(block => {
    block.classList.add("is-case-ready");
    casePushObserver.observe(block.querySelector(".case-push-anchor"));
  });
}

// One Markdown record supplies the quick process map and complete narrative.
export function projectCaseStudyMarkup(item, prefix = "reader") {
  const template = document.createElement("template");
  template.innerHTML = item.html || "";
  const groups = [];
  let group = null;
  for (const node of template.content.children) {
    if (node.matches("h2,h3")) { group={title:node.textContent.trim(),nodes:[]}; groups.push(group); }
    else { if(!group){group={title:"Overview",nodes:[]};groups.push(group);} group.nodes.push(node); }
  }
  const overview = groups.shift() || {title:"Overview",nodes:[]};
  const scope = prefix + "-" + item.slug;
  const resources=item.resources||{};
  const photos=resources.photos||[];
  const demo = resources.demo;
  const featureVideos = projectFeatureVideos(item);
  const simulation = prefix === "reader" && item.interactiveDemo === "furuta-single"
    ? '<div class="case-simulation">'+
      '<a class="case-feature-link" href="./demos/furuta/index.html">Open standalone simulator <span aria-hidden="true">↗</span></a>'+
      '<iframe data-furuta-frame title="Single-link Furuta pendulum simulator" src="./demos/furuta/index.html" loading="lazy"></iframe></div>'
    : "";
  const videoMarkup = ({ url, alt, poster }) => '<figure class="case-demo"><video controls playsinline preload="none" aria-label="'+escape(alt)+'"'+
    (poster ? ' poster="'+escape(poster)+'"' : '')+' src="'+escape(url)+'"></video></figure>';
  const directory=String(item.sourcePath||"").split("/").slice(0,-1).join("/");
  const isWebsiteCase = item.slug === "jasonce-website";
  const diagramUrl = relative => /^assets\/[a-z0-9/-]+\.svg$/i.test(relative)&&!relative.includes("..")&&directory
    ? "/content-assets/"+(directory+"/"+relative).split("/").map(encodeURIComponent).join("/") : "";
  const callouts = photoCallouts(item);
  const featureTitles=new Set();
  const usedPhotos=new Set();
  const usedVideos=new Set();
  let simulationPlaced = false;
  const features=featureRecords(item).map(({ title, href, label, files, layout },index)=>{
    const record=groups.find(group=>group.title===title);
    if(!record)return "";
    featureTitles.add(title);
    const mediaMarkup = files.map(name => {
      const photo = findFeaturePhoto(photos, name);
      if (photo) {
        usedPhotos.add(photo.src);
        return photoFigure(photo, callouts.filter(point => point.file === name));
      }
      const video = featureVideos.find(clip => clip.name === name && clip.alt === title);
      if (video) {
        usedVideos.add(video.url);
        return videoMarkup(video);
      }
      const svg = name.endsWith(".svg") ? diagramUrl("assets/"+item.slug+"/"+name) : "";
      return svg ? '<figure class="case-feature-diagram"><img src="'+escape(svg)+'" alt="Finished reading status supplies covers to the interactive book library." loading="lazy"><figcaption>Implementation flow, not a live reading-data capture.</figcaption></figure>' : "";
    }).join("");
    const link=/^#\/(?:projects|knowledge|atlas|about|notes)(?:\/[a-z0-9-]+)*$/i.test(href||"")?'<a class="case-feature-link" href="'+escape(href)+'">'+escape(label||"Explore this feature")+' <span aria-hidden="true">↗</span></a>':"";
    const [lead,...detail] = record.nodes;
    const annotations = layout === "annotated" && detail[0]?.matches("ul,ol") ? detail.shift() : null;
    const explanation = annotations && detail[0]?.matches("p") ? detail.shift() : null;
    const visual = mediaMarkup
      ? '<div class="case-feature-visual">'+mediaMarkup+
        (annotations ? '<aside class="case-board-notes" aria-label="Notes on the boards">'+annotations.outerHTML+'</aside>' : "")+'</div>' : "";
    const following = detail.length ? '<div class="case-feature-details case-scroll-copy">'+detail.map(node=>node.outerHTML).join("\n")+'</div>' : "";
    const leadMarkup = (lead?.outerHTML || "") + link;
    if (layout === "portrait-reveal") {
      return visual ? '<details class="case-video-reveal case-feature--portrait" data-case-video-reveal>'+
        '<summary aria-label="Bench video and notes"><span class="aim-bubble__orb" aria-hidden="true"><span></span></span></summary>'+
        '<div class="case-video-reveal__body">'+visual+'<div class="case-feature-explanation case-scroll-copy">'+leadMarkup+following+'</div></div></details>' : "";
    }
    const variant = ["lead","annotated","triptych","pair","portrait"].includes(layout) ? " case-feature--"+layout : "";
    const intro = leadMarkup ? pushCaseContent('<div class="case-scroll-copy">'+leadMarkup+'</div>', "intro") : "";
    const reading = pushCaseContent((explanation ? '<div class="case-feature-explanation case-scroll-copy">'+explanation.outerHTML+'</div>' : "")+following, "reading");
    const interactive = layout === "simulation" ? simulation : "";
    simulationPlaced ||= Boolean(interactive);
    return '<section class="case-feature'+variant+'" id="'+scope+'-feature-'+(index+1)+'"><header class="case-feature-copy"><h3>'+escape(title)+'</h3>'+intro+'</header>'+
      visual+interactive+reading+'</section>';
  }).join("");
  const demoVideo = demo?.kind === "video" && !usedVideos.has(demo.url)
    ? videoMarkup({ ...demo, alt:"Project demonstration", poster:photos[0]?.src }) : "";
  const simulationSection = simulation && !simulationPlaced
    ? '<section class="case-simulation-section"><h2>Interactive simulation</h2>'+simulation+'</section>' : "";
  const stages = groups.filter(record=>!featureTitles.has(record.title)).map((record,index) => {
    const paragraph=record.nodes.find(node=>node.matches("p"))?.textContent.trim() || "";
    return {...record,id:scope+"-stage-"+(index+1),lead:paragraph.match(/^.*?[.!?](?:\s|$)/)?.[0].trim()||paragraph,html:record.nodes.map(node=>node.outerHTML).join("\n")};
  });
  const process=stages.map((stage,index)=>'<li><button type="button" data-case-open="'+stage.id+'" aria-controls="'+stage.id+'"><span>'+String(index+1).padStart(2,"0")+'</span><strong>'+escape(stage.title)+'</strong></button></li>').join("");
  const diagram=diagramUrl(String(item.diagram||""));
  const notes=stages.map((stage,index)=>'<details class="case-stage" id="'+stage.id+'"><summary><span class="case-stage-number">'+String(index+1).padStart(2,"0")+'</span><span><strong>'+escape(stage.title)+'</strong><span class="case-stage-lead">'+escape(stage.lead)+'</span></span><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M3 10h14M10 3v14"/></svg></summary><div class="case-stage-body case-scroll-copy">'+stage.html+(diagram&&(item.diagramSection?stage.title===item.diagramSection:index===2)?'<figure class="case-flow"><img src="'+escape(diagram)+'" alt="One project Markdown record supplies its card, preview and detail page." loading="lazy"><figcaption>One record supplies the project browsing and reading views.</figcaption></figure>':"")+'</div></details>').join("");
  const remainingPhotos=photos.filter(photo=>!usedPhotos.has(photo.src)).map(photo=>photoFigure(photo)).join("");
  const featureHeading = isWebsiteCase ? "What I built" : "Project evidence";
  const featureSection = features ? simulationPlaced
    ? '<section class="case-features case-features--with-simulation" aria-label="Demo and prototype">'+features+'</section>'
    : '<section class="case-features" aria-label="'+featureHeading+'"><h2>'+featureHeading+'</h2>'+features+'</section>' : "";
  const processHeading = escape(item.processHeading || "Key implementation decisions");
  const outline = process ? '<nav class="case-process" aria-label="'+processHeading+'"><h2>'+processHeading+'</h2><ol>'+process+'</ol></nav>' : "";
  const developmentHeading = isWebsiteCase ? "Behind the features" : "Development notes";
  const development = notes ? '<section class="case-deep"><div class="case-deep-heading"><h2>'+developmentHeading+'</h2><button type="button" data-case-expand aria-expanded="false">Expand all sections</button></div>'+notes+'</section>' : "";
  const gallery = remainingPhotos ? '<section class="case-evidence"><h2>More from the project</h2><div class="case-evidence-grid">'+remainingPhotos+'</div></section>' : "";
  const websiteLink = isWebsiteCase ? '<a href="#/overview">Explore the website</a>' : "";
  const sourceLink = resources.repository ? '<a href="'+escape(resources.repository)+'" target="_blank" rel="noopener noreferrer">Source on GitHub</a>' : "";
  const links = websiteLink || sourceLink ? '<section class="case-proof-links"><h2>Continue exploring</h2>'+websiteLink+sourceLink+'</section>' : "";
  const overviewCopy = overview.nodes.length ? pushCaseContent('<section class="case-overview case-scroll-copy">'+overview.nodes.map(node=>node.outerHTML).join("\n")+'</section>', "overview") : "";
  return '<div class="reader-body project-case-study">'+overviewCopy+simulationSection+featureSection+demoVideo+pushCaseContent(outline+development, "development")+gallery+links+'</div>';
}
