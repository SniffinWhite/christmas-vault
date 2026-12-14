# Christmas Vault

A Nuvio (Stremio protocol) add-on for Christmas movies, TV specials and TV episodes, 1980-2026.
Discovery and metadata only. It provides no streams, collects no data and scrapes no sites.

## How it works
A daily GitHub Actions job reads TMDB and TVmaze, filters for Christmas relevance and publishes
static JSON files to GitHub Pages (free, HTTPS, CORS enabled). No server to run.

## What you need to do (about 10 minutes, plus one long first build)
1. **TMDB key** (free): create an account at themoviedb.org, then Settings > API. Copy the API key.
2. **GitHub repository**: at github.com/new create a **public** repo named `christmas-vault`.
3. **Upload the project**: unzip, then on the repo page choose "uploading an existing file" and drag in
   everything inside the `christmas-vault` folder. Commit to `main`.
4. **Check the workflow file**: the repo must contain `.github/workflows/deploy.yml`. Folders starting
   with a dot are often hidden and get skipped. If it is missing: Add file > Create new file, type
   `.github/workflows/deploy.yml` as the name, and paste the contents of that file.
5. **Turn on Pages**: Settings > Pages > Source: **GitHub Actions**.
6. **Add the key**: Settings > Secrets and variables > Actions > New repository secret.
   Name `TMDB_API_KEY`, value your key. Never put the key in a file in the repo.
7. **Build**: Actions tab > "Build and publish Christmas Vault" > Run workflow. (A run started by the
   upload will have failed for lack of the key; that is expected.) The first build takes roughly 30-60 minutes.
8. **Your manifest URL** is `https://YOUR-GITHUB-NAME.github.io/christmas-vault/manifest.json`.

## Install in Nuvio
Settings > Addons (or nuvio.tv > Account > Addons) > Add Addon > paste the manifest URL.
Keep it **below** your existing add-ons so they stay first choice for movie details.

## Check the results
- `.../christmas-vault/report.html` lists every included item with the reason, and rejected near-misses.
- To fix a mistake, edit `data/overrides.json` with the id from the report, or add shows to `data/shows.txt`.

## Test on your own computer (Node 20+)
    npm test                  # offline tests with fake data
    cp .env.example .env      # add TMDB_API_KEY
    npm run build             # real data
    npm run verify            # checks every catalog
    npm start                 # http://127.0.0.1:7000/manifest.json (same computer only, not HTTPS)
    npm run verify -- https://YOUR-GITHUB-NAME.github.io/christmas-vault   # check the live site

## Catalogs
Movies, TV Specials, TV Episodes, Animated, Horror, Comedy, Romance, Classics, Family, Action & Adventure.
Animated and Family appear once for movies and once for series. Filter by year; specials and episodes
also filter by kind.

## Folders
    src/       config, fetching/cache, Christmas filter, TMDB, TVmaze, catalogs, build, verify, server
    data/      seed show list and manual overrides
    test/      filter tests and an end-to-end test
    assets/    logo and background
    .github/   daily build and publish

## Known limits
- Coverage is large but not complete: seed shows plus popular English-language series (`MAX_SHOWS`, `LANGUAGES`).
- Filtering reads titles, synopses and tags. An episode whose description never says Christmas is missed.
- "Classics" means released by 2009, 150+ TMDB votes, rating 6+.
- Specials means standalone programmes of 70 minutes or less. Kind filters (variety, reunion, network...) are
  inferred from genres, text and production companies, so they are approximate.
- Episode numbering comes from TVmaze; where it differs from IMDb, a stream add-on may pick the wrong episode.
  Season specials have no stream match.
- GitHub pauses scheduled jobs after 60 days without repo activity; re-enable it in the Actions tab.

## Credits
TV data: TVmaze (CC BY-SA 4.0). Movie data: TMDB. This product uses the TMDB API but is not endorsed
or certified by TMDB. Non-commercial use only under TMDB's free terms.
