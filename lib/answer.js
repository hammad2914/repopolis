// What the profile service answers for a username, whatever host it runs on (api/ is for Vercel, functions/ for Cloudflare Pages).
import { fetchProfile, parseLogin, ProfileError } from "./github-profile.js";

/** @returns {Promise<{ status: number, body: object, cache: string }>} `cache` is the Cache-Control to answer with */
export async function answer(user, token) {
  const login = parseLogin(user);
  if (!login) return { status: 400, body: { error: "That does not look like a GitHub username" }, cache: "no-store" };
  try {
    // kept for 12 hours, so a popular profile costs one lookup, not thousands
    return { status: 200, body: await fetchProfile(login, token), cache: "public, s-maxage=43200, stale-while-revalidate=604800" };
  } catch (e) {
    const known = e instanceof ProfileError;
    if (!known) console.error(e);
    return {
      status: known ? e.status : 502, body: { error: known ? e.message : "Could not read that profile from GitHub" },
      cache: known && e.status === 404 ? "public, s-maxage=600" : "no-store",
    };
  }
}
