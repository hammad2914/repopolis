// The profile service on Cloudflare Pages: /api/profile?user=<github username> answers with the numbers a city is built from.
// Set GITHUB_TOKEN as a secret under the project's Settings > Variables and Secrets (a token with no permissions ticked
// is enough: only public data is read). Everything else on the site is a plain file and never runs this code.
import { answer } from "../../lib/answer.js";
import { parseLogin } from "../../lib/github-profile.js";

export async function onRequestGet(context) {
  const { request, env } = context, url = new URL(request.url), login = parseLogin(url.searchParams.get("user"));
  // one kept answer per person, however the address was written
  const key = new Request(`${url.origin}/api/profile?user=${(login || "").toLowerCase()}`), kept = login && (await caches.default.match(key));
  if (kept) return kept;
  const { status, body, cache } = await answer(login, env.GITHUB_TOKEN);
  const res = new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": cache } });
  if (cache !== "no-store") context.waitUntil(caches.default.put(key, res.clone()));
  return res;
}
