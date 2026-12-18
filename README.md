# Holiday Vault + Retro Zone

**The #1 addon for all your retro and festive movies, TV shows and specials.**
Miss feeling like a kid? Sick and tired of hunting for all those festive episodes and specials?
This is the addon for you!

Two free addons for [Nuvio](https://nuvio.tv), built from one repo. Discovery only: they list titles and details,
and your own addons provide any streams. No account, no API key, no tracking.

| | Holiday Vault | Retro Zone |
|---|---|---|
| What | Christmas movies, TV specials and verified Christmas episodes, 1980-2026 | Cartoons and kids' shows that premiered 1990-2010 |
| Browse by | Movies, Specials, Episodes, Animated, Horror, Comedy, Romance, Classics, Family, Action; filter by year | One folder per network; filter by Cartoons, Live Action, decade, year |
| Addon link | `https://sniffinwhite.github.io/holiday-vault-retro-zone/manifest.json` | `https://sniffinwhite.github.io/holiday-vault-retro-zone/retro/manifest.json` |

Retro Zone also has a ready-made Nuvio collection with cover art:
`https://sniffinwhite.github.io/holiday-vault-retro-zone/retro/collection.json`

## Install
1. In Nuvio open **Settings > Addons > Add Addon**, paste a link from the table, and confirm.
2. For the Retro Zone collection, import the `collection.json` link in Nuvio's collection settings.
3. Keep these addons **below** your existing ones so those stay first choice for movie details.

## Retro Zone networks
Nickelodeon, Disney / Family Channel, Cartoon Network, Adult Swim, Fox Kids, Kids' WB, Saturday Morning,
PBS Kids, Teletoon, YTV, Treehouse TV, Boomerang. Family Channel shows are in the Disney folder.

## Strict by design (Holiday Vault)
Prefers leaving something out over showing the wrong thing. A title must be in a Wikipedia Christmas category and
say Christmas in its title or text; an episode must say so in its title or summary. Generic winter shows,
Thanksgiving, New Year and ordinary December episodes are excluded. Every decision is listed with its reason at
`.../holiday-vault-retro-zone/report.html`.

## How it works
A daily GitHub Actions job reads Wikipedia, Wikidata, Cinemeta and TVmaze, filters, and publishes static JSON to
GitHub Pages (free, HTTPS, CORS enabled). There is no server to run.

## Fix or add something
- `data/overrides.json`: force a movie or episode in or out (ids are in the audit report).
- `data/shows.txt`: TV series always scanned for Christmas episodes.
- `data/retro-shows.txt`: shows to force into a Retro Zone folder (`Name | folder-id`).

## Run it yourself
Fork the repo, then Settings > Pages > Source: **GitHub Actions**, then Actions > "Build and publish Holiday Vault
and Retro Zone" > Run workflow (first build about 30 minutes). Your links use your own GitHub name and repo name.

    npm test              # offline tests with fake data
    npm run build         # Holiday Vault into dist/
    npm run build:retro   # Retro Zone into dist/retro/
    npm run verify        # check every catalog
    npm start             # serve dist/ at http://127.0.0.1:7000/manifest.json

Node 20 or newer. Folders: `src/` code, `data/` lists and overrides, `test/` tests, `assets/` artwork, `.github/` automation.

## Known limits
- Coverage is large but not complete: Christmas movies come from Wikipedia's categories; episodes come from your seed
  list plus popular English-language series.
- "Fox Kids" is Fox's children's shows; TVmaze does not separate the Fox Kids block from the rest of Fox.
- Episode numbering comes from TVmaze and can differ from IMDb, so a stream addon may pick the wrong episode.
- GitHub pauses scheduled jobs after 60 days without repo activity; re-enable it in the Actions tab.

## Credits
TV data: TVmaze (CC BY-SA 4.0). Title lists: Wikipedia (CC BY-SA) and Wikidata (CC0). Movie details: Stremio's Cinemeta.

## Credits

Holiday Vault uses Wikipedia, Wikidata, Cinemeta, TVmaze and TMDB for metadata. This product uses the TMDB API but is not endorsed or certified by TMDB. The TMDB key is read from the `TMDB_API_KEY` GitHub Actions secret and is never stored in the repository.
Some Holiday Vault and Retro Zone entries also come from a one-time snapshot of TheTVDB (data/tvdb-snapshot.json). Metadata provided by TheTVDB. Please consider supporting them.
