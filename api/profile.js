// The profile service on Vercel: /api/profile?user=<github username> answers with the numbers a city is built from.
// Set GITHUB_TOKEN in the project's Environment Variables (a token with no permissions ticked is enough: only
// public data is read). Vercel's network keeps the answers by itself.
import { answer } from "../lib/answer.js";

export default async function handler(req, res) {
  const { status, body, cache } = await answer(req.query && req.query.user, process.env.GITHUB_TOKEN);
  res.setHeader("Cache-Control", cache);
  res.status(status).json(body);
}
