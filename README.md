# Repopolis

**Your GitHub profile, built as a living 3D island city.**

![Sindre Sorhus's GitHub profile as a city at evening: rows of lit towers along a beach, a raised railway round the city, a wooded hill, wind turbines, a port, an airport and a stadium](docs/profile-evening.jpg)

Type a GitHub username (or paste a profile link) on the first screen and the profile becomes a city on its own island: towers along the sea front behind a promenade and a beach, avenues that curve with the coast, a boulevard, parks, and homes towards the hills. The city gets exactly as many blocks as the profile fills, so no two have the same shape.

| What you see | What it means |
|---|---|
| One building per repo | height = commits, footprint = size of the code, roof band = main language |
| Small buildings behind a repo | its other branches |
| Houses | one for every 16 contributions (the first 1,600, then three tenths of the rest; at most 240) |
| Apartment buildings | one for every 200 of the other seven tenths (at most 150) |
| Lit windows (evening and night) | repos pushed to in the last two years |

Height is measured the same way in every city, so two cities can be compared fairly. The better the profile, the more the city earns:

| Landmark | Earned by |
|---|---|
| Cargo port | 25 public repos |
| Railway (a raised line round the city, with trains stopping at four stations) | contributions in 26 of the last 52 weeks |
| Wind farm | 150 contributions in the last year (one more turbine per 150, up to 12) |
| Airport (planes take off, circle the island and land) | 100 followers |
| Stadium | 100 stars across your repos |
| University | 5 years on GitHub |

The city itself grows from hamlet to village (100 contributions), town (500), city (2,000), metropolis (10,000) and megacity (50,000). The **City report** shows what is built and how far the rest is; "Preview with everything built" shows the full set.

![A smaller profile by day: a few glass towers and offices near the sea, homes and a park behind them, a raised railway round the edge, a cargo port and wind turbines](docs/profile-day.jpg)

**Click a building** to open its repo on GitHub (on a phone, tap it and use the link on the card).

**Share** makes a picture of the view on screen with the city's name and numbers on it, plus a link to the city.

**Travel to another city** lists the people a profile follows: one click flies you to their city, and **compare** puts the two side by side as numbers.

### Where the profile numbers come from

`api/profile.js` is a small serverless function (Vercel picks it up by itself). It reads public information only. Give it a GitHub token so it can read a whole profile quickly (at most about 16 small requests out of the 5,000 an hour GitHub allows a token):

1. On GitHub: Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token. Choose "Public repositories (read-only)" and tick no extra permissions.
2. On Vercel: Project → Settings → Environment Variables → add `GITHUB_TOKEN` with that token, then redeploy.

For work on your own computer, put `GITHUB_TOKEN=...` in a file called `.env.local` (never commit it). Without a token the lookup still works through GitHub's public pages, but GitHub allows only 60 requests an hour that way and every repo costs one, so it is only good for trying things out. Profiles saved in `public/profiles/` are served as plain files and need no lookup at all.

## A single repository as a city

![Express as a city at evening: two lit towers (package.json and History.md) above a grid of smaller buildings, on an island with a forested hill, beaches, a marina and ships](docs/express-evening.jpg)

Repopolis can also build one repository from its git history. Every file is a building. Every folder is a district. The city sits on an island with beaches, a hill, a marina and ships, at day, evening or night.

| What you see | What it means |
|---|---|
| Building height | how many commits changed the file |
| Building footprint | how big the file is |
| Lit windows (evening and night) | the file changed in the last two years; dark buildings haven't been touched in years |
| Districts and avenues | top-level folders |
| Timeline at the bottom | commits per month, across the repo's life |

Hover any building to see the file (click to open it on GitHub), its commit count, when it was born and last changed, and who changed it most.

Press **play** (or the space bar) to watch the repo's history: buildings appear when their file is created and grow with every commit, and windows light up where work was happening at the time. Drag along the timeline to jump to any month. Files that were deleted along the way aren't in the replay, because the city only knows the files that exist today.

![React at night, replayed to March 2020: about half of today's buildings stand, and the lit ones are where work was happening that year](docs/react-replay.jpg)

Ships sail around the island and cars drive the avenues. If your system asks for reduced motion, the city stays still (you can also add `?still` to the address).

## See your own repo

```sh
npx repopolis .
```

This reads your repo's history, starts a small viewer on `http://localhost:4990` and opens it in your browser. It also works with a path or a GitHub repo:

```sh
npx repopolis ../some-other-repo
npx repopolis expressjs/express
npx repopolis https://github.com/vitejs/vite
```

Options: `--out city.json` only saves the data, `--port 5000` picks another port, `--no-open` skips opening the browser.

You need Node 20 or newer and `git`. To keep the download small (about 7 MB), the npm package uses the lighter 1k sky photos; the website uses the sharper 2k ones.

**What it reads:** file paths, file sizes, commit counts, dates and author names, all from `git`. It never reads what's inside your files, and nothing is uploaded anywhere: the viewer runs on your machine. GitHub repos are cloned with `--filter=blob:none`, so only the history comes down, not every old version of every file.

## The gallery

The website opens on a gallery of well-known open-source repos: Express, Vite, Svelte, Vue, React, Tailwind CSS, Axios, Fastify, Lodash and Prettier. Pick one from the menu under the repo name.

Every Monday, a GitHub Action ([`.github/workflows/refresh-gallery.yml`](.github/workflows/refresh-gallery.yml)) rebuilds their data from the latest history and commits whatever changed, which redeploys the site. It can also be run by hand from the Actions tab. To change the list, edit `GALLERY` in [`scripts/build-gallery.mjs`](scripts/build-gallery.mjs).

## Deploy your own copy

The site is plain static files, so any static host works. On [Vercel](https://vercel.com), import the repo and deploy: [`vercel.json`](vercel.json) already sets the build and caching. Link previews (LinkedIn, X, Slack) use `public/og.jpg`; on Vercel its full address is filled in automatically, and on other hosts set `SITE_URL` (for example `SITE_URL=https://example.com npm run build`).

## Run it locally

```sh
npm install
npm run gallery -- expressjs/express   # build data for one gallery repo (or no argument for all)
npm run dev                            # http://localhost:4990
```

`npm run build` makes the static site in `dist/`, which is also what `npx repopolis` serves.

## How it's built

- `cli/`: reads git history into `city.json` (one small file per repo). People who commit under several emails or spellings are merged into one.
- `src/world/`: builds the island with [three.js](https://threejs.org): the coast, beaches, hill, waterfronts, jetties, marina, ships, cars, trees and the city itself. The coast is seeded from the repo's name, so each repo gets its own island and the same repo always gets the same one.
- `src/world/life.ts`: the history replay. Each building's height and lit windows come from a small texture that the GPU reads, so a month of history updates in one step.
- `src/world/traffic.ts`: cars and buses, each keeping to its lane.
- `src/ui.ts` and `src/playback.ts`: the title, numbers, timeline, play button, labels and hover card.

Very large repos are capped at about 1,600 buildings: the busiest files keep their own building, and the smallest files in each folder are grouped into one.

## Credits

Sky photos and textures are from [Poly Haven](https://polyhaven.com) (CC0): Kloofendal 48d Partly Cloudy (Pure Sky), Belfast Sunset (Pure Sky), Qwantani Night (Pure Sky), Asphalt 02, Brick Wall 001, Concrete Tile Facade, Painted Plaster Wall, Coast Sand 01 and Grass Ground. Everything else (buildings, ships, cars, trees, water) is generated in code.

## License

MIT
