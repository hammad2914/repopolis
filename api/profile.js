// The profile service: /api/profile?user=<github username> answers with the numbers a city is built from.
// On Vercel this file becomes a serverless function by itself. Set GITHUB_TOKEN in the project's
// Environment Variables (a token with no permissions ticked is enough: only public data is read).
// Answers are kept by Vercel's network for 12 hours, so a popular profile costs one lookup, not thousands.
import { fetchProfile, parseLogin, ProfileError } from "../lib/github-profile.js";

export default async function handler(req, res) {
  const login = parseLogin(req.query && req.query.user);
  if (!login) { res.status(400).json({ error: "That does not look like a GitHub username" }); return; }
  try {
    const profile = await fetchProfile(login, process.env.GITHUB_TOKEN);
    res.setHeader("Cache-Control", "public, s-maxage=43200, stale-while-revalidate=604800");
    res.status(200).json(profile);
  } catch (e) {
    const known = e instanceof ProfileError;
    if (!known) console.error(e);
    res.setHeader("Cache-Control", known && e.status === 404 ? "public, s-maxage=600" : "no-store");
    res.status(known ? e.status : 502).json({ error: known ? e.message : "Could not read that profile from GitHub" });
  }
}
