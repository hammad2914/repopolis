// city.json, as written by the CLI (cli/city.mjs)
export interface CityFile {
  path: string;
  size: number;
  commits: number;
  born: string;
  last: string;
  /** index into City.authors of the person with the most commits to this file, or -1 */
  top: number;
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
