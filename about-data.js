export const publicAbout = globalThis.document?.querySelector('meta[name="jasonce-data-mode"]')?.content === "public";

let pending;
let expires = 0;

export async function fetchAbout(path, options) {
  if (!publicAbout) return fetch(path, options);
  if (!pending || Date.now() >= expires) {
    expires = Date.now() + 5 * 60_000;
    pending = fetch("/api/about-activity.json", { cache: "no-cache" }).then(response => {
      if (!response.ok) throw new Error("Public activity snapshot unavailable");
      return response.json();
    }).catch(error => { pending = undefined; throw error; });
  }
  const data = await pending;
  const url = new URL(path, location.origin);
  const key = url.pathname.slice("/api/".length);
  const value = key === "steam/game" ? data.steamGames?.[url.searchParams.get("appId")] : data[key];
  return value ? Response.json(value) : Response.json({ error: "snapshot-unavailable" }, { status: 404 });
}
