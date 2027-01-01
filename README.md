# Repopolis

**Your GitHub profile, built as a living 3D island city.**

![Sindre Sorhus's GitHub profile as a city at evening: lit towers mirrored in the sea, a beach lined with palms, a marina full of yachts, a wooded hill with wind turbines, an airport and a stadium](docs/profile-evening.jpg)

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

![A smaller profile by day: waves breaking on a beach, sailing boats tied up at a wooden pier, a train waiting at the sea front station, glass towers and offices, and homes below a wooded hill with wind turbines](docs/profile-day.jpg)

**Click a building** to open its repo on GitHub (on a phone, tap it and use the link on the card).

**Ride the train** puts you in the front seat, in any city that has earned its railway. The repos beside the line hang their names over the street, and a bar at the bottom says what is passing on either side. Drag or use the arrow keys to look around; Escape gets you off.

![The view from the train's front seat: the driver's desk and screens below, the track running ahead along the palms and the beach, and the names of repos on signs hanging from the buildings on the right](docs/ride-day.jpg)

**Share** makes a picture of the view on screen with the city's name and numbers on it, plus a link to the city.

**Travel to another city** lists the people a profile follows: one click flies you to their city, and **compare** puts the two side by side as numbers.

### Where the profile numbers come from

A small serverless function looks the profile up: `functions/api/profile.js` on Cloudflare Pages, `api/profile.js` on Vercel (each host picks up its own). It reads public information only. Give it a GitHub token so it can read a whole profile quickly (at most about 16 small requests out of the 5,000 an hour GitHub allows a token):

1. On GitHub: Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token. Choose "Public repositories (read-only)" and tick no extra permissions.
2. Give it to the host as `GITHUB_TOKEN`, then redeploy. On Cloudflare Pages: Settings → Variables and Secrets (type: Secret). On Vercel: Settings → Environment Variables.

For work on your own computer, put `GITHUB_TOKEN=...` in a file called `.env.local` (never commit it). Without a token the lookup still works through GitHub's public pages, but GitHub allows only 60 requests an hour that way and every repo costs one, so it is only good for trying things out. Profiles saved in `public/profiles/` are served as plain files and need no lookup at all.

## A single repository as a city

![Express as a city at evening: three tall lit towers for its busiest files by the beach, lower buildings and houses around them, an airport, a stadium and a raised railway round the edge](docs/express-evening.jpg)

Repopolis can also build one repository from its git history. The 160 busiest files each get a building, with the busiest of all along the sea front; everyone's everyday commits become houses and apartment buildings behind them.

| What you see | What it means |
|---|---|
| Building height | how many commits changed the file, compared with the project's busiest file |
| Building footprint | how big the file is |
| Lit windows (evening and night) | the file changed in the last two years; dark buildings haven't been touched in years |
| Band on the roof | the file's language |
| Houses and apartment buildings | one house for every 16 commits, one apartment building for every 200 (shared out as in a profile city) |
| Timeline at the bottom | commits per month, across the repo's life |

Hover any building to see the file (click to open it on GitHub), its commit count, when it was born and last changed, and who changed it most.

Press **play** (or the space bar) to watch the repo's history: buildings appear when their file is created and grow with every commit, and windows light up where work was happening at the time. Drag along the timeline to jump to any month. Files that were deleted along the way aren't in the replay, because the city only knows the files that exist today.

![React at night, replayed to March 2020: part of today's city stands, and the lit buildings are where work was happening that year](docs/react-replay.jpg)

A project earns the same landmarks from its own history: a cargo port at 250 files, a railway for commits in 9 of the last 12 months, a wind turbine for every 150 commits a year, an airport at 100 contributors, a stadium at 5,000 commits and a university after 5 years.

Ships and sailing boats go round the island, and cars and buses drive the avenues. If your system asks for reduced motion, the city stays still (you can also add `?still` to the address).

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

You need Node 20 or newer and `git`. To keep the download small (about 10 MB), the npm package uses the lighter 1k sky photos; the website uses the sharper 2k ones.

**What it reads:** file paths, file sizes, commit counts, dates and author names, all from `git`. It never reads what's inside your files, and nothing is uploaded anywhere: the viewer runs on your machine. GitHub repos are cloned with `--filter=blob:none`, so only the history comes down, not every old version of every file.

## The gallery

The website also has a gallery of well-known open-source repos: Express, Vite, Svelte, Vue, React, Tailwind CSS, Axios, Fastify, Lodash and Prettier. Pick one from "Or see a famous project as a city".

Every Monday, a GitHub Action ([`.github/workflows/refresh-gallery.yml`](.github/workflows/refresh-gallery.yml)) rebuilds their data from the latest history and commits whatever changed, which redeploys the site. It can also be run by hand from the Actions tab. To change the list, edit `GALLERY` in [`scripts/build-gallery.mjs`](scripts/build-gallery.mjs).

## Deploy your own copy

The site is plain static files plus the small profile lookup described above.

- **Cloudflare Pages:** Workers & Pages → Create application → continue to Pages → import the repo. Build command `npm run build`, output folder `dist`.
- **Vercel:** import the repo and deploy; [`vercel.json`](vercel.json) sets the build and caching.

Link previews (LinkedIn, X, Slack) use `public/og.jpg`. Both hosts fill in its full address automatically; with your own domain, or on another host, set `SITE_URL` (for example `SITE_URL=https://example.com npm run build`).

## Run it locally

```sh
npm install
npm run gallery -- expressjs/express   # build data for one gallery repo (or no argument for all)
npm run dev                            # http://localhost:4990
```

`npm run build` makes the static site in `dist/`, which is also what `npx repopolis` serves.

## How it's built

- `cli/`: reads git history into `city.json` (one small file per repo). People who commit under several emails or spellings are merged into one.
- `src/world/`: builds the island with [three.js](https://threejs.org): the coast, beaches, hill, waterfronts, jetties, marina, ships and the city itself. The coast is seeded from the repo's name, so each repo gets its own island and the same repo always gets the same one.
- `src/world/life.ts`: the history replay. Each building's height and lit windows come from a small texture that the GPU reads, so a month of history updates in one step.
- `src/world/facade.ts`: building walls. Every window is drawn by the wall itself, so a city of 40,000 windows costs the graphics card almost nothing extra.
- `src/world/sea.ts`: wind waves, water that clears towards the beach, and waves that break and run up the sand. On strong graphics cards the city is mirrored in the water.
- `src/world/plants.ts` and `scripts/plants/`: trees and palms. They are grown from a seed leaf by leaf, then photographed from all sides: a tree far off is one picture, a tree close by is a real model.
- `src/world/craft.ts`: cars, vans, buses, sailing boats and motor yachts, each with a light version for far off and a fuller one for close by.
- `src/world/traffic.ts`: where the cars and buses go, each round its own closed loop, and the shadow and lamp light they throw on the road.
- `src/ride.ts`, `src/world/train.ts`, `src/world/cab.ts` and `scripts/cab/`: the train ride. The light inside the cab is worked out beforehand with ray tracing.
- `src/ui.ts` and `src/playback.ts`: the title, numbers, timeline, play button, labels and hover card.
- `src/world/plan.ts`: the town planner. It decides how many blocks a city needs, what stands on each, and how the streets bend with the coast.

## Credits

Photos used in the city, all free to use (CC0):

- [Poly Haven](https://polyhaven.com): the skies (Kloofendal 48d Partly Cloudy, Belfast Sunset and Qwantani Night, all Pure Sky), Asphalt 02, Concrete Tile Facade, Coast Sand 01, Grass Ground, Bitumen, Clay Roof Tiles 02, Brick Wall 09 and Concrete Panels.
- [ambientCG](https://ambientcg.com): the building fronts Facade 018, 021, 022, 023 and 025.

Everything else (the shapes of the buildings, the train, ships, cars, trees and water) is made in code.

## License

MIT
