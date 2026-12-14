// A GitHub profile as a city: what unlocks which landmark, how the city is ranked,
// and the profile rewritten as a City so the rest of the viewer (timeline, replay, hover) works unchanged.
import type { City, CityFile, Profile } from "./types";

/** GitHub's own colour for each language (from its linguist list); buildings wear it as a band along the roof */
const LANGUAGES: Record<string, string> = {
  TypeScript: "#3178c6", JavaScript: "#f1e05a", Python: "#3572A5", HTML: "#e34c26", CSS: "#663399", SCSS: "#c6538c", Java: "#b07219",
  "C#": "#178600", "C++": "#f34b7d", C: "#555555", Go: "#00ADD8", Rust: "#dea584", PHP: "#4F5D95", Ruby: "#701516", Swift: "#F05138",
  Kotlin: "#A97BFF", Dart: "#00B4AB", Shell: "#89e051", Vue: "#41b883", Svelte: "#ff3e00", "Jupyter Notebook": "#DA5B0B", Lua: "#000080",
  R: "#198CE7", Scala: "#c22d40", Elixir: "#6e4a7e", Haskell: "#5e5086", "Objective-C": "#438eff", Zig: "#ec915c", Astro: "#ff5a03", MDX: "#fcb32c",
};
export const languageColour = (language: string | null | undefined) => (language && LANGUAGES[language]) || "#9aa4ad";

export const quarterOf = (day: string) => Number(day.slice(0, 4)) * 4 + Math.floor((Number(day.slice(5, 7)) - 1) / 3);
const yearsSince = (day: string, now: string) => (Date.parse(now) - Date.parse(day)) / 3.156e10;

/** the city's size class, from everything the person has contributed */
export const RANKS: [number, string][] = [[0, "Hamlet"], [100, "Village"], [500, "Town"], [2000, "City"], [10000, "Metropolis"], [50000, "Megacity"]];
export function cityRank(p: Profile) {
  let i = 0;
  while (i + 1 < RANKS.length && p.contributions.total >= RANKS[i + 1][0]) i++;
  return { name: RANKS[i][1], next: RANKS[i + 1] ? { name: RANKS[i + 1][1], at: RANKS[i + 1][0] } : null };
}

export type FeatureKey = "port" | "railway" | "windfarm" | "airport" | "stadium" | "university";
export interface Feature {
  key: FeatureKey;
  name: string;
  /** what earns it, in plain words */
  rule: string;
  have: number;
  need: number;
  /** what "have" and "need" count */
  unit: string;
  unlocked: boolean;
  /** for unlocked ones that scale (number of turbines, …) */
  level?: string;
}

/**
 * The better the profile, the better the city. Every rule uses a public number, so anyone can see what they need:
 * the port is for shipping repos, trains run for people who show up every week, the wind farm is this year's
 * energy, the airport is for people others come to, the stadium is for fans, the university is for the long-timers.
 */
export function features(p: Profile, unlockAll = false): Feature[] {
  const stars = p.repos.reduce((s, r) => s + r.stars, 0), years = yearsSince(p.joined, p.generatedAt);
  const turbines = Math.min(12, Math.floor(p.contributions.lastYear / 150));
  const list: Feature[] = [
    { key: "port", name: "Cargo port", rule: "25 public repos", have: p.repos.length, need: 25, unit: "repos", unlocked: false },
    { key: "railway", name: "Railway", rule: "active in 26 of the last 52 weeks", have: Math.min(52, p.contributions.activeWeeks), need: 26, unit: "active weeks", unlocked: false },
    { key: "windfarm", name: "Wind farm", rule: "150 contributions this year (one turbine per 150)", have: p.contributions.lastYear, need: 150, unit: "contributions a year", unlocked: false, level: `${Math.max(1, unlockAll ? Math.max(turbines, 8) : turbines)} turbines` },
    { key: "airport", name: "Airport", rule: "100 followers", have: p.followers, need: 100, unit: "followers", unlocked: false },
    { key: "stadium", name: "Stadium", rule: "100 stars across your repos", have: stars, need: 100, unit: "stars", unlocked: false },
    { key: "university", name: "University", rule: "5 years on GitHub", have: Math.floor(years * 10) / 10, need: 5, unit: "years on GitHub", unlocked: false },
  ];
  for (const f of list) f.unlocked = unlockAll || f.have >= f.need;
  return list;
}

/** number of wind turbines for this profile */
export const turbineCount = (p: Profile, unlockAll = false) => Math.max(unlockAll ? 8 : 0, Math.min(12, Math.floor(p.contributions.lastYear / 150)));

/** every repo becomes one "file" (one building); the timeline is the contribution calendar */
export function profileToCity(p: Profile): City {
  const today = p.generatedAt.slice(0, 10);
  const firstMonth = p.contributions.months.length ? `${p.contributions.months[0][0]}-01` : today;
  const first = [p.joined, firstMonth, ...p.repos.map((r) => r.created)].sort()[0];
  const q0 = quarterOf(first);
  const files: CityFile[] = p.repos.map((r) => {
    // the API gives totals, not history, so commits are spread evenly from the repo's creation to its last push
    const a = quarterOf(r.created) - q0, b = Math.max(a, quarterOf(r.pushed) - q0), n = b - a + 1, q: number[] = [];
    for (let k = 0; k < n; k++) q.push(a + k, r.commits / n);
    return { path: r.name, size: r.code * 1024, commits: r.commits, born: r.created, last: r.pushed, top: -1, q };
  });
  return {
    version: 2, name: p.login, url: p.url, branch: "", head: "", generatedAt: p.generatedAt,
    commits: p.contributions.total, first, last: today, months: p.contributions.months, authors: [], files, profile: p,
  };
}

/** "hammad2914", "@hammad2914" and "https://github.com/hammad2914/anything" all give "hammad2914"; anything else gives null */
export function parseLogin(text: string | null | undefined): string | null {
  const s = (text || "").trim().replace(/^(https?:\/\/)?(www\.)?github\.com\//i, "").replace(/^@/, "").split(/[/?#]/)[0];
  return /^[a-z\d](?:[a-z\d]|-(?=[a-z\d])){0,38}$/i.test(s) ? s : null;
}
