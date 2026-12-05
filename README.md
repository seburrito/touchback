# Touchback

Your fantasy football season as a tap-through story. Enter your Sleeper username, pick a finished league and relive your MVPs, bench blunders, waiver steals and playoff (or toilet-bowl) run, ending with the league awards.

**Status:** stage 1 of version 1 is done: data and stats. The story engine and screens come next. The full plan is in [PLAN.md](PLAN.md); reference screenshots of Spotify Wrapped 2026 (look at the images, not just the descriptions) are in [img/spotify-wrapped-example](img/spotify-wrapped-example).

Uses public data from the Sleeper API. Not affiliated with Sleeper, Spotify or the NFL.

## Running it

Needs Node 22 or newer; there are no dependencies to install.

```bash
npm run stats -- --user seborrito --league 1215332909943107584
```

Prints one manager's numbers chapter by chapter, checks the bracket reading behind the final standings and, for the PLAN.md example, compares every example value. Add `--json` for the raw Wrap object. Sleeper responses are cached in `.cache/` (a finished season never changes); add `--refresh` to fetch again.

```bash
npm test
```

```bash
npm run build:nfl -- --season 2025
```

Rebuilds the static NFL files in `data/` (players list and weekly stats) from Sleeper. Run it once per season.

Behind an HTTPS proxy, Node's built-in fetch needs `NODE_USE_ENV_PROXY=1`.

## Layout

- `src/data/` Sleeper client and the static NFL data
- `src/stats/` the stats step: `season.js` builds the season model (lineups, games, brackets, who got which player how), `team.js` and `league.js` analyze every team, `wrap.js` turns that into one manager's chapters
- `src/format.js` number formats
- `scripts/` the NFL data builder and the stats printer
- `data/` the static NFL files
