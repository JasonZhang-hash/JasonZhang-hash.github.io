// Preserve canonical provenance in Obsidian; show source sections only when
// the website projection actually includes a usable public resource link.
export function knowledgeArticleMarkup(html, documentRef = document) {
  const template = documentRef.createElement("template");
  template.innerHTML = html.replace(/^\s*<h1[^>]*>[\s\S]*?<\/h1>/i, "");
  for (const heading of template.content.querySelectorAll("h2")) {
    if (!/^sources?$/i.test(heading.textContent.trim())) continue;
    const blocks = [];
    for (let node = heading.nextElementSibling; node && node.tagName !== "H2"; node = node.nextElementSibling) blocks.push(node);
    const usable = blocks.some((node) => [...node.querySelectorAll("a[href]")].some((link) => {
      const href = link.getAttribute("href");
      return /^https?:\/\//i.test(href) || /^\/content-assets\//.test(href);
    }));
    if (!usable) {
      heading.remove();
      blocks.forEach((node) => node.remove());
    }
  }
  return template.innerHTML;
}
