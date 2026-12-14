// city.json, as written by the CLI (cli/city.mjs)
export interface CityFile {
  path: string;
  size: number;
  commits: number;
  born: string;
  last: string;
  /** index into City.authors of the person with the most commits to this file, or -1 */
  top: number;
  /** commits per quarter as [quarter, count, …], quarters counted from the repo's first (city.json v2+) */
  q?: number[];
}

export interface City {
  version: number;
  name: string;
  url: string | null;
  branch: string;
  head: string;
  generatedAt: string;
  commits: number;
  first: string;
  last: string;
  months: [string, number][];
  authors: { name: string; commits: number; bot?: boolean }[];
  files: CityFile[];
  /** height in metres of the busiest building, when the default (45 m at least) should be overridden */
  tallest?: number;
  /** set when this city is a whole GitHub profile: every "file" is then one repo */
  profile?: Profile;
}

/** one public repo of a profile */
export interface ProfileRepo {
  name: string;
  url: string;
  description: string | null;
  created: string;
  pushed: string;
  /** commits on the default branch */
  commits: number;
  /** size of the code in KB */
  code: number;
  stars: number;
  forks: number;
  /** branches, counting the default one */
  branches: number;
  language: string | null;
  archived: boolean;
  topics: string[];
}

/** a GitHub profile, as the profile API (or a saved file in public/profiles) gives it */
export interface Profile {
  version: number;
  login: string;
  name: string | null;
  avatar: string;
  url: string;
  bio?: string | null;
  location?: string | null;
  joined: string;
  followers: number;
  following: number;
  generatedAt: string;
  contributions: {
    /** every year added up */
    total: number;
    lastYear: number;
    /** weeks with at least one contribution, out of the last 52 */
    activeWeeks: number;
    /** longest run of days in a row, in the last year */
    streak: number;
    months: [string, number][];
  };
  repos: ProfileRepo[];
  /** people this profile follows: the cities you can travel to */
  neighbours: { login: string; avatar: string; name?: string | null }[];
}

export interface GalleryEntry {
  slug: string;
  name: string;
  commits: number;
  files: number;
  first: string;
  last: string;
}

export type Mode = "day" | "evening" | "night";
