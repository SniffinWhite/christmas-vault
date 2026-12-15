# Christmas Vault

A Nuvio (Stremio protocol) add-on for Christmas movies, TV specials and TV episodes, 1980-2026.
Discovery and metadata only. It provides no streams, collects no data and scrapes no sites.

## How it works
A daily GitHub Actions job reads Wikipedia, Wikidata, Cinemeta and TVmaze, filters for Christmas relevance and publishes
static JSON files to GitHub Pages (free, HTTPS, CORS enabled). No server to run.

## Setup
No API keys or accounts other than GitHub are needed.

1. Settings > Pages > Source: **GitHub Actions**.
2. Actions tab > "Build and publish Christmas Vault" > Run workflow (it also runs on every push and daily).
   The first build takes roughly 30-60 minutes.
3. Manifest URL: `https://sniffinwhite.github.io/christmas-vault/manifest.json`

## Install in Nuvio
Settings > Addons (or nuvio.tv > Account > Addons) > Add Addon > paste the manifest URL.
Keep it **below** your existing add-ons so they stay first choice for movie details.

## Check the results
- `https://sniffinwhite.github.io/christmas-vault/report.html` lists every included item with the reason, and rejected near-misses.
- To fix a mistake, edit `data/overrides.json` with the id from the report, or add shows to `data/shows.txt`.

## Test on your own computer (Node 20+)
    npm test                  # offline tests with fake data
    npm run build             # real data
    npm run verify            # checks every catalog
    npm start                 # http://127.0.0.1:7000/manifest.json (same computer only, not HTTPS)
    npm run verify -- https://sniffinwhite.github.io/christmas-vault   # check the live site

## Catalogs
Movies, TV Specials, TV Episodes, Animated, Horror, Comedy, Romance, Classics, Family, Action & Adventure.
Animated and Family appear once for movies and once for series. Filter by year; specials and episodes
also filter by kind.

## Folders
    src/       config, fetching/cache, Christmas filter, movie sources, TVmaze, catalogs, build, verify, server
    data/      seed show list and manual overrides
    test/      filter tests and an end-to-end test
    assets/    logo and background
    .github/   daily build and publish

## Known limits
- Coverage is large but not complete: seed shows plus popular English-language series (`MAX_SHOWS`, `LANGUAGES`).
- Movies and specials are those in Wikipedia's Christmas categories, so titles without an article are missing
  (add them by IMDb id in `data/overrides.json`).
- Episode filtering reads titles and synopses. An episode whose description never says Christmas is missed.
- "Classics" means released by 2009, rating 6+, and a Wikipedia article in 8+ languages.
- Specials means standalone programmes of 70 minutes or less. Kind filters (variety, reunion, network...) are
  inferred from genres, text and Wikidata, so they are approximate.
- Episode numbering comes from TVmaze; where it differs from IMDb, a stream add-on may pick the wrong episode.
  Season specials have no stream match.
- GitHub pauses scheduled jobs after 60 days without repo activity; re-enable it in the Actions tab.

## Credits
TV data: TVmaze (CC BY-SA 4.0). Title lists: Wikipedia (CC BY-SA) and Wikidata (CC0). Movie details:
Stremio's Cinemeta add-on.

## Retro Rewind
A separate add-on in this repo: cartoons and kids' shows that premiered 1990-2010, one folder per network
(Nickelodeon, Disney Channel, Cartoon Network, Adult Swim, Fox Kids, Kids' WB, Saturday Morning, PBS Kids, Family Channel,
Teletoon, YTV, Treehouse, Boomerang). Filters: Cartoons / Live Action, decade, year.
Manifest: `https://sniffinwhite.github.io/christmas-vault/retro/manifest.json`
Nuvio collection file: `https://sniffinwhite.github.io/christmas-vault/retro/collection.json`
Force shows in with `data/retro-shows.txt`.
