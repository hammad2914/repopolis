// Sharing a city: a picture of the view on screen with the city's name on it, and a link to the city.
import type { City } from "./types";
import { cityRank, features } from "./profile";

const $ = (id: string) => document.getElementById(id)!;
const fmt = (n: number) => n.toLocaleString("en-US");
export const PICTURE = { width: 1800, height: 945 }; // the shape LinkedIn, X and Slack show without cropping (1.91 : 1)

const isLocal = () => /^(localhost|127\.|\[::1\])/.test(location.hostname);

/** the shortest address that opens this city; the time of day is left out so a friend sees it at their own hour */
export function linkTo(city: City) {
  const url = new URL(location.pathname, location.origin);
  if (city.profile) url.searchParams.set("user", city.profile.login); else url.searchParams.set("repo", city.name);
  return url.toString().replace("%2F", "/");
}

/** the words on the picture: whose city, and what it is made of */
export function captionOf(city: City, title: string) {
  const p = city.profile;
  if (!p) return { title, line: `${fmt(city.commits)} commits · ${fmt(city.files.length)} files`, more: "" };
  const built = features(p).filter((f) => f.unlocked).map((f) => `${/^[aeio]/i.test(f.name) ? "an" : "a"} ${f.name.toLowerCase()}`), n = p.repos.length;
  const list = built.length > 1 ? `${built.slice(0, -1).join(", ")} and ${built[built.length - 1]}` : built[0];
  return { title, line: `A ${cityRank(p).name.toLowerCase()} of ${fmt(p.contributions.total)} contributions and ${fmt(n)} repo${n === 1 ? "" : "s"}`, more: list ? `With ${list}` : "" };
}

/** writes the caption over the lower left of a rendered view */
export function caption(view: HTMLCanvasElement, words: { title: string; line: string; more: string }) {
  const g = view.getContext("2d")!, W = view.width, H = view.height, sans = '"Bahnschrift", "Segoe UI", system-ui, sans-serif';
  const shade = g.createLinearGradient(0, H * 0.62, 0, H);
  shade.addColorStop(0, "rgba(10, 16, 30, 0)"); shade.addColorStop(1, "rgba(10, 16, 30, .82)");
  g.fillStyle = shade; g.fillRect(0, H * 0.62, W, H * 0.38);
  const left = W * 0.035, room = W * 0.7;
  g.textBaseline = "alphabetic"; g.fillStyle = "#f5f1e8";
  // a long name gets a smaller size rather than being cut off
  let size = 78;
  do { g.font = `600 ${size}px ${sans}`; size -= 4; } while (g.measureText(words.title).width > room && size > 34);
  const foot = H * 0.945;
  g.fillText(words.title, left, foot - (words.more ? 88 : 48));
  g.font = `400 31px ${sans}`;
  g.fillText(words.line, left, foot - (words.more ? 40 : 0));
  g.globalAlpha = 0.8; g.font = `400 27px ${sans}`;
  g.fillText(words.more, left, foot);
  g.globalAlpha = 1; g.textAlign = "right"; g.fillStyle = "#ffd39a"; g.font = `600 31px "Cascadia Mono", Consolas, ui-monospace, monospace`;
  g.fillText(isLocal() ? "Repopolis" : location.host, W - left, foot);
  g.textAlign = "left";
}

let pictureUrl = "";
/** the panel with the picture, the link and what can be done with them */
export async function openShare(city: City, name: string, takePicture: () => HTMLCanvasElement) {
  const dlg = $("share") as HTMLDialogElement, link = linkTo(city), canvas = takePicture();
  caption(canvas, captionOf(city, name));
  const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.92));
  if (!blob) throw new Error("This browser could not make the picture");
  if (pictureUrl) URL.revokeObjectURL(pictureUrl);
  pictureUrl = URL.createObjectURL(blob);
  const file = new File([blob], `${(city.profile?.login || city.name).replace(/[^\w.-]+/g, "-")}-city.jpg`, { type: "image/jpeg" });
  const canSend = !!navigator.canShare?.({ files: [file] });
  dlg.innerHTML = `<form method="dialog"><button class="x" aria-label="Close">&times;</button></form>
    <h2>Share this city</h2>
    <img id="share-picture" alt="Picture of the view on screen, with the city's name on it" width="${PICTURE.width}" height="${PICTURE.height}" />
    <p class="m">This is the view you have on screen. Close this, turn the city and share again for another angle.</p>
    <div class="link"><input id="share-link" class="mono" readonly aria-label="Link to this city" /><button type="button" id="share-copy">Copy link</button></div>
    <div class="acts"><a id="share-save">Save picture</a>${canSend ? `<button type="button" id="share-send">Send to an app</button>` : ""}</div>
    <p id="share-note" class="note" role="status">${isLocal() ? "This copy runs on your computer, so the link only opens here. The picture can go anywhere." : ""}</p>`;
  ($("share-picture") as HTMLImageElement).src = pictureUrl;
  const field = $("share-link") as HTMLInputElement, note = $("share-note"), save = $("share-save") as HTMLAnchorElement;
  field.value = link;
  field.addEventListener("focus", () => field.select());
  save.href = pictureUrl; save.download = file.name;
  save.addEventListener("click", () => { note.textContent = `Saved as ${file.name}`; });
  $("share-copy").addEventListener("click", async () => {
    try { await navigator.clipboard.writeText(link); note.textContent = "Link copied"; }
    catch { field.focus(); field.select(); note.textContent = "Press Ctrl+C (or hold the link) to copy it"; }
  });
  if (canSend) $("share-send").addEventListener("click", async () => {
    try { await navigator.share({ files: [file], title: name, text: isLocal() ? name : `${name}: ${link}` }); }
    catch (e) { if ((e as Error).name !== "AbortError") note.textContent = "That app did not take the picture. Save it instead."; }
  });
  if (!dlg.open) dlg.showModal();
}
