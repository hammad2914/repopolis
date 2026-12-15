// Reads one public GitHub profile and returns the numbers a city is built from.
//
// With a token (the GITHUB_TOKEN setting) it asks GitHub's GraphQL API: a handful of small
// requests for a whole profile, out of 5,000 an hour.
// Without one it falls back to GitHub's public pages: one request per repo, and GitHub allows an address only
// 60 of those an hour, so that path is for trying things out, not for a public site.
//
// Only public information is read. The token needs no permissions at all (a "public access only" token is enough).

const UA = "repopolis";
const DAY = 864e5;

export class ProfileError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

/** "hammad2914", "@hammad2914" and "https://github.com/hammad2914/anything" all give "hammad2914"; anything else gives null */
export function parseLogin(text) {
  const s = String(text || "").trim().replace(/^(https?:\/\/)?(www\.)?github\.com\//i, "").replace(/^@/, "").split(/[/?#]/)[0];
  return /^[a-z\d](?:[a-z\d]|-(?=[a-z\d])){0,38}$/i.test(s) ? s : null;
}

/** turns day-by-day counts ([date, count], oldest first; empty days older than a year may be left out) into the totals the city uses */
function summarise(days) {
  const today = new Date().toISOString().slice(0, 10), yearAgo = new Date(Date.now() - 365 * DAY).toISOString().slice(0, 10);
  const months = [], weeks = new Set();
  let total = 0, lastYear = 0, streak = 0, best = 0, month = null;
  for (const [d, n] of days) {
    if (d > today) break;
    if (n) {
      const ym = d.slice(0, 7);
      if (!month || month[0] !== ym) months.push(month = [ym, 0]);
      month[1] += n;
      total += n;
    }
    if (d > yearAgo) {
      lastYear += n;
      if (n) weeks.add(Math.floor(Date.parse(d) / (7 * DAY)));
      streak = n ? streak + 1 : 0;
      best = Math.max(best, streak);
    }
  }
  return { total, lastYear, activeWeeks: Math.min(52, weeks.size), streak: best, months };
}

// ---------- with a token: GraphQL ----------
async function gql(token, query, variables) {
  const r = await fetch("https://api.github.com/graphql", {
    method: "POST",
    headers: { authorization: `bearer ${token}`, "user-agent": UA, "content-type": "application/json" },
    body: JSON.stringify({ query, variables }),
  });
  if (r.status === 401) throw new ProfileError(500, "GitHub refused the server's token");
  if (r.status === 403 || r.status === 429) throw new ProfileError(429, "GitHub is asking us to slow down. Try again in a few minutes.");
  const j = await r.json().catch(() => null);
  if (!j) throw new ProfileError(502, "GitHub did not answer");
  const errors = j.errors || [];
  if (errors.some((e) => e.type === "RATE_LIMITED")) throw new ProfileError(429, "GitHub is asking us to slow down. Try again in a few minutes.");
  if (!j.data || !(j.data.user || j.data.nodes)) {
    if (errors.some((e) => e.type === "NOT_FOUND")) throw new ProfileError(404, `There is no person called ${variables.login} on GitHub (organisations don't have cities yet)`);
    throw new ProfileError(502, errors[0] ? errors[0].message : "GitHub did not answer");
  }
  // a half-finished count must not pass for a full one
  if (j.data.nodes && errors.length) throw new ProfileError(502, errors[0].message);
  return j.data.user || j.data.nodes;
}

const REPOS = `query($login: String!) { user(login: $login) {
  login name avatarUrl url bio location createdAt
  followers { totalCount }
  following(first: 12) { totalCount nodes { login name avatarUrl } }
  repositories(first: 100, ownerAffiliations: OWNER, isFork: false, privacy: PUBLIC, orderBy: { field: PUSHED_AT, direction: DESC }) {
    nodes {
      id name url description createdAt pushedAt isArchived stargazerCount forkCount
      primaryLanguage { name }
      languages(first: 1) { totalSize }
      repositoryTopics(first: 5) { nodes { topic { name } } }
    }
  }
} }`;

// Counting commits and branches is slow work for GitHub, and it gives up after 10 seconds: ask about a few repos at a time.
const COUNTS = `query($ids: [ID!]!) { nodes(ids: $ids) { ... on Repository {
  id
  refs(refPrefix: "refs/heads/") { totalCount }
  defaultBranchRef { target { ... on Commit { history { totalCount } } } }
} } }`;

const groups = (list, size) => Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, (i + 1) * size));

/** commits and branches of every repo, by id. If a group is too much for GitHub, its repos are asked for one by one */
async function countRepos(token, ids) {
  const found = new Map();
  const ask = async (some) => { for (const n of await gql(token, COUNTS, { ids: some })) if (n) found.set(n.id, n); };
  await Promise.all(groups(ids, 10).map(async (some) => {
    try { await ask(some); }
    catch (e) {
      if (e.status !== 502) throw e;
      for (const id of some) {
        try { await ask([id]); }
        catch (e) { if (e.status !== 502) throw e; console.warn(`[repopolis] GitHub could not count repo ${id}, so it is left out: ${e.message}`); }
      }
    }
  }));
  return found;
}

/**
 * The contribution calendar, day by day. GitHub answers for one year at a time, so a few years go in each request.
 * It lists every day from 1 January on, so only the counts are asked for (n) and the dates are worked out here:
 * that keeps the answer small, because some hosts allow a lookup only a few milliseconds of processor time.
 */
async function calendar(token, login, from) {
  const now = new Date().getUTCFullYear(), years = Array.from({ length: now - from + 1 }, (_, i) => from + i), counts = new Map();
  await Promise.all(groups(years, 4).map(async (some) => {
    const ask = some.map((y) => `y${y}: contributionsCollection(from: "${y}-01-01T00:00:00Z", to: "${y}-12-31T23:59:59Z") { c: contributionCalendar { w: weeks { d: contributionDays { n: contributionCount } } } }`);
    const got = await gql(token, `query($login: String!) { user(login: $login) { ${ask.join("\n")} } }`, { login });
    for (const y of some) counts.set(y, got[`y${y}`].c.w);
  }));
  const days = [], two = (n) => (n < 10 ? `0${n}` : `${n}`);
  for (const y of years) {
    let m = 1, d = 1, length = 31;
    for (const week of counts.get(y)) for (const { n } of week.d) {
      if (n || y >= now - 1) days.push([`${y}-${two(m)}-${two(d)}`, n]);
      if (++d > length) { d = 1; m++; length = new Date(Date.UTC(y, m, 0)).getUTCDate(); }
    }
  }
  return days;
}

async function viaGraphQL(login, token) {
  const u = await gql(token, REPOS, { login });
  const [counts, days] = await Promise.all([
    countRepos(token, u.repositories.nodes.map((r) => r.id)),
    calendar(token, login, Number(u.createdAt.slice(0, 4))),
  ]);

  const repos = [];
  for (const r of u.repositories.nodes) {
    const c = counts.get(r.id);
    const commits = c?.defaultBranchRef?.target?.history?.totalCount || 0;
    if (!commits) continue; // an empty repo has nothing to build
    repos.push({
      name: r.name, url: r.url, description: r.description, created: r.createdAt.slice(0, 10), pushed: (r.pushedAt || r.createdAt).slice(0, 10),
      commits, code: Math.round(((r.languages && r.languages.totalSize) || 0) / 1024), stars: r.stargazerCount, forks: r.forkCount,
      branches: Math.max(1, c.refs?.totalCount || 1), language: r.primaryLanguage ? r.primaryLanguage.name : null,
      archived: r.isArchived, topics: r.repositoryTopics.nodes.map((t) => t.topic.name),
    });
  }
  return {
    version: 1, login: u.login, name: u.name, avatar: u.avatarUrl, url: u.url, bio: u.bio, location: u.location,
    joined: u.createdAt.slice(0, 10), followers: u.followers.totalCount, following: u.following.totalCount, generatedAt: new Date().toISOString(),
    contributions: summarise(days), repos,
    neighbours: u.following.nodes.map((f) => ({ login: f.login, name: f.name, avatar: f.avatarUrl })),
  };
}

// ---------- without a token: the public pages ----------
/** GitHub's hourly allowance is used up: say when it comes back (the visitor cannot do anything about tokens) */
function busy(r) {
  const min = Math.ceil((Number(r.headers.get("x-ratelimit-reset")) * 1000 - Date.now()) / 60000);
  console.warn("[repopolis] GitHub's limit without a token (60 requests an hour) is used up. Set GITHUB_TOKEN to lift it: see the README.");
  return new ProfileError(429, `GitHub is limiting new lookups right now. Try again in ${min > 0 && min <= 60 ? `${min} minute${min > 1 ? "s" : ""}` : "an hour"}.`);
}
async function rest(path) {
  const r = await fetch(`https://api.github.com${path}`, { headers: { "user-agent": UA, accept: "application/vnd.github+json" } });
  if (r.status === 404) throw new ProfileError(404, "There is nobody with that username on GitHub");
  if (r.status === 403 || r.status === 429) throw busy(r);
  if (!r.ok) throw new ProfileError(502, `GitHub answered ${r.status}`);
  return r;
}

async function viaPublicPages(login) {
  const user = await (await rest(`/users/${login}`)).json();
  if (user.type !== "User") throw new ProfileError(404, `${user.login} is an organisation. Only people have cities yet.`);
  const listed = await rest(`/users/${login}/repos?per_page=100&type=owner&sort=pushed`);
  const list = (await listed.json()).filter((r) => !r.fork && r.size > 0);
  // stop now if the allowance cannot cover this profile, instead of using up the rest of it for nothing
  const left = Number(listed.headers.get("x-ratelimit-remaining") ?? 60);
  if (left < Math.min(list.length, 40) + 1) throw busy(listed);
  const following = await (await rest(`/users/${login}/following?per_page=12`)).json();

  const repos = [];
  for (const r of list.slice(0, 40)) { // one request each, and only 60 an hour are allowed
    let commits = 0;
    try {
      const res = await rest(`/repos/${login}/${r.name}/commits?per_page=1`);
      const last = /[?&]page=(\d+)>; rel="last"/.exec(res.headers.get("link") || "");
      commits = last ? Number(last[1]) : (await res.json()).length;
    } catch (e) { if (e.status === 429) throw e; }
    if (!commits) continue;
    repos.push({
      name: r.name, url: r.html_url, description: r.description, created: r.created_at.slice(0, 10), pushed: (r.pushed_at || r.created_at).slice(0, 10),
      commits, code: r.size, stars: r.stargazers_count, forks: r.forks_count, branches: 1, language: r.language, archived: r.archived, topics: r.topics || [],
    });
  }

  // the green squares on the profile page, a year at a time
  const days = new Map(), y0 = Number(user.created_at.slice(0, 4)), y1 = new Date().getUTCFullYear();
  for (let y = y0; y <= y1; y++) {
    const res = await fetch(`https://github.com/users/${login}/contributions?from=${y}-01-01&to=${y}-12-31`, { headers: { "x-requested-with": "XMLHttpRequest", "user-agent": UA } });
    if (!res.ok) continue;
    const html = await res.text();
    const dateOf = new Map([...html.matchAll(/data-date="(\d{4}-\d\d-\d\d)" id="(contribution-day-component-[\d-]+)"/g)].map((m) => [m[2], m[1]]));
    for (const m of html.matchAll(/for="(contribution-day-component-[\d-]+)"[^>]*>([^<]*)<\/tool-tip>/g)) {
      const d = dateOf.get(m[1]), n = /^No /.test(m[2]) ? 0 : Number((m[2].match(/^([\d,]+)/) || [0, "0"])[1].replace(/,/g, ""));
      if (d && d.startsWith(String(y))) days.set(d, n);
    }
  }
  return {
    version: 1, login: user.login, name: user.name, avatar: user.avatar_url, url: user.html_url, bio: user.bio, location: user.location,
    joined: user.created_at.slice(0, 10), followers: user.followers, following: user.following, generatedAt: new Date().toISOString(),
    contributions: summarise([...days].sort()), repos,
    neighbours: following.filter((f) => f.type === "User").map((f) => ({ login: f.login, avatar: f.avatar_url })),
  };
}

/** the profile behind a username; throws ProfileError with a message that can be shown to the visitor */
export async function fetchProfile(login, token) {
  const clean = parseLogin(login);
  if (!clean) throw new ProfileError(400, "That does not look like a GitHub username");
  return token ? viaGraphQL(clean, token) : viaPublicPages(clean);
}
