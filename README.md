# Repopolis

**A git repository's whole history, as a living island city.**

Every file is a building. Every folder is a district. The city sits on an island with beaches, a hill, a marina and ships, at day, evening or night.

| What you see | What it means |
|---|---|
| Building height | how many commits changed the file |
| Building footprint | how big the file is |
| Lit windows (evening and night) | the file changed in the last two years; dark buildings haven't been touched in years |
| Districts and avenues | top-level folders |
| Timeline at the bottom | commits per month, across the repo's life |

Hover any building to see the file, its commit count, when it was born and last changed, and who changed it most.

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

**What it reads:** file paths, file sizes, commit counts, dates and author names, all from `git`. It never reads what's inside your files, and nothing is uploaded anywhere: the viewer runs on your machine. GitHub repos are cloned with `--filter=blob:none`, so only the history comes down, not every old version of every file.

## The gallery

The website opens on a gallery of well-known open-source repos (Express, Vite, React, Svelte, Vue and more). A weekly GitHub Action rebuilds their data, so the cities stay current.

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
- `src/ui.ts`: the title, numbers, timeline, labels and hover card.

Very large repos are capped at about 1,600 buildings: the busiest files keep their own building, and the smallest files in each folder are grouped into one.

## Credits

Sky photos and textures are from [Poly Haven](https://polyhaven.com) (CC0): Kloofendal 48d Partly Cloudy (Pure Sky), Belfast Sunset (Pure Sky), Qwantani Night (Pure Sky), Asphalt 02, Brick Wall 001, Concrete Tile Facade, Painted Plaster Wall, Coast Sand 01 and Grass Ground. Everything else (buildings, ships, cars, trees, water) is generated in code.

## License

MIT
